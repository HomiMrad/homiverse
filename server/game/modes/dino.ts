/** Dino Dominion, Egg Rush: right answers collect eggs. Every 4th question the T-rex eats half the eggs of everyone who misses. */
import { nextSpecial } from '../../../shared/modes.ts';
import { fair, gain, members, type GP, type Mode } from '../types.ts';

type Data = { eggs: number };
const D = (p: GP) => p.data as Data;

export const dino: Mode = {
  start(g) { g.store.eaten = 0; },
  join(_g, p) { p.data = { eggs: 0 } satisfies Data; },
  resolve(g, rs, q) {
    const quick = Math.ceil(rs.filter((r) => r.correct).length / 3);
    let eaten = 0;
    for (const r of rs) {
      const d = D(r.p);
      if (r.correct) {
        const n = (q.difficulty === 'hard' ? 3 : 2) + (q.speedOn && r.order < quick ? 1 : 0);
        d.eggs += n; gain(r.p, n);
        if (q.special) r.p.outcome = g.event('dn.escaped');
      } else if (q.special && r.exposed) {
        const lost = Math.floor(d.eggs / 2);
        d.eggs -= lost; gain(r.p, -lost); eaten += lost;
        r.p.outcome = g.event(lost ? 'dn.eaten' : 'dn.eatenNone', { n: lost });
      }
    }
    if (q.special) { g.store.eaten = eaten; g.log('dn.trex', { n: eaten }); }
  },
  score: (_g, p) => D(p).eggs,
  teamScore: (g, t) => fair(g, t, members(g, t).reduce((s, p) => s + D(p).eggs, 0)),
  teamData: (g, t) => ({ eggs: fair(g, t, members(g, t).reduce((s, p) => s + D(p).eggs, 0)) }),
  view: (g, p) => ({ eggs: D(p).eggs, trexIn: nextSpecial(g.round, g.rounds) }),
  board: (g) => ({ trexIn: nextSpecial(g.round, g.rounds), eaten: g.store.eaten }),
};
