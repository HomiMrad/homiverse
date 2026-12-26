import type { L, QuestionType } from './types.ts';

/**
 * Three games where the whole class is one crew (3.0): Homi Robot, Smyčka and Blackout. Everybody answers at their
 * own pace, the server owns every rule, and the state below goes to all screens whenever it changes.
 */
export const CREW_MIN = 3;
export type Power = 'easy' | 'medium' | 'hard';
export interface CrewProblem { key: number; text: L; type: QuestionType; options?: L[] }
export interface CrewStats { right: number; wrong: number; acts: number; help: number }
export type CrewEnd = 'class' | 'lost' | null;
/** `left` counts down to the end of the stage; `fx` is the last thing that happened, `fxN` grows with each one. */
export interface CrewState<D> { stage: string; left: number | null; fx: string; fxN: number; winner: CrewEnd; d: D }

// ───────────── Homi Robot ─────────────
export const PARTS = ['left', 'right', 'shield', 'legs'] as const;
export type Part = (typeof PARTS)[number];
export type AttackKind = 'fire' | 'stomp';
/** which part answers which attack */
export const GUARD: Record<AttackKind, Part> = { fire: 'shield', stomp: 'legs' };
export const PUNCH_MS = 2500, PERFECT_MS = 800, TELEGRAPH_MS = [7500, 6200, 5000], STUN_MS = 6000;
export interface RobotD {
  robot: number; monster: number; charge: Record<Part, number>; size: Record<Part, number>; crew: [id: string, part: Part][];
  attack: { kind: AttackKind; left: number; guarded: boolean } | null; stun: number;
  /** one arm has swung: the other has this long to follow */
  punch: { arm: 'left' | 'right'; left: number } | null; round: number;
}

// ───────────── Smyčka ─────────────
export const DAY_MS = 60000, REWIND_MS = 9000;
export const DECK: Record<Power, number> = { easy: 7, medium: 9, hard: 11 }, LOOPS: Record<Power, number> = { easy: 9, medium: 7, hard: 6 };
export interface LoopD {
  loop: number; loops: number; total: number; done: number; crew: [id: string, left: number, helping: boolean][];
  /** the question most people missed in the day that has just ended */
  hardest: { text: L; answer: L; explanation: L; wrong: number } | null;
}

// ───────────── Blackout ─────────────
export const PLACES = ['hospital', 'school', 'stadium', 'water'] as const;
export type Place = (typeof PLACES)[number];
export const NIGHTS = 5, POWER_MS = 40000, VOTE_MS = 18000, STORM_MS = 9000, CHIPS = 3, MAX_LIGHTS = 3, MAX_UNITS = 12;
export interface CityD {
  night: number; units: number; lights: number[]; bolts: number[]; votes: number[]; share: number[]; voted: number; voters: number;
  /** after the storm: how many lights each place gained or lost, and where the surprise bolt fell */
  change: number[] | null; surprise: number;
}
/** Splits the energy by the votes, whole units, nothing lost. No votes at all: the same for everybody. */
export function split(units: number, votes: number[]): number[] {
  const v = votes.some((x) => x > 0) ? votes : votes.map(() => 1), sum = v.reduce((a, b) => a + b, 0), raw = v.map((x) => (units * x) / sum), out = raw.map(Math.floor);
  const order = raw.map((x, i) => [x - out[i], v[i], i]).sort((a, b) => b[0] - a[0] || b[1] - a[1] || a[2] - b[2]);
  for (let k = 0, rest = units - out.reduce((a, b) => a + b, 0); k < rest; k++) out[order[k % order.length][2]]++;
  return out;
}

export interface CrewView { problem: CrewProblem | null; state: CrewState<any>; mine: CrewStats; part?: Part; votes?: number[]; deck?: { left: number; total: number; helping: string | null } }
export interface CrewBoard { state: CrewState<any>; stats: Record<string, CrewStats> | null; seconds: number }
