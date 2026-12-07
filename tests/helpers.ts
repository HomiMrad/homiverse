import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/app.ts';
import { openDb } from '../server/db.ts';
import type { Ack, HostSnapshot, ModeId, PlayerSnapshot, RoomSettings } from '../shared/types.ts';
import { randomAvatar } from '../shared/avatar.ts';

export const CODE = 'test-code-1234567';
export async function startServer(timeScale = 0.05) {
  process.env.ADMIN_CODE = CODE;
  // run the same tests on a real PostgreSQL server with TEST_DATABASE_URL
  const url = process.env.TEST_DATABASE_URL, db = await openDb(url ?? '', 'memory://');
  if (url) await db.query(`DROP SCHEMA public CASCADE; CREATE SCHEMA public`);
  const app = await createApp(db, { timeScale });
  await new Promise<void>((r) => app.http.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(app.http.address() as any).port}`;
  return { ...app, db, base };
}
export type Srv = Awaited<ReturnType<typeof startServer>>;
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(f: () => T | undefined | null | false, ms = 8000, what = f.toString()): Promise<T> {
  const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await wait(5); }
}
export class Client<S extends PlayerSnapshot | HostSnapshot = PlayerSnapshot> {
  s: Socket; state: S = null as any; kicked: string | null = null; chats: any[] = []; token = ''; pin = ''; seen: S[] = []; keep = false;
  constructor(public base: string) {
    this.s = io(base, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.s.on('state', (x) => { this.state = x; if (this.keep) this.seen.push(x); }); this.s.on('kicked', (r) => (this.kicked = r)); this.s.on('chat', (m) => this.chats.push(m));
  }
  async call<T = {}>(e: string, x: unknown = {}): Promise<Ack<T>> { return this.s.timeout(6000).emitWithAck(e, x); }
  close() { this.s.disconnect(); }
}
export async function host(srv: Srv, mode: ModeId, o: { quizId?: number; settings?: Partial<RoomSettings> } = {}) {
  const h = new Client<HostSnapshot>(srv.base);
  const r = await h.call<{ pin: string; hostToken: string }>('host:create', { mode, quizId: o.quizId ?? 1, settings: o.settings ?? {} });
  if (!r.ok) throw new Error(r.error);
  h.pin = r.pin; h.token = r.hostToken; await until(() => h.state);
  return h;
}
export async function player(srv: Srv, pin: string, nick: string) {
  const p = new Client<PlayerSnapshot>(srv.base);
  const r = await p.call<{ token: string }>('player:join', { pin, nick, avatar: randomAvatar() });
  if (!r.ok) throw new Error(r.error);
  p.pin = pin; p.token = r.token; await until(() => p.state);
  return p;
}
/** The right answer, read from the server's memory. Clients never receive it. */
export const right = (srv: Srv, pin: string): any => { const q = srv.rooms.map.get(pin)!.question!; return q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer; };
export const wrong = (srv: Srv, pin: string): any => { const q = srv.rooms.map.get(pin)!.question!; return q.type === 'choice' ? (q.data.correct! + 1) % 4 : q.type === 'truefalse' ? !q.data.truth : q.data.answer! + 1; };
export async function http(srv: Srv, method: string, path: string, body?: unknown, cookie = '', headers: Record<string, string> = {}) {
  const r = await fetch(srv.base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j: any = null; try { j = JSON.parse(t); } catch { /* html */ }
  return { status: r.status, body: j, headers: r.headers, text: t };
}
export async function login(srv: Srv) { const r = await http(srv, 'POST', '/api/admin/login', { code: CODE }); return r.headers.get('set-cookie')!.split(';')[0]; }
