/**
 * Zombie Outbreak: Bastion 9.
 *
 * 20 to 65 players, bots fill the base to 100. A few players are secretly infected (one per 20) and have
 * three lives; everybody else has one. Every action is a maths problem answered on the phone: a task, a
 * shipment order, a shot, a repair. The game has a fixed shape, so it never loops:
 *   briefing → three shifts, each followed by a wave of the horde → the traitor vote → the assault on the
 *   Hive Core → the ending. About seven minutes.
 * Shifts rotate roles. Whoever skips their shift's job sits out the next wave until they solve five problems.
 * The server owns everything; phones and the big screen only draw what it says. Secrets stay secret:
 * nobody but the zombie learns who is infected until a shot or the vote shows it.
 */
import type { Ack, Avatar, Difficulty, Question } from '../../shared/types.ts';
import {
  ALERT_MS, BARRIER_MAX, BITE_CD, CIVILIAN_OK, COUNTRIES, DROPS_AT, LOCK_MS, MAX_CANNONS, MAX_ITEMS, MAX_TANKS, MSG, PUNISH_N, ROLE_SHARE, ROLES,
  SHIFT_NEED, STATIONS, STUN_MS, SUPPLIES, travelMs, TWISTS, WAVE_AT, WAVES, WORK_AT, Z_PER_ZOMBIE, Z_TIMES, Z_TOTAL, ZONE, zEmptyStats,
  type ActKind, type BossLine, type Item, type MsgKind, type Role, type Stage, type Station, type Supply, type Twist, type ZEvent, type ZHorde,
  type ZPlayerPub, type ZView, type ZWorld,
} from '../../shared/zombie.ts';
import type { GP } from './types.ts';

export const Z_TICK = 250;
/** a bot does about a third of what a person does, so the class always decides the game */
export const BOT_W = 0.35;
/** the horde's strength per wave, in hit points per (weighted) human */
const WAVE_HP = [1.7, 2.3, 2.9];
const SPAWN_MS = 18000, START_D = 55, SPEED = [3.2, 2.1, 5.2], HP = [1, 3, 1];
const CORE_PER_HUMAN = 7;

interface ZP {
  id: string; nick: string; avatar: Avatar; bot: boolean; gp: GP | null;
  role: Role; prevRole: Role | null; at: Station; to: Station | null; arrive: number;
  side: 'human' | 'zombie'; lives: number; shown: 'human' | 'zombie' | 'dead'; first: boolean;
  alertUntil: number; lockUntil: number; stunUntil: number;
  q: { key: number; q: Question } | null;
  shiftRight: number; shiftDone: boolean; punish: number; benched: boolean;
  items: Item[]; target: string | null; charges: number; zRight: number; biteAt: number; msgAt: number;
  voted: string | null; stats: ReturnType<typeof zEmptyStats>; points: number; botNext: number; botAcc: number;
}
type Step = { st: Stage; w?: number; line?: BossLine };
export interface ZombieDeps {
  seed: number; difficulty(step: number): Difficulty; next(level: Difficulty): Question;
  toPlayer(socketId: string, event: string, data: unknown): void;
  broadcast(event: string, data: unknown): void;
  refresh(p?: GP): void; over(): void; paused(): boolean; rand(): number;
  log(key: string, params?: Record<string, string | number>): void;
}

export class Zombie {
  stage: Stage = 'brief'; stageT = 0; clock = 0; wave = 0; steps: Step[] = []; stepI = 0; line: BossLine | null = 'intro';
  zs = new Map<string, ZP>(); ids: string[] = [];
  twists: Twist[] = []; twist: Twist | null = null;
  barrier = BARRIER_MAX; ammo = 30; tanks = 1; cannons = 3; broken = 0; power = true; powerGot = 0; flareMs = 0;
  horde: (ZHorde & { born: number })[] = []; hordeBudget = 0; hordeSpawned = 0; hordeId = 0; breachT = 0;
  core = 0; coreMax = 0;
  supply: Supply = 'ammo'; country: string | null = null; rightCountry = ''; countries: string[] = []; intel = 0; intelNeed = 6; clueGot = 0; clueAt = 0;
  order = 0; drops: { at: number; crates: number; type: Supply }[] = []; dropDone = new Set<number>();
  clues: { key: string; params: Record<string, string | number> }[] = [];
  votes = new Map<string, string>(); winner: 'humans' | 'zombies' | null = null;
  answers = { right: 0, wrong: 0 };
  /** how fast the first zombies charge a bite, so their total strength follows the size of the class */
  biteRate = 1;
  private events: ZEvent[] = []; private key = 0; private itemId = 0; private timer: NodeJS.Timeout | null = null; private at = Date.now();
  private rosterDirty = true; private playersDirty = true; private playersAt = 0;

  constructor(players: GP[], private dp: ZombieDeps) {
    const real = players.map((p) => this.make(p.id, p.nick, p.avatar, p));
    // bots carry no name: a name above somebody means a real player
    for (let i = real.length; i < Z_TOTAL; i++) this.make(`bot${i}`, '', botAvatar(this.dp.rand), null);
    this.assignRoles(true);
    // one secret zombie per 20 people; with very few people a bot carries the infection so a test still works
    const people = [...this.zs.values()].filter((z) => !z.bot), pool = people.length >= 3 ? people : [...this.zs.values()].filter((z) => z.bot);
    const n = Math.max(1, Math.round(Math.max(people.length, 1) / Z_PER_ZOMBIE));
    for (const z of this.shuffle(pool).slice(0, n)) { z.side = 'zombie'; z.lives = 3; z.first = true; }
    this.biteRate = Math.max(1, people.length) / Z_PER_ZOMBIE / n;
    const pick = this.shuffle([...TWISTS]); this.twists = pick.slice(0, 2);
    this.steps = [{ st: 'brief', line: 'intro' }];
    for (let w = 1; w <= WAVES; w++) {
      this.steps.push({ st: 'work', w }, { st: 'scene', w, line: w === 1 ? 'wave' : `tw.${this.twists[w - 2]}` as BossLine }, { st: 'wave', w });
      if (w < WAVES) this.steps.push({ st: 'scene', w, line: 'shift' });
    }
    this.steps.push({ st: 'scene', line: 'traitor' }, { st: 'traitor' }, { st: 'scene', line: 'core' }, { st: 'core' }, { st: 'over' });
  }
  private make(id: string, nick: string, avatar: Avatar, gp: GP | null) {
    const z: ZP = {
      id, nick, avatar, bot: !gp, gp, role: 'civilian', prevRole: null, at: 'yard', to: null, arrive: 0, side: 'human', lives: 1, shown: 'human', first: false,
      alertUntil: 0, lockUntil: 0, stunUntil: 0, q: null, shiftRight: 0, shiftDone: false, punish: 0, benched: false,
      items: [], target: null, charges: 0, zRight: 0, biteAt: -1e9, msgAt: -1e9, voted: null, stats: zEmptyStats(), points: 0, botNext: 0, botAcc: 0.7,
    };
    if (gp) gp.data = { points: 0 };
    this.zs.set(id, z); this.ids.push(id); this.rosterDirty = true;
    return z;
  }
  private shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.dp.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  private all() { return [...this.zs.values()]; }
  private real() { return this.all().filter((z) => !z.bot); }
  private alive(z: ZP) { return z.shown !== 'dead'; }
  private humans() { return this.all().filter((z) => z.side === 'human'); }
  /** people count fully, bots a third: how strong the horde, the core and the jobs should be */
  weighted(list = this.humans()) { return list.reduce((s, z) => s + (z.bot ? BOT_W : 1), 0); }

  // ───────────── roles ─────────────
  /** shares by largest remainder, people and bots each on their own, so the class gets every role */
  private split(n: number): Role[] {
    const raw = ROLES.map((r) => ({ r, x: n * ROLE_SHARE[r] })), out: Role[] = [];
    for (const { r, x } of raw) for (let i = 0; i < Math.floor(x); i++) out.push(r);
    const rest = raw.sort((a, b) => (b.x % 1) - (a.x % 1));
    for (let i = 0; out.length < n; i++) out.push(rest[i % rest.length].r);
    return out;
  }
  private assignRoles(first: boolean) {
    for (const group of [this.real(), this.all().filter((z) => z.bot)]) {
      const list = group.filter((z) => this.alive(z)); if (!list.length) continue;
      const roles = this.shuffle(this.split(list.length));
      list.forEach((z, i) => { z.prevRole = first ? null : z.role; z.role = roles[i]; });
      // a new shift means a new job: swap away anybody who got the same role again
      if (!first) for (const z of list) if (z.role === z.prevRole) { const o = list.find((y) => y.role !== z.role && y.prevRole !== z.role && z.prevRole !== y.role); if (o) [z.role, o.role] = [o.role, z.role]; }
    }
  }

  // ───────────── the clock ─────────────
  start() { this.at = Date.now(); this.timer = setInterval(() => this.tick(), Z_TICK); this.enterStep(0); }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
  end() { this.stop(); this.stage = 'over'; }
  join(p: GP) {
    if (p.bot) return; // the room's fill bots: the base has its own
    if (this.zs.has(p.id)) { const z = this.zs.get(p.id)!; z.gp = p; return; }
    // a newcomer takes the place of a bot, so the base stays at 100
    const bot = this.all().find((z) => z.bot && z.side === 'human' && this.alive(z));
    const z = this.make(p.id, p.nick, p.avatar, p);
    if (bot) { z.role = bot.role; z.at = bot.at; this.zs.delete(bot.id); this.ids = this.ids.filter((x) => x !== bot.id); }
    this.newQ(z); this.dp.refresh(p);
  }
  remove(p: GP) { const z = this.zs.get(p.id); if (z) z.gp = null; }
  /** the time a stage lasts, scaled for tests */
  private dur(st: Stage) { return Z_TIMES[st]; }
  private tick(dt = Math.min(500, Date.now() - this.at)) {
    this.at = Date.now();
    if (this.dp.paused() || this.overCalled) return;
    this.step(dt);
  }
  /** one step of game time; tests call this directly */
  step(dt: number) {
    this.clock += dt; this.stageT += dt; this.flareMs = Math.max(0, this.flareMs - dt);
    for (const z of this.zs.values()) if (z.to && this.clock >= z.arrive) { z.at = z.to; z.to = null; this.playersDirty = true; this.newQ(z); this.refresh(z); }
    if (this.stage === 'work') this.workTick();
    if (this.stage === 'wave') this.waveTick(dt);
    if (this.stage === 'core') this.coreTick(dt);
    this.botsTick();
    if (this.isOver()) { if (this.stageT >= this.dur('over') && !this.overCalled) { this.overCalled = true; this.send(); this.dp.over(); } return this.send(); }
    if (this.stageT >= this.dur(this.stage)) this.nextStep();
    else if (this.stage === 'wave' && this.hordeSpawned >= this.hordeBudget - 1e-6 && !this.horde.length && this.stageT > 8000) this.nextStep(); // a beaten wave ends early
    if (this.stage !== 'over') this.checkEnd();
    this.send();
  }
  private nextStep() { this.enterStep(this.stepI + 1); }
  private enterStep(i: number) {
    const prev = this.stage;
    this.stepI = Math.min(i, this.steps.length - 1); const s = this.steps[this.stepI];
    this.stage = s.st; this.stageT = 0; this.line = s.line ?? null;
    if (prev === 'wave') this.endWave();
    if (prev === 'traitor') this.closeVote();
    if (s.st === 'work') this.startWork(s.w!);
    if (s.st === 'wave') this.startWave(s.w!);
    if (s.st === 'traitor') { this.votes.clear(); for (const z of this.zs.values()) z.voted = null; }
    if (s.st === 'core') this.startCore();
    if (s.st === 'over') this.finish();
    for (const z of this.zs.values()) { this.newQ(z); }
    this.playersDirty = true; this.dp.refresh();
  }
  private checkEnd() {
    const zLeft = this.all().filter((z) => z.side === 'zombie' && this.alive(z)).length, hLeft = this.humans().length;
    if (!zLeft) { this.winner = 'humans'; this.dp.log('z.allDead'); this.goOver('win'); }
    else if (!hLeft) { this.winner = 'zombies'; this.dp.log('z.allInfected'); this.goOver('lose'); }
  }
  private goOver(line: BossLine) { this.stage = 'over'; this.stageT = 0; this.line = line; this.stepI = this.steps.length - 1; this.finish(); this.playersDirty = true; this.dp.refresh(); }
  private finishedOnce = false; overCalled = false;
  isOver() { return this.stage === 'over'; }
  private finish() {
    if (this.finishedOnce) return; this.finishedOnce = true;
    this.winner ??= 'zombies';
    if (!this.line || this.line === 'core') this.line = this.winner === 'humans' ? 'win' : 'lose';
    for (const z of this.zs.values()) { z.q = null; if ((z.side === 'human') === (this.winner === 'humans')) z.points += 100; if (z.gp) z.gp.data = { points: z.points }; }
    this.dp.log(this.winner === 'humans' ? 'z.humansWin' : 'z.zombiesWin');
  }

  // ───────────── shifts ─────────────
  private startWork(w: number) {
    this.wave = w; this.twist = null; this.power = true;
    if (w > 1) this.assignRoles(false);
    this.supply = SUPPLIES[Math.floor(this.dp.rand() * SUPPLIES.length)];
    this.countries = this.shuffle([...COUNTRIES]).slice(0, 4); this.rightCountry = this.countries[Math.floor(this.dp.rand() * 4)]; this.country = null;
    const intelW = this.weighted(this.all().filter((z) => z.role === 'intel' && z.side === 'human' && this.alive(z)));
    this.intel = 0; this.intelNeed = Math.ceil(4 + intelW * 1.4); this.clueGot = 0; this.clueAt = this.intelNeed + 4;
    this.order = 0; this.drops = DROPS_AT.map((at) => ({ at, crates: 0, type: this.supply })); this.dropDone.clear();
    for (const z of this.zs.values()) { z.shiftRight = 0; z.shiftDone = false; z.target = null; if (this.alive(z)) this.goTo(z, WORK_AT[z.role]); }
    this.dp.log('z.shift', { n: w });
  }
  private workTick() {
    // a drop lands: everything ordered since the last one, at most four crates
    this.drops.forEach((d, i) => {
      if (this.stageT >= d.at && !this.dropDone.has(i)) {
        this.dropDone.add(i); d.crates = Math.min(4, Math.floor(this.order / 3)); this.order -= d.crates * 3;
        if (d.crates) { this.events.push({ k: 'crate', n: d.crates }); this.dp.log('z.drop', { n: d.crates }); }
        for (const z of this.zs.values()) if (z.at === 'drop') { this.newQ(z); this.refresh(z); }
      }
    });
  }
  /** crates waiting at the drop zone right now */
  private cratesWaiting() { return this.drops.reduce((s, d, i) => s + (this.dropDone.has(i) ? d.crates : 0), 0); }
  private takeCrate(z: ZP) {
    const d = this.drops.find((x, i) => this.dropDone.has(i) && x.crates > 0); if (!d) return false;
    d.crates--; z.stats.crates++; z.points += 30;
    this.applySupply(d.type, z.bot ? BOT_W : 1);
    // a crate sometimes holds something for the pocket: a key to the archive, a flare, a laser cell
    if (!z.bot && this.dp.rand() < 0.35) { const r = this.dp.rand(); this.give(z, { kind: r < 0.4 ? 'key' : r < 0.8 ? 'flare' : 'cell' }); }
    this.events.push({ k: 'crate', a: z.id });
    return true;
  }
  private applySupply(t: Supply, w: number) {
    if (t === 'ammo') this.ammo += 8 * w;
    if (t === 'barrier') this.barrier = Math.min(BARRIER_MAX, this.barrier + 22 * w);
    if (t === 'cannon' && this.dp.rand() < w + 0.01) this.cannons = Math.min(MAX_CANNONS, this.cannons + 1);
    if (t === 'tank' && this.dp.rand() < w + 0.01) this.tanks = Math.min(MAX_TANKS, this.tanks + 1);
  }

  // ───────────── waves ─────────────
  private startWave(w: number) {
    this.twist = w === 1 ? null : this.twists[w - 2];
    const hp = WAVE_HP[w - 1] * this.weighted() * (this.twist === 'rush' ? 0.85 : 1);
    this.hordeBudget = hp; this.hordeSpawned = 0; this.horde = []; this.breachT = 0;
    this.power = this.twist !== 'power'; this.powerGot = 0; this.broken = this.twist === 'breakdown' ? this.tanks : 0;
    // whoever skipped their shift's job sits this wave out until they have solved five problems
    for (const z of this.zs.values()) {
      if (!this.alive(z)) continue;
      if (!z.shiftDone && !z.bot) { z.benched = true; z.punish = PUNISH_N; }
      const at = WAVE_AT[z.role]; if (!at.includes(z.at)) this.goTo(z, z.bot ? at[Math.floor(this.dp.rand() * at.length)] : at[0]);
    }
    this.dp.log('z.wave', { n: w });
  }
  private spawn(dt: number) {
    if (this.hordeSpawned >= this.hordeBudget) return;
    const rate = this.hordeBudget / SPAWN_MS * dt; let budget = rate;
    while (budget > 0 && this.hordeSpawned < this.hordeBudget) {
      const r = this.dp.rand(), brute = this.twist === 'night' ? 0.3 : 0.15, run = this.twist === 'rush' ? 0.6 : 0.15;
      const kind = (r < brute ? 1 : r < brute + run ? 2 : 0) as 0 | 1 | 2;
      this.horde.push({ id: ++this.hordeId, d: START_D + this.dp.rand() * 15, hp: HP[kind], kind, born: this.clock });
      this.hordeSpawned += HP[kind]; budget -= HP[kind];
    }
  }
  private waveTick(dt: number) {
    this.spawn(dt);
    const slow = this.twist === 'storm' ? 0.8 : 1;
    let atWall = 0;
    for (const h of this.horde) { h.d = Math.max(0, h.d - SPEED[h.kind] * slow * dt / 1000); if (h.d <= 0) atWall += h.kind === 1 ? 2.5 : 1; }
    if (atWall) { const before = this.barrier; this.barrier = Math.max(0, this.barrier - atWall * 0.25 * dt / 1000); if (before > 0 && this.barrier <= 0) { this.events.push({ k: 'breach' }); this.dp.log('z.breach'); } }
    // through the breach: every 3 s the horde takes one (two, if 30 are at the wall) of those outside who were not paying attention
    if (this.barrier <= 0 && atWall) {
      this.breachT += dt;
      if (this.breachT >= 3000) {
        this.breachT = 0;
        const n = atWall > 30 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const prey = this.humans().filter((z) => ZONE[z.at] !== 'under' && !z.to && this.clock >= z.alertUntil);
          if (!prey.length) break;
          const v = prey[Math.floor(this.dp.rand() * prey.length)];
          this.infect(v, null, true);
          const eater = this.horde.find((h) => h.d <= 0); if (eater) this.horde = this.horde.filter((h) => h !== eater);
        }
      }
    }
    // tanks and cannons with a crew fire by themselves now and then
    const crew = this.all().filter((z) => z.at === 'guns' && z.side === 'human' && !z.to && !z.benched).length;
    if (crew && this.ammo >= 1 && this.dp.rand() < dt / 2500) { this.ammo -= 1; this.damage(1.5 * this.fogK(), 2); this.events.push({ k: 'heavy', b: 'auto' }); }
  }
  private fogK() { return (this.twist === 'fog' || this.twist === 'night') && this.flareMs <= 0 ? 0.5 : 1; }
  /** damage to the horde: the nearest first, `splash` of them at once */
  private damage(dmg: number, splash = 1) {
    const near = [...this.horde].sort((a, b) => a.d - b.d).slice(0, splash);
    for (const h of near) h.hp -= dmg / splash;
    const dead = this.horde.filter((h) => h.hp <= 0.001); if (dead.length) this.horde = this.horde.filter((h) => h.hp > 0.001);
    return dead.length;
  }
  private endWave() {
    if (this.horde.length) this.dp.log('z.retreat', { n: this.horde.length });
    this.horde = []; this.broken = 0; this.power = true;
    for (const z of this.zs.values()) { if (!z.punish) z.benched = false; }
  }

  // ───────────── the Hive Core ─────────────
  private startCore() {
    // the core is as strong as the humans left, less what the zombies will heal: fair at any size of class
    const zw = this.weighted(this.all().filter((z) => z.side === 'zombie' && this.alive(z)));
    this.coreMax = Math.ceil(Math.max(CORE_PER_HUMAN * 0.5 * this.weighted(), CORE_PER_HUMAN * this.weighted() - 4 * zw)); this.core = this.coreMax;
    for (const z of this.zs.values()) if (this.alive(z) && z.bot) this.goTo(z, 'field');
  }
  private coreTick(dt: number) {
    if (this.ammo > 0 && this.dp.rand() < dt / 1000) { this.core -= (this.tanks * 0.5 + this.cannons * 0.3); this.ammo = Math.max(0, this.ammo - 0.5); this.events.push({ k: 'heavy', b: 'core' }); }
    if (this.core <= 0) { this.core = 0; this.winner = 'humans'; this.dp.log('z.coreDown'); this.goOver('win'); }
  }

  // ───────────── moving ─────────────
  private goTo(z: ZP, st: Station) {
    if (z.at === st && !z.to) return;
    const from = z.to ?? z.at; z.to = st; z.arrive = this.clock + travelMs(from, st); if (!z.punish) z.q = null; this.playersDirty = true;
  }
  go(p: GP, st: unknown): Ack {
    const z = this.zs.get(p.id);
    if (!z || !STATIONS.includes(st as Station) || !this.alive(z) || this.stage === 'over') return { ok: false, error: 'not_now' };
    if (z.role === 'civilian' && z.side === 'human' && (st === 'drop' || st === 'logistics') && !(this.stage === 'core')) return { ok: false, error: 'not_allowed' };
    if (st === 'field' && this.stage !== 'core') return { ok: false, error: 'not_now' };
    this.goTo(z, st as Station); this.refresh(z); return { ok: true };
  }

  // ───────────── what a right answer does ─────────────
  actFor(z: ZP): ActKind | null {
    if (!this.alive(z)) return null;
    // the five problems of a skipped shift can be solved anywhere, also on the way
    if (z.punish > 0 && this.stage !== 'brief' && this.stage !== 'over') return 'punish';
    if (z.to) return null;
    const st = this.stage, at = z.at;
    if (st === 'brief' || st === 'scene' || st === 'over' || st === 'traitor') return null;
    if (at === 'archive' && z.items.some((i) => i.kind === 'key')) return 'archive';
    if (st === 'core') return at === 'field' ? 'core' : null;
    if (st === 'work') {
      if (z.role === 'civilian') return CIVILIAN_OK.includes(at) ? 'help' : null;
      if (at !== WORK_AT[z.role]) return null;
      return z.role === 'courier' && this.cratesWaiting() ? 'carry' : 'task';
    }
    // a wave
    const gun = z.role === 'warrior' || z.role === 'courier';
    if (gun && z.target && !z.benched) return 'shoot';
    if (z.role === 'warrior') return at === 'barrier' ? 'shoot' : at === 'guns' ? 'heavy' : at === 'cameras' && this.power ? 'shoot' : null;
    if (z.role === 'intel') return at === 'intel' ? (this.power ? 'scan' : 'power') : null;
    if (z.role === 'logistics') return at === 'barrier' ? 'repair' : null;
    if (z.role === 'courier') return at === 'drop' || at === 'yard' ? 'carry' : null;
    return at === 'guns' ? 'help' : at === 'barrier' ? 'repair' : null;
  }
  private newQ(z: ZP) {
    if (z.bot) return;
    const act = this.actFor(z);
    z.q = act ? { key: ++this.key, q: this.dp.next(this.dp.difficulty(Math.max(0, this.wave - 1))) } : null;
  }
  answer(p: GP, key: unknown, a: unknown): Ack<{ correct: boolean; right: unknown; explanation: Question['explanation']; effect: string | null }> {
    const z = this.zs.get(p.id), pr = z?.q;
    if (!z || !pr || pr.key !== key || this.dp.paused() || this.stage === 'over') return { ok: false, error: 'too_late' };
    if (this.clock < z.lockUntil || this.clock < z.stunUntil) return { ok: false, error: 'locked' };
    const q = pr.q, valid = q.type === 'choice' ? Number.isInteger(a) && (a as number) >= 0 && (a as number) < (q.data.options?.length ?? 4) : q.type === 'truefalse' ? typeof a === 'boolean' : typeof a === 'number' && Number.isFinite(a);
    if (!valid) return { ok: false, error: 'bad_request' };
    const right = q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer;
    const correct = q.type === 'choice' ? a === q.data.correct : q.type === 'truefalse' ? a === q.data.truth : Math.abs((a as number) - q.data.answer!) < 1e-6;
    let effect: string | null = null;
    if (correct) { p.correct++; this.answers.right++; z.stats.right++; z.points += 10; z.alertUntil = this.clock + ALERT_MS; effect = this.apply(z, this.actFor(z)); }
    else { p.wrong++; this.answers.wrong++; z.stats.wrong++; z.lockUntil = this.clock + LOCK_MS; }
    this.newQ(z); this.refresh(z);
    return { ok: true, correct, right, explanation: q.explanation, effect };
  }
  /** a right answer at work; returns a short code the phone turns into words */
  private apply(z: ZP, act: ActKind | null): string | null {
    const w = z.bot ? BOT_W : 1, zombie = z.side === 'zombie';
    if (!act) return null;
    if (act === 'punish') { z.punish--; if (!z.punish) { z.benched = false; return 'free'; } return 'punish'; }
    if (zombie) {
      // the infected look busy, but their work quietly undoes the base; it charges their bite instead
      z.zRight++; z.charges = Math.min(2, z.charges + (z.bot ? 0.25 : z.first ? 0.5 * this.biteRate : 1 / 3));
      if (act === 'task' && z.at === 'intel') this.intel = Math.max(0, this.intel - 0.3 * w);
      if (act === 'task' && z.at === 'armory') this.ammo = Math.max(0, this.ammo - 0.5 * w);
      if (act === 'task' && z.at === 'logistics') this.order = Math.max(0, this.order - 0.5 * w);
      if (act === 'repair') this.barrier = Math.max(0, this.barrier - 0.6 * w);
      if (act === 'core') { this.core = Math.min(this.coreMax, this.core + 0.8 * w); return 'heal'; }
      if (act === 'shoot' && z.target) return this.shootSuspect(z);
      if (act === 'archive') return this.archive(z);
      return 'charge';
    }
    if (this.stage === 'work' && (z.at === WORK_AT[z.role] || (z.role === 'civilian' && CIVILIAN_OK.includes(z.at)))) { z.shiftRight++; if (z.shiftRight >= SHIFT_NEED && !z.shiftDone) { z.shiftDone = true; } }
    switch (act) {
      case 'archive': return this.archive(z);
      case 'task':
        if (z.at === 'intel') return this.intelGain(z, w);
        if (z.at === 'logistics') { this.order += (this.country ? 2 : 1) * w; return this.country ? 'order2' : 'order'; }
        if (z.at === 'armory') { this.ammo += w; return 'ammo'; }
        return 'guard';
      case 'help':
        if (z.at === 'intel') return this.intelGain(z, w * 0.5);
        if (z.at === 'armory' || z.at === 'guns') { this.ammo += w * (this.stage === 'wave' ? 1 : 0.5); return 'ammo'; }
        if (z.at === 'barrier') { this.barrier = Math.min(BARRIER_MAX, this.barrier + 1.5 * w); return 'repair'; }
        if (z.at === 'lounge') return this.rumor(z);
        return 'guard';
      case 'carry':
        if (z.at === 'drop' && this.takeCrate(z)) return 'crate';
        if (this.stage === 'wave') { this.ammo += w; return 'ammo'; }
        return 'guard';
      case 'shoot': {
        if (z.target) return this.shootSuspect(z);
        const k = (z.at === 'cameras' ? 1.2 : 1) * (this.twist === 'storm' ? 0.7 : 1) * (this.twist === 'night' && this.flareMs <= 0 ? 0.6 : 1);
        z.stats.shots++; const kills = this.damage(k * w); z.points += kills * 5;
        this.events.push({ k: 'shot', a: z.id, n: kills }); return kills ? 'kill' : 'hit';
      }
      case 'heavy': {
        z.stats.shots++;
        if (this.ammo < 1) { const kills = this.damage(0.6 * w); this.events.push({ k: 'shot', a: z.id, n: kills }); return 'noammo'; }
        this.ammo -= 1;
        const tank = this.tanks - this.broken > 0 && this.dp.rand() < (this.tanks - this.broken) / Math.max(1, this.tanks - this.broken + this.cannons);
        const kills = this.damage((tank ? 4 : 2.6) * w * this.fogK(), tank ? 3 : 2); z.points += kills * 5;
        this.events.push({ k: 'heavy', a: z.id, b: tank ? 'tank' : 'cannon', n: kills }); return tank ? 'tank' : 'cannon';
      }
      case 'repair':
        if (this.broken > 0 && z.at === 'guns') { this.broken--; return 'fixed'; }
        this.barrier = Math.min(BARRIER_MAX, this.barrier + 2 * w); this.events.push({ k: 'repair', a: z.id }); return 'repair';
      case 'power':
        this.powerGot += w; if (this.powerGot >= Math.ceil(3 + this.weighted(this.all().filter((x) => x.role === 'intel' && x.side === 'human')) * 0.4)) { this.power = true; this.dp.log('z.power'); return 'power'; }
        return 'wires';
      case 'scan': return this.intelGain(z, w);
      case 'core': { const k = (z.role === 'warrior' ? 1.5 : 1) * w; this.core -= k; this.events.push({ k: 'core', a: z.id }); return 'core'; }
    }
    return null;
  }
  private intelGain(z: ZP, w: number) {
    this.intel += w;
    if (!this.country && this.intel >= this.intelNeed) { this.country = this.rightCountry; this.dp.log('z.supplier', { c: this.country, s: this.supply }); return 'found'; }
    // after the supplier, Intel's work turns up clues about the infected: fewer and fewer, at most three a shift
    if (this.country && this.intel >= this.clueAt && this.clueGot < 3) { this.clueGot++; this.clueAt = this.intel + 4 + this.clueGot * 3; const c = this.clue(1); if (c) { this.clues.push(c); this.events.push({ k: 'clue' }); if (!z.bot) { this.give(z, { kind: 'clue', key: c.key, params: c.params }); z.stats.clues++; z.points += 20; } return 'clue'; } }
    return 'intel';
  }
  /** a true fact about one hidden zombie; `trust` below 1 makes it a rumour that may be wrong */
  private clue(trust: number): { key: string; params: Record<string, string | number> } | null {
    const hidden = this.all().filter((z) => z.side === 'zombie' && z.shown === 'human');
    if (!hidden.length) return null;
    let z = hidden[Math.floor(this.dp.rand() * hidden.length)];
    if (this.dp.rand() > trust) { const any = this.all().filter((x) => this.alive(x) && x.shown === 'human'); z = any[Math.floor(this.dp.rand() * any.length)]; }
    const kinds = ['letter', 'role', 'char', 'hat', 'glasses', 'where'].filter((k) => k !== 'letter' || z.nick.trim()), k = kinds[Math.floor(this.dp.rand() * kinds.length)];
    const type = ['kid', 'teen'].includes(z.avatar.char) ? 'person' : ['robot', 'alien', 'astronaut', 'dragon', 'yeti', 'unicorn'].includes(z.avatar.char) ? 'fantasy' : 'animal';
    if (k === 'letter') return { key: 'letter', params: { x: z.nick.trim()[0]?.toUpperCase() ?? '?' } };
    if (k === 'role') return { key: 'role', params: { x: z.role } };
    if (k === 'char') return { key: 'char', params: { x: type } };
    if (k === 'hat') return { key: z.avatar.hat === 'none' ? 'nohat' : 'hat', params: {} };
    if (k === 'glasses') return { key: z.avatar.glasses === 'none' ? 'noglasses' : 'glasses', params: {} };
    return { key: 'where', params: { x: z.to ?? z.at } };
  }
  private rumorN = new Map<string, number>();
  private rumor(z: ZP) {
    const n = (this.rumorN.get(z.id) ?? 0) + 1; this.rumorN.set(z.id, n);
    if (n % 4 || z.bot) return 'talk';
    const c = this.clue(0.7); if (c) this.give(z, { kind: 'clue', key: c.key, params: { ...c.params, rumor: 1 } });
    return 'rumor';
  }
  private archive(z: ZP) {
    const i = z.items.findIndex((x) => x.kind === 'key'); if (i < 0) return null;
    z.items.splice(i, 1);
    // the Boss's own file: two facts about the same zombie at once
    const hidden = this.all().filter((x) => x.side === 'zombie' && x.shown === 'human');
    if (!hidden.length) return 'empty';
    const t = hidden[Math.floor(this.dp.rand() * hidden.length)];
    this.give(z, { kind: 'clue', key: 'secret', params: { x: t.nick.trim()[0]?.toUpperCase() ?? '?', r: t.role } });
    z.stats.clues++; z.points += 40; return 'secret';
  }
  private give(z: ZP, it: Omit<Item, 'id'>) { z.items.push({ id: ++this.itemId, ...it }); while (z.items.length > MAX_ITEMS) z.items.shift(); }

  // ───────────── suspects, bites, votes, messages, items ─────────────
  target(p: GP, id: unknown): Ack {
    const z = this.zs.get(p.id);
    if (!z || this.stage !== 'wave' || !(z.role === 'warrior' || z.role === 'courier') || z.benched) return { ok: false, error: 'not_now' };
    if (id === null) { z.target = null; this.newQ(z); this.refresh(z); return { ok: true }; }
    const t = this.zs.get(String(id));
    if (!t || t === z || !this.alive(t) || t.to) return { ok: false, error: 'bad_request' };
    // you can aim at somebody in the same zone, or at the surface from the camera room
    if (ZONE[t.at] !== ZONE[z.at] && !(z.at === 'cameras' && this.power && ZONE[t.at] === 'surface')) return { ok: false, error: 'too_far' };
    z.target = t.id; this.newQ(z); this.refresh(z); return { ok: true };
  }
  private shootSuspect(z: ZP) {
    const t = this.zs.get(z.target!); z.target = null; z.stats.shots++;
    if (!t || !this.alive(t)) return 'miss';
    if (t.side === 'zombie') {
      t.lives--; z.stats.hits++; z.points += 60;
      const before = t.shown; t.shown = t.lives <= 0 ? 'dead' : 'zombie'; this.playersDirty = true;
      this.events.push({ k: 'hitz', a: z.id, b: t.id }); if (before === 'human') this.events.push({ k: 'reveal', b: t.id });
      this.dp.log(t.lives <= 0 ? 'z.killed' : 'z.unmasked', { nick: t.nick });
      if (t.gp) this.dp.refresh(t.gp);
      return t.lives <= 0 ? 'killed' : 'unmasked';
    }
    // friendly fire: the target is stunned, the shooter loses the gun until five problems are solved
    t.stunUntil = this.clock + STUN_MS; z.benched = true; z.punish = PUNISH_N;
    this.events.push({ k: 'ff', a: z.id, b: t.id }); this.dp.log('z.friendly', { nick: z.nick });
    this.refresh(t); return 'friendly';
  }
  bite(p: GP, id: unknown): Ack<{ hit: boolean }> {
    const z = this.zs.get(p.id), t = this.zs.get(String(id));
    if (!z || z.side !== 'zombie' || !this.alive(z) || this.stage === 'over' || this.stage === 'brief' || this.stage === 'scene') return { ok: false, error: 'not_now' };
    if (!t || t.side !== 'human' || t.to || z.to || t.at !== z.at) return { ok: false, error: 'too_far' };
    if (z.charges < 1 || this.clock - z.biteAt < BITE_CD) return { ok: false, error: 'locked' };
    z.charges--; z.biteAt = this.clock;
    if (this.clock < t.alertUntil) { if (t.gp?.socketId) this.dp.toPlayer(t.gp.socketId, 'z:note', { key: 'biteFail', at: t.at }); this.refresh(z); return { ok: true, hit: false }; }
    this.infect(t, z, false); z.stats.bites++; z.points += 40; this.refresh(z);
    return { ok: true, hit: true };
  }
  /** a human turns: secretly when a zombie bit them, in the open when the horde got them through the breach */
  private infect(t: ZP, by: ZP | null, open: boolean) {
    t.side = 'zombie'; t.lives = 1; t.target = null; t.charges = 0; t.zRight = 0;
    if (open) { t.shown = 'zombie'; this.events.push({ k: 'bite', b: t.id }); this.dp.log('z.eaten', { nick: t.nick }); }
    this.playersDirty = true; this.newQ(t);
    if (t.gp?.socketId) this.dp.toPlayer(t.gp.socketId, 'z:note', { key: open ? 'eaten' : 'bitten', secret: !!by });
    this.refresh(t);
  }
  vote(p: GP, id: unknown): Ack {
    const z = this.zs.get(p.id), t = this.zs.get(String(id));
    if (!z || this.stage !== 'traitor' || !this.alive(z) || !t || !this.alive(t) || t === z) return { ok: false, error: 'not_now' };
    z.voted = t.id; this.votes.set(z.id, t.id); this.refresh(z); return { ok: true };
  }
  /** the vote ends: the most named person is scanned */
  private closeVote() {
    const n = new Map<string, number>(); for (const v of this.votes.values()) n.set(v, (n.get(v) ?? 0) + 1);
    const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!top || top[1] < 2) { this.dp.log('z.noVote'); return; }
    const t = this.zs.get(top[0])!;
    if (t.side === 'zombie') { t.lives = 0; t.shown = 'dead'; this.events.push({ k: 'reveal', b: t.id }); this.dp.log('z.voteZombie', { nick: t.nick }); }
    else this.dp.log('z.voteHuman', { nick: t.nick });
    this.playersDirty = true;
  }
  send2(p: GP, to: unknown, kind: unknown, ref: unknown): Ack {
    const z = this.zs.get(p.id), t = this.zs.get(String(to));
    if (!z || !t || t.bot || t === z || !MSG.includes(kind as MsgKind) || this.stage === 'over') return { ok: false, error: 'bad_request' };
    if (this.clock - z.msgAt < 4000) return { ok: false, error: 'too_fast' };
    z.msgAt = this.clock;
    const r = this.zs.get(String(ref)), params: Record<string, string> = {};
    if (kind === 'suspect' || kind === 'safe') { if (!r) return { ok: false, error: 'bad_request' }; params.nick = r.nick; }
    else params.at = STATIONS.includes(ref as Station) ? String(ref) : z.at;
    this.give(t, { kind: 'msg', key: String(kind), params, from: z.nick }); this.refresh(t);
    return { ok: true };
  }
  use(p: GP, id: unknown): Ack<{ used: string }> {
    const z = this.zs.get(p.id), i = z?.items.findIndex((x) => x.id === id) ?? -1;
    if (!z || i < 0) return { ok: false, error: 'bad_request' };
    const it = z.items[i];
    if (it.kind === 'flare') { if (this.stage !== 'wave' || ZONE[z.at] !== 'surface') return { ok: false, error: 'not_now' }; this.flareMs = 15000; z.items.splice(i, 1); this.dp.log('z.flare', { nick: z.nick }); this.refresh(z); return { ok: true, used: 'flare' }; }
    if (it.kind === 'cell') { if (z.at !== 'guns' && z.at !== 'barrier') return { ok: false, error: 'not_now' }; this.ammo += 6; z.items.splice(i, 1); this.refresh(z); return { ok: true, used: 'cell' }; }
    // clues, messages and keys stay until thrown away; a key opens the archive by itself
    z.items.splice(i, 1); this.refresh(z); return { ok: true, used: 'drop' };
  }

  // ───────────── bots ─────────────
  private botAcc() { const r = this.real(), right = r.reduce((s, z) => s + z.stats.right, 0), all = right + r.reduce((s, z) => s + z.stats.wrong, 0); return all < 10 ? 0.7 : Math.min(0.85, Math.max(0.45, right / all)); }
  private botsTick() {
    if (this.stage === 'brief' || this.stage === 'scene' || this.stage === 'over') return;
    const acc = this.botAcc();
    for (const z of this.zs.values()) {
      if (!z.bot || !this.alive(z) || z.to || this.clock < z.botNext) continue;
      z.botNext = this.clock + 5500 + this.dp.rand() * 5000;
      if (this.stage === 'traitor') continue;
      if (this.stage === 'core' && z.at !== 'field') { this.goTo(z, 'field'); continue; }
      if (z.side === 'zombie' && z.charges >= 1 && this.clock - z.biteAt >= BITE_CD && this.dp.rand() < 0.25) {
        const prey = this.humans().filter((t) => t.at === z.at && !t.to);
        const v = prey[Math.floor(this.dp.rand() * prey.length)];
        if (v) { z.charges--; z.biteAt = this.clock; if (this.clock >= v.alertUntil) { this.infect(v, z, false); z.stats.bites++; } continue; }
      }
      if (this.dp.rand() < acc) { z.stats.right++; z.alertUntil = this.clock + ALERT_MS; this.apply(z, this.actFor(z)); } else z.stats.wrong++;
    }
  }

  // ───────────── what the screens get ─────────────
  private refresh(z: ZP) { if (z.gp) this.dp.refresh(z.gp); }
  private send() {
    if (this.rosterDirty) { this.rosterDirty = false; this.dp.broadcast('z:r', this.roster()); }
    if (this.playersDirty && this.clock - this.playersAt >= 400) { this.playersDirty = false; this.playersAt = this.clock; this.dp.broadcast('z:p', this.players()); }
    this.dp.broadcast('z:w', this.world(false)); this.events = [];
  }
  roster() { return this.ids.map((id) => { const z = this.zs.get(id)!; return [z.id, z.nick, z.avatar, z.bot ? 1 : 0] as const; }); }
  players(): ZPlayerPub[] {
    const slot = new Map<string, number>();
    return this.ids.map((id) => {
      const z = this.zs.get(id)!, where = z.to ?? z.at, n = slot.get(where) ?? 0; slot.set(where, n + 1);
      return { id: z.id, nick: z.nick, avatar: z.avatar, bot: z.bot, at: z.at, to: z.to, shown: z.shown, role: z.role, slot: n, benched: z.benched };
    });
  }
  world(full: boolean): Omit<ZWorld, 'players'> & { players?: ZPlayerPub[] } {
    const zLeft = this.all().filter((z) => z.side === 'zombie' && this.alive(z)).length;
    const votes: Record<string, number> = {}; for (const v of this.votes.values()) votes[v] = (votes[v] ?? 0) + 1;
    return {
      stage: this.stage, scene: this.line, left: Math.max(0, this.dur(this.stage) - this.stageT), total: this.dur(this.stage), wave: this.wave, twist: this.twist, twists: this.twists,
      barrier: Math.round(this.barrier), barrierMax: BARRIER_MAX, ammo: Math.floor(this.ammo), tanks: this.tanks - this.broken, cannons: this.cannons, power: this.power, flareMs: this.flareMs,
      horde: this.horde.map((h) => ({ id: h.id, d: Math.round(h.d * 10) / 10, hp: Math.round(h.hp * 10) / 10, kind: h.kind })), hordeLeft: Math.round(Math.max(0, this.hordeBudget - this.hordeSpawned) + this.horde.reduce((s, h) => s + h.hp, 0)),
      core: Math.round(this.core), coreMax: this.coreMax, supply: this.supply, country: this.country, countries: this.countries, intel: Math.floor(this.intel), intelNeed: this.intelNeed, order: Math.floor(this.order),
      drops: this.drops.map((d, i) => ({ at: d.at, crates: this.dropDone.has(i) ? d.crates : -1, type: d.type })), clues: this.clues,
      humans: this.humans().length, zombiesShown: this.all().filter((z) => z.shown === 'zombie').length, zombiesLeft: this.stage === 'over' ? zLeft : null, votes,
      events: this.events, winner: this.winner, seed: this.dp.seed,
      ...(full ? { players: this.players() } : {}),
      ...(this.stage === 'over' ? { final: this.all().filter((z) => !z.bot || z.first).map((z) => ({ id: z.id, nick: z.nick, side: z.side, first: z.first, points: z.points, stats: { ...z.stats } })) } : {}), // people, plus bots that started as zombies (a practice game)
    };
  }
  view(p: GP): ZView | null {
    const z = this.zs.get(p.id); if (!z) return null;
    const act = this.actFor(z), q = z.q;
    return {
      role: z.role, side: z.side, lives: z.lives, at: z.at, to: z.to, arriveMs: Math.max(0, z.arrive - this.clock), alert: this.clock < z.alertUntil,
      act, actAt: this.stage === 'wave' ? WAVE_AT[z.role] : this.stage === 'core' ? ['field'] : [WORK_AT[z.role]],
      q: q && act ? { key: q.key, type: q.q.type, text: q.q.text, options: q.q.data.options, difficulty: q.q.difficulty, special: false } : null,
      lock: Math.max(0, z.lockUntil - this.clock, z.stunUntil - this.clock), shift: this.wave, shiftDone: z.shiftDone, shiftRight: Math.min(2, z.shiftRight), punish: z.punish, benched: z.benched,
      items: z.items, target: z.target, charges: Math.floor(z.charges), biteCd: Math.max(0, BITE_CD - (this.clock - z.biteAt)), stunned: Math.max(0, z.stunUntil - this.clock),
      voted: z.voted, first: z.first, stats: z.stats,
    };
  }
  /** the host's snapshot carries only a summary; the big screen draws from the z: broadcasts */
  board() { return { stage: this.stage, wave: this.wave, winner: this.winner, humans: this.humans().length }; }
  points(p: GP) { return this.zs.get(p.id)?.points ?? 0; }
  /** everything a phone or the big screen needs after (re)connecting */
  sync() { return { roster: this.roster(), world: this.world(true) }; }
}

/** bots look like random players, from the free parts */
function botAvatar(rand: () => number): Avatar {
  const chars = ['polarbear', 'cat', 'dog', 'fox', 'hedgehog', 'penguin', 'rabbit', 'dinosaur', 'owl', 'kid', 'teen', 'robot', 'alien', 'astronaut', 'yeti'];
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const char = pick(chars), human = char === 'kid' || char === 'teen';
  return { char, color: Math.floor(rand() * 6), hair: human ? pick(['short', 'curly', 'long', 'bun', 'afro']) : 'none', hat: rand() < 0.4 ? pick(['cap', 'beanie', 'explorer', 'headphones']) : 'none', glasses: rand() < 0.25 ? pick(['round', 'square', 'shades']) : 'none', outfit: pick(['tee', 'hoodie', 'stripes', 'overalls', 'scarf', 'jersey']), item: 'none', scene: 'city', ride: 'hoverboard', pet: 'none', trail: 'none' };
}
