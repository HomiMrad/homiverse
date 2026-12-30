/**
 * Secret Physicist: mathematicians repair the ship with real problems, physicists secretly knock them out with a ruler.
 * The server owns every position check, every problem and every vote; phones only send what they want to do.
 * All timers count down in game time, so a pause or a meeting freezes them.
 */
import type { Ack, Difficulty, Question, SumsSettings } from '../../shared/types.ts';
import {
  BUTTON_COOLDOWN, BUTTON_RANGE, DARK_VISION, HURRY_SECONDS, KILL_RANGE, PHRASE_NEEDS, PHRASES, PHYS_VISION, physicistsFor, REACTOR_SECONDS, REPORT_RANGE, ROOM_IDS,
  SABOTAGE_COOLDOWN, ship, shipFor, START_KILL_COOLDOWN, TALK_SECONDS, TASK_IDS, TASK_STEPS, USE_RANGE, VENT_RANGE, VISION,
  type Phrase, type RoomId, type Seen, type Ship, type SumsBoard, type SumsChat, type SumsMeeting, type SumsProblem, type SumsStage, type SumsTick, type SumsView, type TaskId,
} from '../../shared/sums.ts';
import type { GP } from './types.ts';

export const TICK_MS = 125;
const EJECT_MS = 5000, WRONG_LOCK_MS = 3000;
export const POINTS = { answer: 10, task: 100, knockout: 200, win: 300, goodVote: 150 } as const;
type Target = TaskId | 'lights' | 'reactor0' | 'reactor1';

interface SP {
  p: GP; role: 'math' | 'phys'; alive: boolean; x: number; y: number; left: boolean; movedAt: number; moveAt: number; fix: boolean;
  kill: number; buttons: number; tasks: { id: TaskId; step: number; done: boolean }[];
  problem: { key: number; target: Target; step: number; q: Question; lock: number } | null;
  vent: number | null; vote: string | null; said: number[]; knockouts: number; points: number; late: boolean;
}
export interface SumsDeps {
  settings: SumsSettings; difficulty: (step: number) => Difficulty; next(level: Difficulty): Question;
  toPlayer(socketId: string, event: string, data: unknown): void; toHost(event: string, data: unknown): void;
  /** the rarely changing parts (role, tasks, problem, meeting) travel with the room snapshot */
  refresh(p?: GP): void; over(): void; paused(): boolean; rand(): number;
  log(key: string, params?: Record<string, string | number>): void;
}

export class Sums {
  stage: SumsStage = 'play';
  ship: Ship;
  sp = new Map<string, SP>();
  left: number; reactor: number | null = null; panels: [boolean, boolean] = [false, false]; lights = false;
  sab = 0; buttonCd = BUTTON_COOLDOWN * 1000;
  bodies: { id: string; x: number; y: number }[] = [];
  meeting: (SumsMeeting & { left: number; startedLeft: number }) | null = null; ejectLeft = 0;
  knownDead: string[] = []; ejected: string[] = [];
  winner: 'math' | 'phys' | null = null; why: string | null = null;
  total = 0; done = 0; answers = { right: 0, wrong: 0 };
  last: SumsBoard['last'] = null;
  private key = 0; private chatId = 0; private timer: NodeJS.Timeout | null = null; private at = Date.now(); private ticks = 0;

  constructor(players: GP[], private d: SumsDeps) {
    const s = d.settings, live = players.filter((p) => p.connected);
    // a bigger class gets a bigger ship
    this.ship = ship(s.ship && s.ship !== 'auto' ? s.ship : shipFor(live.length));
    // the room's bots never play a physicist: the secret side is always a person
    const order = [...this.shuffle(live.filter((p) => !p.bot)), ...this.shuffle(live.filter((p) => p.bot))], nPhys = Math.min(physicistsFor(order.length, s.physicists), Math.max(1, live.filter((p) => !p.bot).length - 1));
    this.left = s.minutes * 60_000;
    order.forEach((p, i) => {
      const role = i < nPhys ? 'phys' : 'math';
      this.add(p, role, false);
    });
    for (const p of players) if (!this.sp.has(p.id)) this.add(p, 'math', true);
    this.placeAll();
    this.total = [...this.sp.values()].filter((x) => x.role === 'math' && !x.late).length * s.tasks;
  }
  private shuffle<T>(a: readonly T[]) { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(this.d.rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  private add(p: GP, role: 'math' | 'phys', late: boolean) {
    const tasks = this.shuffle(TASK_IDS).slice(0, this.d.settings.tasks).map((id) => ({ id, step: 0, done: false }));
    this.sp.set(p.id, {
      p, role, alive: !late, x: this.ship.BUTTON.x, y: this.ship.BUTTON.y + 3 * this.ship.k, left: false, movedAt: 0, moveAt: Date.now(), fix: true,
      kill: START_KILL_COOLDOWN * 1000, buttons: 1, tasks, problem: null, vent: null, vote: null, said: [], knockouts: 0, points: 0, late,
    });
    p.data = { points: 0 };
  }
  private placeAll() {
    const all = [...this.sp.values()];
    all.forEach((x, i) => { const s = this.ship.seat(i, all.length); Object.assign(x, { x: s.x, y: s.y, vent: null, fix: true, moveAt: Date.now() }); });
  }
  start() { this.at = Date.now(); this.timer = setInterval(() => this.tick(), TICK_MS); this.log('start'); this.d.refresh(); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  /** Somebody who arrives during the mission floats around as a ghost and still repairs the ship. */
  join(p: GP) { if (!this.sp.has(p.id)) { this.add(p, 'math', true); const x = this.sp.get(p.id)!; x.fix = true; } }
  remove(p: GP) { const x = this.sp.get(p.id); if (!x) return; this.sp.delete(p.id); this.bodies = this.bodies.filter((b) => b.id !== p.id); this.check(); this.d.refresh(); }
  private log(key: string, nick?: string) { this.last = { key, nick, at: Date.now() }; this.d.log(`sums.${key}`, nick ? { nick } : {}); }
  private alive(role?: 'math' | 'phys') { return [...this.sp.values()].filter((x) => x.alive && (!role || x.role === role)); }
  private award(x: SP, n: number) { x.points += n; x.p.data = { points: x.points }; }

  // ───────────── clock ─────────────
  private tick() {
    const now = Date.now(), dt = now - this.at; this.at = now;
    if (this.d.paused() || this.stage === 'over') return;
    this.bots(dt, now);
    if (this.stage === 'play') {
      this.left -= dt; this.sab = Math.max(0, this.sab - dt); this.buttonCd = Math.max(0, this.buttonCd - dt);
      for (const x of this.sp.values()) { x.kill = Math.max(0, x.kill - dt); if (x.problem) x.problem.lock = Math.max(0, x.problem.lock - dt); }
      if (this.reactor !== null) { this.reactor -= dt; if (this.reactor <= 0) return this.win('phys', 'reactor'); }
      if (this.left <= 0) return this.win('phys', 'time');
    } else if (this.stage === 'meeting' && this.meeting) {
      this.meeting.left -= dt;
      const voters = this.alive().filter((v) => v.p.connected), talk = this.meeting.startedLeft - this.meeting.left < TALK_SECONDS * 1000;
      const votes = voters.filter((v) => v.vote !== null).length;
      // people vote in seconds: once most have voted the rest get a short last call, once all have voted it ends
      if (!talk && votes * 2 > voters.length && this.meeting.left > HURRY_SECONDS * 1000) { this.meeting.left = HURRY_SECONDS * 1000; this.d.refresh(); }
      if (this.meeting.left <= 0 || (!talk && votes >= voters.length)) this.closeMeeting();
    } else if (this.stage === 'ejected') {
      this.ejectLeft -= dt;
      if (this.ejectLeft <= 0) this.resume();
    }
    this.send();
  }
  // ───────────── bots: they walk the corridors to their tasks, solve them and vote ─────────────
  private botState = new Map<string, { path: { x: number; y: number }[]; target: TaskId | null; answerAt: number; voteAt: number }>();
  private bots(dt: number, now: number) {
    for (const s of this.sp.values()) {
      if (!s.p.bot || !s.alive || s.role !== 'math') continue;
      let b = this.botState.get(s.p.id); if (!b) { b = { path: [], target: null, answerAt: 0, voteAt: 0 }; this.botState.set(s.p.id, b); }
      if (this.stage === 'meeting' && this.meeting) {
        if (s.vote === null && this.meeting.startedLeft - this.meeting.left >= TALK_SECONDS * 1000) {
          b.voteAt ||= now + 1500 + this.d.rand() * 6000;
          if (now >= b.voteAt) { const alive = this.alive().filter((x) => x !== s); s.vote = this.d.rand() < 0.8 || !alive.length ? 'skip' : alive[Math.floor(this.d.rand() * alive.length)].p.id; b.voteAt = 0; this.d.refresh(); }
        }
        b.path = []; continue;
      }
      if (this.stage !== 'play' || s.vent !== null) continue;
      if (s.problem) {
        if (s.problem.lock > 0) continue;
        b.answerAt ||= now + 3000 + this.d.rand() * 5000;
        if (now < b.answerAt) continue;
        b.answerAt = 0; const q = s.problem.q, right = this.d.rand() < 0.72;
        const a = q.type === 'choice' ? (right ? q.data.correct! : (q.data.correct! + 1) % (q.data.options?.length ?? 4)) : q.type === 'truefalse' ? (right ? q.data.truth : !q.data.truth) : right ? q.data.answer : q.data.answer! + 1;
        this.answer(s.p, s.problem.key, a); continue;
      }
      const task = s.tasks.find((t) => !t.done); if (!task) continue;
      const spot = this.ship.TASKS[task.id];
      if (this.near(s, spot.x, spot.y, USE_RANGE)) { b.path = []; this.use(s.p, task.id); continue; }
      if (b.target !== task.id || !b.path.length) { b.target = task.id; b.path = this.route(s.x, s.y, spot.x, spot.y); if (!b.path.length) { s.x = spot.x; s.y = spot.y; continue; } }
      let go = this.ship.speed * 0.85 * (dt / 1000);
      while (go > 0 && b.path.length) {
        const w = b.path[0], dx = w.x - s.x, dy = w.y - s.y, d = Math.hypot(dx, dy);
        if (d <= go) { s.x = w.x; s.y = w.y; go -= d; b.path.shift(); } else { s.x += (dx / d) * go; s.y += (dy / d) * go; go = 0; }
        if (Math.abs(dx) > 0.01) s.left = dx < 0;
      }
      s.movedAt = now; s.moveAt = now;
    }
  }
  /** a walkable way through the ship on a half-metre grid (breadth first), as corner points */
  private route(x0: number, y0: number, x1: number, y1: number) {
    const c = 0.5, W = Math.ceil(this.ship.W / c), H = Math.ceil(this.ship.H / c), idx = (i: number, j: number) => j * W + i;
    const ok = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && !this.ship.blocked((i + 0.5) * c, (j + 0.5) * c, 0.25);
    const si = Math.floor(x0 / c), sj = Math.floor(y0 / c), ti = Math.floor(x1 / c), tj = Math.floor(y1 / c);
    const prev = new Int32Array(W * H).fill(-2), q = [idx(si, sj)]; prev[idx(si, sj)] = -1;
    for (let k = 0; k < q.length; k++) {
      const v = q[k], i = v % W, j = (v - i) / W; if (Math.abs(i - ti) <= 2 && Math.abs(j - tj) <= 2) {
        const pts: { x: number; y: number }[] = []; for (let u = v; u >= 0; u = prev[u]) pts.unshift({ x: ((u % W) + 0.5) * c, y: (Math.floor(u / W) + 0.5) * c });
        return pts.filter((_, n) => n % 2 === 0 || n === pts.length - 1).concat([{ x: x1, y: y1 }]).filter((p) => !this.ship.blocked(p.x, p.y, 0.2));
      }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj, u = idx(a, b); if (ok(a, b) && prev[u] === -2) { prev[u] = v; q.push(u); } }
    }
    return [];
  }
  private send() {
    this.ticks++;
    const t: Omit<SumsTick, 'me' | 'seen' | 'bodies' | 'fix'> = {
      t: this.ticks, stage: this.stage, left: Math.max(0, this.left), progress: this.progress(), lights: this.lights,
      reactor: this.reactor === null ? null : Math.max(0, this.reactor), panels: this.panels,
    };
    const all = [...this.sp.values()];
    for (const x of all) {
      if (!x.p.socketId) continue;
      const ghost = !x.alive, dark = this.lights && x.role === 'math' && x.alive;
      const r = ghost ? 999 : dark ? DARK_VISION : x.role === 'phys' ? PHYS_VISION : VISION;
      const seen: Seen[] = [];
      for (const o of all) {
        if (o === x) continue;
        // the living never see ghosts; nobody sees a physicist inside a vent
        if ((!o.alive && !ghost) || o.vent !== null) continue;
        if (!ghost && (Math.hypot(o.x - x.x, o.y - x.y) > r + 0.6 || !this.ship.sees(x.x, x.y, o.x, o.y))) continue;
        seen.push([o.p.id, Math.round(o.x * 100) / 100, Math.round(o.y * 100) / 100, o.left ? 1 : 0, Date.now() - o.movedAt < 250 ? 1 : 0, o.alive ? 0 : 1]);
      }
      const bodies = this.bodies.filter((b) => ghost || (Math.hypot(b.x - x.x, b.y - x.y) <= r + 0.6 && this.ship.sees(x.x, x.y, b.x, b.y)));
      const msg: SumsTick = {
        ...t, seen, bodies,
        me: { x: x.x, y: x.y, ghost, kill: Math.ceil(x.kill / 1000), sab: Math.ceil(this.sab / 1000), button: Math.ceil(this.buttonCd / 1000), inVent: x.vent !== null },
      };
      if (x.fix) { msg.fix = [x.x, x.y]; x.fix = false; }
      this.d.toPlayer(x.p.socketId, 'sums', msg);
    }
    if (this.ticks % 4 === 0) this.d.toHost('sumsBoard', this.board());
  }
  progress() { return this.total ? Math.min(1, this.done / this.total) : 0; }

  // ───────────── moving ─────────────
  move(p: GP, x: unknown, y: unknown, left: unknown): Ack {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || s.vent !== null) { if (s) s.fix = true; return { ok: false, error: 'not_now' }; }
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: 'bad_request' };
    const now = Date.now(), dt = Math.min(1000, now - s.moveAt), max = (s.alive ? this.ship.speed : this.ship.ghostSpeed) * (dt / 1000) * 1.4 + 0.5;
    const dx = x - s.x, dy = y - s.y, dist = Math.hypot(dx, dy);
    let ok = dist <= max && x > 0.5 && y > 0.5 && x < this.ship.W - 0.5 && y < this.ship.H - 0.5;
    if (ok && s.alive) {
      ok = !this.ship.blocked(x, y, 0.2);
      // the straight line must stay on the floor, so nobody slips through a wall
      for (let i = 1, n = Math.ceil(dist / 0.2); ok && i < n; i++) if (!this.ship.walkable(s.x + (dx * i) / n, s.y + (dy * i) / n)) ok = false;
    }
    if (!ok) { s.fix = true; s.moveAt = now; return { ok: false, error: 'bad_move' }; }
    if (dist > 0.01) { s.movedAt = now; if (Math.abs(dx) > 0.01) s.left = dx < 0; }
    s.x = x; s.y = y; s.moveAt = now;
    if (typeof left === 'boolean' && dist <= 0.01) s.left = left;
    return { ok: true };
  }
  private near(s: SP, x: number, y: number, r: number) { return Math.hypot(s.x - x, s.y - y) <= r; }

  // ───────────── physicists ─────────────
  knock(p: GP, id: unknown): Ack {
    const s = this.sp.get(p.id), v = typeof id === 'string' ? this.sp.get(id) : undefined;
    if (!s || this.stage !== 'play' || this.d.paused() || s.role !== 'phys' || !s.alive || s.vent !== null) return { ok: false, error: 'not_now' };
    if (s.kill > 0) return { ok: false, error: 'cooldown' };
    if (!v || !v.alive || v.role === 'phys' || !this.near(s, v.x, v.y, KILL_RANGE) || !this.ship.sees(s.x, s.y, v.x, v.y)) return { ok: false, error: 'too_far' };
    v.alive = false; v.problem = null; v.vote = null;
    this.bodies.push({ id: v.p.id, x: v.x, y: v.y });
    s.kill = this.d.settings.killCooldown * 1000; s.knockouts++; this.award(s, POINTS.knockout);
    // the physicist lands on the spot, like a pounce
    s.x = v.x; s.y = v.y; s.fix = true;
    this.d.refresh(v.p); this.d.refresh(s.p);
    this.check();
    return { ok: true };
  }
  vent(p: GP, action: unknown): Ack {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || s.role !== 'phys' || !s.alive) return { ok: false, error: 'not_now' };
    if (action === 'enter') {
      const i = this.ship.VENTS.findIndex((v) => this.near(s, v.x, v.y, VENT_RANGE));
      if (i < 0 || s.vent !== null) return { ok: false, error: 'too_far' };
      s.vent = i; s.problem = null;
    } else if (action === 'next') { if (s.vent === null) return { ok: false, error: 'not_now' }; s.vent = this.ship.nextVent(s.vent); }
    else if (action === 'exit') { if (s.vent === null) return { ok: false, error: 'not_now' }; s.vent = null; }
    else return { ok: false, error: 'bad_request' };
    if (s.vent !== null) { s.x = this.ship.VENTS[s.vent].x; s.y = this.ship.VENTS[s.vent].y; }
    s.fix = true; s.moveAt = Date.now(); this.d.refresh(p);
    return { ok: true };
  }
  sabotage(p: GP, kind: unknown): Ack {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || s.role !== 'phys' || !s.alive) return { ok: false, error: 'not_now' };
    if (this.sab > 0 || this.lights || this.reactor !== null) return { ok: false, error: 'cooldown' };
    if (kind === 'lights') { this.lights = true; this.log('lights'); }
    else if (kind === 'reactor') { this.reactor = REACTOR_SECONDS * 1000; this.panels = [false, false]; this.log('reactor'); }
    else return { ok: false, error: 'bad_request' };
    this.sab = SABOTAGE_COOLDOWN * 1000;
    this.d.refresh();
    return { ok: true };
  }

  // ───────────── problems ─────────────
  use(p: GP, target: unknown): Ack<{ problem: SumsProblem }> {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || s.vent !== null) return { ok: false, error: 'not_now' };
    let step = 0;
    if (target === 'lights') {
      if (!this.lights || !s.alive || !this.near(s, this.ship.LIGHTS_PANEL.x, this.ship.LIGHTS_PANEL.y, USE_RANGE + 0.4)) return { ok: false, error: 'too_far' };
    } else if (target === 'reactor0' || target === 'reactor1') {
      const i = target === 'reactor0' ? 0 : 1, panel = this.ship.REACTOR_PANELS[i];
      if (this.reactor === null || this.panels[i] || !s.alive || !this.near(s, panel.x, panel.y, USE_RANGE + 0.4)) return { ok: false, error: 'too_far' };
    } else if (typeof target === 'string' && target in this.ship.TASKS) {
      const t = s.tasks.find((x) => x.id === target), spot = this.ship.TASKS[target as TaskId];
      if (!t || t.done || !this.near(s, spot.x, spot.y, USE_RANGE + 0.4)) return { ok: false, error: 'too_far' };
      step = t.step;
    } else return { ok: false, error: 'bad_request' };
    const same = s.problem && s.problem.target === target;
    if (!same) {
      // sabotage panels are one quick problem; tasks are a chain that gets harder
      const level: Difficulty = target === 'lights' || target.startsWith('reactor') ? 'easy' : this.d.difficulty(step);
      s.problem = { key: ++this.key, target: target as Target, step, q: this.d.next(level), lock: 0 };
    }
    this.d.refresh(p);
    return { ok: true, problem: this.problemView(s)! };
  }
  close(p: GP): Ack { const s = this.sp.get(p.id); if (s?.problem && !s.problem.lock) { s.problem = null; this.d.refresh(p); } return { ok: true }; }
  private isRight(q: Question, a: unknown) {
    if (q.type === 'choice') return a === q.data.correct;
    if (q.type === 'truefalse') return a === q.data.truth;
    return typeof a === 'number' && Math.abs(a - q.data.answer!) < 1e-6;
  }
  answer(p: GP, key: unknown, a: unknown): Ack<{ correct: boolean; done: boolean; right: unknown; explanation: Question['explanation'] }> {
    const s = this.sp.get(p.id), pr = s?.problem;
    if (!s || !pr || pr.key !== key || this.stage !== 'play' || this.d.paused()) return { ok: false, error: 'too_late' };
    if (pr.lock > 0) return { ok: false, error: 'locked' };
    const q = pr.q, valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < 4 : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a);
    if (!valid) return { ok: false, error: 'bad_request' };
    const right = q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer;
    if (!this.isRight(q, a)) {
      p.wrong++; this.answers.wrong++;
      // a new problem after the pause, so guessing the same task through is impossible
      pr.lock = WRONG_LOCK_MS; pr.key = ++this.key; pr.q = this.d.next(q.difficulty);
      this.d.refresh(p);
      return { ok: true, correct: false, done: false, right, explanation: q.explanation };
    }
    p.correct++; this.answers.right++; this.award(s, POINTS.answer);
    let done = false;
    if (pr.target === 'lights') { this.lights = false; done = true; this.log('lightsFixed', p.nick); }
    else if (pr.target === 'reactor0' || pr.target === 'reactor1') {
      this.panels[pr.target === 'reactor0' ? 0 : 1] = true; done = true;
      if (this.panels[0] && this.panels[1]) { this.reactor = null; this.log('reactorFixed'); }
    } else {
      const t = s.tasks.find((x) => x.id === pr.target)!;
      t.step++;
      if (t.step >= TASK_STEPS) {
        t.done = true; done = true;
        if (s.role === 'math') { this.done++; this.award(s, POINTS.task); this.milestone(); }
      }
    }
    if (done) s.problem = null;
    else { pr.step++; pr.key = ++this.key; pr.q = this.d.next(this.d.difficulty(pr.step)); }
    // fixing a sabotage changes every screen, a task only this one
    this.d.refresh(pr.target === 'lights' || pr.target.startsWith('reactor') ? undefined : p);
    this.check();
    return { ok: true, correct: true, done, right, explanation: q.explanation };
  }
  private milestone() {
    const p = Math.floor(this.progress() * 4);
    if (p > 0 && p < 4 && p > Math.floor(((this.done - 1) / Math.max(1, this.total)) * 4)) this.log(`bar${p * 25}`);
  }
  private problemView(s: SP): SumsProblem | null {
    const pr = s.problem; if (!pr) return null;
    return { key: pr.key, task: pr.target, step: pr.step, text: pr.q.text, type: pr.q.type, options: pr.q.data.options, locked: Math.ceil(pr.lock / 1000) };
  }

  // ───────────── meetings ─────────────
  report(p: GP): Ack {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || !s.alive || s.vent !== null) return { ok: false, error: 'not_now' };
    if (this.reactor !== null) return { ok: false, error: 'emergency' };
    const b = this.bodies.find((x) => this.near(s, x.x, x.y, REPORT_RANGE) && this.ship.sees(s.x, s.y, x.x, x.y));
    if (!b) return { ok: false, error: 'too_far' };
    this.callMeeting(s, b.id);
    return { ok: true };
  }
  button(p: GP): Ack {
    const s = this.sp.get(p.id);
    if (!s || this.stage !== 'play' || this.d.paused() || !s.alive || s.vent !== null) return { ok: false, error: 'not_now' };
    if (this.reactor !== null) return { ok: false, error: 'emergency' };
    if (!this.near(s, this.ship.BUTTON.x, this.ship.BUTTON.y, BUTTON_RANGE)) return { ok: false, error: 'too_far' };
    if (s.buttons < 1) return { ok: false, error: 'no_buttons' };
    if (this.buttonCd > 0) return { ok: false, error: 'cooldown' };
    s.buttons--;
    this.callMeeting(s, null);
    return { ok: true };
  }
  private callMeeting(by: SP, body: string | null) {
    const total = this.d.settings.meetingSeconds * 1000;
    this.stage = 'meeting';
    this.knownDead = [...this.sp.values()].filter((x) => !x.alive && !this.ejected.includes(x.p.id) && !x.late).map((x) => x.p.id);
    this.bodies = []; this.lights = false;
    for (const x of this.sp.values()) { x.problem = null; x.vote = null; x.said = []; }
    this.placeAll();
    this.meeting = { by: by.p.id, body, endsIn: total, total, talkLeft: TALK_SECONDS * 1000, votes: [], chat: [], left: total, startedLeft: total };
    this.log(body ? 'body' : 'meeting', by.p.nick);
    this.d.refresh();
  }
  vote(p: GP, target: unknown): Ack {
    const s = this.sp.get(p.id), m = this.meeting;
    if (!s || !m || this.stage !== 'meeting' || this.d.paused() || !s.alive || m.result) return { ok: false, error: 'not_now' };
    if (m.startedLeft - m.left < TALK_SECONDS * 1000) return { ok: false, error: 'talk_first' };
    if (s.vote !== null) return { ok: false, error: 'already_voted' };
    if (target !== 'skip' && !(typeof target === 'string' && this.sp.get(target)?.alive)) return { ok: false, error: 'bad_request' };
    s.vote = target as string;
    this.d.refresh();
    return { ok: true };
  }
  say(p: GP, x: any): Ack {
    const s = this.sp.get(p.id), m = this.meeting;
    if (!s || !m || this.stage !== 'meeting' || m.result || !s.alive) return { ok: false, error: 'not_now' };
    const phrase = x?.phrase as Phrase;
    if (!PHRASES.includes(phrase)) return { ok: false, error: 'bad_request' };
    const needs = PHRASE_NEEDS[phrase], c: SumsChat = { id: ++this.chatId, from: p.id, phrase };
    if (needs.includes('p')) { if (typeof x?.p !== 'string' || !this.sp.has(x.p)) return { ok: false, error: 'bad_request' }; c.p = x.p; }
    if (needs.includes('r')) { if (!ROOM_IDS.includes(x?.r)) return { ok: false, error: 'bad_request' }; c.r = x.r as RoomId; }
    const now = Date.now(); s.said = s.said.filter((t) => now - t < 60_000);
    if (s.said.length >= 8 || (s.said.length && now - s.said.at(-1)! < 1500)) return { ok: false, error: 'slow_down' };
    s.said.push(now); m.chat.push(c); if (m.chat.length > 60) m.chat.shift();
    this.d.refresh();
    return { ok: true };
  }
  private closeMeeting() {
    const m = this.meeting!, voters = this.alive(), counts = new Map<string, string[]>();
    for (const v of voters) if (v.vote) counts.set(v.vote, [...(counts.get(v.vote) ?? []), v.p.id]);
    const tally = [...counts].map(([id, by]) => ({ id, n: by.length, by })).sort((a, b) => b.n - a.n);
    const top = tally[0], tie = !!top && tally.length > 1 && tally[1].n === top.n;
    const out = top && !tie && top.id !== 'skip' ? top.id : null, x = out ? this.sp.get(out) : undefined;
    if (x) {
      x.alive = false; this.ejected.push(x.p.id);
      if (x.role === 'phys') for (const id of top.by) { const v = this.sp.get(id); if (v?.role === 'math') this.award(v, POINTS.goodVote); }
      this.log('ejected', x.p.nick);
    } else this.log('noEject');
    m.result = { out, tie, wasPhysicist: x && this.d.settings.confirmEjects ? x.role === 'phys' : null, tally };
    this.stage = 'ejected'; this.ejectLeft = EJECT_MS;
    this.d.refresh();
  }
  private resume() {
    this.meeting = null; this.stage = 'play'; this.buttonCd = BUTTON_COOLDOWN * 1000;
    for (const x of this.sp.values()) { x.vote = null; if (x.role === 'phys') x.kill = Math.min(this.d.settings.killCooldown, 15) * 1000; }
    this.d.refresh();
    this.check();
  }

  // ───────────── the end ─────────────
  private check() {
    if (this.stage === 'over') return;
    const phys = this.alive('phys').length, math = this.alive('math').length;
    if (!phys) return this.win('math', 'caught');
    // during a vote the ship waits for the result before anybody wins by numbers
    if (this.stage === 'play' && phys >= math) return this.win('phys', 'outnumber');
    if (this.total && this.done >= this.total) return this.win('math', 'tasks');
  }
  private win(side: 'math' | 'phys', why: string) {
    if (this.stage === 'over') return;
    this.stage = 'over'; this.winner = side; this.why = why; this.reactor = null; this.lights = false; this.meeting = null;
    for (const x of this.sp.values()) if (x.role === side) this.award(x, POINTS.win);
    this.log(side === 'math' ? 'mathWin' : 'physWin');
    this.send(); this.stop();
    this.d.over();
  }
  end() { this.stop(); this.stage = 'over'; }

  // ───────────── what each screen gets ─────────────
  private meetingView(): SumsMeeting | null {
    const m = this.meeting; if (!m) return null;
    return {
      by: m.by, body: m.body, endsIn: Math.max(0, m.left), total: m.total, talkLeft: Math.max(0, TALK_SECONDS * 1000 - (m.startedLeft - m.left)),
      votes: this.alive().map((x) => ({ id: x.p.id, voted: x.vote !== null })), chat: m.chat.slice(-30), result: m.result,
    };
  }
  view(p: GP): SumsView {
    const s = this.sp.get(p.id), over = this.stage === 'over';
    const roles = over ? Object.fromEntries([...this.sp.values()].map((x) => [x.p.id, x.role])) : null;
    if (!s) return { ship: this.ship.size, role: 'math', ghost: true, mates: [], tasks: [], problem: null, dead: this.knownDead, ejected: this.ejected, buttonsLeft: 0, meeting: this.meetingView(), winner: this.winner, why: this.why, roles, knockouts: 0, physCount: this.physCount() };
    return {
      ship: this.ship.size, role: s.role, ghost: !s.alive, mates: s.role === 'phys' ? [...this.sp.values()].filter((x) => x.role === 'phys' && x !== s).map((x) => x.p.id) : [],
      tasks: s.tasks.map((t) => ({ ...t })), problem: this.problemView(s), dead: this.knownDead, ejected: this.ejected, buttonsLeft: s.buttons,
      meeting: this.meetingView(), winner: this.winner, why: this.why, roles, knockouts: s.knockouts, physCount: this.physCount(),
    };
  }
  physCount() { return [...this.sp.values()].filter((x) => x.role === 'phys').length; }
  board(): SumsBoard {
    return {
      ship: this.ship.size, stage: this.stage, left: Math.max(0, this.left), progress: this.progress(), lights: this.lights, reactor: this.reactor === null ? null : Math.max(0, this.reactor),
      dead: this.knownDead, ejected: this.ejected, meeting: this.meetingView(), winner: this.winner, why: this.why,
      roles: this.stage === 'over' ? Object.fromEntries([...this.sp.values()].map((x) => [x.p.id, x.role])) : null, physCount: this.physCount(), last: this.last,
    };
  }
  points(p: GP) { return this.sp.get(p.id)?.points ?? 0; }
}
