/**
 * What arrives from the server for Zombie Outbreak, and the Boss's voice.
 * The roster, the people and the world come as broadcasts; a phone or the big screen asks for everything
 * at once when it connects. Kept in refs, so the 3D frame loop reads them without re-rendering React.
 */
import { useEffect, useRef, useState } from 'react';
import type { Avatar } from '../../../shared/types.ts';
import type { BossLine, ZPlayerPub, ZWorld } from '../../../shared/zombie.ts';
import { live, send, soundOn } from '../lib.ts';

export type Roster = readonly (readonly [string, string, Avatar, number])[];
export type WorldMsg = Omit<ZWorld, 'players'> & { players?: ZPlayerPub[] };
export interface Feed { world: WorldMsg | null; players: ZPlayerPub[]; roster: Roster; v: number }

export function useZombieFeed(onFrame?: (f: Feed, kind: 'w' | 'p' | 'r') => void) {
  const feed = useRef<Feed>({ world: null, players: [], roster: [], v: 0 }), [v, setV] = useState(0), cb = useRef(onFrame); cb.current = onFrame;
  const [note, setNote] = useState<{ key: string; at?: string; n: number } | null>(null);
  useEffect(() => {
    const s = live(), f = feed.current;
    const w = (x: WorldMsg) => { f.world = x; if (x.players) { f.players = x.players; cb.current?.(f, 'p'); } f.v++; cb.current?.(f, 'w'); setV((n) => (n + 1) % 1e6); };
    const p = (x: ZPlayerPub[]) => { f.players = x; cb.current?.(f, 'p'); };
    const r = (x: Roster) => { f.roster = x; cb.current?.(f, 'r'); };
    const n = (x: { key: string; at?: string }) => setNote({ ...x, n: Date.now() });
    s.on('z:w', w); s.on('z:p', p); s.on('z:r', r); s.on('z:note', n);
    const sync = () => { void send<{ roster: Roster; world: WorldMsg }>('z:sync').then((a) => { if (a.ok) { r(a.roster); w(a.world); } }); };
    sync(); s.on('connect', sync);
    return () => { s.off('z:w', w); s.off('z:p', p); s.off('z:r', r); s.off('z:note', n); s.off('connect', sync); };
  }, []);
  return { feed, v, note };
}

// ───────────── the Boss speaks ─────────────
const found = new Map<string, Promise<boolean>>();
const exists = (url: string) => {
  let p = found.get(url);
  if (!p) { p = fetch(url, { method: 'HEAD' }).then((r) => r.ok && (r.headers.get('content-type') ?? '').startsWith('audio'), () => false); found.set(url, p); }
  return p;
};
let current: HTMLAudioElement | null = null;
/** the Boss's English voice: a recording when there is one, else the browser's own English voice */
export async function bossSay(lines: (BossLine | 'goodluck')[], volume = 1): Promise<void> {
  stopBoss();
  if (!soundOn()) return;
  for (const line of lines) {
    const url = `/audio/zombie/${line.replace('.', '-')}.mp3`;
    if (await exists(url)) {
      await new Promise<void>((done) => { const a = new Audio(url); current = a; a.volume = volume; a.onended = () => done(); a.onerror = () => done(); a.play().catch(() => done()); });
      continue;
    }
    if (!('speechSynthesis' in window)) return;
    await new Promise<void>((done) => {
      const u = new SpeechSynthesisUtterance(ENGLISH[line] ?? ''), voices = speechSynthesis.getVoices();
      u.voice = voices.find((v) => /en-(US|GB)/i.test(v.lang) && /male|daniel|david|george|guy|fred/i.test(v.name)) ?? voices.find((v) => v.lang.startsWith('en')) ?? null;
      u.lang = 'en-US'; u.rate = 0.95; u.pitch = 0.75; u.volume = volume; u.onend = () => done(); u.onerror = () => done();
      speechSynthesis.speak(u);
    });
  }
}
export function stopBoss() { current?.pause(); current = null; if ('speechSynthesis' in window) speechSynthesis.cancel(); }

/** the English the Boss speaks; subtitles come from the dictionaries in the player's language */
export const ENGLISH: Record<string, string> = {
  intro: 'Welcome to Bastion 9. Up there, Error Zero has turned the world into a graveyard. Down here, we still think clearly. Every problem you solve keeps this base alive. And listen: the virus is already inside these walls.',
  'role.intel': 'Hello, my friend. You are Intel. Downstairs in the intel room, every problem you solve tracks down the right supplier, and then clues about the infected. Find them.',
  'role.logistics': 'Hello, my friend. You are Logistics. In the shipping office, every right answer orders supplies. Order from the country Intel finds, and every order counts twice.',
  'role.courier': 'Hello, my friend. You are a Courier. When a drop lands, run to the drop zone and carry the crates home. You are outside the walls, so keep your answers sharp.',
  'role.warrior': 'Hello, my friend. You are a Warrior. Between waves, you prepare ammunition in the armory. When the horde comes, take the barrier, the guns or the cameras, and shoot.',
  'role.civilian': 'Hello, my friend. You are a Civilian. Help wherever you are needed, except at shipping. And listen to the rumours in the lounge.',
  'role.zombie': 'So. You carry the virus. Nobody knows. Look busy, quietly undo their work, and bite those who stop paying attention. Do not get caught.',
  goodluck: 'Good luck. Serve humanity.',
  wave: 'Here they come! Everyone to your posts!',
  'tw.power': 'They cut the power! Intel, get the lights back on!',
  'tw.fog': 'Fog is rolling in. Our guns are half blind. Use your flares!',
  'tw.storm': 'A storm is coming. The rain will slow them down, and our rifles too.',
  'tw.breakdown': 'The tanks have broken down! Repair them at the guns!',
  'tw.rush': 'Runners! Fast ones! Keep firing!',
  'tw.night': 'Night falls. Light the flares and stay close to the floodlights.',
  shift: 'The wave is over. New shift, new jobs. Go where you are needed.',
  traitor: 'Someone among us is still infected. Look at your clues. Vote now.',
  core: 'It is time. We attack the Hive Core. Everybody, to the battlefield!',
  win: 'The Hive Core is destroyed. Error Zero is over. You did it. Humanity thanks you.',
  lose: 'Bastion 9 has fallen. But somewhere, another base still stands. Next time.',
};
export const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
