import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { DEFAULT_SETTINGS, MODES } from '../shared/modes.ts';
import type { Ack, ModeId, Question, RoomSettings } from '../shared/types.ts';
import { getQuestions, getQuiz } from './content.ts';
import type { Db } from './db.ts';
import { Room, type RoomDeps } from './game/room.ts';
import { Limiter } from './limit.ts';
import { log } from './log.ts';

const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 300);
const HOST_AWAY_PAUSE = 15_000, EMPTY_CLOSE = 20 * 60_000, OLD_CLOSE = 4 * 3600_000;

function settings(x: any, questions: number): RoomSettings {
  const pick = <T,>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d), D = DEFAULT_SETTINGS;
  const b = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    rounds: Number.isInteger(x?.rounds) ? Math.min(questions, Math.max(1, x.rounds)) : Math.min(questions, D.rounds),
    shuffle: b(x?.shuffle, D.shuffle), speedBonus: b(x?.speedBonus, D.speedBonus), timeFactor: pick(x?.timeFactor, [1, 1.5, 2], D.timeFactor),
    actionSeconds: pick(x?.actionSeconds, [15, 20, 30, 45], D.actionSeconds), autoAdvance: b(x?.autoAdvance, D.autoAdvance), chat: b(x?.chat, D.chat), lateJoin: b(x?.lateJoin, D.lateJoin), locked: false,
  };
}
const DIFF = { easy: 0, medium: 1, hard: 2 };
function chooseQuestions(all: Question[], s: RoomSettings) {
  const r = [...all];
  if (s.shuffle) for (let i = r.length - 1; i > 0; i--) { const j = randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  // random selection, but still from easier to harder
  const cut = r.slice(0, s.rounds);
  return s.shuffle ? cut.sort((a, b) => DIFF[a.difficulty] - DIFF[b.difficulty]) : cut;
}

export class Rooms {
  readonly map = new Map<string, Room>();
  private creates = new Limiter(60, 10 * 60_000);
  // a whole school can share one address, so these are generous; guessing PINs still runs into them
  private misses = new Limiter(80, 60_000);
  private joins = new Limiter(1500, 60_000);

  constructor(private io: Server, private db: Db, private timeScale = 1, private ipOf: (s: Socket) => string = (s) => s.handshake.address) {
    io.on('connection', (s) => this.connect(s));
    setInterval(() => this.sweep(), 5000).unref();
  }
  private newPin() { for (;;) { const p = String(randomInt(100000, 1000000)); if (!this.map.has(p)) return p; } }
  private sweep() {
    const now = Date.now();
    for (const r of this.map.values()) {
      const away = r.hostAwaySince ? now - r.hostAwaySince : 0;
      if (away > HOST_AWAY_PAUSE && !r.paused) r.pause();
      if (away > EMPTY_CLOSE || now - r.lastActive > OLD_CLOSE) this.close(r, 'closed');
    }
  }
  close(r: Room, reason: string) { r.close(reason); this.map.delete(r.pin); }

  private async create(x: any): Promise<Ack<{ pin: string; hostToken: string }>> {
    if (this.map.size >= MAX_ROOMS) return { ok: false, error: 'server_full' };
    if (!MODES.some((m) => m.id === x?.mode) || !Number.isInteger(x?.quizId)) return { ok: false, error: 'bad_request' };
    const mode = (await this.db.query(`SELECT enabled FROM modes WHERE id = $1`, [x.mode])).rows[0];
    if (!mode?.enabled) return { ok: false, error: 'mode_off' };
    const quiz = await getQuiz(this.db, x.quizId);
    if (!quiz?.published || !quiz.questionCount) return { ok: false, error: 'no_quiz' };
    const all = (await getQuestions(this.db, quiz.id)).filter((q) => ['choice', 'truefalse', 'number'].includes(q.type));
    const s = settings(x.settings, all.length), pin = this.newPin();
    const deps: RoomDeps = {
      timeScale: this.timeScale,
      toHost: (id, e, d) => this.io.to(id).emit(e, d), toPlayer: (id, e, d) => this.io.to(id).emit(e, d),
      kick: (id, reason) => { const k = this.io.sockets.sockets.get(id); if (k) { k.emit('kicked', reason); k.data.room = null; k.data.role = null; } },
      onFinish: (room) => { this.record(room).catch((e) => log('error', 'saving statistics failed', { error: String(e) })); },
    };
    const room = new Room({ pin, mode: x.mode as ModeId, settings: s, quiz: { id: quiz.id, title: quiz.title, grade: quiz.grade }, questions: chooseQuestions(all, s) }, deps);
    this.map.set(pin, room);
    return { ok: true, pin, hostToken: room.hostToken };
  }
  private async record(r: Room) {
    if (!r.history.length) return;
    const c = r.history.reduce((s, h) => s + h.right, 0), w = r.history.reduce((s, h) => s + h.wrong, 0);
    await this.db.query(`INSERT INTO games (quiz_id, mode, players, rounds, right_count, wrong_count, seconds) VALUES ((SELECT id FROM quizzes WHERE id=$1),$2,$3,$4,$5,$6,$7)`,
      [r.quiz.id, r.mode, r.players.length, r.history.length, c, w, Math.round((Date.now() - r.startedAt) / 1000)]);
    for (const h of r.history) await this.db.query(`UPDATE questions SET right_count = right_count + $1, wrong_count = wrong_count + $2 WHERE id = $3`, [h.right, h.wrong, h.question.id]);
  }

  private connect(s: Socket) {
    const ip = this.ipOf(s);
    let tokens = 40, at = Date.now();
    // token bucket per connection: 40 messages at once, then 12 per second
    s.use((_p, next) => {
      const now = Date.now(); tokens = Math.min(40, tokens + ((now - at) / 1000) * 12); at = now;
      if (tokens < 1) { const p = this.player(s); if (p) p.p.flags.set('spam', (p.p.flags.get('spam') ?? 0) + 1); return; }
      tokens--; next();
    });
    const on = (event: string, fn: (x: any) => Ack<any> | Promise<Ack<any>>) => s.on(event, async (x: unknown, ack: unknown) => {
      const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : typeof x === 'function' ? (x as (r: unknown) => void) : () => {};
      try { reply(await fn(typeof x === 'function' ? undefined : x)); } catch (e) { log('error', 'socket handler failed', { event, error: String((e as Error)?.stack ?? e) }); reply({ ok: false, error: 'server' }); }
    });
    const leave = () => { const r = this.room(s); if (r) r.leaveSocket(s.id); s.data.room = null; s.data.role = null; };

    on('host:create', async (x) => {
      if (!this.creates.allow(ip)) return { ok: false, error: 'slow_down' };
      const r = await this.create(x);
      if (r.ok) { leave(); s.data.room = r.pin; s.data.role = 'host'; this.map.get(r.pin)!.attachHost(s.id); }
      return r;
    });
    on('host:resume', (x) => {
      const r = this.map.get(String(x?.pin));
      if (!r || typeof x?.hostToken !== 'string' || x.hostToken !== r.hostToken) return { ok: false, error: 'no_room' };
      s.data.room = r.pin; s.data.role = 'host'; r.attachHost(s.id);
      return { ok: true };
    });
    on('player:check', (x) => {
      if (this.misses.blocked(ip)) return { ok: false, error: 'slow_down' };
      const r = this.map.get(String(x?.pin));
      if (!r) { this.misses.allow(ip); return { ok: false, error: 'no_room' }; }
      return { ok: true, mode: r.mode };
    });
    on('player:join', (x) => {
      if (this.misses.blocked(ip) || !this.joins.allow(ip)) return { ok: false, error: 'slow_down' };
      const r = this.map.get(String(x?.pin));
      if (!r) { this.misses.allow(ip); return { ok: false, error: 'no_room' }; }
      if (this.room(s)) return { ok: false, error: 'already_joined' };
      const j = r.join(x?.nick, x?.avatar, s.id, ip, x?.oldToken);
      if (j.ok) { s.data.room = r.pin; s.data.role = 'player'; }
      return j;
    });
    on('player:resume', (x) => {
      const r = this.map.get(String(x?.pin)), p = r?.byToken(x?.token);
      if (!r || !p) return { ok: false, error: 'no_room' };
      s.data.room = r.pin; s.data.role = 'player'; r.resume(p, s.id);
      return { ok: true };
    });

    const host = (e: string, fn: (r: Room, x: any) => Ack) => on(e, (x) => { const r = s.data.role === 'host' ? this.room(s) : null; return r && r.hostSocket === s.id ? fn(r, x) : { ok: false, error: 'not_host' }; });
    host('host:next', (r) => r.advance());
    host('host:pause', (r) => r.pause());
    host('host:continue', (r) => r.resumeGame());
    host('host:end', (r) => r.end());
    host('host:remove', (r, x) => r.remove(String(x?.id), x?.ban === true));
    host('host:rename', (r, x) => r.rename(String(x?.id), x?.nick));
    host('host:team', (r, x) => r.switchTeam(String(x?.id)));
    host('host:chat', (r, x) => r.setChat(x?.on === true));
    host('host:lock', (r, x) => r.setLocked(x?.on === true));
    host('host:close', (r) => { this.close(r, 'closed'); return { ok: true }; });

    const player = (e: string, fn: (r: Room, p: NonNullable<ReturnType<Room['bySocket']>>, x: any) => Ack) => on(e, (x) => { const v = this.player(s); return v ? fn(v.r, v.p, x) : { ok: false, error: 'not_joined' }; });
    player('player:ready', (r, p) => r.setReady(p));
    player('player:avatar', (r, p, x) => r.setAvatar(p, x?.avatar));
    player('player:chat', (r, p, x) => r.chat(p, x?.msg));
    player('player:answer', (r, p, x) => r.answer(p, x?.round, x?.answer));
    player('player:act', (r, p, x) => r.act(p, x?.round, x?.option, x?.target));
    player('player:leave', (r, p) => { r.quit(p); s.data.room = null; s.data.role = null; return { ok: true }; });
    s.on('disconnect', () => { const r = this.room(s); if (r) r.leaveSocket(s.id); });
  }
  private room(s: Socket) { return s.data.room ? this.map.get(s.data.room) : undefined; }
  private player(s: Socket) { const r = s.data.role === 'player' ? this.room(s) : undefined, p = r?.bySocket(s.id); return r && p ? { r, p } : null; }
}
