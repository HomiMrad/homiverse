/**
 * Homi Fight: the class runs an obstacle course while the Admin fires lasers from behind,
 * then fights him in his arena. The server owns every hit, every heart, the boss and every question;
 * phones move their own player with the shared step() and report where they are.
 * All timers count in game time, so a pause freezes everything.
 */
import type { Ack, Difficulty, Question } from '../../shared/types.ts';
import {
  ACTS, ARENA, BODY_H, BOSS_X, boxHits, contribution, course, DIFF_N, emptyStats, F, FACES, GATE_SHARE, GROUND, H, HALF_W, inBand, LINES, MAX_HEARTS, NEAR_BOSS,
  PAD_V, RESCUE_MS, RESCUE_RANGE, REVIVE_HEARTS, REVIVE_STREAK, RUN, safeSpot, SLAM_SPEED, SWEEP, WALL_GAP, WALL_SPEED, WALL_X, zapOn, INVULN_MS,
  type Act, type BossDiff, type Course, type Face, type FightBoard, type FightProblem, type FightSettings, type FightStage, type FightStats, type FightTick, type FightView, type Level, type Line,
} from '../../shared/fight.ts';
import type { GP } from './types.ts';

export const TICK_MS = 100;
const INTRO_MS = 6000, REST_MS = 20000, PORTAL_MS = 9000, LOST_MS = 6000;
/** a checkpoint gate opens no sooner than this and always by MAX */
const SECTION_MIN = [40000, 45000, 50000], SECTION_EXTRA = 26000;
/** seconds of pure shooting the fight should take, without the shield breaks */
const FIGHT_SECONDS = [175, 205, 235];
const FIRE_MS = 450, POWER_MS = 8000, WRONG_LOCK_MS = 1500, SHIELD_MS = 45000, LINE_GAP = 3800;
const SHIELD_AT = [0.7, 0.4, 0.15], SHIELD_SIZE = [1, 1.4, 1.8], DIFF_K = [1, 1.25, 1.5];

interface FP {
  p: GP; x: number; y: number; vx: number; vy: number; left: boolean; movedAt: number; moveAt: number; fix: boolean; hit: number;
  hearts: number; down: boolean; inv: number; downX: number; downY: number; rescue: number; rescuer: FP | null;
  problem: { key: number; kind: 'revive' | 'shield'; q: Question; lock: number } | null; streak: number;
  fire: number; power: number; stats: FightStats; targeted: number;
}
interface Laser { id: number; x0: number; x1: number; y0: number; y1: number; warn: number; live: number; t: number }
interface Minion { id: number; x: number; hp: number; max: number; fire: number; touch: number; left: boolean }
interface Pellet { x: number; y: number; vx: number; life: number }
interface Pickup { id: number; x: number; kind: 0 | 1; life: number }
export interface FightDeps {
  settings: FightSettings; seed: number; difficulty: (step: number) => Difficulty; next(level: Difficulty): Question;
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
  boss = { hp: 1, max: 1, shield: null as null | { left: number; max: number; time: number; idx: number }, shields: 0, half: false, act: 'none' as Act, actT: 0, side: 'low' as 'low' | 'high', next: 0, minions: 0, fightT: 0, taunt: 9000, angryT: 0 };
  lasers: Laser[] = []; minions: Minion[] = []; pellets: Pellet[] = []; pickups: Pickup[] = [];
  wave = -1; wall: { x: number; gap: 'low' | 'high'; warn: number } | null = null; shots: FightTick['sh'] = [];
  laserCd = 2500; winner: 'class' | 'boss' | null = null; answers = { right: 0, wrong: 0 };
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
      p, x, y, vx: 0, vy: 0, left: false, movedAt: 0, moveAt: Date.now(), fix: true, hit: 0, hearts: MAX_HEARTS, down: false, inv: 0, downX: x, downY: y, rescue: 0, rescuer: null,
      problem: null, streak: 0, fire: 0, power: 0, stats: emptyStats(), targeted: 0,
    });
    p.data = { points: 0 };
  }
  /** where somebody starts, comes back or arrives late */
  private spawnX(i: number) {
    if (this.inArena()) return 2 + (i % 12) * 1.1;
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
  /** the living who can still play: connected and not downed */
  private alive() { return this.all().filter((x) => !x.down && x.p.connected); }
  private enter(st: FightStage) { this.stage = st; this.stageT = 0; this.dp.refresh(); }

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
    this.stageT += dt; this.lineCd = Math.max(0, this.lineCd - dt); this.shots = [];
    for (const x of this.fp.values()) { x.inv = Math.max(0, x.inv - dt); x.power = Math.max(0, x.power - dt); if (x.problem) x.problem.lock = Math.max(0, x.problem.lock - dt); }
    switch (this.stage) {
      case 'intro': if (this.stageT >= INTRO_MS) { this.enter('run'); this.say('run', true); this.dp.log('fight.run'); } break;
      case 'run': this.runTick(dt); break;
      case 'rest': if (this.stageT >= REST_MS) this.startFight(); break;
      case 'fight': this.fightTick(dt); break;
      case 'portal': if (this.stageT >= PORTAL_MS) return this.finish(); if (this.stageT >= 3200 && this.stageT - dt < 3200) this.say('argh', true); break;
      case 'lost': if (this.stageT >= LOST_MS) return this.finish(); break;
    }
    if (this.stage === 'run' || this.stage === 'fight') { this.rescues(dt); this.lasersTick(dt); this.taunts(dt); }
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
    const min = SECTION_MIN[this.d];
    if ((this.sectionT >= min && live.length && there >= need) || this.sectionT >= min + SECTION_EXTRA) return this.openGate();
    for (const x of live) this.hazards(x);
    // the Admin fires from behind: about one laser for each player every few seconds
    this.laserCd -= dt;
    if (this.laserCd <= 0 && live.length) {
      const waiting = this.sectionT < min ? live.filter((x) => x.x >= sec.zone) : [];
      const pool = waiting.length && this.dp.rand() < 0.6 ? waiting : live;
      const target = pool.reduce((a, b) => (b.targeted < a.targeted ? b : a), pool[Math.floor(this.dp.rand() * pool.length)]);
      target.targeted = this.stageT + this.dp.rand() * 3000;
      const cy = target.y - BODY_H / 2, warn = [1250, 1050, 900][this.d];
      this.lasers.push({ id: ++this.id, x0: Math.max(0, target.x - 9), x1: Math.min(this.course.W, target.x + 9), y0: cy - 0.45, y1: cy + 0.45, warn, live: 300, t: 0 });
      this.boss.act = 'laser'; this.boss.actT = 0; this.boss.angryT = 900;
      if (this.dp.rand() < 0.15) this.say('laser');
      this.laserCd = Math.max(350, Math.min(2200, 5500 / live.length)) * [1.15, 1, 0.85][this.d] * [1, 0.92, 0.82][this.section];
    }
    this.boss.angryT = Math.max(0, this.boss.angryT - dt);
  }
  /** spikes, laser gates and pits of the course */
  private hazards(x: FP) {
    if (x.y > H + 0.3) return this.fall(x);
    if (x.inv > 0) return;
    for (const z of this.course.zaps) if (Math.abs(x.x - (z.x + 0.5)) < HALF_W + 0.15 && inBand(x.y, z.y0, z.y1) && zapOn(z, this.stageT)) return this.hurt(x, Math.sign(x.x - z.x - 0.5) || -1);
    for (let tx = Math.floor(x.x - HALF_W); tx <= Math.floor(x.x + HALF_W); tx++) {
      if (this.course.grid[(GROUND - 1) * this.course.W + tx] === 2 && x.x + HALF_W > tx + 0.15 && x.x - HALF_W < tx + 0.85 && x.y > GROUND - 0.55) return this.hurt(x, 0);
    }
  }
  private fall(x: FP) {
    const s = safeSpot(this.course, x.x);
    x.x = s; x.y = GROUND; x.vx = 0; x.vy = 0; x.fix = true;
    this.hurt(x, 0, true);
  }
  private openGate() {
    const sec = this.course.sections[this.section];
    this.gates |= 1 << this.section;
    // nobody is left behind: the stragglers are pulled to the gate, the downed get up, everyone gets two hearts
    for (const x of this.fp.values()) {
      if (x.down) this.revive(x, sec.gateX - 2 - this.dp.rand() * 3, GROUND, false);
      else { x.hearts = Math.min(MAX_HEARTS, x.hearts + 2); if (x.x < sec.zone) { x.x = sec.gateX - 2 - this.dp.rand() * 4; x.y = GROUND; x.fix = true; } }
    }
    this.lasers = [];
    this.dp.log('fight.gate', { n: this.section + 1 });
    this.section++; this.sectionT = 0; this.laserCd = 2500;
    if (this.section >= this.course.sections.length) return this.rest();
    this.say(this.anyOf('what', 'together', 'slow'), true);
    this.dp.refresh();
  }
  private rest() {
    this.enter('rest');
    this.lasers = []; this.wave = -1; this.wall = null;
    let i = 0;
    for (const x of this.fp.values()) {
      x.down = false; x.problem = null; x.streak = 0; x.hearts = MAX_HEARTS; x.inv = 0;
      x.x = this.spawnX(i++); x.y = GROUND; x.vx = 0; x.vy = 0; x.fix = true;
    }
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
        for (const x of live) { x.inv = 0; this.hurt(x, 0); }
        this.breakShield(false);
      }
    } else {
      // attacks
      if (b.act === 'none') {
        b.next -= dt;
        if (b.next <= 0) this.attack();
      } else this.actTick(dt);
      b.minions -= dt;
      if (b.minions <= 0) this.summon();
    }
    this.minionsTick(dt, !!b.shield);
    this.pelletsTick(dt);
    for (const x of live) this.shoot(x, dt);
    this.pickupsTick(dt);
    for (const x of live) this.arenaHazards(x);
    // the second half and the shields
    if (!b.half && b.hp <= b.max / 2) { b.half = true; this.say('serious', true); this.dp.log('fight.half'); }
    if (!b.shield && b.shields < SHIELD_AT.length && b.hp > 0 && b.hp <= b.max * SHIELD_AT[b.shields]) this.raiseShield();
    if (b.hp <= 0) return this.win();
  }
  private attack() {
    const b = this.boss, w: [Act, number][] = b.half ? [['sweep', 3], ['slam', 2], ['wall', 3]] : [['sweep', 3], ['slam', 3]];
    const pool = w.filter(([a]) => a !== this.lastAct), sum = pool.reduce((s, [, n]) => s + n, 0);
    let r = this.dp.rand() * sum, act: Act = pool[0][0];
    for (const [a, n] of pool) { r -= n; if (r <= 0) { act = a; break; } }
    b.act = act; b.actT = 0; this.lastAct = act;
    if (act === 'sweep') {
      b.side = this.dp.rand() < 0.55 ? 'low' : 'high';
      const [y0, y1] = SWEEP[b.side];
      this.lasers.push({ id: ++this.id, x0: 0, x1: WALL_X, y0, y1, warn: [1300, 1100, 950][this.d], live: 350, t: 0 });
      if (this.dp.rand() < 0.3) this.say('laser');
    } else if (act === 'wall') {
      this.wall = { x: WALL_X - 0.5, gap: this.dp.rand() < 0.5 ? 'low' : 'high', warn: 1400 };
    }
  }
  private actTick(dt: number) {
    const b = this.boss; b.actT += dt;
    const done = () => { b.act = 'none'; b.next = [3200, 2600, 2100][this.d] * (b.half ? 0.8 : 1) * (0.85 + this.dp.rand() * 0.3); };
    if (b.act === 'sweep') { if (!this.lasers.length) done(); }
    else if (b.act === 'slam') {
      // the Admin crouches, then a shock wave runs along the floor: jump, or stand on a platform
      if (b.actT >= 800) { this.wave = this.wave < 0 ? WALL_X - 0.5 : this.wave - SLAM_SPEED * (dt / 1000); if (this.wave < 0.5) { this.wave = -1; done(); } }
    } else if (b.act === 'wall' && this.wall) {
      if (this.wall.warn > 0) this.wall.warn -= dt;
      else { this.wall.x -= WALL_SPEED * (dt / 1000); if (this.wall.x < 0.5) { this.wall = null; done(); } }
    } else done();
  }
  private summon() {
    const b = this.boss, n = this.alive().length, cap = Math.min(12, 3 + Math.ceil(n / 3));
    const want = b.half ? 3 + Math.floor(n / 10) : 1 + Math.min(2, Math.floor(n / 8)), hp = [6, 7, 8][this.d];
    for (let i = 0; i < want && this.minions.length < cap; i++) this.minions.push({ id: ++this.id, x: WALL_X - 1 - i * 0.9, hp, max: hp, fire: 1500 + i * 400, touch: 0, left: true });
    b.minions = b.half ? 11000 : 13000;
    this.say('getThem');
  }
  private minionsTick(dt: number, frozen: boolean) {
    if (frozen) return;
    const live = this.alive(), speed = [1.8, 2.2, 2.6][this.d] * (dt / 1000);
    for (const m of this.minions) {
      m.fire -= dt; m.touch -= dt;
      let t: FP | null = null, best = Infinity;
      for (const x of live) { const d = Math.abs(x.x - m.x); if (d < best) { best = d; t = x; } }
      if (!t) continue;
      const dx = t.x - m.x; m.left = dx < 0;
      if (Math.abs(dx) > 0.3) m.x = Math.max(1, Math.min(WALL_X - 0.6, m.x + Math.sign(dx) * Math.min(speed, Math.abs(dx))));
      for (const x of live) if (x.inv <= 0 && m.touch <= 0 && Math.abs(x.x - m.x) < 0.75 && inBand(x.y, GROUND - 1.1, GROUND)) { m.touch = 1200; this.hurt(x, Math.sign(x.x - m.x) || 1); }
      if (m.fire <= 0 && Math.abs(dx) < 12) { this.pellets.push({ x: m.x + Math.sign(dx) * 0.4, y: GROUND - 0.8, vx: Math.sign(dx) * 7, life: 4000 }); m.fire = [3200, 2800, 2400][this.d]; }
    }
  }
  private pelletsTick(dt: number) {
    const live = this.alive();
    this.pellets = this.pellets.filter((q) => {
      q.x += q.vx * (dt / 1000); q.life -= dt;
      if (q.life <= 0 || q.x < 0.6 || q.x > WALL_X) return false;
      for (const x of live) if (x.inv <= 0 && Math.abs(x.x - q.x) < HALF_W + 0.15 && inBand(x.y, q.y - 0.15, q.y + 0.15)) { this.hurt(x, Math.sign(q.vx)); return false; }
      return true;
    });
  }
  /** every living player fires on their own: at a small admin close by, else at the Admin himself */
  private shoot(x: FP, dt: number) {
    x.fire -= dt;
    if (x.fire > 0) return;
    const b = this.boss;
    let m: Minion | null = null, best = 10;
    for (const k of this.minions) { const d = Math.abs(k.x - x.x); if (d < best) { best = d; m = k; } }
    if (m) {
      m.hp--; this.shots.push([x.p.id, round(m.x), round(GROUND - 0.6)]);
      if (m.hp <= 0) {
        this.minions = this.minions.filter((k) => k !== m); x.stats.minions++; this.award(x);
        if (this.dp.rand() < 0.25) this.pickups.push({ id: ++this.id, x: m.x, kind: this.dp.rand() < 0.6 ? 0 : 1, life: 12000 });
      }
    } else if (!b.shield && b.hp > 0) {
      const near = x.x >= WALL_X - NEAR_BOSS ? 1.5 : 1, tired = b.fightT > (FIGHT_SECONDS[this.d] + 120) * 1000 ? 2.5 : b.fightT > (FIGHT_SECONDS[this.d] + 60) * 1000 ? 1.5 : 1;
      const dmg = near * tired;
      b.hp = Math.max(0, b.hp - dmg); x.stats.damage += dmg; this.award(x);
      this.shots.push([x.p.id, round(BOSS_X - 1 + this.dp.rand() * 2), round(GROUND - 4.5 - this.dp.rand() * 3)]);
    } else return;
    x.fire = x.power > 0 ? FIRE_MS / 2 : FIRE_MS;
  }
  private pickupsTick(dt: number) {
    const live = this.alive();
    this.pickups = this.pickups.filter((k) => {
      k.life -= dt; if (k.life <= 0) return false;
      for (const x of live) if (Math.abs(x.x - k.x) < 0.9 && x.y > GROUND - 1.6) {
        if (k.kind === 0) x.hearts = Math.min(MAX_HEARTS, x.hearts + 1); else x.power = POWER_MS;
        return false;
      }
      return true;
    });
  }
  private arenaHazards(x: FP) {
    if (x.inv > 0) return;
    if (this.wave >= 0 && Math.abs(x.x - this.wave) < 0.6 && x.y >= GROUND - 0.2) return this.hurt(x, -1);
    const w = this.wall;
    if (w && w.warn <= 0 && Math.abs(x.x - w.x) < HALF_W + 0.25) { const [z0, z1] = WALL_GAP[w.gap]; if (!(x.y - BODY_H >= z0 && x.y <= z1)) return this.hurt(x, -1); }
  }
  private raiseShield() {
    const b = this.boss, live = this.alive(), idx = b.shields;
    const max = Math.max(2, Math.ceil(Math.max(1, live.length) * SHIELD_SIZE[idx] * DIFF_K[this.d]));
    b.shield = { left: max, max, time: SHIELD_MS, idx };
    b.act = 'none'; this.lasers = []; this.wave = -1; this.wall = null; this.pellets = [];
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
  private breakShield(byClass: boolean) {
    const b = this.boss;
    b.shield = null; b.shields++; b.next = 2500;
    for (const x of this.fp.values()) if (x.problem?.kind === 'shield') x.problem = null;
    if (byClass) { this.say(this.anyOf('what', 'together'), true); this.dp.log('fight.shieldDown'); }
    this.dp.refresh();
  }

  // ───────────── lasers, hits, downs and rescues ─────────────
  private lasersTick(dt: number) {
    const live = this.alive();
    this.lasers = this.lasers.filter((l) => {
      l.t += dt;
      if (l.t >= l.warn + l.live) return false;
      if (l.t >= l.warn) for (const x of live) if (x.inv <= 0 && x.x + HALF_W > l.x0 && x.x - HALF_W < l.x1 && inBand(x.y, l.y0, l.y1)) this.hurt(x, 0);
      return true;
    });
  }
  private hurt(x: FP, dir: number, force = false) {
    if (x.down || (x.inv > 0 && !force)) return;
    x.hearts--; x.inv = INVULN_MS; x.hit = dir || (x.left ? 1 : -1);
    if (x.hearts <= 0) this.knockOut(x);
  }
  private knockOut(x: FP) {
    x.hearts = 0; x.down = true; x.streak = 0; x.rescue = 0; x.stats.downs++;
    // somebody who fell into a pit waits on the last flat spot, where friends can reach them
    x.downX = this.inArena() ? x.x : safeSpot(this.course, x.x + 0.6); x.downY = this.inArena() ? Math.min(x.y, GROUND) : GROUND;
    if (!this.inArena() && this.course.grid[GROUND * this.course.W + Math.floor(x.x)] !== 0 && x.y <= GROUND) { x.downX = x.x; x.downY = x.y; }
    x.problem = { key: ++this.key, kind: 'revive', q: this.dp.next(this.dp.difficulty(0)), lock: 0 };
    this.say(this.anyOf('oneDown', 'whoSaves'));
    this.dp.refresh(x.p);
    this.checkLost();
  }
  private revive(x: FP, px: number, py: number, line = true) {
    x.down = false; x.hearts = REVIVE_HEARTS; x.inv = 2000; x.problem = x.problem?.kind === 'revive' ? null : x.problem; x.streak = 0; x.rescue = 0;
    x.x = px; x.y = py; x.vx = 0; x.vy = 0; x.fix = true;
    if (this.boss.shield && !x.problem) x.problem = { key: ++this.key, kind: 'shield', q: this.dp.next(this.dp.difficulty(this.boss.shield.idx)), lock: 0 };
    if (line) this.say(this.anyOf('what', 'together'));
    this.dp.refresh(x.p);
  }
  private comeback(x: FP) {
    if (this.inArena()) this.revive(x, 2 + this.dp.rand() * 4, GROUND);
    else { const s = this.section ? this.course.sections[this.section - 1].gateX + 2 : this.course.start; this.revive(x, s + this.dp.rand() * 2, GROUND); }
  }
  /** a living friend standing next to a downed player brings them back */
  private rescues(dt: number) {
    const live = this.alive();
    for (const x of this.fp.values()) {
      if (!x.down) continue;
      let by: FP | null = null;
      for (const y of live) if (Math.hypot(y.x - x.downX, (y.y - x.downY) * 0.7) <= RESCUE_RANGE) { by = y; break; }
      if (by) { x.rescue += dt; x.rescuer = by; } else x.rescue = Math.max(0, x.rescue - dt / 2);
      if (x.rescue >= RESCUE_MS && x.rescuer) { x.rescuer.stats.rescues++; this.award(x.rescuer); this.dp.log('fight.rescue', { nick: x.rescuer.p.nick, who: x.p.nick }); this.revive(x, x.downX, x.downY); }
    }
  }
  private checkLost() {
    if (!['run', 'rest', 'fight'].includes(this.stage)) return;
    const on = this.all().filter((x) => x.p.connected);
    if (on.length && on.every((x) => x.down)) this.lose();
  }
  private win() {
    this.winner = 'class'; this.enter('portal');
    this.lasers = []; this.minions = []; this.pellets = []; this.wave = -1; this.wall = null; this.boss.shield = null; this.boss.act = 'none';
    for (const x of this.fp.values()) { if (x.problem?.kind === 'shield') x.problem = null; }
    this.say('beatMe', true); this.dp.log('fight.win');
  }
  private lose() {
    this.winner = 'boss'; this.enter('lost');
    this.lasers = []; this.wave = -1; this.wall = null; this.boss.act = 'none';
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
    const dx = x - s.x, dy = y - s.y;
    let ok = Math.abs(dx) <= RUN * dt * 1.5 + 0.6 && Math.abs(dy) <= PAD_V * dt * 1.4 + 0.9 && x > 0.2 && x < lv.W - 0.2 && y > -4;
    if (ok && y < H) ok = !boxHits(lv, this.gates, x, y);
    // no slipping through a closed gate between two reports
    if (ok && !this.inArena()) for (let i = 0; i < lv.gates.length; i++) { const g = lv.gates[i] + 0.5; if (!(this.gates & (1 << i)) && (s.x - g) * (x - g) < 0) ok = false; }
    if (!ok) { s.fix = true; s.moveAt = now; return { ok: false, error: 'bad_move' }; }
    if (Math.abs(dx) > 0.01) { s.left = dx < 0; s.movedAt = now; }
    s.x = x; s.y = y; s.vx = typeof vx === 'number' && Number.isFinite(vx) ? vx : 0; s.vy = typeof vy === 'number' && Number.isFinite(vy) ? vy : 0; s.moveAt = now;
    if (!this.inArena() && y > H + 0.3 && this.stage === 'run') this.fall(s);
    return { ok: true };
  }
  answer(p: GP, key: unknown, a: unknown): Ack<{ correct: boolean; done: boolean; right: unknown; explanation: Question['explanation']; streak: number }> {
    const s = this.fp.get(p.id), pr = s?.problem;
    if (!s || !pr || pr.key !== key || this.dp.paused() || this.stage === 'over') return { ok: false, error: 'too_late' };
    if (pr.lock > 0) return { ok: false, error: 'locked' };
    const q = pr.q, valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < (q.data.options?.length ?? 4) : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a);
    if (!valid) return { ok: false, error: 'bad_request' };
    const right = q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer;
    const correct = q.type === 'choice' ? a === q.data.correct : q.type === 'truefalse' ? a === q.data.truth : Math.abs((a as number) - q.data.answer!) < 1e-6;
    let done = false;
    if (!correct) {
      p.wrong++; this.answers.wrong++;
      if (pr.kind === 'revive') s.streak = 0;
      pr.lock = WRONG_LOCK_MS; pr.key = ++this.key; pr.q = this.dp.next(q.difficulty);
      this.dp.refresh(p);
      return { ok: true, correct, done, right, explanation: q.explanation, streak: s.streak };
    }
    p.correct++; this.answers.right++; s.stats.answers++;
    // every right answer of anybody hits a raised shield, also the answers of the downed
    if (this.boss.shield) { if (pr.kind === 'shield') s.stats.shield++; this.chipShield(); }
    if (pr.kind === 'revive') {
      s.streak++;
      if (s.streak >= REVIVE_STREAK) { done = true; const st = s.streak; this.comeback(s); this.award(s); return { ok: true, correct, done, right, explanation: q.explanation, streak: st }; }
      pr.key = ++this.key; pr.q = this.dp.next(this.dp.difficulty(0));
    } else if (s.problem) {
      if (this.boss.shield) { pr.key = ++this.key; pr.q = this.dp.next(this.dp.difficulty(this.boss.shield.idx)); } else { s.problem = null; done = true; }
    }
    this.award(s);
    this.dp.refresh(p);
    return { ok: true, correct, done, right, explanation: q.explanation, streak: s.streak };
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
    const b = this.boss, all = this.all();
    const t: FightTick = {
      n: this.ticks, st: this.stage, gt: Math.round(this.stageT), sec: this.section, gates: this.gates,
      left: this.stage === 'intro' ? INTRO_MS - this.stageT : this.stage === 'rest' ? REST_MS - this.stageT : this.stage === 'run' ? Math.max(0, SECTION_MIN[this.d] - this.sectionT) : null,
      ps: all.filter((x) => !x.down).map((x) => [x.p.id, round(x.x), round(x.y), (x.left ? F.LEFT : 0) | (Date.now() - x.movedAt < 250 ? F.MOVING : 0) | (Math.abs(x.vy) > 0.5 ? F.AIR : 0) | (x.inv > 0 ? F.INV : 0) | (x.power > 0 ? F.POWER : 0), x.hearts]),
      dn: all.filter((x) => x.down).map((x) => [x.p.id, round(x.downX), round(x.downY), round(x.rescue / RESCUE_MS)]),
      b: [Math.ceil(b.hp), b.max, b.shield ? b.shield.left : -1, b.shield ? b.shield.max : 0, FACES.indexOf(this.face()), ACTS.indexOf(b.shield ? 'shield' : b.act), Math.round(b.actT), b.half ? 1 : 0],
      lz: this.lasers.map((l) => [l.id, round(l.x0), round(l.x1), round(l.y0), round(l.y1), l.t >= l.warn ? 1 : 0, round(Math.min(1, l.t / l.warn))]),
      wave: this.wave < 0 ? -1 : round(this.wave), wall: this.wall ? [round(this.wall.x), this.wall.gap === 'low' ? 0 : 1, this.wall.warn > 0 ? 1 : 0] : null,
      mn: this.minions.map((m) => [m.id, round(m.x), GROUND, round(m.hp / m.max), m.left ? 1 : 0]),
      pe: this.pellets.map((q) => [round(q.x), round(q.y)]), sh: this.shots,
      pk: this.pickups.map((k) => [k.id, round(k.x), GROUND - 0.5, k.kind]),
      say: this.sayId, sayN: this.sayN,
    };
    this.dp.broadcast('fight', t);
    for (const x of all) {
      if (!x.p.socketId || (!x.fix && !x.hit)) continue;
      this.dp.toPlayer(x.p.socketId, 'fme', { fix: x.fix ? [x.x, x.y] : undefined, hit: x.hit || undefined });
      x.fix = false; x.hit = 0;
    }
  }
  private problemView(s: FP): FightProblem | null {
    const pr = s.problem; if (!pr) return null;
    return { key: pr.key, kind: pr.kind, text: pr.q.text, type: pr.q.type, options: pr.q.data.options, locked: Math.ceil(pr.lock / 1000), streak: s.streak, need: REVIVE_STREAK };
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
