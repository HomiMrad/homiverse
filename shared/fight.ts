/**
 * Homi Fight: the whole class against the Admin.
 * One button: the hero runs and shoots by itself, the player only jumps. Everything dangerous comes along the floor.
 * A side view: x grows to the right, y grows downwards, one unit is one tile. A player's (x, y) is the middle of the feet.
 * The run is built from a seed, so the server and every phone have exactly the same level,
 * and the same step() moves a player on a phone and checks the move on the server.
 */
export type FightStage = 'intro' | 'run' | 'rest' | 'fight' | 'portal' | 'lost' | 'over';
export type BossDiff = 'easy' | 'medium' | 'hard';
export interface FightSettings { boss: BossDiff }
export const FIGHT_DEFAULTS: FightSettings = { boss: 'easy' };
export const FIGHT_CHOICES = { boss: ['easy', 'medium', 'hard'] as BossDiff[] };
export const DIFF_N: Record<BossDiff, 0 | 1 | 2> = { easy: 0, medium: 1, hard: 2 };

// ───────────── the world ─────────────
export const H = 16, GROUND = 13;
export const T = { AIR: 0, SOLID: 1, SPIKE: 2 } as const;
/** the hero runs by itself at RUN tiles a second; gravity and jumps in tiles a second (squared) */
export const RUN = 5.2, GRAV = 42, JUMP_V = 17, JUMP2_V = 12.5, MAX_FALL = 24;
/** the player's box: HALF_W to each side of x, BODY_H up from the feet */
export const HALF_W = 0.35, BODY_H = 1.4;
export const MAX_HEARTS = 5, REVIVE_HEARTS = 3, INVULN_MS = 1500;
/** right answers that bring a knocked-out player back; a wrong one only waits a moment, it never resets the count */
export const REVIVE_NEED = 3;
/** a checkpoint gate opens when this share of the living class stands in front of it */
export const GATE_SHARE = 0.7, GATE_ZONE = 10;
/** how long one part of the run takes, by the Admin's strength: the course is exactly as long as the hero runs in this time */
export const SECTION_MS = [40000, 45000, 50000];
/**
 * Dodging is checked with some slack, because a phone's jump reaches the server a moment later:
 * whoever was in the air at any moment from DODGE_EARLY before to DODGE_LATE after the danger reached them is safe.
 */
export const DODGE_EARLY = 350, DODGE_LATE = 450;
/** in the air: the feet at least this high above the floor */
export const AIR_Y = 0.2;

export interface Level { W: number; grid: Uint8Array; gates: number[] }
const tile = (lv: Level, tx: number, ty: number) => (tx < 0 || tx >= lv.W ? T.SOLID : ty < 0 || ty >= H ? T.AIR : lv.grid[ty * lv.W + tx]);
/** walls, floors and closed gates; spikes are not solid */
export function solid(lv: Level, open: number, tx: number, ty: number) {
  if (tile(lv, tx, ty) === T.SOLID) return true;
  if (ty < GROUND) for (let i = 0; i < lv.gates.length; i++) if (lv.gates[i] === tx && !(open & (1 << i))) return true;
  return false;
}
export const tileAt = (lv: Level, x: number, y: number) => tile(lv, Math.floor(x), Math.floor(y));

// ───────────── moving ─────────────
export interface Body { x: number; y: number; vx: number; vy: number; ground: boolean; jumps: number; coyote: number; buf: number }
export const body = (x: number, y: number): Body => ({ x, y, vx: 0, vy: 0, ground: true, jumps: 0, coyote: 0, buf: 0 });
/** true when the box at (x, y) overlaps anything solid */
export function boxHits(lv: Level, open: number, x: number, y: number) {
  const x0 = Math.floor(x - HALF_W), x1 = Math.floor(x + HALF_W - 1e-6), y0 = Math.floor(y - BODY_H + 1e-6), y1 = Math.floor(y - 1e-6);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid(lv, open, tx, ty)) return true;
  return false;
}
/**
 * One step of the runner. `run` is 1 while the hero runs on its own and 0 when it stands; `jump` is true in the frame the button went down.
 * A jump is remembered for a moment and still works just after running off an edge: phones need the slack.
 * A second press in the air jumps once more.
 */
export function step(lv: Level, b: Body, run: number, jump: boolean, dt: number, open: number) {
  if (jump) b.buf = 0.13;
  const n = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / n;
  for (let i = 0; i < n; i++) sub(lv, b, run, h, open, jump && i === 0);
  return b;
}
function sub(lv: Level, b: Body, run: number, dt: number, open: number, pressed: boolean) {
  b.buf = Math.max(0, b.buf - dt); b.coyote = b.ground ? 0.1 : Math.max(0, b.coyote - dt);
  b.vx = Math.max(-1, Math.min(1, run)) * RUN;
  if (b.buf > 0 && (b.ground || b.coyote > 0)) { b.vy = -JUMP_V; b.jumps = 1; b.buf = 0; b.coyote = 0; b.ground = false; }
  else if (pressed && !b.ground && b.jumps < 2) { b.vy = -JUMP2_V; b.jumps = 2; b.buf = 0; }
  b.vy = Math.min(MAX_FALL, b.vy + GRAV * dt);
  // sideways
  let nx = Math.max(HALF_W + 0.01, Math.min(lv.W - HALF_W - 0.01, b.x + b.vx * dt));
  if (boxHits(lv, open, nx, b.y)) {
    nx = b.vx > 0 ? Math.floor(nx + HALF_W) - HALF_W - 0.001 : Math.floor(nx - HALF_W) + 1 + HALF_W + 0.001;
    if (boxHits(lv, open, nx, b.y)) nx = b.x;
    b.vx = 0;
  }
  b.x = nx;
  // up and down
  const ny = b.y + b.vy * dt, x0 = Math.floor(b.x - HALF_W), x1 = Math.floor(b.x + HALF_W - 1e-6);
  b.ground = false;
  if (b.vy >= 0) {
    for (let r = Math.ceil(b.y - 1e-6); r <= Math.floor(ny); r++) {
      let land = false;
      for (let tx = x0; tx <= x1; tx++) if (solid(lv, open, tx, r)) land = true;
      if (land) { b.y = r; b.ground = true; b.vy = 0; b.jumps = 0; return; }
    }
    b.y = ny;
  } else {
    const top = ny - BODY_H;
    for (let r = Math.floor(b.y - BODY_H); r >= Math.floor(top); r--) {
      let hit = false;
      for (let tx = x0; tx <= x1; tx++) if (solid(lv, open, tx, r)) hit = true;
      if (hit) { b.y = r + 1 + BODY_H + 0.001; b.vy = 0; return; }
    }
    b.y = ny;
  }
}
/** a spike under the feet: only the middle of the spike tile counts, a toe on its edge is forgiven */
export function onSpike(lv: Level, x: number, y: number) {
  if (y < GROUND - 0.45 || y > GROUND + 0.05) return false;
  for (let tx = Math.floor(x - HALF_W); tx <= Math.floor(x + HALF_W); tx++) if (tile(lv, tx, GROUND - 1) === T.SPIKE && x + HALF_W > tx + 0.2 && x - HALF_W < tx + 0.8) return true;
  return false;
}

// ───────────── the run ─────────────
/** what lies on the course: one jump clears each of them */
export type Obstacle = 'spike' | 'spike2' | 'pit' | 'pit3';
export interface Section { x0: number; gateX: number; zone: number }
export interface Course extends Level { sections: Section[]; safe: number[]; start: number; obstacles: [x: number, w: number, kind: Obstacle][] }

/** a small seeded random number generator, the same on every machine */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const COURSES = new Map<string, Course>();
/**
 * Three parts, each a little busier than the last, each ending at a checkpoint gate. The last gate is the door to the arena.
 * The floor is flat: only spikes and pits, never a wall the hero could get stuck at.
 */
export function course(seed: number, diff: BossDiff): Course {
  const key = `${seed}:${diff}`, have = COURSES.get(key); if (have) return have;
  const R = rng(seed), d = DIFF_N[diff], cols: number[][] = [], safe: number[] = [], sections: Section[] = [], obstacles: Course['obstacles'] = [];
  const put = (top: number | null) => { const c = new Array(H).fill(T.AIR); if (top !== null) for (let y = top; y < H; y++) c[y] = T.SOLID; cols.push(c); return cols.length - 1; };
  // a fall puts you back a few steps before the pit, with time to jump again
  const flat = (n: number) => { const x = cols.length; for (let i = 0; i < n; i++) put(GROUND); safe.push(x + 1); if (n >= 7) safe.push(x + n - 4); };
  // a few seconds of running before the first obstacle, to get the feel of it
  const RUNWAY = 30;
  flat(RUNWAY);
  const length = Math.round((SECTION_MS[d] / 1000) * RUN);
  for (let s = 0; s < 3; s++) {
    const L = s + d, x0 = cols.length, end = x0 + length - GATE_ZONE - 2 - (s === 0 ? RUNWAY - 3 : 0);
    // seconds of running between two obstacles: a little over three at first, a little over two at the end
    const gap = () => Math.round(RUN * ([3.3, 3, 2.7, 2.4, 2.2][L] + (R() - 0.5) * 0.9));
    let last: Obstacle | '' = '';
    while (cols.length < end - 4) {
      const pool: Obstacle[] = ['spike', 'pit', ...(L >= 1 ? ['spike2', 'pit'] as Obstacle[] : []), ...(L >= 3 ? ['pit3', 'spike2'] as Obstacle[] : [])];
      let k: Obstacle; do k = pool[Math.floor(R() * pool.length)]; while (k === last && pool.length > 1 && R() < 0.7);
      last = k;
      const x = cols.length, w = k === 'spike' ? 1 : k === 'spike2' || k === 'pit' ? 2 : 3;
      for (let j = 0; j < w; j++) { if (k.startsWith('pit')) put(null); else { const c = put(GROUND); cols[c][GROUND - 1] = T.SPIKE; } }
      obstacles.push([x, w, k]);
      flat(Math.min(gap(), Math.max(4, end - cols.length)));
    }
    // the checkpoint: a long flat stretch in front of a closed gate
    flat(Math.max(0, end - cols.length) + GATE_ZONE + 2);
    const gateX = put(GROUND);
    sections.push({ x0, gateX, zone: gateX - GATE_ZONE });
    flat(6);
  }
  const W = cols.length, grid = new Uint8Array(W * H);
  cols.forEach((c, x) => c.forEach((k, y) => (grid[y * W + x] = k)));
  const c: Course = { W, grid, gates: sections.map((x) => x.gateX), sections, safe: safe.sort((a, b) => a - b), start: 3, obstacles };
  COURSES.set(key, c);
  return c;
}
/** where somebody who fell into a pit comes back: the last flat spot behind them */
export const safeSpot = (c: Course, x: number) => { let s = c.start; for (const v of c.safe) if (v <= x - 0.5) s = v; return s; };

// ───────────── the arena ─────────────
export const ARENA_W = 40, WALL_X = 31, BOSS_X = 35.5;
export const ARENA: Level = (() => {
  const W = ARENA_W, grid = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) for (let y = GROUND; y < H; y++) grid[y * W + x] = T.SOLID;
  for (let y = 0; y < H; y++) { grid[y * W] = T.SOLID; grid[y * W + WALL_X] = T.SOLID; }
  return { W, grid, gates: [] };
})();
/** In the arena everybody has a spot on the floor and stays there: the i-th of n players. A small class stands close to the Admin. */
export function spot(i: number, n: number) {
  const w = Math.min(26, Math.max(8, n * 1.6)), x0 = Math.max(3, 27 - w);
  return Math.round((x0 + ((i % n) + 0.5) * (w / n)) * 100) / 100;
}
/** the floor laser burns this band: whoever is in the air is safe */
export const FLOOR_BAND: [number, number] = [GROUND - 0.8, GROUND + 0.05];
/** shock waves and small admins come from the Admin's wall towards the class */
export const SLAM_SPEED = 9, MINION_SPEED = [1.7, 2, 2.3];

// ───────────── what travels to the phones ─────────────
export type Face = 'smug' | 'angry' | 'hurt';
export const FACES: Face[] = ['smug', 'angry', 'hurt'];
export type Act = 'none' | 'sweep' | 'slam' | 'summon' | 'laser' | 'shield';
export const ACTS: Act[] = ['none', 'sweep', 'slam', 'summon', 'laser', 'shield'];
/** everything the Admin can say, in the order the lines were written */
export const LINES = ['laugh', 'welcome', 'run', 'slow', 'allYouGot', 'getThem', 'laser', 'hide', 'oneDown', 'whoSaves', 'what', 'together', 'children', 'serious', 'nonono', 'fading', 'stopShooting', 'beatMe', 'argh', 'alwaysLose'] as const;
export type Line = (typeof LINES)[number];
/** flags of a player in a tick */
export const F = { MOVING: 1, AIR: 2, INV: 4 } as const;
export interface FightTick {
  n: number; st: FightStage; gt: number; left: number | null; sec: number; gates: number;
  /** id, x, y, flags, hearts */
  ps: [string, number, number, number, number][];
  /** knocked-out players: id, x, y */
  dn: [string, number, number][];
  /** hp, max, shield left (−1 none), shield max, face, act, act time in ms, second half, seconds before the shield explodes */
  b: [number, number, number, number, number, number, number, number, number];
  /** lasers: id, x0, x1, y0, y1, live 0/1, warning progress 0..1 */
  lz: [number, number, number, number, number, number, number][];
  /** shock waves running along the floor: x of each */
  wv: number[];
  /** small admins: id, x, health share 0..1 */
  mn: [number, number, number][];
  /** shots: shooter, target x, target y */
  sh: [string, number, number][];
  /** only when the teacher plays the Admin: ms until the laser, the stomp and the small admins are ready, -1 when not possible now */
  cd?: [number, number, number];
  say: number; sayN: number;
}
export interface FightProblem {
  key: number; kind: 'revive' | 'shield'; text: { cs: string; en: string }; type: 'choice' | 'truefalse' | 'number'; options?: { cs: string; en: string }[];
  locked: number; got: number; need: number;
}
export interface FightStats { damage: number; minions: number; shield: number; answers: number; dodges: number; downs: number }
export interface FightView {
  seed: number; boss: BossDiff; stage: FightStage; hearts: number; down: boolean; problem: FightProblem | null;
  winner: 'class' | 'boss' | null; stats: Record<string, FightStats> | null; mine: FightStats;
}
export interface FightBoard { seed: number; boss: BossDiff; stage: FightStage; winner: 'class' | 'boss' | null; stats: Record<string, FightStats> | null; seconds: number }
export const emptyStats = (): FightStats => ({ damage: 0, minions: 0, shield: 0, answers: 0, dodges: 0, downs: 0 });
/** what a player did, as one number for the room; the game itself never shows a ranking */
export const contribution = (s: FightStats) => Math.round(s.damage + 25 * s.minions + 30 * s.shield + 10 * s.answers + 4 * s.dodges);
