import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, ChatMessage, HostSnapshot, PlayerSnapshot, Quiz, Subject, Topic } from '../../shared/types.ts';

// ───────────── storage (never fatal) ─────────────
export const store = {
  get<T>(k: string, s: 'local' | 'session' = 'local'): T | null { try { const v = (s === 'local' ? localStorage : sessionStorage).getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(k: string, v: unknown, s: 'local' | 'session' = 'local') { try { const x = s === 'local' ? localStorage : sessionStorage; v === null ? x.removeItem(k) : x.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
export interface Seat { pin: string; token: string }
/** The tab keeps its own seat; a closed tab can be reopened from the last saved one. */
export const seat = {
  get: (role: 'host' | 'player') => store.get<Seat>(`homi.${role}`, 'session'),
  last: (role: 'host' | 'player') => store.get<Seat>(`homi.${role}`, 'session') ?? store.get<Seat>(`homi.${role}`),
  set(role: 'host' | 'player', s: Seat | null) { store.set(`homi.${role}`, s, 'session'); store.set(`homi.${role}`, s); },
};

// ───────────── preferences ─────────────
interface Prefs { sound: boolean; calm: boolean }
let prefs: Prefs = { sound: true, calm: false, ...(store.get<Prefs>('homi.prefs') ?? {}) };
const subs = new Set<() => void>();
const applyPrefs = () => document.documentElement.classList.toggle('calm', prefs.calm || matchMedia('(prefers-reduced-motion: reduce)').matches);
applyPrefs();
export const setPrefs = (p: Partial<Prefs>) => { prefs = { ...prefs, ...p }; store.set('homi.prefs', prefs); applyPrefs(); subs.forEach((f) => f()); };
export const soundOn = () => prefs.sound;
export const usePrefs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => prefs);

// ───────────── sounds, all synthesized ─────────────
let ac: AudioContext | null = null;
type Note = [freq: number, at: number, len: number, type?: OscillatorType];
const SOUNDS: Record<string, Note[]> = {
  click: [[520, 0, 0.05, 'triangle']], correct: [[523, 0, 0.1], [659, 0.09, 0.1], [784, 0.18, 0.22]], wrong: [[233, 0, 0.14, 'triangle'], [185, 0.13, 0.24, 'triangle']], tick: [[880, 0, 0.05, 'square']], join: [[440, 0, 0.07], [660, 0.07, 0.12]],
  laser: [[1400, 0, 0.18, 'sawtooth'], [700, 0.05, 0.25, 'sawtooth']], zap: [[90, 0, 0.12, 'square'], [60, 0.1, 0.25, 'square']], hurt: [[300, 0, 0.08, 'square'], [150, 0.08, 0.2, 'square']], jump: [[380, 0, 0.06, 'triangle'], [620, 0.05, 0.08, 'triangle']], slam: [[70, 0, 0.5, 'sawtooth'], [45, 0.1, 0.6, 'sine']], pew: [[1200, 0, 0.04, 'square']], pickup: [[880, 0, 0.06], [1320, 0.06, 0.12]], portal: [[220, 0, 1.2, 'sine'], [330, 0.2, 1.2, 'sine'], [440, 0.4, 1.4, 'sine'], [660, 0.7, 1.6, 'sine']],
  start: [[392, 0, 0.12], [523, 0.12, 0.12], [659, 0.24, 0.12], [784, 0.36, 0.3]], end: [[784, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.45]], achieve: [[659, 0, 0.08, 'square'], [988, 0.08, 0.08, 'square'], [1319, 0.16, 0.2, 'square']],
  alarm: [[880, 0, 0.18, 'sawtooth'], [660, 0.2, 0.18, 'sawtooth'], [880, 0.4, 0.18, 'sawtooth'], [660, 0.6, 0.18, 'sawtooth']], meeting: [[523, 0, 0.12, 'square'], [523, 0.16, 0.12, 'square'], [784, 0.32, 0.35, 'square']],
  knock: [[180, 0, 0.12, 'triangle'], [120, 0.1, 0.3, 'triangle']], eject: [[600, 0, 0.6, 'sine'], [300, 0.5, 0.9, 'sine']], vent: [[220, 0, 0.08, 'square'], [160, 0.08, 0.12, 'square']],
};
export function play(name: keyof typeof SOUNDS) {
  if (!prefs.sound) return;
  try {
    ac ??= new AudioContext(); if (ac.state === 'suspended') void ac.resume();
    for (const [f, at, len, type = 'sine'] of SOUNDS[name]) {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(type === 'square' ? 0.04 : 0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.02);
    }
  } catch { /* audio not available */ }
}
document.addEventListener('click', (e) => { if ((e.target as Element).closest?.('button:not(:disabled), a.btn')) play('click'); });

/** Four answers side by side break long words on a phone, so those go one under another. */
export const longWords = (texts: string[]) => texts.some((x) => x.split(/[\s-]+/).some((w) => w.length > 7) || x.length > 26);

// ───────────── HTTP ─────────────
export class ApiError extends Error { constructor(public code: string, public where = '') { super(code); } }
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); } catch { throw new ApiError('offline'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.error ?? 'server', j.where);
  return j;
}
export interface Library { subjects: Subject[]; topics: Topic[]; quizzes: Quiz[] }
export function useApi<T>(path: string): { data: T | null; error: string | null; reload(): void } {
  const [s, set] = useState<{ data: T | null; error: string | null }>({ data: null, error: null }), [n, again] = useState(0);
  useEffect(() => { let on = true; api<T>(path).then((data) => on && set({ data, error: null }), (e) => on && set((x) => ({ ...x, error: e.code ?? 'server' }))); return () => { on = false; }; }, [path, n]);
  return { ...s, reload: () => again((x) => x + 1) };
}

// ───────────── live connection ─────────────
let socket: Socket | null = null;
export const live = () => (socket ??= io({ transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 }));
export async function send<T = {}>(event: string, data: unknown = {}): Promise<Ack<T>> {
  try { return await live().timeout(7000).emitWithAck(event, data); } catch { return { ok: false, error: 'offline' }; }
}

type Snap = { host: HostSnapshot; player: PlayerSnapshot };
/** Keeps a seat alive: resumes after a reload, a lost connection or a sleeping phone. */
export function useRoom<R extends 'host' | 'player'>(role: R) {
  const [state, setState] = useState<Snap[R] | null>(null), [online, setOnline] = useState(true), [gone, setGone] = useState<string | null>(null), [chat, setChat] = useState<ChatMessage[]>([]), at = useRef(0);
  useEffect(() => {
    const s = live(), me = seat.get(role) ?? seat.last(role);
    if (!me) { setGone('no_room'); return; }
    store.set(`homi.${role}`, me, 'session');
    const resume = async () => {
      const r = await send(`${role}:resume`, role === 'host' ? { pin: me.pin, hostToken: me.token } : me);
      if (r.ok) setOnline(true); else if (r.error === 'no_room') { seat.set(role, null); setGone((g) => g ?? 'closed'); }
    };
    const onState = (x: Snap[R]) => { at.current = performance.now(); setState(x); setOnline(true); if ('chatLog' in x) setChat((c) => (c.length ? c : (x as HostSnapshot).chatLog)); };
    const off = () => setOnline(false), kicked = (why: string) => { if (why !== 'other_tab') seat.set(role, null); else store.set(`homi.${role}`, null, 'session'); setGone(why); }, onChat = (m: ChatMessage) => setChat((c) => [...c.slice(-39), m]);
    const visible = () => { if (document.visibilityState === 'visible' && !s.connected) s.connect(); };
    s.on('state', onState); s.on('connect', resume); s.on('disconnect', off); s.on('kicked', kicked); s.on('chat', onChat); document.addEventListener('visibilitychange', visible);
    if (s.connected) void resume();
    return () => { s.off('state', onState); s.off('connect', resume); s.off('disconnect', off); s.off('kicked', kicked); s.off('chat', onChat); document.removeEventListener('visibilitychange', visible); };
  }, [role]);
  return { state, online, gone, chat, at };
}
/** Local countdown from the server's remaining time, so a wrong clock on a phone does not matter. */
export function useCountdown(ms: number | null, total: number | null, paused: boolean, key: unknown) {
  const [left, set] = useState(ms ?? 0), start = useRef({ at: 0, ms: 0 });
  useEffect(() => {
    start.current = { at: performance.now(), ms: ms ?? 0 }; set(ms ?? 0);
    if (ms === null || paused) return;
    const i = setInterval(() => set(Math.max(0, start.current.ms - (performance.now() - start.current.at))), 100);
    return () => clearInterval(i);
  }, [ms, paused, key]);
  return { left, secs: Math.ceil(left / 1000), part: total ? left / total : 0 };
}
/** Keeps phones from falling asleep during a game. */
export function useWakeLock() {
  useEffect(() => {
    let lock: any = null; const get = async () => { try { if (document.visibilityState === 'visible') lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* not supported */ } };
    void get(); document.addEventListener('visibilitychange', get); return () => { document.removeEventListener('visibilitychange', get); lock?.release?.(); };
  }, []);
}
