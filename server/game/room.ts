import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { cleanAvatar, randomAvatar } from '../../shared/avatar.ts';
import { LANG_IDS } from '../../shared/langs.ts';
import { CHAT_COUNT, isSpecial, MAX_PLAYERS, REVEAL_WRONG_MS } from '../../shared/modes.ts';
import { MIN_PLAYERS, SUMS_DEFAULTS } from '../../shared/sums.ts';
import type { Ack, Answer, ChatMessage, Difficulty, PracticeDifficulty, GameEvent, HostPlayer, HostSnapshot, ModeId, Phase, PlayerSnapshot, PublicPlayer, Question, RoomSettings, Snapshot } from '../../shared/types.ts';
import { checkNick, nickKey } from '../moderation.ts';
import { MODE_IMPL } from './modes/index.ts';
import { Sums } from './sums.ts';
import { Fight } from './fight.ts';
import { FightBots } from './fightBots.ts';
import { FIGHT_DEFAULTS } from '../../shared/fight.ts';
import { Zombie } from './zombie.ts';
import { Z_MIN_PLAYERS } from '../../shared/zombie.ts';
import type { G, GP, Mode, Res, Team } from './types.ts';

const ZERO = { easy: { correct: 0, wrong: 0 }, medium: { correct: 0, wrong: 0 }, hard: { correct: 0, wrong: 0 } };
// the room waits as long as the slowest phone shows its result, so a wrong answer is still readable
export const COUNTDOWN_MS = 4000, REVEAL_MS = REVEAL_WRONG_MS, LAVA_REVEAL_MS = 7000;

export interface RoomDeps {
  toHost(socketId: string, event: string, data: unknown): void;
  toPlayer(socketId: string, event: string, data: unknown): void;
  /** one message to many sockets, encoded once */
  toMany(socketIds: string[], event: string, data: unknown): void;
  kick(socketId: string, reason: string): void;
  onFinish(room: Room): void;
  /** Tests run faster than real time. Always 1 in production. */
  timeScale: number;
}
export interface RoomInit {
  pin: string; mode: ModeId; settings: RoomSettings; quiz: { id: number; title: Question['text']; grade: number; difficulty?: PracticeDifficulty }; questions: Question[];
  /** an endless supply of problems: Among Sums asks for them one by one */
  source?: { next(level: Difficulty): Question; level(step: number): Difficulty };
}
/** Among Sums: the reveal of who is who, before the ship starts moving */
export const ROLE_MS = 5000;

export class Room implements G {
  readonly pin: string; readonly mode: ModeId; readonly hostToken = randomBytes(24).toString('base64url');
  readonly quiz: RoomInit['quiz']; settings: RoomSettings; readonly questions: Question[];
  players: GP[] = []; teams: [Team, Team] = [{ data: null, size: 0 }, { data: null, size: 0 }]; store: any = {};
  phase: Phase = 'lobby'; round = 0; paused = false;
  hostSocket: string | null = null; hostAwaySince: number | null = null; lastActive = Date.now(); startedAt = 0;
  history: { question: Question; right: number; wrong: number; none: number; distribution: number[] }[] = [];
  byDifficulty = structuredClone(ZERO);

  private impl: Mode; private events: GameEvent[] = []; private eventId = 0; private chatLog: ChatMessage[] = [];
  private bannedTokens = new Set<string>(); private timer: NodeJS.Timeout | null = null;
  private endsAt = 0; private duration = 0; private left = 0; private phaseAt = 0; private pausedMs = 0; private pausedAt = 0;
  private hostDirty: NodeJS.Timeout | null = null; private allDirty: NodeJS.Timeout | null = null;
  private finished = false; closed = false;
  sums: Sums | null = null; fight: Fight | null = null; zombie: Zombie | null = null; fightBots: FightBots | null = null; private source: RoomInit['source'];
  /** the special modes with an engine of their own */
  get engine() { return this.sums ?? this.fight ?? this.zombie; }

  constructor(init: RoomInit, private deps: RoomDeps) {
    this.pin = init.pin; this.mode = init.mode; this.settings = init.settings; this.quiz = init.quiz; this.questions = init.questions; this.source = init.source;
    this.impl = MODE_IMPL[init.mode];
    // Floor is Lava gets harder as the lava rises: easy questions first, then medium, then hard
    if (init.mode === 'lava') { const o = { easy: 0, medium: 1, hard: 2 }; this.questions = [...this.questions].sort((a, b) => o[a.difficulty as keyof typeof o] - o[b.difficulty as keyof typeof o]); }
  }
  get rounds() { return this.questions.length; }
  /**
   * The translation side of this quiz, so the waiting room can settle a player's language before
   * the first question. `to` holds only languages every option of every translation question has a
   * word for; offering any other would fall back to English and ask for "blue" in English.
   */
  get translate() {
    const qs = this.questions.filter((q) => q.data.translate), from = qs[0]?.data.translate;
    if (!from) return undefined;
    const sets = qs.flatMap((q) => (q.data.options ?? []).map((o) => Object.keys(o)));
    return { from, to: LANG_IDS.filter((id) => id !== from && sets.every((keys) => keys.includes(id))) };
  }
  get question() { return this.round ? this.questions[this.round - 1] : null; }
  get teamPlay() { return this.settings.teams; }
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
      team: this.teamPlay ? this.smallerTeam() : null, socketId, connected: true, ready: false, correct: 0, wrong: 0, streak: 0, fastMs: 0,
      answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: {}, flags: new Map(), nickLocked: false, chatAt: [],
    };
    this.players.push(p);
    if (this.startedAt) {
      if (p.team !== null) this.teams[p.team].size++;
      this.impl.join(this, p);
      // someone who arrives in the middle of a question starts with the next one
      if (this.phase === 'question') p.answered = true;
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
    this.sums?.remove(p); this.fight?.remove(p); this.zombie?.remove(p);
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

  // ───────────── bots that fill the room ─────────────
  /** How many bots play with the class: set in the waiting room, 0 takes them all out again. */
  setBots(n: unknown): Ack {
    if (this.phase !== 'lobby') return { ok: false, error: 'not_now' };
    if (!Number.isInteger(n) || (n as number) < 0) return { ok: false, error: 'bad_request' };
    const people = this.players.filter((p) => !p.bot);
    const want = Math.min(n as number, MAX_PLAYERS - people.length);
    // Zombie Outbreak fills itself to 100 with its own bots: here the number only lets the game start with fewer than 20
    if (this.mode === 'zombie') { this.settings.zombie = { trial: want > 0 }; this.zBots = want; this.broadcast(); return { ok: true }; }
    const bots = this.players.filter((p) => p.bot), keep = bots.slice(0, want);
    this.players = [...people, ...keep];
    for (let i = keep.length; i < want; i++) {
      let k = i + 1; while (this.players.some((p) => p.nick === `Bot ${k}`)) k++;
      this.players.push({
        id: randomUUID().slice(0, 8), token: randomBytes(24).toString('base64url'), ip: '', nick: `Bot ${k}`, avatar: cleanAvatar(randomAvatar()),
        team: this.teamPlay ? this.smallerTeam() : null, socketId: null, connected: true, ready: true, correct: 0, wrong: 0, streak: 0, fastMs: 0,
        answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: {}, flags: new Map(), nickLocked: true, chatAt: [], bot: true,
      });
    }
    this.broadcast();
    return { ok: true };
  }
  /** Zombie Outbreak: bots asked for by the host (its engine adds them itself) */
  zBots = 0;
  private botTimers: NodeJS.Timeout[] = [];
  /** A bot thinks for a while and is right most of the time, less often on harder questions. */
  private botsAnswer(within = this.duration) {
    const q = this.question!, round = this.round, chance = { easy: 0.82, medium: 0.68, hard: 0.52 }[q.difficulty] ?? 0.68;
    for (const p of this.players.filter((x) => x.bot && !x.answered)) {
      const right = this.rand() < chance, wait = within * (0.2 + this.rand() * 0.6);
      const a: Answer = q.type === 'choice' ? (right ? q.data.correct! : (q.data.correct! + 1 + Math.floor(this.rand() * (q.data.options!.length - 1))) % q.data.options!.length)
        : q.type === 'truefalse' ? (right ? q.data.truth! : !q.data.truth) : right ? q.data.answer! : q.data.answer! + (this.rand() < 0.5 ? -1 : 1) * (1 + Math.floor(this.rand() * 5));
      this.botTimers.push(setTimeout(() => { if (this.round === round && this.phase === 'question' && !this.paused && !this.closed) this.answer(p, round, a); }, wait));
    }
  }
  private clearBots() { for (const t of this.botTimers) clearTimeout(t); this.botTimers = []; }
  setChat(on: boolean): Ack { this.settings.chat = on; this.broadcast(); return { ok: true }; }

  /** The one "go on" button of the host: lobby → tutorial → game → next question. */
  advance(): Ack {
    if (this.paused) return { ok: false, error: 'paused' };
    this.lastActive = Date.now();
    switch (this.phase) {
      case 'lobby': {
        const on = this.players.filter((p) => p.connected);
        if (!on.length) return { ok: false, error: 'no_players' };
        if ((this.mode === 'sums' || this.mode === 'fight') && on.length < MIN_PLAYERS) return { ok: false, error: 'need_three' };
        if (this.mode === 'zombie' && on.length + this.zBots < Z_MIN_PLAYERS && !this.settings.zombie?.trial) return { ok: false, error: 'need_twenty' };
        if (this.teamPlay && on.length > 1 && (!on.some((p) => p.team === 0) || !on.some((p) => p.team === 1))) return { ok: false, error: 'empty_team' };
        this.enter('tutorial'); return { ok: true };
      }
      case 'tutorial': this.begin(); return { ok: true };
      case 'question': this.endQuestion(); return { ok: true };
      case 'reveal': this.next(); return { ok: true };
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
    if (this.phase === 'question') { this.clearBots(); this.botsAnswer(this.left); } // the bots that had not answered yet think on
    this.broadcast(true); this.checkAllDone();
    return { ok: true };
  }
  end(): Ack {
    if (this.phase === 'results') return { ok: false, error: 'not_now' };
    this.paused = false;
    // ending in the middle of a question: the open question does not count for anybody
    if (this.phase === 'question') this.round--;
    this.sums?.end(); this.fight?.end(); this.zombie?.end(); this.fightBots?.stop();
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
    if (this.phase === 'countdown' && this.sums) { this.enter('mission'); this.sums.start(); }
    else if (this.phase === 'countdown' && this.fight) { this.enter('mission'); this.fight.start(); this.fightBots?.start(); }
    else if (this.phase === 'countdown' && this.zombie) { this.enter('mission'); this.zombie.start(); }
    else if (this.phase === 'countdown') this.startQuestion();
    else if (this.phase === 'question') this.endQuestion();
    else if (this.phase === 'reveal') this.next();
  }
  private begin() {
    this.teams.forEach((t, i) => (t.size = this.players.filter((p) => p.team === i).length));
    this.store = {};
    this.impl.start(this);
    if (this.mode === 'sums') this.sums = this.newSums();
    if (this.mode === 'fight') { this.fight = this.newFight(); this.fightBots = new FightBots(this.fight, this.players, () => this.rand(), () => this.paused); }
    if (this.mode === 'zombie') this.zombie = this.newZombie();
    for (const p of this.players) this.impl.join(this, p);
    this.startedAt = Date.now();
    this.enter('countdown', this.engine ? ROLE_MS : COUNTDOWN_MS);
  }
  private startQuestion() {
    this.round++;
    for (const p of this.players) Object.assign(p, { answer: null, answered: false, answerMs: 0, last: null, outcome: null });
    this.enter('question', this.question!.timeLimit * 1000 * this.settings.timeFactor);
    this.botsAnswer();
  }
  private newSums() {
    const src = this.source!;
    return new Sums(this.players, {
      settings: this.settings.sums ?? SUMS_DEFAULTS, difficulty: (step) => src.level(step), next: (l) => src.next(l), rand: () => this.rand(),
      toPlayer: (id, e, d) => this.deps.toPlayer(id, e, d), toHost: (e, d) => { if (this.hostSocket) this.deps.toHost(this.hostSocket, e, d); },
      refresh: (p) => { if (p) { this.sendPlayer(p); this.hostSoon(); } else this.broadcast(); },
      over: () => this.finish(), paused: () => this.paused, log: (k, x) => { this.log(k, x); },
    });
  }
  private newFight() {
    const src = this.source!;
    return new Fight(this.players, {
      settings: this.settings.fight ?? FIGHT_DEFAULTS, seed: randomInt(1, 2 ** 31), difficulty: (step) => src.level(step), next: (l) => src.next(l), rand: () => this.rand(),
      toPlayer: (id, e, d) => this.deps.toPlayer(id, e, d),
      broadcast: (e, d) => { if (e === 'fight') this.fightBots?.see(d as never); const ids = this.players.map((p) => p.socketId).filter((x): x is string => !!x); if (this.hostSocket) ids.push(this.hostSocket); if (ids.length) this.deps.toMany(ids, e, d); },
      refresh: (p) => { if (p) { this.sendPlayer(p); this.hostSoon(); } else this.broadcast(); },
      over: () => this.finish(), paused: () => this.paused, log: (k, x) => { this.log(k, x); },
    });
  }
  private newZombie() {
    const src = this.source!;
    return new Zombie(this.players.filter((p) => p.connected && !p.bot), {
      seed: randomInt(1, 2 ** 31), difficulty: (step) => src.level(step), next: (l) => src.next(l), rand: () => this.rand(),
      toPlayer: (id, e, d) => this.deps.toPlayer(id, e, d),
      broadcast: (e, d) => { const ids = this.players.map((p) => p.socketId).filter((x): x is string => !!x); if (this.hostSocket) ids.push(this.hostSocket); if (ids.length) this.deps.toMany(ids, e, d); },
      refresh: (p) => { if (p) { this.sendPlayer(p); this.hostSoon(); } else this.broadcast(); },
      over: () => this.finish(), paused: () => this.paused, log: (k, x) => { this.log(k, x); },
    });
  }
  private next() { if (this.round >= this.rounds || this.impl.over?.(this)) this.finish(); else this.startQuestion(); }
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
    this.clearBots();
    const q = this.question!, special = isSpecial(this.round);
    // the standings as they were before this question, so a lead change and every ▲▼ are measured against them
    const before = this.ranking(), leader = before[0]?.p, teamLead = this.teamPlay ? this.leadingTeam() : null;
    const h = { question: q, right: 0, wrong: 0, none: 0, distribution: (q.type === 'choice' ? q.data.options! : q.type === 'truefalse' ? [0, 1] : []).map(() => 0) };
    const rs: Res[] = [];
    for (const p of this.players) {
      const answered = p.answer !== null, correct = this.isRight(p.answer), late = p.answered && !answered;
      if (answered) {
        correct ? (p.correct++, h.right++, this.byDifficulty[q.difficulty].correct++) : (p.wrong++, h.wrong++, this.byDifficulty[q.difficulty].wrong++);
        const slot = q.type === 'choice' ? (p.answer as number) : q.type === 'truefalse' ? (p.answer ? 0 : 1) : -1;
        if (slot >= 0) h.distribution[slot]++;
      } else if (p.connected && !p.answered) h.none++;
      if (correct) { p.streak++; p.fastMs += p.answerMs; } else if (!late) p.streak = 0;
      p.last = { correct, answered, gain: 0 }; p.outcome = null;
      const speed = correct && this.settings.speedBonus ? Math.min(1, Math.max(0, 1 - p.answerMs / this.duration)) : 0;
      rs.push({ p, answered, correct, speed, ms: p.answerMs, order: -1, exposed: !late && (answered || p.connected) });
    }
    rs.filter((r) => r.correct).sort((a, b) => a.ms - b.ms).forEach((r, i) => (r.order = i));
    this.history.push(h);
    this.impl.resolve(this, rs, { difficulty: q.difficulty, special, speedOn: this.settings.speedBonus });
    const after = this.ranking(), was = new Map(before.map((r, i) => [r.p, i]));
    after.forEach((r, i) => (r.p.moved = (was.get(r.p) ?? i) - i));
    // the lead changing hands is the loudest moment of a game
    if (after[0] && after[0].p !== leader && after[0].score > 0) this.log('lead', { nick: after[0].p.nick });
    const nowLead = this.teamPlay ? this.leadingTeam() : null;
    if (nowLead !== null && nowLead !== teamLead) this.log('teamLead', { team: nowLead });
    // Floor is Lava shows the towers growing and the lava rising, which takes longer than reading an answer
    this.enter('reveal', this.settings.autoAdvance ? (this.mode === 'lava' ? LAVA_REVEAL_MS : REVEAL_MS) : 0);
  }
  private leadingTeam(): 0 | 1 | null { const a = this.teamScore(0), b = this.teamScore(1); return a === b ? null : a > b ? 0 : 1; }
  private finish() {
    this.fightBots?.stop();
    this.enter('results');
    if (this.startedAt && !this.finished) { this.finished = true; this.deps.onFinish(this); }
  }
  /** Nobody waits for the clock when everyone is done. */
  private checkAllDone() {
    if (this.paused || this.closed || this.phase !== 'question') return;
    const on = this.players.filter((p) => p.connected);
    if (on.length && on.every((p) => p.answered)) this.endQuestion();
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
  score(p: GP) { return this.startedAt && !(this.engine && this.phase !== 'results') ? Math.round(this.impl.score(this, p)) : 0; }
  teamScore(t: 0 | 1) { return this.startedAt && this.players.some((p) => p.team === t) ? Math.round(this.impl.teamScore(this, t)) : 0; }
  ranking() {
    const tie = (p: GP) => (this.startedAt ? this.impl.tie?.(this, p) ?? 0 : 0);
    return this.players.map((p) => ({ p, score: this.score(p), tie: tie(p) }))
      .sort((a, b) => b.score - a.score || b.tie - a.tie || b.p.correct - a.p.correct || a.p.fastMs - b.p.fastMs);
  }

  private base(rank: ReturnType<Room['ranking']>): Snapshot {
    const q = this.question, showQ = ['question', 'reveal'].includes(this.phase) && q;
    const h = this.phase === 'reveal' ? this.history.at(-1)! : null;
    const acc = (c: number, w: number) => (c + w ? Math.round((100 * c) / (c + w)) : null);
    return {
      pin: this.pin, phase: this.phase, paused: this.paused, hostAway: !this.hostSocket,
      remainingMs: this.duration ? (this.paused ? this.left : Math.max(0, this.endsAt - Date.now())) : null, durationMs: this.duration || null,
      round: this.round, rounds: this.rounds, mode: this.mode, quiz: { title: this.quiz.title, grade: this.quiz.grade, difficulty: this.quiz.difficulty, translate: this.translate }, settings: this.settings,
      playerCount: this.players.length, players: rank.map(({ p, score }, i) => this.pub(p, score, i + 1)),
      question: showQ ? { type: q.type, text: q.text, options: q.data.options, difficulty: q.difficulty, special: isSpecial(this.round), translate: q.data.translate } : null,
      reveal: h && q ? { correct: (q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer)!, explanation: q.explanation, right: h.right, wrong: h.wrong, none: h.none, distribution: h.distribution } : null,
      answeredCount: this.players.filter((p) => p.connected && p.answered).length,
      teams: this.teamPlay ? ([0, 1] as const).map((t) => {
        const m = this.players.filter((p) => p.team === t);
        return { score: this.teamScore(t), size: m.length, avgAccuracy: acc(m.reduce((s, p) => s + p.correct, 0), m.reduce((s, p) => s + p.wrong, 0)), data: this.startedAt ? this.impl.teamData(this, t) : null };
      }) : null,
      events: this.events.slice(-6),
    };
  }
  private pub(p: GP, score: number, rank: number): PublicPlayer {
    return { id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, connected: p.connected, score, rank, ready: p.ready, answered: p.answered, moved: this.phase === 'reveal' ? p.moved : 0, ...(p.bot ? { bot: true } : {}) };
  }
  playerSnapshot(p: GP, rank = this.ranking(), base = this.base(rank)): PlayerSnapshot {
    const i = rank.findIndex((r) => r.p === p);
    // phones get the whole list only where they show it
    // Among Sums and Homi Fight draw everybody, so phones need the whole list
    const players = ['lobby', 'tutorial', 'results', 'mission', 'countdown'].includes(this.phase) && (this.phase !== 'countdown' || this.engine) ? base.players : base.players.slice(0, 5);
    return {
      ...base, players,
      me: {
        id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, score: rank[i]?.score ?? 0, rank: i + 1, ready: p.ready, correct: p.correct, wrong: p.wrong, streak: p.streak,
        moved: this.phase === 'reveal' ? p.moved : 0, answer: p.answer, answered: p.answered, last: this.phase === 'question' ? null : p.last,
        data: this.startedAt ? this.impl.view(this, p) : null, outcome: this.phase === 'question' ? null : p.outcome,
      },
    };
  }
  hostSnapshot(rank = this.ranking(), base = this.base(rank)): HostSnapshot {
    const acc = (c: number, w: number) => (c + w ? Math.round((100 * c) / (c + w)) : null);
    const players: HostPlayer[] = rank.map(({ p }, i) => ({
      ...base.players[i], correct: p.correct, wrong: p.wrong, accuracy: acc(p.correct, p.wrong),
      // single lucky clicks and one dropped Wi-Fi are normal; only repeated patterns are shown
      flags: [...p.flags].filter(([k, n]) => n >= (k === 'fast' ? 3 : k === 'reconnect' ? 4 : 5)).map(([key, count]) => ({ key, count })),
    }));
    const c = players.reduce((s, p) => s + p.correct, 0), w = players.reduce((s, p) => s + p.wrong, 0);
    return {
      ...base, players,
      analytics: { correct: c, wrong: w, accuracy: acc(c, w), byDifficulty: this.byDifficulty, questions: this.history.map((h, i) => ({ round: i + 1, text: h.question.text, difficulty: h.question.difficulty as Difficulty, right: h.right, wrong: h.wrong, none: h.none })) },
      board: this.startedAt ? this.impl.board(this) : null,
      chatLog: this.chatLog,
    };
  }
  sendPlayer(p: GP) { if (p.socketId) this.deps.toPlayer(p.socketId, 'state', this.playerSnapshot(p)); }
  hostSoon() {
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
    this.sums?.stop(); this.fight?.stop(); this.zombie?.stop(); this.fightBots?.stop(); this.clearBots();
    for (const t of [this.timer, this.hostDirty, this.allDirty]) if (t) clearTimeout(t);
    for (const s of [this.hostSocket, ...this.players.map((p) => p.socketId)]) if (s) this.deps.kick(s, reason);
  }
}
