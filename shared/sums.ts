/**
 * Among Sums: the ship, its rules and the numbers both the server and the phones need.
 * The ship is a grid of 1×1 tiles. 0 = wall, 1 = floor, 2 = furniture (blocks walking, not seeing).
 */
import type { SumsSettings } from './types.ts';

export const W = 72, H = 44;
export type Rect = readonly [x0: number, y0: number, x1: number, y1: number];

export const ROOMS = {
  dome: [29, 16, 43, 28], library: [29, 2, 41, 11], lab: [13, 2, 25, 12], observatory: [45, 2, 57, 12], engine: [1, 14, 12, 30],
  electrical: [14, 30, 25, 39], storage: [29, 32, 42, 42], medbay: [46, 31, 56, 40], greenhouse: [47, 16, 56, 28], navigation: [60, 15, 70, 29],
} as const satisfies Record<string, Rect>;
export type RoomId = keyof typeof ROOMS;
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];

const HALLS: Rect[] = [
  [34, 11, 37, 16], [34, 28, 37, 32], [43, 20, 47, 23], [56, 20, 60, 23], [12, 20, 29, 23], [18, 12, 21, 20], [18, 23, 21, 30],
  [25, 5, 29, 8], [41, 5, 45, 8], [57, 7, 65, 10], [62, 10, 65, 15], [42, 35, 46, 38], [56, 34, 65, 37], [62, 29, 65, 37], [25, 34, 29, 37],
];
/** Tables, shelves, planters, beds and crates. */
export const FURNITURE: { r: Rect; kind: 'table' | 'shelf' | 'planter' | 'bed' | 'crate' | 'console' | 'reactor' }[] = [
  { r: [35, 21, 37, 23], kind: 'table' }, { r: [31, 8, 33, 9], kind: 'shelf' }, { r: [37, 8, 39, 9], kind: 'shelf' },
  { r: [49, 19, 51, 21], kind: 'planter' }, { r: [52, 23, 54, 25], kind: 'planter' }, { r: [33, 36, 35, 38], kind: 'crate' }, { r: [37, 38, 39, 40], kind: 'crate' },
  { r: [48, 33, 50, 34], kind: 'bed' }, { r: [48, 36, 50, 37], kind: 'bed' }, { r: [64, 17, 66, 18], kind: 'console' }, { r: [5, 21, 8, 23], kind: 'reactor' },
  { r: [16, 6, 18, 8], kind: 'table' }, { r: [50, 6, 52, 8], kind: 'console' },
];

export const GRID: Uint8Array = (() => {
  const g = new Uint8Array(W * H);
  const fill = ([x0, y0, x1, y1]: Rect, v: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * W + x] = v; };
  for (const r of Object.values(ROOMS)) fill(r, 1);
  for (const r of HALLS) fill(r, 1);
  for (const f of FURNITURE) fill(f.r, 2);
  return g;
})();
export const tile = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : GRID[(y | 0) * W + (x | 0)]);
export const walkable = (x: number, y: number) => tile(x, y) === 1;
export const roomAt = (x: number, y: number): RoomId | null => {
  for (const id of ROOM_IDS) { const [x0, y0, x1, y1] = ROOMS[id]; if (x >= x0 && x < x1 && y >= y0 && y < y1) return id; }
  return null;
};

export const RADIUS = 0.32;
/** Does a player standing at x, y overlap anything solid? */
export function blocked(x: number, y: number, r = RADIUS) {
  for (const [dx, dy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) if (!walkable(x + dx, y + dy)) return true;
  return false;
}
/** Walk with sliding along walls. Ghosts float through everything inside the hull. */
export function step(x: number, y: number, dx: number, dy: number, ghost = false): [number, number] {
  if (ghost) return [Math.min(W - 1, Math.max(1, x + dx)), Math.min(H - 1, Math.max(1, y + dy))];
  // small steps, so a fast phone can never tunnel through a wall
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25));
  for (let i = 0; i < n; i++) {
    if (!blocked(x + dx / n, y)) x += dx / n;
    if (!blocked(x, y + dy / n)) y += dy / n;
  }
  return [x, y];
}
/** Walls block sight, furniture does not. */
export function sees(ax: number, ay: number, bx: number, by: number) {
  const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 0.3);
  for (let i = 1; i < n; i++) if (tile(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) === 0) return false;
  return true;
}

export const TASKS = {
  scope: { room: 'lab', x: 15.5, y: 3.3 }, formula: { room: 'lab', x: 23.5, y: 10.5 }, scrolls: { room: 'library', x: 30.5, y: 3.3 },
  comet: { room: 'observatory', x: 55.5, y: 3.3 }, stars: { room: 'observatory', x: 47, y: 10.5 }, course: { room: 'navigation', x: 68.5, y: 22 },
  plants: { room: 'greenhouse', x: 49, y: 26.5 }, fuelA: { room: 'engine', x: 2.5, y: 16 }, fuelB: { room: 'engine', x: 2.5, y: 28 },
  wires: { room: 'electrical', x: 16, y: 37.5 }, crates: { room: 'storage', x: 40.5, y: 40.5 }, vitamins: { room: 'medbay', x: 54.5, y: 32.5 },
} as const satisfies Record<string, { room: RoomId; x: number; y: number }>;
export type TaskId = keyof typeof TASKS;
export const TASK_IDS = Object.keys(TASKS) as TaskId[];
/** Problems in one task: a task is a small chain, not a single click. */
export const TASK_STEPS = 3;

export const BUTTON = { x: 36, y: 22 };
export const LIGHTS_PANEL = { x: 23.5, y: 31.3 };
export const REACTOR_PANELS = [{ x: 6.5, y: 15.3 }, { x: 6.5, y: 28.6 }] as const;
/** Vents link rooms in small networks; a physicist hops to the next vent of the same network. */
export const VENTS = [
  { x: 9.5, y: 17, net: 0 }, { x: 14.5, y: 10.5, net: 0 }, { x: 14.5, y: 31.5, net: 0 },
  { x: 39.5, y: 9.5, net: 1 }, { x: 46.5, y: 3.5, net: 1 },
  { x: 30.5, y: 40.5, net: 2 }, { x: 47.5, y: 38.5, net: 2 }, { x: 61.5, y: 27.5, net: 2 },
  { x: 54.5, y: 17.5, net: 3 }, { x: 30.5, y: 17.5, net: 3 },
] as const;
export const nextVent = (i: number) => { const n = VENTS[i].net, same = VENTS.map((v, j) => [v, j] as const).filter(([v]) => v.net === n).map(([, j]) => j); return same[(same.indexOf(i) + 1) % same.length]; };

/** Seats around the dome table: where everybody starts and where a meeting sends everybody back. */
export const seat = (i: number, n: number) => { const a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2, r = 3 + (n > 14 ? 1.3 * (i % 2) : 0); return { x: BUTTON.x + Math.cos(a) * r, y: BUTTON.y + Math.sin(a) * r * 0.85 }; };

export const SPEED = 4.6, GHOST_SPEED = 5.6;
export const VISION = 6.2, PHYS_VISION = 7.6, DARK_VISION = 2.4;
export const KILL_RANGE = 1.8, REPORT_RANGE = 2.6, USE_RANGE = 1.5, BUTTON_RANGE = 2.8, VENT_RANGE = 1.1;
export const REACTOR_SECONDS = 45, SABOTAGE_COOLDOWN = 35, BUTTON_COOLDOWN = 15, START_KILL_COOLDOWN = 12;
export const MIN_PLAYERS = 3;
/** How many physicists: one per seven players, always fewer than a third. */
export const autoPhysicists = (n: number) => Math.max(1, Math.min(Math.ceil(n / 7), Math.floor((n - 1) / 2)));
export const physicistsFor = (n: number, chosen: number) => Math.max(1, Math.min(chosen || autoPhysicists(n), Math.floor((n - 1) / 2) || 1));

export const SUMS_DEFAULTS: SumsSettings = { minutes: 10, physicists: 0, tasks: 4, killCooldown: 25, meetingSeconds: 75, confirmEjects: true };
export const SUMS_CHOICES = { minutes: [6, 8, 10, 12, 15], physicists: [0, 1, 2, 3, 4, 5], tasks: [3, 4, 5, 6], killCooldown: [15, 25, 35, 45], meetingSeconds: [45, 60, 75, 90] } as const;
/** The first seconds of a meeting are for talking; voting opens after them. */
export const TALK_SECONDS = 15;

/** Meeting phrases. {p} is a player, {r} a room. Nothing can be typed, so nothing can be rude. */
export const PHRASES = ['sus', 'withMe', 'sawBody', 'sawIn', 'tasks', 'skip', 'where', 'notMe', 'vented', 'agree'] as const;
export type Phrase = (typeof PHRASES)[number];
export const PHRASE_NEEDS: Record<Phrase, ('p' | 'r')[]> = { sus: ['p'], withMe: ['p'], sawBody: ['p'], sawIn: ['p', 'r'], tasks: ['r'], skip: [], where: [], notMe: [], vented: ['p'], agree: ['p'] };

// ───────────── what travels over the wire ─────────────
/** One visible player: id, x, y, facing left, moving, ghost */
export type Seen = [id: string, x: number, y: number, left: 0 | 1, moving: 0 | 1, ghost: 0 | 1];
export type SumsStage = 'play' | 'meeting' | 'ejected' | 'over';
export interface SumsTick {
  t: number; stage: SumsStage; left: number; progress: number;
  me: { x: number; y: number; ghost: boolean; kill: number; sab: number; button: number; inVent: boolean };
  seen: Seen[]; bodies: { id: string; x: number; y: number }[];
  lights: boolean; reactor: number | null; panels: [boolean, boolean];
  /** a position correction: the server did not accept the last move */
  fix?: [number, number];
}
export interface SumsTaskView { id: TaskId; step: number; done: boolean }
export interface SumsProblem { key: number; task: TaskId | 'lights' | 'reactor0' | 'reactor1'; step: number; text: { cs: string; en: string }; type: 'choice' | 'truefalse' | 'number'; options?: { cs: string; en: string }[]; locked: number }
export interface SumsVote { id: string; voted: boolean }
export interface SumsChat { id: number; from: string; phrase: Phrase; p?: string; r?: RoomId }
export interface SumsMeeting {
  by: string; body: string | null; endsIn: number; total: number; talkLeft: number; votes: SumsVote[]; chat: SumsChat[];
  result?: { out: string | null; tie: boolean; wasPhysicist: boolean | null; tally: { id: string | 'skip'; n: number; by: string[] }[] };
}
/** The part of the game state that changes rarely: sent with the room snapshot. */
export interface SumsView {
  role: 'math' | 'phys'; ghost: boolean; mates: string[]; tasks: SumsTaskView[];
  problem: SumsProblem | null; dead: string[]; ejected: string[]; buttonsLeft: number;
  meeting: SumsMeeting | null; winner: 'math' | 'phys' | null; why: string | null; roles: Record<string, 'math' | 'phys'> | null;
  knockouts: number; physCount: number;
}
export interface SumsBoard {
  stage: SumsStage; left: number; progress: number; lights: boolean; reactor: number | null; dead: string[]; ejected: string[];
  meeting: SumsMeeting | null; winner: 'math' | 'phys' | null; why: string | null; roles: Record<string, 'math' | 'phys'> | null; physCount: number;
  last: { key: string; nick?: string; at: number } | null;
}
