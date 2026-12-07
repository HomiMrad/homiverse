import type { ActionOption, Answer, Avatar, Difficulty, Flag, GameEvent, ModeId, Puzzle } from '../../shared/types.ts';

export interface GP {
  id: string; token: string; ip: string; nick: string; avatar: Avatar; team: 0 | 1 | null;
  socketId: string | null; connected: boolean; ready: boolean;
  points: number; correct: number; wrong: number; streak: number; res: number;
  hearts: number; out: boolean; comeback: number;
  answer: Answer | null; answered: boolean; answerMs: number;
  last: { correct: boolean; answered: boolean; points: number; resource: number } | null;
  acted: boolean; puzzle: (Puzzle & { right: number; then: (ok: boolean) => GameEvent | null }) | null;
  outcome: GameEvent | null; data: any; flags: Map<Flag['key'], number>;
  nickLocked: boolean; chatAt: number[];
}
export interface Team { data: any; size: number }

/** What a mode may touch. The room owns timers, questions and scoring of answers. */
export interface G {
  mode: ModeId; round: number; rounds: number; players: GP[]; teams: [Team, Team];
  rand(): number;
  log(key: string, params?: GameEvent['params']): GameEvent;
  event(key: string, params?: GameEvent['params']): GameEvent;
  season: string | null;
}
export interface AnswerInfo { correct: boolean; difficulty: Difficulty; special: boolean; storm: boolean }
export type ActResult = { ok: true; event: GameEvent | null; pending?: boolean } | { ok: false; error: string };

export interface Mode {
  start(g: G): void;
  join(g: G, p: GP): void;
  /** Resources for a correct answer are granted by the room; the mode may add to them. */
  bonus?(g: G, p: GP, a: AnswerInfo): number;
  afterQuestion?(g: G, results: { p: GP; a: AnswerInfo }[]): void;
  startAction?(g: G): void;
  options(g: G, p: GP): ActionOption[];
  act(g: G, p: GP, option: string, target: string | undefined): ActResult;
  endAction?(g: G): void;
  /** Protection used up when a storm hits. */
  guard?(g: G, p: GP): boolean;
  objective(g: G, p: GP): number;
  teamObjective?(g: G, team: 0 | 1): number;
  view(g: G, p: GP): any;
}
export const pick = <T,>(g: G, a: readonly T[]): T => a[Math.floor(g.rand() * a.length)];
export const shuffle = <T,>(g: G, a: readonly T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(g.rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};
export const PASS: ActionOption = { id: 'save', cost: 0, enabled: true };
