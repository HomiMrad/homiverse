/**
 * Homi Fight: the whole class against the Admin.
 * A side view: x grows to the right, y grows downwards, one unit is one tile. A player's (x, y) is the middle of the feet.
 * The run and the arena are built from a seed, so the server and every phone have exactly the same level,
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
export const T = { AIR: 0, SOLID: 1, SPIKE: 2, PAD: 3, ONEWAY: 4 } as const;
/** tiles a second, tiles a second squared */
export const RUN = 6.2, GRAV = 42, JUMP_V = 17, JUMP2_V = 13.5, PAD_V = 24, MAX_FALL = 24;
/** the player's box: HALF_W to each side of x, BODY_H up from the feet */
export const HALF_W = 0.35, BODY_H = 1.4;
export const MAX_HEARTS = 5, REVIVE_HEARTS = 3, REVIVE_STREAK = 5, INVULN_MS = 1500;
/** standing next to a downed friend brings them back */
export const RESCUE_MS = 2500, RESCUE_RANGE = 1.6;
/** a checkpoint gate opens when this share of the living class stands in front of it */
export const GATE_SHARE = 0.7, GATE_ZONE = 10;

export interface Level { W: number; grid: Uint8Array; gates: number[] }
const tile = (lv: Level, tx: number, ty: number) => (tx < 0 || tx >= lv.W ? T.SOLID : ty < 0 || ty >= H ? T.AIR : lv.grid[ty * lv.W + tx]);
/** walls, floors and closed gates; one-way platforms and spikes are not solid from the side */
export function solid(lv: Level, open: number, tx: number, ty: number) {
  const k = tile(lv, tx, ty);
  if (k === T.SOLID || k === T.PAD) return true;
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
 * One step of the platformer. `jump` is true in the frame the button went down.
 * A jump is remembered for a moment and still works just after running off an edge: phones need the slack.
 */
export function step(lv: Level, b: Body, dx: number, jump: boolean, dt: number, open: number) {
  if (jump) b.buf = 0.13;
  const n = Math.max(1, Math.ceil(dt / (1 / 90))), h = dt / n;
  for (let i = 0; i < n; i++) sub(lv, b, dx, h, open, jump && i === 0);
  return b;
}
function sub(lv: Level, b: Body, dx: number, dt: number, open: number, pressed: boolean) {
  b.buf = Math.max(0, b.buf - dt); b.coyote = b.ground ? 0.1 : Math.max(0, b.coyote - dt);
  b.vx = Math.max(-1, Math.min(1, dx)) * RUN;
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
      let land = false, pad = false;
      for (let tx = x0; tx <= x1; tx++) {
        const k = tile(lv, tx, r);
        if (k === T.SOLID || k === T.PAD || (k === T.ONEWAY && b.y <= r + 0.02) || solid(lv, open, tx, r)) { land = true; if (k === T.PAD) pad = true; }
      }
      if (land) { b.y = r; b.ground = !pad; b.vy = pad ? -PAD_V : 0; b.jumps = pad ? 1 : 0; return; }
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
/** the box overlaps the band of heights y0..y1 */
export const inBand = (y: number, y0: number, y1: number) => y - BODY_H < y1 && y > y0;

// ───────────── the run ─────────────
export interface Zap { x: number; y0: number; y1: number; period: number; on: number; phase: number }
export interface Section { x0: number; gateX: number; zone: number }
export interface Course extends Level { sections: Section[]; safe: number[]; zaps: Zap[]; start: number }
export const zapOn = (z: Zap, ms: number) => ((ms + z.phase) % z.period) < z.on;

/** a small seeded random number generator, the same on every machine */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const COURSES = new Map<string, Course>();
/** Three sections, each harder than the last, each ending at a checkpoint gate. The last gate is the door to the arena. */
export function course(seed: number, diff: BossDiff): Course {
  const key = `${seed}:${diff}`, have = COURSES.get(key); if (have) return have;
  const R = rng(seed), d = DIFF_N[diff], cols: number[][] = [], zaps: Zap[] = [], safe: number[] = [], sections: Section[] = [];
  const put = (top: number | null) => { const c = new Array(H).fill(T.AIR); if (top !== null) for (let y = top; y < H; y++) c[y] = T.SOLID; cols.push(c); return cols.length - 1; };
  const flat = (n: number) => { for (let i = 0; i < n; i++) put(GROUND); };
  const pick = <X,>(a: X[]) => a[Math.floor(R() * a.length)];
  flat(8);
  const SEGS = ['gap', 'gaps', 'stairs', 'spikes', 'float', 'pad', 'zap', 'pillars'] as const;
  for (let s = 0; s < 3; s++) {
    const L = s + d, x0 = cols.length, count = 6 + d + (s === 2 ? 1 : 0);
    let last = '';
    for (let i = 0; i < count; i++) {
      safe.push(cols.length + 1);
      let seg: (typeof SEGS)[number];
      do seg = pick([...SEGS]); while (seg === last || (L < 1 && (seg === 'pad' || seg === 'gaps')));
      last = seg;
      const gapW = () => 2 + (L >= 2 ? 1 : 0) + (L >= 4 && R() < 0.5 ? 1 : 0);
      switch (seg) {
        case 'gap': flat(3); for (let k = gapW(); k > 0; k--) put(null); flat(3); break;
        case 'gaps': flat(3); for (let k = gapW(); k > 0; k--) put(null); flat(3); for (let k = gapW(); k > 0; k--) put(null); flat(3); break;
        case 'stairs': {
          flat(2); for (let st = 1; st <= 3; st++) for (let k = 0; k < 3; k++) put(GROUND - st);
          for (let k = 0; k < 3; k++) put(GROUND - 3);
          if (L >= 2) { put(null); put(null); }
          for (let st = 2; st >= 1; st--) for (let k = 0; k < 2; k++) put(GROUND - st);
          flat(2); break;
        }
        case 'spikes': {
          flat(3); const n = 2 + (L >= 3 ? 1 : 0);
          for (let k = 0; k < n; k++) { const w = L >= 2 && R() < 0.5 ? 2 : 1; for (let j = 0; j < w; j++) { const c = put(GROUND); cols[c][GROUND - 1] = T.SPIKE; } flat(4); }
          break;
        }
        case 'float': {
          flat(2); const plats = 2 + (L >= 2 ? 1 : 0);
          for (let k = 0; k < plats; k++) {
            for (let j = 0; j < 2 + (L >= 3 ? 0 : 1); j++) put(null);
            const y = GROUND - 2 - (k % 2);
            for (let j = 0; j < 3; j++) { const c = put(null); cols[c][y] = T.ONEWAY; }
          }
          for (let j = 0; j < 2; j++) put(null);
          flat(3); break;
        }
        case 'pad': {
          flat(2); const p = put(GROUND); cols[p][GROUND] = T.PAD; flat(1);
          for (let k = 0; k < 3; k++) put(GROUND - 5);
          flat(4); break;
        }
        case 'zap': {
          flat(3); const n = 1 + (L >= 2 ? 1 : 0);
          for (let k = 0; k < n; k++) { const x = put(GROUND); zaps.push({ x, y0: GROUND - 3.6, y1: GROUND, period: 2600 - L * 150, on: 1000 + L * 80, phase: Math.floor(R() * 2600) }); flat(5); }
          break;
        }
        case 'pillars': {
          flat(2); const n = 2 + (L >= 2 ? 1 : 0);
          for (let k = 0; k < n; k++) { put(GROUND - 2 - (L >= 3 && k === 1 ? 1 : 0)); flat(4); }
          break;
        }
      }
    }
    // the checkpoint: a long flat stretch in front of a closed gate
    flat(GATE_ZONE + 2);
    const gateX = put(GROUND);
    sections.push({ x0, gateX, zone: gateX - GATE_ZONE });
    safe.push(gateX + 2);
    flat(6);
  }
  const W = cols.length, grid = new Uint8Array(W * H);
  cols.forEach((c, x) => c.forEach((k, y) => (grid[y * W + x] = k)));
  const c: Course = { W, grid, gates: sections.map((x) => x.gateX), sections, safe: safe.sort((a, b) => a - b), zaps, start: 3 };
  COURSES.set(key, c);
  return c;
}
/** where somebody who fell into a pit comes back: the last flat spot behind them */
export const safeSpot = (c: Course, x: number) => { let s = c.start; for (const v of c.safe) if (v <= x - 0.5) s = v; return s; };

// ───────────── the arena ─────────────
export const ARENA_W = 40, WALL_X = 31, BOSS_X = 35.5, NEAR_BOSS = 12;
export const PLATFORMS: [x0: number, x1: number, y: number][] = [[5, 11, 10], [19, 25, 10], [12, 18, 7]];
export const ARENA: Level = (() => {
  const W = ARENA_W, grid = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) for (let y = GROUND; y < H; y++) grid[y * W + x] = T.SOLID;
  for (let y = 0; y < H; y++) { grid[y * W] = T.SOLID; grid[y * W + WALL_X] = T.SOLID; }
  for (const [x0, x1, y] of PLATFORMS) for (let x = x0; x < x1; x++) grid[y * W + x] = T.ONEWAY;
  return { W, grid, gates: [] };
})();
/** sweeps: the low one is jumped over, the high one hits whoever stands on the side platforms */
export const SWEEP: Record<'low' | 'high', [number, number]> = { low: [12, 13], high: [8.5, 9.9] };
/** the laser wall has one opening: on the floor, or at the height of the side platforms */
export const WALL_GAP: Record<'low' | 'high', [number, number]> = { low: [11.2, 13.1], high: [8.2, 10.1] };
export const SLAM_SPEED = 11, WALL_SPEED = 7;

// ───────────── what travels to the phones ─────────────
export type Face = 'smug' | 'angry' | 'hurt';
export const FACES: Face[] = ['smug', 'angry', 'hurt'];
export type Act = 'none' | 'sweep' | 'slam' | 'wall' | 'summon' | 'laser' | 'shield';
export const ACTS: Act[] = ['none', 'sweep', 'slam', 'wall', 'summon', 'laser', 'shield'];
/** everything the Admin can say, in the order the lines were written */
export const LINES = ['laugh', 'welcome', 'run', 'slow', 'allYouGot', 'getThem', 'laser', 'hide', 'oneDown', 'whoSaves', 'what', 'together', 'children', 'serious', 'nonono', 'fading', 'stopShooting', 'beatMe', 'argh', 'alwaysLose'] as const;
export type Line = (typeof LINES)[number];
/** flags of a player in a tick */
export const F = { LEFT: 1, MOVING: 2, AIR: 4, INV: 8, DOWN: 16, POWER: 32 } as const;
export interface FightTick {
  n: number; st: FightStage; gt: number; left: number | null; sec: number; gates: number;
  /** id, x, y, flags, hearts */
  ps: [string, number, number, number, number][];
  /** downed players: id, x, y, rescue progress 0..1 */
  dn: [string, number, number, number][];
  /** hp, max, shield left (−1 none), shield max, face, act, act time in ms, second half */
  b: [number, number, number, number, number, number, number, number];
  /** lasers: id, x0, x1, y0, y1, live 0/1, warning progress 0..1 */
  lz: [number, number, number, number, number, number, number][];
  wave: number; wall: [number, number, number] | null;
  /** minions: id, x, y, hp share 0..1, facing left */
  mn: [number, number, number, number, number][];
  pe: [number, number][];
  /** shots: shooter, target x, target y */
  sh: [string, number, number][];
  /** pickups: id, x, y, kind 0 heart 1 power */
  pk: [number, number, number, number][];
  say: number; sayN: number;
}
export interface FightProblem {
  key: number; kind: 'revive' | 'shield'; text: { cs: string; en: string }; type: 'choice' | 'truefalse' | 'number'; options?: { cs: string; en: string }[];
  locked: number; streak: number; need: number;
}
export interface FightStats { damage: number; minions: number; shield: number; rescues: number; answers: number; downs: number }
export interface FightView {
  seed: number; boss: BossDiff; stage: FightStage; hearts: number; down: boolean; problem: FightProblem | null;
  winner: 'class' | 'boss' | null; stats: Record<string, FightStats> | null; mine: FightStats;
}
export interface FightBoard { seed: number; boss: BossDiff; stage: FightStage; winner: 'class' | 'boss' | null; stats: Record<string, FightStats> | null; seconds: number }
export const emptyStats = (): FightStats => ({ damage: 0, minions: 0, shield: 0, rescues: 0, answers: 0, downs: 0 });
/** what a player did, as one number for the room; the game itself never shows a ranking */
export const contribution = (s: FightStats) => Math.round(s.damage + 25 * s.minions + 30 * s.shield + 60 * s.rescues + 10 * s.answers);
