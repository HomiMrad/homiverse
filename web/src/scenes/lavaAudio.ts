/**
 * Music for Floor is Lava on the big screen, synthesized here so it needs no files and no licence.
 * "rise" drives the game and gets heavier as the lava climbs; "final" is the duel once two towers are left.
 * A recorded track replaces either one when web/public/audio/music/lava.mp3 or lava-final.mp3 exists.
 */
import { soundOn } from '../lib.ts';

type Track = 'rise' | 'final';
let ac: AudioContext | null = null, master: GainNode | null = null, noise: AudioBuffer | null = null, timer: number | null = null;
let track: Track | null = null, heat = 0, step = 0, nextAt = 0, file: HTMLAudioElement | null = null;

const found = new Map<string, Promise<boolean>>();
const exists = (url: string) => {
  let p = found.get(url);
  if (!p) { p = fetch(url, { method: 'HEAD' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('audio'), () => false); found.set(url, p); }
  return p;
};
function ctx() {
  ac ??= new AudioContext();
  if (!master) { master = ac.createGain(); master.gain.value = 0.12; const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination); }
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}
function tone(f: number, at: number, len: number, type: OscillatorType, vol: number, cutoff = 0, glide = 0) {
  const a = ac!, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, at);
  if (glide) o.frequency.exponentialRampToValueAtTime(f * glide, at + len);
  let out: AudioNode = o;
  if (cutoff) { const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 6; o.connect(lp); out = lp; }
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  out.connect(g).connect(master!); o.start(at); o.stop(at + len + 0.03);
}
function hit(at: number, len: number, freq: number, type: BiquadFilterType, vol: number) {
  const a = ac!, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noise; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(f).connect(g).connect(master!); s.start(at); s.stop(at + len + 0.03);
}
function kick(at: number, vol = 1) {
  const a = ac!, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(160, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.11);
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28); o.connect(g).connect(master!); o.start(at); o.stop(at + 0.3);
}

// D minor for the climb (Dm, B♭, C, A), E minor for the duel (Em, C, D, B)
const RISE = { bpm: 132, roots: [73.42, 58.27, 65.41, 55], chords: [[293.7, 349.2, 440], [233.1, 293.7, 349.2], [261.6, 329.6, 392], [220, 277.2, 329.6]] };
const FINAL = { bpm: 164, roots: [82.41, 65.41, 73.42, 61.74], chords: [[329.6, 392, 493.9], [261.6, 329.6, 392], [293.7, 370, 440], [246.9, 311.1, 370]] };
// the duel's lead: one note per eighth, two bars that repeat over the four chords
const LEAD = [659.3, 0, 784, 659.3, 987.8, 880, 784, 0, 659.3, 0, 587.3, 659.3, 784, 740, 587.3, 0];

function schedule() {
  const a = ac; if (!a || !track) return;
  const T = track === 'final' ? FINAL : RISE, s16 = 60 / T.bpm / 4;
  while (nextAt < a.currentTime + 0.25) {
    const s = step % 16, bar = Math.floor(step / 16) % 4, root = T.roots[bar], chord = T.chords[bar], at = nextAt;
    if (track === 'rise') {
      // the higher the lava, the more comes in: drums, then a snare, then the arpeggio and the pad
      if (s % 4 === 0) kick(at, 0.9);
      if (s % 4 === 2) hit(at, 0.05, 9000, 'highpass', 0.12);
      if (heat >= 1 && (s === 4 || s === 12)) hit(at, 0.16, 1900, 'bandpass', 0.45);
      tone(s % 2 ? root * 2 : root, at, s16 * 0.9, 'sawtooth', 0.3, 420 + heat * 220);
      if (heat >= 2) tone(chord[(s + bar) % 3] * 2, at, s16 * 0.8, 'square', 0.045, 2600);
      if (heat >= 3 && s === 0) for (const f of chord) tone(f, at, s16 * 15, 'sawtooth', 0.022, 1500);
      if (bar === 3 && s >= 12) hit(at, 0.05, 3000 + (s - 12) * 1500, 'highpass', 0.06 + (s - 12) * 0.04); // a short rise into the next round of bars
    } else {
      if (s % 4 === 0 || s === 14) kick(at, 1);
      if (s === 4 || s === 12) hit(at, 0.18, 1800, 'bandpass', 0.6);
      if (bar === 3 && s >= 8) hit(at, 0.08, 2200, 'bandpass', 0.25 + (s - 8) * 0.05); // snare roll into the next phrase
      hit(at, 0.04, 9500, 'highpass', s % 2 ? 0.16 : 0.08);
      tone(s % 2 ? root * 2 : root, at, s16 * 0.85, 'sawtooth', 0.34, 900);
      if (s % 2 === 0) { const n = LEAD[(step / 2) % 16 | 0]; if (n) tone(n, at, s16 * 1.8, 'square', 0.06, 3200); }
      if (s === 0) for (const f of chord) tone(f, at, s16 * 15, 'sawtooth', 0.03, 1800);
    }
    nextAt += s16; step++;
  }
}

export const lavaMusic = {
  /** which track, and how hot the climb is (0 to 3); null stops */
  async set(t: Track | null, h = 0) {
    heat = Math.max(0, Math.min(3, h));
    if (!t || !soundOn()) return this.stop();
    if (t === track) return;
    track = t;
    const url = `/audio/music/${t === 'final' ? 'lava-final' : 'lava'}.mp3`;
    if (await exists(url)) {
      if (timer !== null) { clearInterval(timer); timer = null; }
      file?.pause(); file = new Audio(url); file.loop = true; file.volume = 0.55;
      try { await file.play(); } catch { /* the page needs a click first */ }
      return;
    }
    file?.pause(); file = null;
    try { const a = ctx(); nextAt = a.currentTime + 0.08; step = 0; if (timer === null) timer = window.setInterval(schedule, 50); } catch { /* no audio here */ }
  },
  stop() { if (timer !== null) clearInterval(timer); timer = null; file?.pause(); file = null; track = null; },
  /** a short whoosh as the lava rises */
  surge() {
    if (!soundOn()) return;
    try { const a = ctx(), at = a.currentTime; tone(55, at, 1.4, 'sawtooth', 0.25, 300, 2.2); hit(at, 1.3, 600, 'lowpass', 0.5); } catch { /* no audio */ }
  },
  /** one block landing; higher for each layer */
  thud(layer: number) {
    if (!soundOn()) return;
    try { const a = ctx(), at = a.currentTime; kick(at, 0.5); tone(220 * 2 ** (layer / 6), at, 0.12, 'triangle', 0.12); } catch { /* no audio */ }
  },
};
