/**
 * Floor is Lava: everybody stands on a tower of blocks and the lava rises every question.
 * A right answer adds blocks, the faster the more (1000 points = 5 blocks, down to 1). The lava rises
 * by 1, 2, 3, 4, then 5 every question; every 4th question it rests. A tower whose top is at or under the
 * lava is out, and its player becomes a ghost: a ghost keeps answering, and each right answer drops a block
 * on the lowest living tower (of the ghost's own team, in teams). The last player standing wins.
 */
import { fair, gain, members, type G, type GP, type Mode } from '../types.ts';

export const START_TOWER = 3, MAX_RISE = 5;
type Data = { tower: number; alive: boolean; fell: number; pts: number; blocks: number; helped: number; got: number };
const D = (p: GP) => p.data as Data;

/** Points for one answer, 0 to 1000: the faster, the more. With the speed bonus off every right answer is worth 1000. */
export const points = (correct: boolean, speed: number, speedOn: boolean) => (!correct ? 0 : speedOn ? Math.max(1, Math.round(1000 * speed)) : 1000);
/** 1000–850 → 5 blocks, 849–700 → 4, 699–550 → 3, 549–400 → 2, 399–1 → 1, nothing for a wrong answer. */
export const blocksFor = (pts: number) => (pts >= 850 ? 5 : pts >= 700 ? 4 : pts >= 550 ? 3 : pts >= 400 ? 2 : pts >= 1 ? 1 : 0);
/** How far the lava rises after the given number of earlier rises. */
export const riseAfter = (rises: number) => Math.min(MAX_RISE, rises + 1);

const alive = (g: G) => g.players.filter((p) => D(p).alive);
const nextRise = (g: G) => ((g.round + 1) % 4 === 0 ? 0 : riseAfter(g.store.rises));

export const lava: Mode = {
  start(g) { g.store.lava = 0; g.store.rises = 0; g.store.last = 0; for (const t of g.teams) t.data = {}; },
  join(g, p) {
    // somebody arriving in the middle of a game starts as a ghost, so nobody can rejoin with a fresh tower
    const late = g.round > 0;
    p.data = { tower: late ? 0 : START_TOWER, alive: !late, fell: late ? g.round : 0, pts: 0, blocks: 0, helped: 0, got: 0 } satisfies Data;
  },
  resolve(g, rs, q) {
    for (const r of rs) {
      const d = D(r.p);
      d.pts = 0; d.blocks = 0; d.got = 0;
      if (!d.alive) continue;
      d.pts = points(r.correct, r.speed, q.speedOn); d.blocks = blocksFor(d.pts);
      d.tower += d.blocks; d.got = d.blocks; gain(r.p, d.blocks);
    }
    // ghosts: every right answer drops one block on the lowest living tower
    for (const r of rs.filter((x) => x.correct && !D(x.p).alive).sort((a, b) => a.order - b.order)) {
      const pool = alive(g).filter((p) => !g.teamPlay || p.team === r.p.team);
      const low = pool.sort((a, b) => D(a).tower - D(b).tower)[0];
      if (!low) continue;
      D(low).tower++; D(low).got++; D(low).helped++; gain(low, 1); D(r.p).helped++;
      r.p.outcome = g.event('lv.ghostHelp', { nick: low.nick });
      low.outcome = g.event('lv.helped');
    }
    const rise = q.special ? 0 : riseAfter(g.store.rises);
    if (rise) g.store.rises++;
    g.store.lava += rise; g.store.last = rise;
    if (!rise) g.log('lv.calm');
    const fallen = alive(g).filter((p) => D(p).tower <= g.store.lava);
    for (const p of fallen) { D(p).alive = false; D(p).fell = g.round; p.outcome = g.event('lv.fell'); }
    if (fallen.length === 1) g.log('lv.fellLog', { nick: fallen[0].nick });
    else if (fallen.length > 1) g.log('lv.fellMany', { n: fallen.length });
  },
  /** Over when one tower is left, or none (a single player plays until they fall). In teams, when one team has nobody left. */
  over(g) {
    if (!g.players.length) return false;
    if (g.teamPlay) return ([0, 1] as const).some((t) => members(g, t).length > 0 && !members(g, t).some((p) => D(p).alive));
    return alive(g).length <= (g.players.length > 1 ? 1 : 0);
  },
  // Living towers are always taller than the lava, fallen ones never, so the tower height alone already puts
  // the living first; among those who fell together the taller tower wins.
  score: (_g, p) => D(p).tower,
  tie: (_g, p) => (D(p).alive ? 1e6 : D(p).fell),
  teamScore: (g, t) => fair(g, t, members(g, t).filter((p) => D(p).alive).reduce((s, p) => s + D(p).tower, 0)),
  teamData: (g, t) => ({ alive: members(g, t).filter((p) => D(p).alive).length }),
  view: (g, p) => ({ ...D(p), lava: g.store.lava, rose: g.store.last, next: nextRise(g), left: alive(g).length }),
  board: (g) => ({
    lava: g.store.lava, rose: g.store.last, next: nextRise(g), round: g.round,
    towers: g.players.map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, team: p.team, ...D(p) })),
  }),
};
