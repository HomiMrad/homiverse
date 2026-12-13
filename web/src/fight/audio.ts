/**
 * Sound of Homi Fight on the big screen: the Admin's voice and the battle music.
 * Recorded files are used when they exist (web/public/audio/boss/<lang>/<line>.mp3, web/public/audio/music/<track>.mp3);
 * without them the music is synthesized here and the Admin's lines appear as subtitles only.
 */
import type { Line } from '../../../shared/fight.ts';
import type { Lang } from '../../../shared/types.ts';
import { soundOn } from '../lib.ts';

const found = new Map<string, Promise<boolean>>();
/** the server answers unknown paths with the page itself, so only a real audio file counts */
function exists(url: string) {
  let p = found.get(url);
  if (!p) { p = fetch(url, { method: 'HEAD' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('audio'), () => false); found.set(url, p); }
  return p;
}

// ───────────── the Admin's voice ─────────────
let speaking: HTMLAudioElement | null = null;
export async function voice(line: Line, lang: Lang) {
  if (!soundOn()) return;
  const url = `/audio/boss/${lang}/${line}.mp3`;
  if (!(await exists(url))) return;
  try {
    speaking?.pause();
    const a = new Audio(url); a.volume = 1; speaking = a;
    duck(true); a.onended = () => duck(false);
    await a.play();
  } catch { duck(false); }
}

// ───────────── music ─────────────
type Level = 0 | 1 | 2 | 3;
let ac: AudioContext | null = null, master: GainNode | null = null, timer: number | null = null, step = 0, nextAt = 0, level: Level = 0, file: HTMLAudioElement | null = null, usingFile = false, noise: AudioBuffer | null = null;
/** one recorded battle track carries the run and the fight; the rest stop stays calm (synthesized unless rest.mp3 exists) */
const TRACK: Record<Level, string> = { 0: 'rest', 1: 'fight', 2: 'fight', 3: 'fight' };
function duck(on: boolean) { if (master && ac) master.gain.setTargetAtTime(on ? 0.05 : 0.13, ac.currentTime, 0.1); if (file) file.volume = on ? 0.25 : 0.6; }
function ctx() {
  ac ??= new AudioContext();
  if (!master) { master = ac.createGain(); master.gain.value = 0.13; master.connect(ac.destination); }
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}
const BPM = 150, S16 = 60 / BPM / 4;
// A minor, F, G, E: dark and driving
const ROOTS = [55, 43.65, 49, 41.2], CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 207.7, 246.9]];
function tone(f: number, at: number, len: number, type: OscillatorType, vol: number, cutoff = 0) {
  const a = ac!, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.value = f;
  let out: AudioNode = o;
  if (cutoff) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; o.connect(lp); out = lp; }
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  out.connect(g).connect(master!); o.start(at); o.stop(at + len + 0.02);
}
function hit(at: number, len: number, freq: number, type: BiquadFilterType, vol: number) {
  const a = ac!, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noise; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(f).connect(g).connect(master!); s.start(at); s.stop(at + len + 0.02);
}
function kick(at: number) {
  const a = ac!, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(140, at); o.frequency.exponentialRampToValueAtTime(40, at + 0.12);
  g.gain.setValueAtTime(0.9, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25); o.connect(g).connect(master!); o.start(at); o.stop(at + 0.3);
}
function schedule() {
  const a = ac!; if (!a) return;
  while (nextAt < a.currentTime + 0.2) {
    const s = step % 16, bar = Math.floor(step / 16) % 4, root = ROOTS[bar], chord = CHORDS[bar], at = nextAt;
    if (level === 0) {
      if (s === 0) for (const f of chord) tone(f / 2, at, S16 * 15, 'sine', 0.05);
      if (s % 8 === 0) kick(at);
    } else {
      if (s % 4 === 0 || (level >= 2 && s === 10)) kick(at);
      if (level >= 2 && (s === 4 || s === 12)) hit(at, 0.14, 1800, 'bandpass', 0.5);
      if (s % 2 === 1) hit(at, 0.04, 8000, 'highpass', level >= 2 ? 0.18 : 0.1);
      if (s % 2 === 0) tone(s % 4 === 2 ? root * 2 : root, at, S16 * 1.8, 'sawtooth', 0.35, level >= 2 ? 900 : 600);
      if (level >= 2) tone(chord[(s * 5 + bar) % 3] * (level === 3 ? 4 : 2), at, S16 * 0.9, 'square', 0.05);
      if (s === 0 && level >= 2) for (const f of chord) tone(f, at, S16 * 14, 'sawtooth', 0.025, 1400);
    }
    nextAt += S16; step++;
  }
}
export const music = {
  /** null stops the music */
  async set(l: Level | null) {
    if (l === null || !soundOn()) return this.stop();
    if (l === level && (timer !== null || usingFile)) return;
    level = l;
    const url = `/audio/music/${TRACK[l]}.mp3`;
    if (await exists(url)) {
      if (timer !== null) { clearInterval(timer); timer = null; }
      if (!file || !file.src.endsWith(url)) { file?.pause(); file = new Audio(url); file.loop = true; file.volume = 0.6; }
      usingFile = true; try { await file.play(); } catch { /* needs a click first */ }
      return;
    }
    usingFile = false; file?.pause();
    try { const a = ctx(); if (timer === null) { nextAt = a.currentTime + 0.05; step = 0; timer = window.setInterval(schedule, 50); } } catch { /* no audio */ }
  },
  stop() { if (timer !== null) clearInterval(timer); timer = null; file?.pause(); usingFile = false; },
};
