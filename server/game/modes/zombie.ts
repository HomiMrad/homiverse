/** Zombie Outbreak runs on its own engine (../zombie.ts). This adapter only lets the room read scores and views. */
import type { Zombie } from '../zombie.ts';
import type { G, Mode } from '../types.ts';

const engine = (g: G) => (g as G & { zombie: Zombie | null }).zombie;
export const zombie: Mode = {
  start() {},
  join(g, p) { p.data ??= { points: 0 }; engine(g)?.join(p); },
  resolve() {},
  score: (g, p) => engine(g)?.points(p) ?? 0,
  teamScore: () => 0,
  teamData: () => null,
  view: (g, p) => engine(g)?.view(p) ?? null,
  board: (g) => engine(g)?.board() ?? null,
};
