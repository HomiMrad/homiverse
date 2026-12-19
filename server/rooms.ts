import { randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { DEFAULT_SETTINGS, defaultTeams, MODES } from '../shared/modes.ts';
import { SUMS_CHOICES, SUMS_DEFAULTS } from '../shared/sums.ts';
import { FIGHT_CHOICES, FIGHT_DEFAULTS } from '../shared/fight.ts';
import type { Ack, Difficulty, ModeId, PracticeDifficulty, Question, RoomSettings } from '../shared/types.ts';
import { getQuestions, getQuiz } from './content.ts';
import type { Db } from './db.ts';
import { Room, type RoomDeps, type RoomInit } from './game/room.ts';
import { Limiter } from './limit.ts';
import { DIFFICULTIES, practiceTopic, Stream } from './practice.ts';
import { log } from './log.ts';

const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 300);
const HOST_AWAY_PAUSE = 15_000, EMPTY_CLOSE = 20 * 60_000, OLD_CLOSE = 4 * 3600_000;

function settings(x: any, questions: number, mode: ModeId): RoomSettings {
  const pick = <T,>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d), D = DEFAULT_SETTINGS;
  const b = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  return {
    rounds: Number.isInteger(x?.rounds) ? Math.min(questions, Math.max(1, x.rounds)) : Math.min(questions, D.rounds),
    shuffle: b(x?.shuffle, D.shuffle), speedBonus: b(x?.speedBonus, D.speedBonus), timeFactor: pick(x?.timeFactor, [1, 1.5, 2], D.timeFactor),
    teams: mode === 'sums' || mode === 'fight' || mode === 'zombie' ? false : b(x?.teams, defaultTeams(mode)), autoAdvance: b(x?.autoAdvance, D.autoAdvance), chat: b(x?.chat, D.chat), lateJoin: b(x?.lateJoin, D.lateJoin), locked: false,
    ...(mode === 'sums' ? { sums: sumsSettings(x?.sums) } : {}),
    ...(mode === 'zombie' ? { zombie: { trial: b(x?.zombie?.trial, false) } } : {}),
    ...(mode === 'fight' ? { fight: { boss: FIGHT_CHOICES.boss.includes(x?.fight?.boss) ? x.fight.boss : FIGHT_DEFAULTS.boss } } : {}),
  };
}
function sumsSettings(x: any) {
  const pick = <T,>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d), D = SUMS_DEFAULTS, C = SUMS_CHOICES;
  return {
    minutes: pick(x?.minutes, C.minutes, D.minutes), physicists: pick(x?.physicists, C.physicists, D.physicists), tasks: pick(x?.tasks, C.tasks, D.tasks),
    killCooldown: pick(x?.killCooldown, C.killCooldown, D.killCooldown), meetingSeconds: pick(x?.meetingSeconds, C.meetingSeconds, D.meetingSeconds),
    confirmEjects: typeof x?.confirmEjects === 'boolean' ? x.confirmEjects : D.confirmEjects, ship: pick(x?.ship, C.ship, D.ship),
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
    if (!MODES.some((m) => m.id === x?.mode)) return { ok: false, error: 'bad_request' };
    const modeId = x.mode as ModeId;
    const mode = (await this.db.query(`SELECT enabled FROM modes WHERE id = $1`, [modeId])).rows[0];
    if (!mode?.enabled) return { ok: false, error: 'mode_off' };
    let quiz: RoomInit['quiz'], questions: Question[], source: RoomInit['source'], s: RoomSettings;
    if (x?.practice) {
      // endless practice: a topic, an optional focus and a difficulty; problems are made fresh for this game
      const topic = practiceTopic(x.practice.topic), difficulty = x.practice.difficulty as PracticeDifficulty;
      if (!topic || !DIFFICULTIES.includes(difficulty)) return { ok: false, error: 'no_quiz' };
      const focus = Number.isInteger(x.practice.focus) ? x.practice.focus : null;
      const stream = new Stream(topic, { focus, difficulty, noTrueFalse: modeId === 'sums' || modeId === 'fight' || modeId === 'zombie' });
      s = settings(x.settings, 40, modeId);
      quiz = { id: 0, title: focus !== null && topic.defs[focus] ? topic.defs[focus].name : topic.name, grade: topic.grade, difficulty };
      questions = modeId === 'sums' || modeId === 'fight' || modeId === 'zombie' ? [] : stream.batch(s.rounds);
      source = { next: (l) => stream.next(l), level: (step) => (difficulty === 'rising' ? (['easy', 'medium', 'hard'] as Difficulty[])[Math.min(2, step)] : difficulty) };
    } else {
      if (!Number.isInteger(x?.quizId)) return { ok: false, error: 'bad_request' };
      const z = await getQuiz(this.db, x.quizId);
      if (!z?.published || !z.questionCount) return { ok: false, error: 'no_quiz' };
      const all = (await getQuestions(this.db, z.id)).filter((q) => ['choice', 'truefalse', 'number'].includes(q.type));
      s = settings(x.settings, all.length, modeId);
      quiz = { id: z.id, title: z.title, grade: z.grade };
      questions = modeId === 'sums' || modeId === 'fight' || modeId === 'zombie' ? [] : chooseQuestions(all, s);
      // a quiz has an end: Among Sums and Homi Fight cycle through it in a new order each time
      let bag: Question[] = [];
      source = { next: () => { if (!bag.length) bag = [...all].sort(() => randomInt(3) - 1); return bag.pop()!; }, level: () => 'medium' };
    }
    const pin = this.newPin();
    const deps: RoomDeps = {
      timeScale: this.timeScale,
      toHost: (id, e, d) => this.io.to(id).emit(e, d), toPlayer: (id, e, d) => this.io.to(id).emit(e, d), toMany: (ids, e, d) => this.io.to(ids).emit(e, d),
      kick: (id, reason) => { const k = this.io.sockets.sockets.get(id); if (k) { k.emit('kicked', reason); k.data.room = null; k.data.role = null; } },
      onFinish: (room) => { this.record(room).catch((e) => log('error', 'saving statistics failed', { error: String(e) })); },
    };
    const room = new Room({ pin, mode: modeId, settings: s, quiz, questions, source }, deps);
    this.map.set(pin, room);
    return { ok: true, pin, hostToken: room.hostToken };
  }
  private async record(r: Room) {
    if (r.engine) {
      const a = r.engine.answers;
      if (!a.right && !a.wrong) return;
      await this.db.query(`INSERT INTO games (quiz_id, mode, players, rounds, right_count, wrong_count, seconds) VALUES ((SELECT id FROM quizzes WHERE id=$1),$2,$3,$4,$5,$6,$7)`,
        [r.quiz.id, r.mode, r.players.filter((p) => !p.bot).length, a.right + a.wrong, a.right, a.wrong, Math.round((Date.now() - r.startedAt) / 1000)]);
      return;
    }
    if (!r.history.length) return;
    const c = r.history.reduce((s, h) => s + h.right, 0), w = r.history.reduce((s, h) => s + h.wrong, 0);
    await this.db.query(`INSERT INTO games (quiz_id, mode, players, rounds, right_count, wrong_count, seconds) VALUES ((SELECT id FROM quizzes WHERE id=$1),$2,$3,$4,$5,$6,$7)`,
      [r.quiz.id, r.mode, r.players.filter((p) => !p.bot).length, r.history.length, c, w, Math.round((Date.now() - r.startedAt) / 1000)]);
    for (const h of r.history) if (h.question.id > 0) await this.db.query(`UPDATE questions SET right_count = right_count + $1, wrong_count = wrong_count + $2 WHERE id = $3`, [h.right, h.wrong, h.question.id]);
  }

  private connect(s: Socket) {
    const ip = this.ipOf(s);
    let tokens = 40, at = Date.now();
    // token bucket per connection: 40 messages at once, then 12 per second
    let moves = 30, movesAt = Date.now();
    s.use((packet, next) => {
      if (packet[0] === 's:move' || packet[0] === 'f:move') {
        const now = Date.now(); moves = Math.min(30, moves + ((now - movesAt) / 1000) * 25); movesAt = now;
        if (moves < 1) return; moves--; return next();
      }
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
    host('host:bots', (r, x) => r.setBots(x?.n));
    host('host:close', (r) => { this.close(r, 'closed'); return { ok: true }; });

    const player = (e: string, fn: (r: Room, p: NonNullable<ReturnType<Room['bySocket']>>, x: any) => Ack) => on(e, (x) => { const v = this.player(s); return v ? fn(v.r, v.p, x) : { ok: false, error: 'not_joined' }; });
    player('player:ready', (r, p) => r.setReady(p));
    player('player:avatar', (r, p, x) => r.setAvatar(p, x?.avatar));
    player('player:chat', (r, p, x) => r.chat(p, x?.msg));
    player('player:answer', (r, p, x) => r.answer(p, x?.round, x?.answer));
    const sums = (e: string, fn: (g: NonNullable<Room['sums']>, p: Parameters<Room['remove']>[0] extends string ? any : any, x: any) => Ack<any>) =>
      player(e, (r, p, x) => (r.sums && r.phase === 'mission' ? fn(r.sums, p, x) : { ok: false, error: 'not_now' }));
    // movement needs no answer: phones send it many times a second
    s.on('s:move', (x: any) => { const v = this.player(s); if (v?.r.sums && v.r.phase === 'mission') v.r.sums.move(v.p, x?.x, x?.y, x?.l); });
    sums('s:use', (g, p, x) => g.use(p, x?.target));
    sums('s:answer', (g, p, x) => g.answer(p, x?.key, x?.answer));
    sums('s:close', (g, p) => g.close(p));
    sums('s:kill', (g, p, x) => g.knock(p, x?.id));
    sums('s:report', (g, p) => g.report(p));
    sums('s:button', (g, p) => g.button(p));
    sums('s:vote', (g, p, x) => g.vote(p, x?.id));
    sums('s:say', (g, p, x) => g.say(p, x));
    sums('s:vent', (g, p, x) => g.vent(p, x?.action));
    sums('s:sab', (g, p, x) => g.sabotage(p, x?.kind));
    // Homi Fight: phones move themselves and answer the shield and comeback questions
    s.on('f:move', (x: any) => { const v = this.player(s); if (v?.r.fight && v.r.phase === 'mission') v.r.fight.move(v.p, x?.x, x?.y, x?.vx, x?.vy); });
    player('f:answer', (r, p, x) => (r.fight && r.phase === 'mission' ? r.fight.answer(p, x?.key, x?.answer) : { ok: false, error: 'not_now' }));
    // Zombie Outbreak: walking, answering, aiming, biting, voting, messages and pocket items
    const zb = (e: string, fn: (g: NonNullable<Room['zombie']>, p: any, x: any) => Ack<any>) =>
      player(e, (r, p, x) => (r.zombie && r.phase === 'mission' ? fn(r.zombie, p, x) : { ok: false, error: 'not_now' }));
    zb('z:go', (g, p, x) => g.go(p, x?.to));
    zb('z:answer', (g, p, x) => g.answer(p, x?.key, x?.answer));
    zb('z:target', (g, p, x) => g.target(p, x?.id ?? null));
    zb('z:bite', (g, p, x) => g.bite(p, x?.id));
    zb('z:vote', (g, p, x) => g.vote(p, x?.id));
    zb('z:msg', (g, p, x) => g.send2(p, x?.to, x?.kind, x?.ref));
    zb('z:use', (g, p, x) => g.use(p, x?.id));
    // after (re)connecting, the phone or the big screen asks for everything at once
    s.on('z:sync', (_x: any, ack?: (a: unknown) => void) => { const r = this.room(s); if (typeof ack === 'function') ack(r?.zombie ? { ok: true, ...r.zombie.sync() } : { ok: false, error: 'not_now' }); });
    player('player:leave', (r, p) => { r.quit(p); s.data.room = null; s.data.role = null; return { ok: true }; });
    s.on('disconnect', () => { const r = this.room(s); if (r) r.leaveSocket(s.id); });
  }
  private room(s: Socket) { return s.data.room ? this.map.get(s.data.room) : undefined; }
  private player(s: Socket) { const r = s.data.role === 'player' ? this.room(s) : undefined, p = r?.bySocket(s.id); return r && p ? { r, p } : null; }
}
