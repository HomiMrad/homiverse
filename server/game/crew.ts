/**
 * The engine under Homi Robot, Smyčka and Blackout: every player always has a question of their own and answers
 * at their own pace. Game time stands still during a pause. Each game below adds only its own rules.
 */
import {
  CHIPS, DAY_MS, DECK, GUARD, LOOPS, MAX_LIGHTS, MAX_UNITS, NIGHTS, PARTS, PERFECT_MS, PLACES, POWER_MS, PUNCH_MS, REWIND_MS, split, STORM_MS, STUN_MS, TELEGRAPH_MS, VOTE_MS,
  type AttackKind, type CityD, type CrewBoard, type CrewEnd, type CrewState, type CrewStats, type CrewView, type LoopD, type Part, type Power, type RobotD,
} from '../../shared/crew.ts';
import type { Ack, Difficulty, L, ModeId, Question } from '../../shared/types.ts';
import type { GP } from './types.ts';

export const CREW_TICK = 200;
const WRONG_LOCK = 2200, END_MS = 6000, HEARTBEAT = 1000;
const POWER_N: Record<Power, 0 | 1 | 2> = { easy: 0, medium: 1, hard: 2 };

export interface CP { p: GP; problem: { key: number; q: Question } | null; lock: number; stats: CrewStats; botAt: number }
export interface CrewDeps {
  power: Power; difficulty(step: number): Difficulty; next(level: Difficulty): Question; rand(): number;
  broadcast(event: string, data: unknown): void; refresh(p?: GP): void; over(): void; paused(): boolean;
  log(key: string, params?: Record<string, string | number>): void;
}
const answerOf = (q: Question) => (q.type === 'choice' ? q.data.correct! : q.type === 'truefalse' ? q.data.truth! : q.data.answer!);
const isRight = (q: Question, a: unknown) => (q.type === 'number' ? typeof a === 'number' && Math.abs(a - q.data.answer!) < 1e-6 : a === answerOf(q));

export abstract class Crew<D = any> {
  cp = new Map<string, CP>(); answers = { right: 0, wrong: 0 }; winner: CrewEnd = null;
  stage = ''; left = 0; clock = 0; readonly n: 0 | 1 | 2;
  private fx = ''; private fxN = 0; private dirty = true; private sent = 0; private key = 0;
  private timer: NodeJS.Timeout | null = null; private at = 0; private startedAt = 0; private over = false;

  constructor(players: GP[], protected dp: CrewDeps) { this.n = POWER_N[dp.power]; for (const p of players) this.seat(p); }

  // what each game decides
  protected abstract begin(): void;
  protected abstract step(dt: number): void;
  protected abstract data(): D;
  /** the next question for a player, or null when there is nothing to answer right now */
  protected abstract pick(x: CP): Question | null;
  protected abstract scored(x: CP, q: Question, ok: boolean): void;
  abstract act(p: GP, x: any): Ack;
  protected abstract botAct(x: CP): void;
  protected added(_x: CP): void {}
  protected removed(_x: CP): void {}
  protected extra(_x: CP): Partial<CrewView> { return {}; }

  private seat(p: GP) { const x: CP = { p, problem: null, lock: 0, stats: { right: 0, wrong: 0, acts: 0, help: 0 }, botAt: 0 }; this.cp.set(p.id, x); p.data = { points: 0 }; return x; }
  start() { this.startedAt = this.at = Date.now(); this.open(); this.timer = setInterval(() => this.tick(), CREW_TICK); this.dp.refresh(); }
  /** everything start() does without the clock, so tests can run the time themselves */
  open() { for (const x of this.cp.values()) this.added(x); this.begin(); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  end() { this.stop(); this.over = true; for (const x of this.cp.values()) x.problem = null; }
  join(p: GP) { if (this.cp.has(p.id)) return; const x = this.seat(p); if (this.stage && !this.winner) { this.added(x); x.problem = this.fresh(x); this.touch(); } }
  remove(p: GP) { const x = this.cp.get(p.id); if (!x) return; this.cp.delete(p.id); this.removed(x); this.touch(); }
  protected all() { return [...this.cp.values()]; }
  protected live() { return this.all().filter((x) => x.p.connected); }
  protected touch(fx?: string) { this.dirty = true; if (fx) { this.fx = fx; this.fxN++; } }
  protected enter(stage: string, ms: number, deal = true) { this.stage = stage; this.left = ms; this.touch(); if (deal) this.deal(); this.dp.refresh(); }
  private fresh(x: CP) { const q = this.pick(x); x.botAt = this.clock + 4500 + this.dp.rand() * 6000; return q ? { key: ++this.key, q } : null; }
  /** gives a question to everybody who can have one and takes it from those who cannot */
  protected deal() { for (const x of this.cp.values()) x.problem = this.fresh(x); }
  /** only those who are waiting for something to do */
  protected fill() { for (const x of this.cp.values()) if (!x.problem) { x.problem = this.fresh(x); if (x.problem) this.dp.refresh(x.p); } }
  protected finish(winner: 'class' | 'lost') {
    if (this.winner) return;
    this.winner = winner; for (const x of this.cp.values()) x.problem = null;
    this.dp.log(`crew.${winner}`); this.stage = 'end'; this.left = END_MS; this.touch(winner === 'class' ? 'won' : 'lost'); this.dp.refresh();
  }

  private tick() {
    const now = Date.now(), dt = Math.min(1000, now - this.at); this.at = now;
    if (!this.dp.paused()) this.advance(dt);
  }
  /** one step of game time */
  advance(dt: number) {
    if (this.over) return;
    this.clock += dt; this.left = Math.max(0, this.left - dt);
    for (const x of this.cp.values()) x.lock = Math.max(0, x.lock - dt);
    if (this.winner) { if (this.left <= 0) { this.end(); this.dp.over(); return; } }
    else { this.bots(); this.step(dt); }
    if (this.dirty || this.clock - this.sent >= HEARTBEAT) { this.dirty = false; this.sent = this.clock; this.dp.broadcast('crew', this.state()); }
  }
  private bots() {
    for (const x of this.cp.values()) {
      if (!x.p.bot || this.winner) continue;
      this.botAct(x);
      if (!x.problem || x.lock > 0 || this.clock < x.botAt) continue;
      const q = x.problem.q, a = answerOf(q), ok = this.dp.rand() < 0.72;
      this.answer(x.p, x.problem.key, ok ? a : q.type === 'choice' ? ((a as number) + 1) % q.data.options!.length : q.type === 'truefalse' ? !a : (a as number) + 1);
    }
  }
  answer(p: GP, key: unknown, a: unknown): Ack<{ correct: boolean; right: unknown; explanation: L }> {
    const x = this.cp.get(p.id), pr = x?.problem;
    if (!x || !pr || pr.key !== key || this.dp.paused() || this.winner) return { ok: false, error: 'too_late' };
    if (x.lock > 0) return { ok: false, error: 'locked' };
    const q = pr.q, valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < q.data.options!.length : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a);
    if (!valid) return { ok: false, error: 'bad_request' };
    const correct = isRight(q, a);
    if (correct) { p.correct++; this.answers.right++; x.stats.right++; } else { p.wrong++; this.answers.wrong++; x.stats.wrong++; x.lock = WRONG_LOCK; }
    this.scored(x, q, correct);
    p.data = { points: this.points(p) };
    if (!this.winner) { x.problem = this.fresh(x); this.fill(); }
    this.touch(); this.dp.refresh(p);
    return { ok: true, correct, right: answerOf(q), explanation: q.explanation };
  }

  state(): CrewState<D> { return { stage: this.stage, left: this.left, fx: this.fx, fxN: this.fxN, winner: this.winner, d: this.data() }; }
  view(p: GP): CrewView {
    const x = this.cp.get(p.id), q = x?.problem?.q;
    return { problem: q ? { key: x!.problem!.key, text: q.text, type: q.type, options: q.data.options } : null, state: this.state(), mine: x ? { ...x.stats } : { right: 0, wrong: 0, acts: 0, help: 0 }, ...(x ? this.extra(x) : {}) };
  }
  board(): CrewBoard { return { state: this.state(), stats: this.winner || this.over ? Object.fromEntries(this.all().map((x) => [x.p.id, { ...x.stats }])) : null, seconds: Math.round((Date.now() - (this.startedAt || Date.now())) / 1000) }; }
  points(p: GP) { const s = this.cp.get(p.id)?.stats; return s ? s.right * 10 + s.acts * 5 + s.help * 10 : 0; }
}

// ───────────── Homi Robot: four groups steer one robot ─────────────
const ROBOT_HIT = [13, 17, 21], ATTACK_GAP = [15000, 11500, 8000], PUNCH = 4.4, PERFECT = 6, SWAP_MS = 7000, TIRED_MS = 7.5 * 60000;
export class Robot extends Crew<RobotD> {
  parts = new Map<string, Part>(); charge: Record<Part, number> = { left: 0, right: 0, shield: 0, legs: 0 };
  robot = 100; monster = 100; attack: RobotD['attack'] = null; stun = 0; punch: RobotD['punch'] = null; round = 1; gap = 22000; private lastKind: AttackKind = 'stomp';

  private members(part: Part) { return this.live().filter((x) => this.parts.get(x.p.id) === part).length; }
  /** right answers that fill a part: one or two from everybody in it */
  private need(part: Part) { return Math.max(2, Math.round(this.members(part) * [1.2, 1.4, 1.6][this.n])); }
  protected added(x: CP) {
    const n = (p: Part) => [...this.parts.values()].filter((y) => y === p).length;
    this.parts.set(x.p.id, PARTS.reduce((a, b) => (n(b) < n(a) ? b : a)));
  }
  protected removed(x: CP) { this.parts.delete(x.p.id); }
  protected begin() { this.enter('fight', 0); this.dp.log('robot.start'); }
  protected pick() { return this.dp.next(this.dp.difficulty(this.round - 1)); }
  protected scored(x: CP, _q: Question, ok: boolean) { if (!ok) return; const part = this.parts.get(x.p.id)!; this.fillPart(part, 100 / this.need(part)); }
  private fillPart(part: Part, by: number) { const was = this.charge[part]; this.charge[part] = Math.min(100, was + by); if (was < 99.9 && this.charge[part] >= 99.9) { this.charge[part] = 100; this.touch('full'); } }

  protected step(dt: number) {
    // a part without people runs on autopilot, slower than a class
    for (const part of PARTS) if (!this.members(part)) {
      this.fillPart(part, (dt / 24000) * 100);
      if (this.charge[part] >= 100) {
        if (part === 'left' || part === 'right') { if (this.punch && this.punch.arm !== part) this.swing(part); else if (!this.punch && !this.members(part === 'left' ? 'right' : 'left')) this.swing(part); }
        else if (this.attack && GUARD[this.attack.kind] === part && !this.attack.guarded) this.guard(part);
      }
    }
    this.stun = Math.max(0, this.stun - dt);
    if (this.punch && (this.punch.left -= dt) <= 0) { this.charge[this.punch.arm] = 60; this.punch = null; this.dp.log('robot.whiff'); this.touch('whiff'); }
    if (this.stage === 'swap') { if (this.left <= 0) { this.gap = 12000; this.enter('fight', 0, false); } return; }
    if (this.attack) { this.attack.left -= dt; if (this.attack.left <= 0) this.strike(); }
    else if (this.stun <= 0 && (this.gap -= dt) <= 0) {
      const kind: AttackKind = this.dp.rand() < [0.85, 0.65, 0.5][this.n] ? (this.lastKind === 'fire' ? 'stomp' : 'fire') : this.lastKind;
      this.lastKind = kind; this.attack = { kind, left: TELEGRAPH_MS[this.n], guarded: false }; this.touch(kind);
    }
  }
  private strike() {
    const a = this.attack!; this.attack = null; this.gap = ATTACK_GAP[this.n] * [1, 0.9, 0.8][this.round - 1] * (0.85 + this.dp.rand() * 0.3);
    if (a.guarded) { this.stun = STUN_MS; this.dp.log(a.kind === 'fire' ? 'robot.block' : 'robot.dodge'); return this.touch(a.kind === 'fire' ? 'block' : 'dodge'); }
    this.robot = Math.max(0, this.robot - ROBOT_HIT[this.n]); this.dp.log('robot.hit'); this.touch('hit');
    if (this.robot <= 0) this.finish('lost');
  }
  private guard(part: Part) { this.attack!.guarded = true; this.charge[part] = 0; this.touch('guard'); }
  private swing(arm: 'left' | 'right') {
    if (!this.punch) { this.punch = { arm, left: PUNCH_MS }; return this.touch('swing'); }
    const perfect = PUNCH_MS - this.punch.left <= PERFECT_MS, tired = this.clock > TIRED_MS ? 2 : 1;
    this.punch = null; this.charge.left = this.charge.right = 0;
    this.monster = Math.max(0, this.monster - (perfect ? PERFECT : PUNCH) * (this.stun > 0 ? 1.5 : 1) * tired);
    this.dp.log(perfect ? 'robot.perfect' : 'robot.punch'); this.touch(perfect ? 'perfect' : 'punch');
    if (this.monster <= 0) return this.finish('class');
    if (this.monster <= 100 - this.round * 33.3) {
      // a third of the monster is gone: everybody moves on to another part of the robot
      this.round++; this.attack = null; this.stun = 0;
      for (const [id, part] of this.parts) this.parts.set(id, PARTS[(PARTS.indexOf(part) + 1) % PARTS.length]);
      this.dp.log('robot.swap'); this.enter('swap', SWAP_MS, false); this.touch('swap');
    }
  }
  act(p: GP, _x?: unknown): Ack {
    const x = this.cp.get(p.id), part = this.parts.get(p.id);
    if (!x || !part || this.winner || this.dp.paused() || this.stage !== 'fight') return { ok: false, error: 'not_now' };
    if (this.charge[part] < 100) return { ok: false, error: 'no_charge' };
    if (part === 'left' || part === 'right') {
      if (this.punch?.arm === part) return { ok: false, error: 'not_now' };
      // both arms must be charged, so nobody can waste the work of the group too early
      if (this.charge[part === 'left' ? 'right' : 'left'] < 100) return { ok: false, error: 'other_arm' };
      this.swing(part);
    } else {
      if (!this.attack || GUARD[this.attack.kind] !== part || this.attack.guarded) return { ok: false, error: 'no_attack' };
      this.guard(part);
    }
    x.stats.acts++; p.data = { points: this.points(p) }; return { ok: true };
  }
  protected botAct(x: CP) {
    const part = this.parts.get(x.p.id)!;
    if (this.stage !== 'fight' || this.charge[part] < 100) return;
    const chance = (perSecond: number) => this.dp.rand() < (perSecond * CREW_TICK) / 1000 / Math.max(1, this.members(part));
    if (part === 'left' || part === 'right') {
      if (this.charge[part === 'left' ? 'right' : 'left'] < 100) return;
      if (this.punch ? this.punch.arm !== part && chance(0.9) : chance(0.35)) this.act(x.p);
    } else if (this.attack && !this.attack.guarded && GUARD[this.attack.kind] === part && chance(0.6)) this.act(x.p);
  }
  protected data(): RobotD {
    const r = (n: number) => Math.round(n), by = (f: (p: Part) => number) => Object.fromEntries(PARTS.map((p) => [p, f(p)])) as Record<Part, number>;
    return { robot: r(this.robot), monster: Math.ceil(this.monster), charge: by((p) => r(this.charge[p])), size: by((p) => this.members(p)), crew: [...this.parts], attack: this.attack && { ...this.attack }, stun: this.stun, punch: this.punch && { ...this.punch }, round: this.round };
  }
  protected extra(x: CP) { return { part: this.parts.get(x.p.id) }; }
}

// ───────────── Smyčka: the same minute again, until nobody is wrong ─────────────
interface Card { id: number; owner: string; q: Question; tried: Set<string>; by: string | null; done: boolean; /** right answers still needed; a miss makes it two, on two different days */ need: number; rest: boolean }
export class Loop extends Crew<LoopD> {
  cards: Card[] = []; loop = 1; readonly loops: number; private miss = new Map<string, { q: Question; n: number }>(); private hardest: LoopD['hardest'] = null; private id = 0;
  constructor(players: GP[], dp: CrewDeps) { super(players, dp); this.loops = LOOPS[dp.power] + (players.length >= 20 ? 1 : 0); }
  protected added(x: CP) {
    const mine = new Set<string>(), size = DECK[this.dp.power];
    for (let i = 0; i < size; i++) {
      let q = this.dp.next(this.dp.difficulty(Math.floor((i * 3) / size)));
      for (let k = 0; k < 20 && mine.has(q.text.cs); k++) q = this.dp.next(this.dp.difficulty(Math.floor((i * 3) / size)));
      if (mine.has(q.text.cs)) break; // a short quiz has no more different questions
      mine.add(q.text.cs); this.cards.push({ id: ++this.id, owner: x.p.id, q, tried: new Set(), by: null, done: false, need: 1, rest: false });
    }
  }
  protected removed(x: CP) { this.cards = this.cards.filter((c) => c.owner !== x.p.id); for (const c of this.cards) if (c.by === x.p.id) c.by = null; this.check(); }
  protected begin() { this.enter('day', DAY_MS); this.dp.log('loop.start'); }
  private card(id: string) { return this.cards.find((c) => c.by === id && !c.done); }
  protected pick(x: CP) {
    const id = x.p.id;
    for (const c of this.cards) if (c.by === id) c.by = null;
    if (this.stage !== 'day') return null;
    const free = this.cards.filter((c) => !c.done && (!c.by || !this.cp.get(c.by)?.p.connected) && !c.rest && !c.tried.has(id));
    // your own questions first; then those somebody has already got wrong, or whose owner has gone
    const c = free.find((k) => k.owner === id) ?? free.find((k) => k.owner !== id && (k.tried.size > 0 || !this.cp.get(k.owner)?.p.connected));
    if (!c) return null;
    c.by = id; return c.q;
  }
  protected scored(x: CP, q: Question, ok: boolean) {
    const c = this.card(x.p.id); if (!c) return;
    c.by = null;
    if (ok) { if (--c.need > 0) c.rest = true; else c.done = true; if (c.owner !== x.p.id) x.stats.help++; return this.check(); }
    c.tried.add(x.p.id); c.need = 2; const m = this.miss.get(q.text.cs); if (m) m.n++; else this.miss.set(q.text.cs, { q, n: 1 });
  }
  private check() { if (this.cards.length && this.cards.every((c) => c.done)) this.finish('class'); }
  protected step() {
    if (this.stage === 'day') {
      this.fill(); // somebody may have left their questions behind
      // nobody has anything left to try today: no reason to wait for midnight
      const idle = this.live().every((x) => !x.problem);
      if (this.left > 0 && !(idle && this.live().length)) return;
      const top = [...this.miss.values()].sort((a, b) => b.n - a.n)[0];
      this.hardest = top ? { text: top.q.text, answer: text(top.q), explanation: top.q.explanation, wrong: top.n } : null;
      if (this.loop >= this.loops) return this.finish('lost');
      this.dp.log('loop.reset', { n: this.loop + 1 }); this.enter('rewind', REWIND_MS); this.touch('rewind');
    } else if (this.left <= 0) {
      this.loop++; this.miss.clear(); for (const c of this.cards) { c.tried.clear(); c.by = null; c.rest = false; }
      this.enter('day', DAY_MS); this.touch('morning');
    }
  }
  act(): Ack { return { ok: false, error: 'not_now' }; }
  protected botAct() {}
  protected data(): LoopD {
    const left = new Map<string, number>(); for (const c of this.cards) if (!c.done) left.set(c.owner, (left.get(c.owner) ?? 0) + 1);
    return { loop: this.loop, loops: this.loops, total: this.cards.length, done: this.cards.filter((c) => c.done).length, hardest: this.stage === 'day' ? null : this.hardest, crew: this.all().map((x) => { const c = this.card(x.p.id); return [x.p.id, left.get(x.p.id) ?? 0, !!c && c.owner !== x.p.id]; }) };
  }
  protected extra(x: CP) { const c = this.card(x.p.id), own = this.cards.filter((k) => k.owner === x.p.id); return { deck: { left: own.filter((k) => !k.done).length, total: own.length, helping: c && c.owner !== x.p.id ? this.cp.get(c.owner)?.p.nick ?? '' : null } }; }
}
/** the right answer as text; a truth is left to the screen */
const text = (q: Question): L => q.type === 'choice' ? q.data.options![q.data.correct!] : q.type === 'truefalse' ? { cs: q.data.truth ? 'Pravda' : 'Nepravda', en: q.data.truth ? 'True' : 'False' } : { cs: String(q.data.answer).replace('.', ',').replace('-', '−'), en: String(q.data.answer).replace('-', '−') };

// ───────────── Blackout: make power, decide who gets it, face the storm ─────────────
export class Blackout extends Crew<CityD> {
  night = 1; lights = PLACES.map(() => MAX_LIGHTS); bolts = PLACES.map(() => 0); units = 0; votes = new Map<string, number[]>(); share = PLACES.map(() => 0); change: number[] | null = null; surprise = -1; private made = 0;
  /** right answers for ten units of energy: about three from everybody */
  private target() { return Math.max(3, this.live().length * [2.2, 2.65, 2.95][this.n] * (this.live().length < 6 ? 0.76 : this.live().length < 12 ? 0.86 : 1)); }
  protected begin() { this.dusk(); this.dp.log('city.start'); }
  private dusk() {
    this.made = 0; this.units = 0; this.votes.clear(); this.change = null; this.surprise = -1; this.share = PLACES.map(() => 0); this.bolts = PLACES.map(() => 0);
    const lit = PLACES.map((_, i) => i).filter((i) => this.lights[i] > 0);
    for (let k = 0, total = 5 + this.n + this.night; k < total; k++) { const open = lit.filter((i) => this.bolts[i] < 5); if (open.length) this.bolts[open[Math.floor(this.dp.rand() * open.length)]]++; }
    this.enter('power', POWER_MS); this.touch('dusk');
  }
  protected pick() { return this.stage === 'power' ? this.dp.next(this.dp.difficulty(this.night <= 2 ? 0 : this.night <= 4 ? 1 : 2)) : null; }
  protected scored(_x: CP, _q: Question, ok: boolean) { if (!ok) return; this.made++; const u = Math.min(MAX_UNITS, Math.floor((10 * this.made) / this.target())); if (u > this.units) { this.units = u; this.touch('unit'); } }
  private tally() { const t = PLACES.map(() => 0); for (const [id, v] of this.votes) if (this.cp.has(id)) v.forEach((n, i) => (t[i] += n)); return t; }
  protected step() {
    if (this.stage === 'vote') { const on = this.live(); if (on.length && on.every((x) => (this.votes.get(x.p.id) ?? []).reduce((a, b) => a + b, 0) === CHIPS)) this.left = Math.min(this.left, 2500); }
    if (this.left > 0) return;
    if (this.stage === 'power') { this.enter('vote', VOTE_MS); this.touch('vote'); }
    else if (this.stage === 'vote') this.storm();
    else if (this.stage === 'storm') {
      if (!this.lights[0]) return this.finish('lost');
      if (this.night >= NIGHTS) return this.finish(this.lights.filter((x) => x > 0).length >= 3 ? 'class' : 'lost');
      this.night++; this.dusk();
    }
  }
  private storm() {
    this.share = split(this.units, this.tally());
    const lit = PLACES.map((_, i) => i).filter((i) => this.lights[i] > 0), bolts = [...this.bolts];
    this.surprise = lit[Math.floor(this.dp.rand() * lit.length)]; bolts[this.surprise]++;
    this.change = PLACES.map((_, i) => {
      const was = this.lights[i], got = this.share[i];
      const now = !was ? (got >= 4 ? 1 : 0) : got < bolts[i] ? Math.max(0, was - Math.min(2, bolts[i] - got)) : got >= bolts[i] + 2 ? Math.min(MAX_LIGHTS, was + 1) : was;
      this.lights[i] = now;
      if (was && !now) this.dp.log(`city.dark.${PLACES[i]}`); if (!was && now) this.dp.log(`city.back.${PLACES[i]}`);
      return now - was;
    });
    this.enter('storm', STORM_MS); this.touch('storm');
  }
  act(p: GP, x: any): Ack {
    const c = this.cp.get(p.id), v = x?.votes;
    if (!c || this.stage !== 'vote' || this.winner || this.dp.paused()) return { ok: false, error: 'not_now' };
    if (!Array.isArray(v) || v.length !== PLACES.length || v.some((n) => !Number.isInteger(n) || n < 0) || v.reduce((a, b) => a + b, 0) > CHIPS) return { ok: false, error: 'bad_request' };
    if (!this.votes.has(p.id)) c.stats.acts++;
    this.votes.set(p.id, [...v]); this.touch(); this.dp.refresh(p); return { ok: true };
  }
  protected botAct(x: CP) {
    if (this.stage !== 'vote' || this.votes.has(x.p.id) || this.dp.rand() > 0.04) return;
    const v = PLACES.map(() => 0), w = this.bolts.map((b, i) => (this.lights[i] ? b + 0.3 : 0.2)), sum = w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < CHIPS; k++) { let r = this.dp.rand() * sum, i = 0; while (i < 3 && (r -= w[i]) > 0) i++; v[i]++; }
    this.act(x.p, { votes: v });
  }
  protected data(): CityD { const votes = this.tally(); return { night: this.night, units: this.units, lights: [...this.lights], bolts: [...this.bolts], votes, share: this.stage === 'storm' || this.winner ? this.share : split(this.units, votes), voted: this.live().filter((x) => this.votes.has(x.p.id)).length, voters: this.live().length, change: this.change, surprise: this.surprise }; }
  protected extra(x: CP) { return { votes: this.votes.get(x.p.id) ?? PLACES.map(() => 0) }; }
}

export const newCrew = (mode: ModeId, players: GP[], dp: CrewDeps): Crew => mode === 'robot' ? new Robot(players, dp) : mode === 'loop' ? new Loop(players, dp) : new Blackout(players, dp);
