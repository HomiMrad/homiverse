/**
 * Homi Fight: the class runs a course while the Admin burns the floor from behind,
 * then fights him in his arena. One button: heroes run and shoot by themselves, players only jump.
 * The server owns every hit, every heart, the boss and every question; phones move their own hero
 * with the shared step() and report where it is. All timers count in game time, so a pause freezes everything.
 */
import type { Ack, Difficulty, Question } from '../../shared/types.ts';
import {
  ACTS, AIR_Y, ARENA, BOSS_X, boxHits, contribution, course, DIFF_N, DODGE_EARLY, DODGE_LATE, emptyStats, F, FACES, FLOOR_BAND, GATE_SHARE, GROUND, H, INVULN_MS,
  JUMP_V, LINES, MAX_FALL, MAX_HEARTS, MINION_SPEED, onSpike, REVIVE_HEARTS, REVIVE_NEED, RUN, safeSpot, SECTION_MS, SLAM_SPEED, spot, WALL_X,
  type Act, type BossDiff, type Course, type Face, type FightBoard, type FightProblem, type FightSettings, type FightStage, type FightStats, type FightTick, type FightView, type Level, type Line,
} from '../../shared/fight.ts';
import type { GP } from './types.ts';

export const TICK_MS = 100;
const INTRO_MS = 8000, REST_MS = 12000, PORTAL_MS = 9000, LOST_MS = 6000;
/** a checkpoint gate opens once its part of the run is over and most of the class is there, and always this much later */
const SECTION_EXTRA = 20000;
/** seconds of pure shooting the fight should take, without the shield breaks */
const FIGHT_SECONDS = [205, 240, 275];
const FIRE_MS = 450, WRONG_LOCK_MS = 1500, SHIELD_MS = 45000, LINE_GAP = 3800;
const SHIELD_AT = [0.7, 0.4, 0.15], SHIELD_SIZE = [1, 1.4, 1.8], DIFF_K = [1, 1.25, 1.5];
/** the floor laser: a warning that fills up, then it burns for a moment */
const IDLE_MS = 7000;
const WARN = [1400, 1200, 1050], BURN_MS = 400;
/** small admins: how far a hero's gun reaches them, how far apart they walk */
const MINION_RANGE = 7, MINION_GAP = 1.3;

interface FP {
  p: GP; x: number; y: number; vx: number; vy: number; movedAt: number; moveAt: number; fix: boolean; hit: boolean;
  hearts: number; down: boolean; inv: number; downX: number; downY: number;
  problem: { key: number; kind: 'revive' | 'shield'; q: Question; lock: number } | null; got: number;
  fire: number; stats: FightStats; targeted: number;
  /** game time of the last report from the air; the spot on the arena floor */
  air: number; slot: number;
}
interface Laser { id: number; x0: number; x1: number; warn: number; live: number; t: number; seen: Set<string> }
interface Wave { x: number; wait: number }
interface Minion { id: number; x: number; hp: number; max: number }
/** something reached a player: they are safe if they were in the air at any moment from `from` to `to` */
interface Threat { x: FP; from: number; to: number }
export interface FightDeps {
  settings: FightSettings; seed: number;
  /** the teacher plays the Admin: his attacks wait for a command, and only come by themselves when nobody gives one */
  manual?: boolean; difficulty: (step: number) => Difficulty; next(level: Difficulty): Question;
  toPlayer(socketId: string, event: string, data: unknown): void;
  /** the shared state of one tick, to every phone and the big screen at once */
  broadcast(event: string, data: unknown): void;
  refresh(p?: GP): void; over(): void; paused(): boolean; rand(): number;
  log(key: string, params?: Record<string, string | number>): void;
}

export class Fight {
  stage: FightStage = 'intro'; stageT = 0;
  readonly diff: BossDiff; readonly d: number; readonly course: Course;
  fp = new Map<string, FP>();
  section = 0; sectionT = 0; gates = 0;
  boss = { hp: 1, max: 1, shield: null as null | { left: number; max: number; time: number; idx: number }, shields: 0, half: false, act: 'none' as Act, actT: 0, next: 0, minions: 0, fightT: 0, taunt: 9000, angryT: 0 };
  lasers: Laser[] = []; waves: Wave[] = []; minions: Minion[] = []; threats: Threat[] = []; shots: FightTick['sh'] = [];
  laserCd = 2500; winner: 'class' | 'boss' | null = null; answers = { right: 0, wrong: 0 };
  /** game time in ms: stands still during a pause */
  clock = 0;
  sayId = -1; sayN = 0; private lineCd = 0; private lastAct: Act = 'none';
  private id = 0; private key = 0; private timer: NodeJS.Timeout | null = null; private at = Date.now(); private ticks = 0; private startedAt = 0;

  constructor(players: GP[], private dp: FightDeps) {
    this.diff = dp.settings.boss; this.d = DIFF_N[this.diff];
    this.course = course(dp.seed, this.diff);
    players.forEach((p, i) => this.add(p, i));
  }
  private add(p: GP, i = this.fp.size) {
    const x = this.spawnX(i), y = GROUND;
    this.fp.set(p.id, {
      p, x, y, vx: 0, vy: 0, movedAt: 0, moveAt: Date.now(), fix: true, hit: false, hearts: MAX_HEARTS, down: false, inv: 0, downX: x, downY: y,
      problem: null, got: 0, fire: 0, stats: emptyStats(), targeted: 0, air: -1e9, slot: spot(i, Math.max(i + 1, this.fp.size)),
    });
    p.data = { points: 0 };
  }
  /** where somebody starts, comes back or arrives late */
  private spawnX(i: number) {
    if (this.inArena()) return spot(i, Math.max(i + 1, this.fp.size));
    const s = this.section ? this.course.sections[this.section - 1].gateX + 2 : this.course.start;
    return s + (i % 5) * 1.1;
  }
  inArena() { return this.stage === 'rest' || this.stage === 'fight' || this.stage === 'portal' || this.stage === 'lost' || this.stage === 'over'; }
  level(): Level { return this.inArena() ? ARENA : this.course; }
  start() { this.at = Date.now(); this.startedAt = Date.now(); this.timer = setInterval(() => this.tick(), TICK_MS); this.say('laugh', true); this.dp.log('fight.start'); this.dp.refresh(); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  end() { this.stop(); this.stage = 'over'; }
  join(p: GP) {
    if (this.fp.has(p.id)) return;
    this.add(p);
    // the Admin gets a little stronger for every newcomer, in the same share of health he has left
    if (this.stage === 'fight' || this.stage === 'rest') { const share = this.perPlayer(), k = this.boss.hp / this.boss.max; this.boss.max += share; this.boss.hp += Math.round(share * k); }
  }
  remove(p: GP) { this.fp.delete(p.id); this.checkLost(); this.dp.refresh(); }
  private all() { return [...this.fp.values()]; }
  /** the living who can still play: connected and not knocked out */
  private alive() { return this.all().filter((x) => !x.down && x.p.connected); }
  private enter(st: FightStage) { this.stage = st; this.stageT = 0; this.dp.refresh(); }
  /** game time right now, also between two ticks */
  private now() { return this.clock + (this.dp.paused() ? 0 : Math.min(3 * TICK_MS, Math.max(0, Date.now() - this.at))); }

  // ───────────── the Admin talks ─────────────
  say(line: Line, prio = false) {
    if (this.lineCd > 0 && !prio) return;
    this.sayId = LINES.indexOf(line); this.sayN++; this.lineCd = LINE_GAP;
  }
  private anyOf(...l: Line[]) { return l[Math.floor(this.dp.rand() * l.length)]; }

  // ───────────── the clock ─────────────
  private tick() {
    const now = Date.now(), dt = Math.min(500, now - this.at); this.at = now;
    if (this.dp.paused() || this.stage === 'over') return;
    this.clock += dt; this.stageT += dt; this.lineCd = Math.max(0, this.lineCd - dt); this.shots = [];
    for (const x of this.fp.values()) { x.inv = Math.max(0, x.inv - dt); if (x.problem) x.problem.lock = Math.max(0, x.problem.lock - dt); }
    switch (this.stage) {
      case 'intro': if (this.stageT >= INTRO_MS) { this.enter('run'); this.say('run', true); this.dp.log('fight.run'); } break;
      case 'run': this.runTick(dt); break;
      case 'rest': if (this.stageT >= REST_MS) this.startFight(); break;
      case 'fight': this.fightTick(dt); break;
      case 'portal': if (this.stageT >= PORTAL_MS) return this.finish(); if (this.stageT >= 3200 && this.stageT - dt < 3200) this.say('argh', true); break;
      case 'lost': if (this.stageT >= LOST_MS) return this.finish(); break;
    }
    if (this.stage === 'run' || this.stage === 'fight') { this.lasersTick(dt); this.taunts(dt); }
    this.resolveThreats();
    this.send();
  }
  private taunts(dt: number) {
    const b = this.boss; b.taunt -= dt;
    if (b.taunt > 0) return;
    b.taunt = 14000 + this.dp.rand() * 6000;
    if (this.stage === 'run') this.say(this.anyOf('slow', 'allYouGot', 'hide'));
    else if (!b.shield) this.say(b.hp / b.max <= 0.33 ? this.anyOf('stopShooting', 'nonono', 'fading') : this.anyOf('allYouGot', 'hide', 'children'));
  }

  // ───────────── the run ─────────────
  private runTick(dt: number) {
    this.sectionT += dt;
    const sec = this.course.sections[this.section], live = this.alive();
    const there = live.filter((x) => x.x >= sec.zone).length, need = Math.max(1, Math.floor(live.length * GATE_SHARE));
    const min = SECTION_MS[this.d];
    if ((this.sectionT >= min && live.length && there >= need) || this.sectionT >= min + SECTION_EXTRA) return this.openGate();
    for (const x of live) if (x.inv <= 0 && onSpike(this.course, x.x, x.y)) this.hurt(x);
    // the Admin burns the floor where somebody will be in a moment
    this.laserCd -= dt;
    if (this.go('laser', this.laserCd) && live.length) {
      const waiting = live.filter((x) => x.x >= sec.zone), pool = waiting.length && this.dp.rand() < 0.6 ? waiting : live;
      const target = pool.reduce((a, b) => (b.targeted < a.targeted ? b : a), pool[Math.floor(this.dp.rand() * pool.length)]);
      target.targeted = this.clock + this.dp.rand() * 3000;
      const warn = WARN[this.d], ahead = Math.min(target.x + (target.x >= sec.zone ? 0 : RUN * (warn / 1000)), sec.gateX - 1);
      this.lasers.push({ id: ++this.id, x0: Math.max(0.5, ahead - 3.5), x1: Math.min(this.course.W, ahead + 3.5), warn, live: BURN_MS, t: 0, seen: new Set() });
      this.boss.act = 'laser'; this.boss.actT = 0; this.boss.angryT = 900;
      if (this.dp.rand() < 0.15) this.say('laser');
      this.laserCd = [2700, 2400, 2100][this.d] * [1, 0.9, 0.8][this.section] * (0.85 + this.dp.rand() * 0.3);
    }
    this.boss.angryT = Math.max(0, this.boss.angryT - dt);
    if (this.boss.act === 'laser' && !this.lasers.length) this.boss.act = 'none';
  }
  /** a pit: back a few steps, and a heart unless still blinking */
  private fall(x: FP) {
    x.x = safeSpot(this.course, x.x); x.y = GROUND; x.vx = 0; x.vy = 0; x.fix = true;
    this.hurt(x);
  }
  private openGate() {
    const sec = this.course.sections[this.section];
    this.gates |= 1 << this.section;
    // nobody is left behind: the stragglers are pulled to the gate, the knocked out get up, everyone gets two hearts
    for (const x of this.fp.values()) {
      if (x.down) this.revive(x, sec.gateX - 2 - this.dp.rand() * 3, GROUND, false);
      else { x.hearts = Math.min(MAX_HEARTS, x.hearts + 2); if (x.x < sec.zone) { x.x = sec.gateX - 2 - this.dp.rand() * 4; x.y = GROUND; x.fix = true; } }
    }
    this.lasers = []; this.threats = [];
    this.dp.log('fight.gate', { n: this.section + 1 });
    this.section++; this.sectionT = 0; this.laserCd = 2500;
    if (this.section >= this.course.sections.length) return this.rest();
    this.say(this.anyOf('what', 'together', 'slow'), true);
    this.dp.refresh();
  }
  private rest() {
    this.enter('rest');
    this.lasers = []; this.waves = []; this.minions = []; this.threats = [];
    const all = this.all();
    all.forEach((x, i) => {
      x.down = false; x.problem = null; x.got = 0; x.hearts = MAX_HEARTS; x.inv = 0;
      x.slot = spot(i, all.length); x.x = x.slot; x.y = GROUND; x.vx = 0; x.vy = 0; x.fix = true;
    });
    const hp = this.perPlayer() * Math.max(1, this.alive().length);
    this.boss.hp = this.boss.max = Math.max(80, Math.round(hp));
    this.say('welcome', true);
    this.dp.log('fight.arena');
    this.dp.refresh();
  }
  private perPlayer() { return (1000 / FIRE_MS) * FIGHT_SECONDS[this.d] * 0.65; }

  // ───────────── the arena ─────────────
  private startFight() {
    this.enter('fight');
    const b = this.boss; b.next = 2500; b.minions = 9000; b.fightT = 0; b.taunt = 15000;
    this.say(this.anyOf('hide', 'laser'), true);
  }
  private fightTick(dt: number) {
    const b = this.boss, live = this.alive();
    b.fightT += dt;
    if (b.shield) {
      b.shield.time -= dt;
      if (b.shield.time <= 0) {
        // nobody broke it in time: a blast hits everyone, then the shield drops anyway
        for (const x of live) { x.inv = 0; this.hurt(x); }
        this.breakShield(false);
      }
    } else {
      if (b.act === 'none') { b.next -= dt; if (this.go('attack', b.next)) this.attack(); } else this.actTick(dt);
      b.minions -= dt;
      if (this.go('minions', b.minions)) this.summon();
      this.minionsTick(dt);
      this.wavesTick(dt);
    }
    for (const x of live) this.shoot(x, dt);
    // the second half and the shields
    if (!b.half && b.hp <= b.max / 2) { b.half = true; this.say('serious', true); this.dp.log('fight.half'); }
    if (!b.shield && b.shields < SHIELD_AT.length && b.hp > 0 && b.hp <= b.max * SHIELD_AT[b.shields]) this.raiseShield();
    if (b.hp <= 0) return this.win();
  }
  /** a floor laser or a stomp; in his second half the stomp sends two waves */
  private attack() {
    const b = this.boss, order = this.order; this.order = null;
    const act: Act = order === 'laser' ? 'sweep' : order === 'stomp' ? 'slam' : this.lastAct === 'sweep' ? (this.dp.rand() < 0.75 ? 'slam' : 'sweep') : this.lastAct === 'slam' ? (this.dp.rand() < 0.75 ? 'sweep' : 'slam') : (this.dp.rand() < 0.5 ? 'sweep' : 'slam');
    b.act = act; b.actT = 0; this.lastAct = act;
    if (act === 'sweep') {
      this.lasers.push({ id: ++this.id, x0: 0.5, x1: WALL_X, warn: Math.round(WARN[this.d] * (b.half ? 0.9 : 1)), live: BURN_MS, t: 0, seen: new Set() });
      if (this.dp.rand() < 0.3) this.say('laser');
    } else {
      // he crouches for a moment, then the floor shakes
      this.waves.push({ x: WALL_X - 0.5, wait: 800 });
      if (b.half) this.waves.push({ x: WALL_X - 0.5, wait: 800 + [900, 800, 700][this.d] });
    }
  }
  private order: 'laser' | 'stomp' | 'minions' | null = null;
  /** Is it time? By the clock, or by the teacher's command; a teacher who hesitates gets some help. */
  private go(what: 'laser' | 'attack' | 'minions', cd: number) {
    if (!this.dp.manual) return cd <= 0;
    if (cd > 0) return false;
    const mine = what === 'attack' ? this.order === 'laser' || this.order === 'stomp' : this.order === what;
    if (mine && what !== 'attack') this.order = null;
    return mine || cd <= -(what === 'minions' ? 2 * IDLE_MS : IDLE_MS);
  }
  /** a button on the teacher's screen */
  command(act: unknown): Ack {
    if (!this.dp.manual || this.dp.paused()) return { ok: false, error: 'not_now' };
    if (act === 'laugh') { if (this.lineCd > 0) return { ok: false, error: 'not_now' }; this.say(this.anyOf('laugh', 'children', 'slow', 'allYouGot', 'whoSaves')); return { ok: true }; }
    if (act !== 'laser' && act !== 'stomp' && act !== 'minions') return { ok: false, error: 'bad_request' };
    const b = this.boss, ready = this.stage === 'run' ? act === 'laser' && this.laserCd <= 0 : this.stage === 'fight' && !b.shield && (act === 'minions' ? b.minions <= 0 : b.act === 'none' && b.next <= 0);
    if (!ready || this.order) return { ok: false, error: 'not_now' };
    this.order = act; return { ok: true };
  }
  /** for the teacher's buttons: ms until each attack is ready, -1 when it cannot be used now */
  private cooldowns(): [number, number, number] {
    const b = this.boss, ms = (x: number) => Math.max(0, Math.round(x));
    if (this.stage === 'run') return [ms(this.laserCd), -1, -1];
    if (this.stage !== 'fight' || b.shield) return [-1, -1, -1];
    const a = b.act === 'none' ? ms(b.next) : 9999;
    return [a, a, ms(b.minions)];
  }
  private actTick(dt: number) {
    const b = this.boss; b.actT += dt;
    const busy = b.act === 'sweep' ? this.lasers.length > 0 : b.act === 'slam' ? this.waves.length > 0 : false;
    if (!busy) { b.act = 'none'; b.next = [3000, 2500, 2100][this.d] * (b.half ? 0.85 : 1) * (0.85 + this.dp.rand() * 0.3); }
  }
  private wavesTick(dt: number) {
    const live = this.alive(), now = this.now();
    for (const w of this.waves) {
      if (w.wait > 0) { w.wait -= dt; continue; }
      const prev = w.x; w.x -= SLAM_SPEED * (dt / 1000);
      for (const x of live) if (x.x <= prev && x.x > w.x) this.threat(x, now - ((x.x - w.x) / SLAM_SPEED) * 1000);
    }
    this.waves = this.waves.filter((w) => w.x > 0.5);
  }
  /** a line of small admins runs at the class: heroes shoot them, whoever they reach must jump */
  private summon() {
    const b = this.boss, n = this.alive().length;
    const count = (b.half ? 5 : 3) + Math.floor(n / 10), hp = 3 + Math.floor(n / 5);
    for (let i = 0; i < count && this.minions.length < 14; i++) this.minions.push({ id: ++this.id, x: WALL_X - 0.6 + i * MINION_GAP, hp, max: hp });
    b.minions = b.half ? 11000 : 13000;
    this.say('getThem');
  }
  private minionsTick(dt: number) {
    const live = this.alive(), now = this.now(), speed = MINION_SPEED[this.d] * (dt / 1000);
    for (const m of this.minions) {
      const prev = m.x; m.x -= speed;
      if (m.x > WALL_X - 0.6) continue;
      for (const x of live) if (x.x <= prev && x.x > m.x) this.threat(x, now - ((x.x - m.x) / MINION_SPEED[this.d]) * 1000);
    }
    this.minions = this.minions.filter((m) => m.x > 0.4);
  }
  /** every living hero fires on its own while standing: at a small admin coming close, else at the Admin himself */
  private shoot(x: FP, dt: number) {
    x.fire -= dt;
    if (x.fire > 0 || this.clock - x.air < 200) return;
    const b = this.boss;
    let m: Minion | null = null, best = MINION_RANGE;
    for (const k of this.minions) { const d = k.x - x.x; if (d > -0.3 && d < best && k.x < WALL_X - 0.5) { best = d; m = k; } }
    if (m) {
      m.hp--; this.shots.push([x.p.id, round(m.x), round(GROUND - 0.7)]);
      if (m.hp <= 0) { this.minions = this.minions.filter((k) => k !== m); x.stats.minions++; this.award(x); }
    } else if (!b.shield && b.hp > 0) {
      // a fight that runs long tires the Admin: shots hit harder
      const over = b.fightT - FIGHT_SECONDS[this.d] * 1000, dmg = over > 120000 ? 2.5 : over > 60000 ? 1.5 : 1;
      b.hp = Math.max(0, b.hp - dmg); x.stats.damage += dmg; this.award(x);
      this.shots.push([x.p.id, round(BOSS_X - 1 + this.dp.rand() * 2), round(GROUND - 4.5 - this.dp.rand() * 3)]);
    } else return;
    x.fire = FIRE_MS;
  }
  private raiseShield() {
    this.order = null;
    const b = this.boss, live = this.alive(), idx = b.shields;
    const max = Math.max(2, Math.ceil(Math.max(1, live.length) * SHIELD_SIZE[idx] * DIFF_K[this.d]));
    b.shield = { left: max, max, time: SHIELD_MS, idx };
    b.act = 'none'; this.lasers = []; this.waves = []; this.minions = []; this.threats = [];
    for (const x of live) x.problem = { key: ++this.key, kind: 'shield', q: this.dp.next(this.dp.difficulty(idx)), lock: 0 };
    this.say(idx === 0 ? 'allYouGot' : idx === 1 ? 'children' : 'fading', true);
    this.dp.log('fight.shield', { n: idx + 1 });
    this.dp.refresh();
  }
  private chipShield() {
    const s = this.boss.shield; if (!s) return;
    s.left--;
    if (s.left <= 0) this.breakShield(true);
  }
  /** broken by the class: the knocked out get up and everybody gets a heart */
  private breakShield(byClass: boolean) {
    const b = this.boss;
    b.shield = null; b.shields++; b.next = 2500; b.minions = Math.max(b.minions, 6000);
    for (const x of this.fp.values()) if (x.problem?.kind === 'shield') x.problem = null;
    if (byClass) {
      for (const x of this.fp.values()) { if (x.down) this.revive(x, x.slot, GROUND, false); else x.hearts = Math.min(MAX_HEARTS, x.hearts + 1); }
      this.say(this.anyOf('what', 'together'), true); this.dp.log('fight.shieldDown');
    }
    this.dp.refresh();
  }

  // ───────────── lasers, dodges, hits and knockouts ─────────────
  private lasersTick(dt: number) {
    const live = this.alive(), now = this.now();
    this.lasers = this.lasers.filter((l) => {
      l.t += dt;
      if (l.t >= l.warn + l.live) return false;
      if (l.t >= l.warn) for (const x of live) {
        if (l.seen.has(x.p.id) || x.x + 0.35 <= l.x0 || x.x - 0.35 >= l.x1 || x.y < FLOOR_BAND[0] - 1.5) continue;
        l.seen.add(x.p.id); this.threat(x, now - Math.min(l.t - l.warn, dt));
      }
      return true;
    });
  }
  private threat(x: FP, at: number) { if (!x.down) this.threats.push({ x, from: at - DODGE_EARLY, to: at + DODGE_LATE }); }
  /** after a danger has passed: who was in the air dodged it, who was not is hit */
  private resolveThreats() {
    const now = this.clock;
    this.threats = this.threats.filter((t) => {
      if (now < t.to) return true;
      const x = t.x;
      if (x.down || this.fp.get(x.p.id) !== x) return false;
      if (x.air >= t.from) { x.stats.dodges++; this.award(x); } else this.hurt(x);
      return false;
    });
  }
  private hurt(x: FP) {
    if (x.down || x.inv > 0) return;
    x.hearts--; x.inv = INVULN_MS; x.hit = true;
    if (x.hearts <= 0) this.knockOut(x);
  }
  private knockOut(x: FP) {
    x.hearts = 0; x.down = true; x.got = 0; x.stats.downs++;
    x.downX = this.inArena() ? x.slot : x.y > GROUND + 0.05 ? safeSpot(this.course, x.x) : x.x; x.downY = GROUND;
    x.problem = { key: ++this.key, kind: 'revive', q: this.dp.next(this.dp.difficulty(0)), lock: 0 };
    this.say(this.anyOf('oneDown', 'whoSaves'));
    this.dp.refresh(x.p);
    this.checkLost();
  }
  private revive(x: FP, px: number, py: number, line = true) {
    x.down = false; x.hearts = REVIVE_HEARTS; x.inv = 2000; x.problem = x.problem?.kind === 'revive' ? null : x.problem; x.got = 0;
    x.x = px; x.y = py; x.vx = 0; x.vy = 0; x.fix = true; x.air = -1e9;
    if (this.boss.shield && !x.problem) x.problem = { key: ++this.key, kind: 'shield', q: this.dp.next(this.dp.difficulty(this.boss.shield.idx)), lock: 0 };
    if (line) this.say(this.anyOf('what', 'together'));
    this.dp.refresh(x.p);
  }
  /** back in the game: on your spot in the arena, or with the rest of the class on the run */
  private comeback(x: FP) {
    if (this.inArena()) return this.revive(x, x.slot, GROUND);
    const xs = this.alive().map((y) => y.x).sort((a, b) => a - b), sec = this.course.sections[Math.min(this.section, this.course.sections.length - 1)];
    const from = this.section ? this.course.sections[this.section - 1].gateX + 2 : this.course.start;
    const mid = xs.length ? Math.min(xs[Math.floor(xs.length / 2)], sec.gateX - 1) : from;
    this.revive(x, Math.max(from, safeSpot(this.course, mid + 0.5)), GROUND);
  }
  /** The Admin wins when the whole class is out at once in his arena. On the run nobody loses: the next gate brings everybody back. */
  private checkLost() {
    if (this.stage !== 'fight') return;
    const on = this.all().filter((x) => x.p.connected);
    if (on.length && on.every((x) => x.down)) this.lose();
  }
  private calm() { this.lasers = []; this.waves = []; this.minions = []; this.threats = []; this.boss.act = 'none'; }
  private win() {
    this.winner = 'class'; this.enter('portal');
    this.calm(); this.boss.shield = null;
    for (const x of this.fp.values()) { if (x.problem?.kind === 'shield') x.problem = null; }
    this.say('beatMe', true); this.dp.log('fight.win');
  }
  private lose() {
    this.winner = 'boss'; this.enter('lost'); this.calm();
    this.say('alwaysLose', true); this.dp.log('fight.lost');
  }
  private finish() {
    this.stage = 'over';
    for (const x of this.fp.values()) x.problem = null;
    this.send(); this.stop(); this.dp.over();
  }
  private award(x: FP) { x.p.data = { points: contribution(x.stats) }; }

  // ───────────── what phones send ─────────────
  move(p: GP, x: unknown, y: unknown, vx: unknown, vy: unknown): Ack {
    const s = this.fp.get(p.id);
    if (!s || this.dp.paused() || s.down || !['run', 'rest', 'fight'].includes(this.stage)) { if (s && !s.down) s.fix = true; return { ok: false, error: 'not_now' }; }
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: 'bad_request' };
    const now = Date.now(), dt = Math.min(1000, now - s.moveAt) / 1000, lv = this.level();
    let ok = Math.abs(y - s.y) <= (JUMP_V + MAX_FALL) * dt * 1.2 + 0.9 && y > -4;
    if (this.inArena()) {
      // everybody keeps their spot in the arena: only the jump counts
      if (Math.abs(x - s.x) > 0.3) s.fix = true;
      ok = ok && y <= GROUND + 0.01 && !boxHits(lv, 0, s.x, y);
    } else {
      ok = ok && Math.abs(x - s.x) <= RUN * dt * 1.5 + 0.6 && x > 0.2 && x < lv.W - 0.2;
      if (ok && y < H) ok = !boxHits(lv, this.gates, x, y);
      // no slipping through a closed gate between two reports
      if (ok) for (let i = 0; i < lv.gates.length; i++) { const g = lv.gates[i] + 0.5; if (!(this.gates & (1 << i)) && (s.x - g) * (x - g) < 0) ok = false; }
    }
    if (!ok) { s.fix = true; s.moveAt = now; return { ok: false, error: 'bad_move' }; }
    if (!this.inArena()) { if (Math.abs(x - s.x) > 0.01) s.movedAt = now; s.x = x; }
    s.y = y; s.vx = typeof vx === 'number' && Number.isFinite(vx) ? vx : 0; s.vy = typeof vy === 'number' && Number.isFinite(vy) ? vy : 0; s.moveAt = now;
    if (y < GROUND - AIR_Y) s.air = this.now();
    if (this.stage === 'run') { if (y > H + 0.3) this.fall(s); else if (onSpike(this.course, s.x, s.y)) this.hurt(s); }
    return { ok: true };
  }
  answer(p: GP, key: unknown, a: unknown): Ack<{ correct: boolean; done: boolean; right: unknown; explanation: Question['explanation']; got: number }> {
    const s = this.fp.get(p.id), pr = s?.problem;
    if (!s || !pr || pr.key !== key || this.dp.paused() || this.stage === 'over') return { ok: false, error: 'too_late' };
    if (pr.lock > 0) return { ok: false, error: 'locked' };
    const q = pr.q, valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < (q.data.options?.length ?? 4) : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a);
    if (!valid) return { ok: false, error: 'bad_request' };
    const right = q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer;
    const correct = q.type === 'choice' ? a === q.data.correct : q.type === 'truefalse' ? a === q.data.truth : Math.abs((a as number) - q.data.answer!) < 1e-6;
    let done = false;
    if (!correct) {
      // a wrong answer only waits a moment; what you already got stays
      p.wrong++; this.answers.wrong++;
      pr.lock = WRONG_LOCK_MS; pr.key = ++this.key; pr.q = this.dp.next(q.difficulty);
      this.dp.refresh(p);
      return { ok: true, correct, done, right, explanation: q.explanation, got: s.got };
    }
    p.correct++; this.answers.right++; s.stats.answers++;
    // every right answer of anybody hits a raised shield, also the answers of the knocked out
    if (this.boss.shield) { if (pr.kind === 'shield') s.stats.shield++; this.chipShield(); }
    if (pr.kind === 'revive' && s.down) {
      s.got++;
      if (s.got >= REVIVE_NEED) { done = true; const got = s.got; this.comeback(s); this.award(s); return { ok: true, correct, done, right, explanation: q.explanation, got }; }
      pr.key = ++this.key; pr.q = this.dp.next(this.dp.difficulty(0));
    } else if (s.problem === pr) {
      if (this.boss.shield) { pr.key = ++this.key; pr.q = this.dp.next(this.dp.difficulty(this.boss.shield.idx)); } else { s.problem = null; done = true; }
    } else done = true;
    this.award(s);
    this.dp.refresh(p);
    return { ok: true, correct, done, right, explanation: q.explanation, got: s.got };
  }

  // ───────────── what every screen gets ─────────────
  private face(): Face {
    const b = this.boss;
    if (this.stage === 'portal') return 'hurt';
    if (this.stage === 'lost' || this.stage === 'intro' || this.stage === 'rest' || b.shield) return 'smug';
    if (this.stage === 'run') return b.angryT > 0 ? 'angry' : 'smug';
    if (b.hp / b.max <= 0.33) return 'hurt';
    return b.fightT < 3000 ? 'smug' : 'angry';
  }
  private send() {
    this.ticks++;
    const b = this.boss, all = this.all(), now = this.clock;
    const t: FightTick = {
      n: this.ticks, st: this.stage, gt: Math.round(this.stageT), sec: this.section, gates: this.gates,
      left: this.stage === 'intro' ? INTRO_MS - this.stageT : this.stage === 'rest' ? REST_MS - this.stageT : this.stage === 'run' ? Math.max(0, SECTION_MS[this.d] - this.sectionT) : null,
      ps: all.filter((x) => !x.down).map((x) => [x.p.id, round(x.x), round(x.y), (Date.now() - x.movedAt < 250 ? F.MOVING : 0) | (x.y < GROUND - AIR_Y || now - x.air < 150 ? F.AIR : 0) | (x.inv > 0 ? F.INV : 0), x.hearts]),
      dn: all.filter((x) => x.down).map((x) => [x.p.id, round(x.downX), round(x.downY)]),
      b: [Math.ceil(b.hp), b.max, b.shield ? b.shield.left : -1, b.shield ? b.shield.max : 0, FACES.indexOf(this.face()), ACTS.indexOf(b.shield ? 'shield' : b.act), Math.round(b.actT), b.half ? 1 : 0, b.shield ? Math.ceil(b.shield.time / 1000) : 0],
      lz: this.lasers.map((l) => [l.id, round(l.x0), round(l.x1), FLOOR_BAND[0], FLOOR_BAND[1], l.t >= l.warn ? 1 : 0, round(Math.min(1, l.t / l.warn))]),
      wv: this.waves.filter((w) => w.wait <= 0).map((w) => round(w.x)),
      mn: this.minions.map((m) => [m.id, round(m.x), round(m.hp / m.max)]),
      ...(this.dp.manual ? { cd: this.cooldowns() } : {}), sh: this.shots, say: this.sayId, sayN: this.sayN,
    };
    this.dp.broadcast('fight', t);
    for (const x of all) {
      if (!x.p.socketId || (!x.fix && !x.hit)) continue;
      this.dp.toPlayer(x.p.socketId, 'fme', { fix: x.fix ? [x.x, x.y] : undefined, hit: x.hit ? 1 : undefined });
      x.fix = false; x.hit = false;
    }
  }
  private problemView(s: FP): FightProblem | null {
    const pr = s.problem; if (!pr) return null;
    return { key: pr.key, kind: pr.kind, text: pr.q.text, type: pr.q.type, options: pr.q.data.options, locked: Math.ceil(pr.lock / 1000), got: s.got, need: REVIVE_NEED };
  }
  private statsAll() { return this.stage === 'over' || this.winner ? Object.fromEntries(this.all().map((x) => [x.p.id, { ...x.stats }])) : null; }
  view(p: GP): FightView {
    const s = this.fp.get(p.id);
    return {
      seed: this.dp.seed, boss: this.diff, stage: this.stage, hearts: s?.hearts ?? 0, down: s?.down ?? false, problem: s ? this.problemView(s) : null,
      winner: this.winner, stats: this.statsAll(), mine: s ? { ...s.stats } : emptyStats(),
    };
  }
  board(): FightBoard { return { seed: this.dp.seed, boss: this.diff, stage: this.stage, winner: this.winner, stats: this.statsAll(), seconds: Math.round((Date.now() - (this.startedAt || Date.now())) / 1000) }; }
  points(p: GP) { const s = this.fp.get(p.id); return s ? contribution(s.stats) : 0; }
  // for tests
  get state() { return this.fp; }
}
const round = (n: number) => Math.round(n * 100) / 100;
