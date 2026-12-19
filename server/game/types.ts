import type { Answer, Avatar, Difficulty, Flag, GameEvent, ModeId } from '../../shared/types.ts';

export interface GP {
  id: string; token: string; ip: string; nick: string; avatar: Avatar; team: 0 | 1 | null;
  socketId: string | null; connected: boolean; ready: boolean;
  correct: number; wrong: number; streak: number;
  /** time spent on right answers, the last tie-breaker */
  fastMs: number;
  answer: Answer | null; answered: boolean; answerMs: number;
  last: { correct: boolean; answered: boolean; gain: number } | null;
  outcome: GameEvent | null; moved: number; data: any; flags: Map<Flag['key'], number>;
  nickLocked: boolean; chatAt: number[];
  /** a bot the host added to fill the room: no phone, it plays by itself */
  bot?: boolean;
}
export interface Team { data: any; size: number }

/** What a mode may touch. The room owns timers, questions and the checking of answers. */
export interface G {
  mode: ModeId; round: number; rounds: number; players: GP[]; teams: [Team, Team];
  /** true when this room plays in two teams */
  teamPlay: boolean;
  /** state of the mode that belongs to the whole room, never to the mode object, which all rooms share */
  store: any;
  rand(): number;
  log(key: string, params?: GameEvent['params']): GameEvent;
  event(key: string, params?: GameEvent['params']): GameEvent;
}
/** One player's part in one question. */
export interface Res {
  p: GP; answered: boolean; correct: boolean;
  /** 0 to 1, how much of the time was left; 0 when the speed bonus is off */
  speed: number;
  ms: number;
  /** place among right answers, 0 = fastest; -1 for anybody else */
  order: number;
  /** false for someone who joined during the question or has no connection: nothing can be taken from them */
  exposed: boolean;
}
export interface QInfo { difficulty: Difficulty; special: boolean; speedOn: boolean }

export interface Mode {
  /** room-wide state, before anybody joins the game */
  start(g: G): void;
  /** also called for somebody who arrives in the middle of a game */
  join(g: G, p: GP): void;
  /** everything happens here: there are no separate game moves */
  resolve(g: G, rs: Res[], q: QInfo): void;
  /** a mode that can end before the last question says so here */
  over?(g: G): boolean;
  score(g: G, p: GP): number;
  /** second sort key after the score */
  tie?(g: G, p: GP): number;
  teamScore(g: G, t: 0 | 1): number;
  teamData(g: G, t: 0 | 1): any;
  view(g: G, p: GP): any;
  board(g: G): any;
}
export const members = (g: G, t: 0 | 1) => g.players.filter((p) => p.team === t);
/** A team total scaled to the size of the bigger team, so three can play against four. */
export const fair = (g: G, t: 0 | 1, sum: number) => {
  const a = members(g, 0).length, b = members(g, 1).length, n = t ? b : a;
  return n ? Math.round((sum * Math.max(a, b)) / n) : 0;
};
/** How a team did in one question: share of right answers among those who could answer, and their average time. */
export const teamRound = (rs: Res[], t: 0 | 1) => {
  const m = rs.filter((r) => r.p.team === t && r.exposed), right = m.filter((r) => r.correct);
  return { n: m.length, share: m.length ? right.length / m.length : 0, wrongShare: m.length ? m.filter((r) => r.answered && !r.correct).length / m.length : 0, ms: right.length ? right.reduce((s, r) => s + r.ms, 0) / right.length : Infinity };
};
/** Which team did better in one question, or null for a draw with nobody right. */
export const betterTeam = (rs: Res[]): 0 | 1 | null => {
  const a = teamRound(rs, 0), b = teamRound(rs, 1);
  if (!a.share && !b.share) return null;
  if (a.share !== b.share) return a.share > b.share ? 0 : 1;
  return a.ms <= b.ms ? 0 : 1;
};
export const shuffle = <T,>(g: G, a: readonly T[]): T[] => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(g.rand() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
};
/** Adds to a player's gain in the last question; the room creates `last` before `resolve`. */
export const gain = (p: GP, n: number) => { if (p.last) p.last.gain += n; };
export const D_MULT: Record<Difficulty, number> = { easy: 1, medium: 1.25, hard: 1.5 };
