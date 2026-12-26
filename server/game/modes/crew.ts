/** Homi Robot, Smyčka and Blackout run on their own engine (../crew.ts). This adapter only lets the room read scores and views. */
import type { Crew } from '../crew.ts';
import type { G, Mode } from '../types.ts';

const engine = (g: G) => (g as G & { crew: Crew | null }).crew;
export const crew: Mode = {
  start() {},
  join(g, p) { p.data ??= { points: 0 }; engine(g)?.join(p); },
  resolve() {},
  score: (g, p) => engine(g)?.points(p) ?? 0,
  teamScore: () => 0,
  teamData: () => null,
  view: (g, p) => engine(g)?.view(p) ?? null,
  board: (g) => engine(g)?.board() ?? null,
};
