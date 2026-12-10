/**
 * Wild Kingdom, Pack Hunt: right answers earn paw prints, the fastest right answer makes you the alpha,
 * and the alpha takes a paw print from everybody who missed. In teams, the better pack wins the round.
 */
import { betterTeam, fair, gain, members, type GP, type Mode } from '../types.ts';

type Data = { paws: number; alpha: number };
const D = (p: GP) => p.data as Data;
/** at most this many paw prints change hands in one question, so a big class cannot snowball one player */
const CATCH_LIMIT = 3, ALPHA_BONUS = 2;

export const wild: Mode = {
  start(g) { g.store.alpha = null; for (const t of g.teams) t.data = { paws: 0 }; },
  join(_g, p) { p.data = { paws: 0, alpha: 0 } satisfies Data; },
  resolve(g, rs, q) {
    const x = q.special ? 2 : 1, right = rs.filter((r) => r.correct).sort((a, b) => a.order - b.order), quick = Math.ceil(right.length / 3);
    for (const r of right) { const n = (2 + (q.speedOn && r.order < quick ? 1 : 0)) * x; D(r.p).paws += n; gain(r.p, n); }
    const alpha = right[0]?.p ?? null;
    g.store.alpha = alpha?.id ?? null;
    if (!alpha) return;
    D(alpha).alpha++; D(alpha).paws += ALPHA_BONUS * x; gain(alpha, ALPHA_BONUS * x);
    let caught = 0;
    if (!g.teamPlay) {
      const prey = rs.filter((r) => !r.correct && r.exposed).map((r) => r.p).sort((a, b) => D(b).paws - D(a).paws);
      for (const p of prey) {
        if (caught >= CATCH_LIMIT * x) break;
        const n = Math.min(x, D(p).paws);
        if (!n) continue;
        D(p).paws -= n; gain(p, -n); D(alpha).paws += n; gain(alpha, n); caught += n;
        p.outcome = g.event('wd.caught', { nick: alpha.nick });
      }
    }
    alpha.outcome = g.event('wd.alpha', { n: caught });
    g.log('wd.alphaLog', { nick: alpha.nick });
    if (g.teamPlay) {
      const w = betterTeam(rs);
      if (w === null) return;
      g.teams[w].data.paws += 3 * x; g.teams[1 - w].data.paws = Math.max(0, g.teams[1 - w].data.paws - 2 * x);
      g.log('wd.packWon', { team: w });
      for (const p of g.players) if (p !== alpha && p.team !== null) p.outcome = g.event(p.team === w ? 'wd.packHunts' : 'wd.packHunted');
    }
  },
  score: (_g, p) => D(p).paws,
  tie: (_g, p) => D(p).alpha,
  teamScore: (g, t) => g.teams[t].data.paws + fair(g, t, members(g, t).reduce((s, p) => s + D(p).paws, 0)),
  teamData: (g, t) => ({ paws: g.teams[t].data.paws }),
  view: (g, p) => ({ paws: D(p).paws, alpha: g.store.alpha === p.id, alphaCount: D(p).alpha }),
  board: (g) => ({ alpha: g.store.alpha }),
};
