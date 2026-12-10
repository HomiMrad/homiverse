/** HomiQuiz: the classic. A right answer is worth up to 1,000 points, the faster the more. */
import { D_MULT, fair, gain, members, type Mode } from '../types.ts';

type Data = { points: number };
const D = (p: { data: any }) => p.data as Data;
/** a third right answer in a row and every one after it */
export const STREAK_FROM = 3, STREAK_BONUS = 100;

export const homiquiz: Mode = {
  start() {},
  join(_g, p) { p.data = { points: 0 } satisfies Data; },
  resolve(g, rs, q) {
    for (const r of rs) {
      if (!r.correct) continue;
      let n = Math.round((500 + 500 * r.speed) * D_MULT[q.difficulty]) * (q.special ? 2 : 1);
      if (r.p.streak >= STREAK_FROM) { n += STREAK_BONUS; r.p.outcome = g.event('hq.streak', { n: r.p.streak }); }
      D(r.p).points += n; gain(r.p, n);
    }
  },
  score: (_g, p) => D(p).points,
  teamScore: (g, t) => fair(g, t, members(g, t).reduce((s, p) => s + D(p).points, 0)),
  teamData: () => null,
  view: (_g, p) => ({ points: D(p).points, streak: p.streak }),
  board: () => null,
};
