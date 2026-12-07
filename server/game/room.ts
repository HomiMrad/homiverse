import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { cleanAvatar } from '../../shared/avatar.ts';
import { CHAT_COUNT, isSpecial, isStorm, isTeamMode, MAX_HEARTS, MAX_PLAYERS, REVEAL_WRONG_MS } from '../../shared/modes.ts';
import type { Ack, Answer, ChatMessage, Difficulty, Flag, GameEvent, HostPlayer, HostSnapshot, ModeId, Phase, PlayerSnapshot, PublicPlayer, Question, RoomSettings, Snapshot } from '../../shared/types.ts';
import { checkNick, nickKey } from '../moderation.ts';
import { MODE_IMPL } from './modes/index.ts';
import type { AnswerInfo, G, GP, Mode, Team } from './types.ts';

const BASE: Record<Difficulty, number> = { easy: 100, medium: 150, hard: 200 };
const RES: Record<Difficulty, number> = { easy: 2, medium: 3, hard: 4 };
const ZERO = { easy: { correct: 0, wrong: 0 }, medium: { correct: 0, wrong: 0 }, hard: { correct: 0, wrong: 0 } };
// the room waits as long as the slowest phone shows its result, so a wrong answer is still readable
export const COUNTDOWN_MS = 4000, REVEAL_MS = REVEAL_WRONG_MS;

export interface RoomDeps {
  toHost(socketId: string, event: string, data: unknown): void;
  toPlayer(socketId: string, event: string, data: unknown): void;
  kick(socketId: string, reason: string): void;
  onFinish(room: Room): void;
  /** Tests run faster than real time. Always 1 in production. */
  timeScale: number;
}
export interface RoomInit { pin: string; mode: ModeId; settings: RoomSettings; quiz: { id: number; title: Question['text']; grade: number }; questions: Question[] }

export class Room implements G {
  readonly pin: string; readonly mode: ModeId; readonly hostToken = randomBytes(24).toString('base64url');
  readonly quiz: RoomInit['quiz']; settings: RoomSettings; readonly questions: Question[];
  players: GP[] = []; teams: [Team, Team] = [{ data: null, size: 0 }, { data: null, size: 0 }];
  phase: Phase = 'lobby'; round = 0; season: string | null = null; paused = false;
  hostSocket: string | null = null; hostAwaySince: number | null = null; lastActive = Date.now(); startedAt = 0;
  history: { question: Question; right: number; wrong: number; none: number; distribution: number[] }[] = [];
  byDifficulty = structuredClone(ZERO);

  private impl: Mode; private events: GameEvent[] = []; private eventId = 0; private chatLog: ChatMessage[] = [];
  private bannedTokens = new Set<string>(); private timer: NodeJS.Timeout | null = null;
  private endsAt = 0; private duration = 0; private left = 0; private phaseAt = 0; private pausedMs = 0; private pausedAt = 0;
  private hostDirty: NodeJS.Timeout | null = null; private allDirty: NodeJS.Timeout | null = null;
  private finished = false; closed = false;

  constructor(init: RoomInit, private deps: RoomDeps) {
    this.pin = init.pin; this.mode = init.mode; this.settings = init.settings; this.quiz = init.quiz; this.questions = init.questions;
    this.impl = MODE_IMPL[init.mode];
  }
  get rounds() { return this.questions.length; }
  get question() { return this.round ? this.questions[this.round - 1] : null; }
  get teamMode() { return isTeamMode(this.mode); }
  rand() { return randomInt(2 ** 32) / 2 ** 32; }
  event(key: string, params: GameEvent['params'] = {}): GameEvent { return { id: ++this.eventId, key, params }; }
  log(key: string, params: GameEvent['params'] = {}) { const e = this.event(key, params); this.events.push(e); if (this.events.length > 30) this.events.shift(); return e; }

  // ───────────── players ─────────────
  join(rawNick: unknown, rawAvatar: unknown, socketId: string, ip: string, oldToken?: unknown): Ack<{ token: string }> {
    this.lastActive = Date.now();
    if (typeof oldToken === 'string' && this.bannedTokens.has(oldToken)) return { ok: false, error: 'banned' };
    if (this.phase === 'results') return { ok: false, error: 'game_over' };
    if (this.phase !== 'lobby' && !this.settings.lateJoin) return { ok: false, error: 'game_started' };
    if (this.settings.locked) return { ok: false, error: 'room_locked' };
    if (this.players.length >= MAX_PLAYERS) return { ok: false, error: 'room_full' };
    const n = checkNick(rawNick);
    if (!n.ok) return n;
    if (this.nickTaken(n.nick)) return { ok: false, error: 'nick_taken' };
    const p: GP = {
      id: randomUUID().slice(0, 8), token: randomBytes(24).toString('base64url'), ip, nick: n.nick, avatar: cleanAvatar(rawAvatar),
      team: this.teamMode ? this.smallerTeam() : null, socketId, connected: true, ready: false, points: 0, correct: 0, wrong: 0, streak: 0, res: 0,
      hearts: MAX_HEARTS, out: false, comeback: 0, answer: null, answered: false, answerMs: 0, last: null, acted: false, puzzle: null, outcome: null, data: {}, flags: new Map(), nickLocked: false, chatAt: [],
    };
    this.players.push(p);
    if (this.phase !== 'lobby') {
      this.impl.join(this, p);
      // someone who arrives in the middle of a question starts with the next one
      if (this.phase === 'question') p.answered = true;
      if (this.phase === 'action') p.acted = true;
    }
    this.broadcast();
    return { ok: true, token: p.token };
  }
  private nickTaken(nick: string, except?: GP) { const k = nickKey(nick); return this.players.some((p) => p !== except && nickKey(p.nick) === k); }
  private smallerTeam(): 0 | 1 { const n = (t: number) => this.players.filter((p) => p.team === t).length; return n(0) <= n(1) ? 0 : 1; }
  byToken(token: unknown) { return typeof token === 'string' ? this.players.find((p) => p.token === token) : undefined; }
  bySocket(id: string) { return this.players.find((p) => p.socketId === id); }

  resume(p: GP, socketId: string) {
    if (p.socketId && p.socketId !== socketId) this.deps.kick(p.socketId, 'other_tab');
    if (!p.connected && this.phase !== 'lobby') { const n = (p.flags.get('reconnect') ?? 0) + 1; p.flags.set('reconnect', n); }
    p.socketId = socketId; p.connected = true; this.lastActive = Date.now();
    this.broadcast(true);
  }
  leaveSocket(socketId: string) {
    if (socketId === this.hostSocket) { this.hostSocket = null; this.hostAwaySince = Date.now(); this.broadcast(); return; }
    const p = this.bySocket(socketId);
    if (!p) return;
    p.socketId = null; p.connected = false;
    this.broadcast(); this.checkAllDone();
  }
  /** Player pressed Leave. In the lobby the seat disappears, in a game the score stays for the results. */
  quit(p: GP) {
    if (this.phase === 'lobby') this.players = this.players.filter((x) => x !== p);
    p.connected = false; p.socketId = null; this.broadcast(); this.checkAllDone();
  }
  attachHost(socketId: string) {
    if (this.hostSocket && this.hostSocket !== socketId) this.deps.kick(this.hostSocket, 'other_tab');
    this.hostSocket = socketId; this.hostAwaySince = null; this.lastActive = Date.now(); this.broadcast(true);
  }

  // ───────────── host controls ─────────────
  remove(id: string, ban: boolean): Ack {
    const p = this.players.find((x) => x.id === id);
    if (!p) return { ok: false, error: 'no_player' };
    this.players = this.players.filter((x) => x !== p);
    if (ban) this.bannedTokens.add(p.token);
    if (p.socketId) this.deps.kick(p.socketId, ban ? 'banned' : 'removed');
    this.broadcast(); this.checkAllDone();
    return { ok: true };
  }
  rename(id: string, nick: unknown): Ack {
    const p = this.players.find((x) => x.id === id), n = checkNick(nick);
    if (!p) return { ok: false, error: 'no_player' };
    if (!n.ok) return n;
    if (this.nickTaken(n.nick, p)) return { ok: false, error: 'nick_taken' };
    p.nick = n.nick; p.nickLocked = true;
    for (const m of this.chatLog) if (m.playerId === p.id) m.nick = p.nick;
    this.broadcast();
    return { ok: true };
  }
  switchTeam(id: string): Ack {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.team === null || this.phase !== 'lobby') return { ok: false, error: 'not_now' };
    p.team = p.team ? 0 : 1; this.broadcast();
    return { ok: true };
  }
  setLocked(on: boolean): Ack { this.settings.locked = on; this.broadcast(); return { ok: true }; }
  setChat(on: boolean): Ack { this.settings.chat = on; this.broadcast(); return { ok: true }; }

  /** The one "go on" button of the host: lobby → tutorial → game → next phase. */
  advance(): Ack {
    if (this.paused) return { ok: false, error: 'paused' };
    this.lastActive = Date.now();
    switch (this.phase) {
      case 'lobby': {
        const on = this.players.filter((p) => p.connected);
        if (!on.length) return { ok: false, error: 'no_players' };
        if (this.teamMode && on.length > 1 && (!on.some((p) => p.team === 0) || !on.some((p) => p.team === 1))) return { ok: false, error: 'empty_team' };
        this.enter('tutorial'); return { ok: true };
      }
      case 'tutorial': this.begin(); return { ok: true };
      case 'countdown': return { ok: false, error: 'not_now' };
      case 'question': this.endQuestion(); return { ok: true };
      case 'reveal': this.startAction(); return { ok: true };
      case 'action': this.endAction(); return { ok: true };
      default: return { ok: false, error: 'not_now' };
    }
  }
  pause(): Ack {
    if (this.paused || ['lobby', 'tutorial', 'results'].includes(this.phase)) return { ok: false, error: 'not_now' };
    this.paused = true; this.pausedAt = Date.now(); this.left = Math.max(0, this.endsAt - Date.now());
    if (this.timer) clearTimeout(this.timer);
    this.timer = null; this.broadcast(true);
    return { ok: true };
  }
  resumeGame(): Ack {
    if (!this.paused) return { ok: false, error: 'not_now' };
    this.paused = false; this.pausedMs += Date.now() - this.pausedAt;
    if (this.duration) this.arm(this.left);
    this.broadcast(true); this.checkAllDone();
    return { ok: true };
  }
  end(): Ack {
    if (this.phase === 'results') return { ok: false, error: 'not_now' };
    this.paused = false;
    // ending in the middle of a question: the open question does not count for anybody
    if (this.phase === 'question') this.round--;
    this.finish();
    return { ok: true };
  }

  // ───────────── phases ─────────────
  private enter(phase: Phase, ms = 0) {
    this.phase = phase; this.duration = ms * this.deps.timeScale; this.phaseAt = Date.now(); this.pausedMs = 0;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (ms) this.arm(this.duration);
    this.broadcast(true);
  }
  private arm(ms: number) {
    this.endsAt = Date.now() + ms;
    this.timer = setTimeout(() => this.onTimer(), ms);
  }
  private onTimer() {
    this.timer = null;
    if (this.phase === 'countdown') this.startQuestion();
    else if (this.phase === 'question') this.endQuestion();
    else if (this.phase === 'reveal') this.startAction();
    else if (this.phase === 'action') this.endAction();
  }
  private begin() {
    this.teams.forEach((t, i) => (t.size = this.players.filter((p) => p.team === i).length));
    this.impl.start(this);
    for (const p of this.players) this.impl.join(this, p);
    this.startedAt = Date.now();
    this.enter('countdown', COUNTDOWN_MS);
  }
  private startQuestion() {
    this.round++;
    for (const p of this.players) Object.assign(p, { answer: null, answered: false, answerMs: 0, last: null, outcome: null, puzzle: null, acted: false });
    this.enter('question', this.question!.timeLimit * 1000 * this.settings.timeFactor);
  }
  private isRight(a: Answer | null): boolean {
    const q = this.question!;
    if (a === null) return false;
    if (q.type === 'choice') return a === q.data.correct;
    if (q.type === 'truefalse') return a === q.data.truth;
    return typeof a === 'number' && Math.abs(a - q.data.answer!) < 1e-6;
  }

  answer(p: GP, round: unknown, a: unknown): Ack {
    if (this.phase !== 'question' || this.paused || round !== this.round) return { ok: false, error: 'too_late' };
    if (p.answered) { p.flags.set('duplicate', (p.flags.get('duplicate') ?? 0) + 1); this.hostSoon(); return { ok: false, error: 'already_answered' }; }
    const q = this.question!;
    const valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < q.data.options!.length
      : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a) && Math.abs(a) < 1e12;
    if (!valid) return { ok: false, error: 'bad_request' };
    p.answer = a as Answer; p.answered = true; p.answerMs = Date.now() - this.phaseAt - this.pausedMs;
    // only a hint for the teacher, never an automatic punishment
    if (p.answerMs < 900 * this.deps.timeScale && this.isRight(p.answer)) p.flags.set('fast', (p.flags.get('fast') ?? 0) + 1);
    this.sendPlayer(p); this.hostSoon(); this.checkAllDone();
    return { ok: true };
  }
  private endQuestion() {
    const q = this.question!, special = isSpecial(this.round), storm = isStorm(this.mode, this.round);
    const results: { p: GP; a: AnswerInfo }[] = [];
    const h = { question: q, right: 0, wrong: 0, none: 0, distribution: (q.type === 'choice' ? q.data.options! : q.type === 'truefalse' ? [0, 1] : []).map(() => 0) };
    for (const p of this.players) {
      const answered = p.answer !== null, correct = this.isRight(p.answer);
      if (answered) {
        correct ? (p.correct++, h.right++, this.byDifficulty[q.difficulty].correct++) : (p.wrong++, h.wrong++, this.byDifficulty[q.difficulty].wrong++);
        const slot = q.type === 'choice' ? (p.answer as number) : q.type === 'truefalse' ? (p.answer ? 0 : 1) : -1;
        if (slot >= 0) h.distribution[slot]++;
      } else if (p.connected && !p.answered) h.none++;
      const info: AnswerInfo = { correct, difficulty: q.difficulty, special, storm };
      let points = 0, res = 0;
      if (correct) {
        const speed = this.settings.speedBonus ? 0.5 * Math.max(0, 1 - p.answerMs / this.duration) : 0;
        points = Math.round(BASE[q.difficulty] * (1 + speed) * (p.out ? 0.5 : 1));
        res = RES[q.difficulty] * (special ? 2 : 1);
        p.streak++;
      } else p.streak = 0;
      res += this.impl.bonus?.(this, p, info) ?? 0;
      p.points += points; p.res += res; p.last = { correct, answered, points, resource: res };
      // a late joiner has not seen this question, so it cannot hurt them
      if (!this.teamMode && !(p.answered && !answered)) this.circle(p, info);
      results.push({ p, a: info });
    }
    this.history.push(h);
    this.impl.afterQuestion?.(this, results);
    this.enter('reveal', this.settings.autoAdvance ? REVEAL_MS : 0);
  }
  /** Battle-royale circle: storms cost hearts. Out means half points until two right answers in a row, never sitting out. */
  private circle(p: GP, a: AnswerInfo) {
    if (p.out) {
      p.comeback = a.correct ? p.comeback + 1 : 0;
      if (p.comeback >= 2) { p.out = false; p.hearts = 1; p.comeback = 0; p.outcome = this.event('comeback'); this.log('comebackAll', { nick: p.nick }); }
      return;
    }
    if (!a.storm || a.correct || !p.connected) return;
    if (this.impl.guard?.(this, p)) { p.outcome = this.event('guarded'); return; }
    p.hearts--; p.outcome = this.event('stormHit');
    if (p.hearts <= 0) { p.hearts = 0; p.out = true; p.comeback = 0; p.outcome = this.event('outNow'); this.log('outAll', { nick: p.nick }); }
  }
  private startAction() {
    for (const p of this.players) { p.acted = false; p.puzzle = null; }
    this.impl.startAction?.(this);
    this.enter('action', this.settings.actionSeconds * 1000);
    this.checkAllDone();
  }
  act(p: GP, round: unknown, option: unknown, target: unknown): Ack {
    if (this.phase !== 'action' || this.paused || round !== this.round) return { ok: false, error: 'too_late' };
    if (p.acted) return { ok: false, error: 'already_acted' };
    if (p.puzzle) {
      if (option !== 'solve' || !Number.isInteger(target) || (target as number) < 0 || (target as number) >= p.puzzle.options.length) return { ok: false, error: 'bad_request' };
      const z = p.puzzle; p.puzzle = null; p.outcome = z.then(target === z.right); p.acted = true;
    } else {
      const o = this.impl.options(this, p).find((x) => x.id === option);
      if (!o || !o.enabled) return { ok: false, error: 'option_gone' };
      if (o.targets && !o.targets.some((t) => t.id === target)) return { ok: false, error: 'bad_request' };
      if (o.id === 'save') { p.acted = true; p.outcome = this.event('saved'); }
      else {
        const r = this.impl.act(this, p, o.id, target as string | undefined);
        if (!r.ok) return r;
        p.outcome = r.event; p.acted = !r.pending;
      }
    }
    // a team build changes what team-mates can choose
    this.teamMode ? this.broadcast() : (this.sendPlayer(p), this.hostSoon());
    this.checkAllDone();
    return { ok: true };
  }
  private endAction() {
    this.impl.endAction?.(this);
    if (this.round >= this.rounds) this.finish(); else this.startQuestion();
  }
  private finish() {
    this.enter('results');
    if (this.startedAt && !this.finished) { this.finished = true; this.deps.onFinish(this); }
  }
  /** Nobody waits for the clock when everyone is done. */
  private checkAllDone() {
    if (this.paused || this.closed) return;
    const on = this.players.filter((p) => p.connected);
    if (!on.length) return;
    if (this.phase === 'question' && on.every((p) => p.answered)) this.endQuestion();
    else if (this.phase === 'action' && on.every((p) => p.acted)) this.endAction();
  }

  // ───────────── lobby extras ─────────────
  setReady(p: GP): Ack { if (this.phase !== 'tutorial') return { ok: false, error: 'not_now' }; p.ready = true; this.sendPlayer(p); this.hostSoon(); return { ok: true }; }
  setAvatar(p: GP, a: unknown): Ack { if (this.phase !== 'lobby') return { ok: false, error: 'not_now' }; p.avatar = cleanAvatar(a); this.broadcast(); return { ok: true }; }
  chat(p: GP, msg: unknown): Ack {
    if (!this.settings.chat) return { ok: false, error: 'chat_off' };
    if (!['lobby', 'tutorial', 'results'].includes(this.phase)) return { ok: false, error: 'not_now' };
    if (!Number.isInteger(msg) || (msg as number) < 0 || (msg as number) >= CHAT_COUNT) return { ok: false, error: 'bad_request' };
    const now = Date.now(); p.chatAt = p.chatAt.filter((t) => now - t < 10000);
    if (p.chatAt.length >= 4 || (p.chatAt.length && now - p.chatAt.at(-1)! < 1000)) { p.flags.set('spam', (p.flags.get('spam') ?? 0) + 1); return { ok: false, error: 'slow_down' }; }
    p.chatAt.push(now);
    const m: ChatMessage = { id: ++this.eventId, playerId: p.id, nick: p.nick, msg: msg as number };
    this.chatLog.push(m); if (this.chatLog.length > 40) this.chatLog.shift();
    if (this.hostSocket) this.deps.toHost(this.hostSocket, 'chat', m);
    for (const x of this.players) if (x.socketId) this.deps.toPlayer(x.socketId, 'chat', m);
    return { ok: true };
  }

  // ───────────── snapshots ─────────────
  score(p: GP) { return Math.round(p.points + (this.startedAt && p.data ? this.impl.objective(this, p) : 0) + (this.phase === 'results' && !this.teamMode && this.startedAt ? p.hearts * 100 : 0)); }
  teamScore(t: 0 | 1) {
    const m = this.players.filter((p) => p.team === t);
    if (!this.startedAt || !m.length) return 0;
    // averages keep teams of different size fair
    return Math.round(m.reduce((s, p) => s + p.points, 0) / m.length + this.impl.teamObjective!(this, t));
  }
  ranking() { return this.players.map((p) => ({ p, score: this.score(p) })).sort((a, b) => b.score - a.score || b.p.correct - a.p.correct); }

  private base(rank: ReturnType<Room['ranking']>): Snapshot {
    const q = this.question, showQ = ['question', 'reveal'].includes(this.phase) && q;
    const h = this.phase === 'reveal' ? this.history.at(-1)! : null;
    const acc = (c: number, w: number) => (c + w ? Math.round((100 * c) / (c + w)) : null);
    return {
      pin: this.pin, phase: this.phase, paused: this.paused, hostAway: !this.hostSocket,
      remainingMs: this.duration ? (this.paused ? this.left : Math.max(0, this.endsAt - Date.now())) : null, durationMs: this.duration || null,
      round: this.round, rounds: this.rounds, mode: this.mode, quiz: { title: this.quiz.title, grade: this.quiz.grade }, settings: this.settings,
      playerCount: this.players.length, players: rank.map(({ p, score }, i) => this.pub(p, score, i + 1)),
      question: showQ ? { type: q.type, text: q.text, options: q.data.options, difficulty: q.difficulty, special: isSpecial(this.round), storm: isStorm(this.mode, this.round) } : null,
      reveal: h && q ? { correct: (q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer)!, explanation: q.explanation, right: h.right, wrong: h.wrong, none: h.none, distribution: h.distribution } : null,
      answeredCount: this.players.filter((p) => p.connected && p.answered).length, actedCount: this.players.filter((p) => p.connected && p.acted).length,
      teams: this.teamMode ? ([0, 1] as const).map((t) => {
        const m = this.players.filter((p) => p.team === t);
        return { score: this.teamScore(t), size: m.length, avgAccuracy: acc(m.reduce((s, p) => s + p.correct, 0), m.reduce((s, p) => s + p.wrong, 0)), data: this.teams[t].data };
      }) : null,
      standing: !this.teamMode && this.startedAt ? this.players.filter((p) => !p.out).length : null,
      season: this.season, events: this.events.slice(-6),
    };
  }
  private pub(p: GP, score: number, rank: number): PublicPlayer {
    return { id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, connected: p.connected, score, rank, ready: p.ready, answered: p.answered, hearts: this.teamMode ? null : p.hearts, out: p.out };
  }
  playerSnapshot(p: GP, rank = this.ranking(), base = this.base(rank)): PlayerSnapshot {
    const i = rank.findIndex((r) => r.p === p);
    // phones get the whole list only where they show it
    const players = ['lobby', 'tutorial', 'results'].includes(this.phase) ? base.players : base.players.slice(0, 5);
    const z = p.puzzle;
    return {
      ...base, players,
      me: {
        id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, score: rank[i]?.score ?? 0, rank: i + 1, ready: p.ready, correct: p.correct, wrong: p.wrong, streak: p.streak, resource: p.res,
        hearts: this.teamMode ? null : p.hearts, out: p.out, answer: p.answer, answered: p.answered, last: this.phase === 'question' ? null : p.last, acted: p.acted,
        options: this.phase === 'action' && !p.acted && !z ? this.impl.options(this, p) : [], puzzle: z ? { kind: z.kind, sequence: z.sequence, options: z.options } : null,
        data: this.startedAt ? this.impl.view(this, p) : null, outcome: p.outcome,
      },
    };
  }
  hostSnapshot(rank = this.ranking(), base = this.base(rank)): HostSnapshot {
    const acc = (c: number, w: number) => (c + w ? Math.round((100 * c) / (c + w)) : null);
    const players: HostPlayer[] = rank.map(({ p }, i) => ({
      ...base.players[i], correct: p.correct, wrong: p.wrong, accuracy: acc(p.correct, p.wrong), acted: p.acted,
      // single lucky clicks and one dropped Wi-Fi are normal; only repeated patterns are shown
      flags: [...p.flags].filter(([k, n]) => n >= (k === 'fast' ? 3 : k === 'reconnect' ? 4 : 5)).map(([key, count]) => ({ key, count })),
    }));
    const c = players.reduce((s, p) => s + p.correct, 0), w = players.reduce((s, p) => s + p.wrong, 0);
    return {
      ...base, players,
      analytics: { correct: c, wrong: w, accuracy: acc(c, w), byDifficulty: this.byDifficulty, questions: this.history.map((h, i) => ({ round: i + 1, text: h.question.text, difficulty: h.question.difficulty, right: h.right, wrong: h.wrong, none: h.none })) },
      showcase: this.teamMode || !this.startedAt ? [] : rank.slice(0, 3).map(({ p }) => ({ id: p.id, nick: p.nick, avatar: p.avatar, data: this.impl.view(this, p) })),
      chatLog: this.chatLog,
    };
  }
  private sendPlayer(p: GP) { if (p.socketId) this.deps.toPlayer(p.socketId, 'state', this.playerSnapshot(p)); }
  private hostSoon() {
    this.hostDirty ??= setTimeout(() => { this.hostDirty = null; if (this.hostSocket && !this.closed) this.deps.toHost(this.hostSocket, 'state', this.hostSnapshot()); }, 80);
  }
  /** Bursts (30 students joining at once) are merged into one update. */
  broadcast(now = false) {
    if (now) { if (this.allDirty) clearTimeout(this.allDirty); this.allDirty = null; this.sendAll(); return; }
    this.allDirty ??= setTimeout(() => { this.allDirty = null; this.sendAll(); }, 80);
  }
  private sendAll() {
    if (this.closed) return;
    const rank = this.ranking(), base = this.base(rank);
    if (this.hostSocket) this.deps.toHost(this.hostSocket, 'state', this.hostSnapshot(rank, base));
    for (const p of this.players) if (p.socketId) this.deps.toPlayer(p.socketId, 'state', this.playerSnapshot(p, rank, base));
  }
  close(reason: string) {
    if (this.closed) return;
    this.closed = true;
    for (const t of [this.timer, this.hostDirty, this.allDirty]) if (t) clearTimeout(t);
    for (const s of [this.hostSocket, ...this.players.map((p) => p.socketId)]) if (s) this.deps.kick(s, reason);
  }
}
