/** Starforge, Rocket Race: a right answer fires the engine, a fast one fires it harder. The best rocket lands at the end. */
import { planetAt, PLANETS, TRACK_PER_ROUND } from '../../../shared/modes.ts';
import { gain, members, type G, type GP, type Mode } from '../types.ts';

type Data = { dist: number; landed: number };
const D = (p: GP) => p.data as Data;
const THRUST = { easy: 1, medium: 1.15, hard: 1.3 };
const track = (g: G) => g.rounds * TRACK_PER_ROUND;
const teamDist = (g: G, t: 0 | 1) => { const m = members(g, t); return m.length ? m.reduce((s, p) => s + D(p).dist, 0) / m.length : 0; };
/** the rocket just ahead and just behind, for the phone */
function neighbours(g: G, p: GP) {
  const me = D(p).dist, others = g.players.filter((x) => x !== p);
  const ahead = others.filter((x) => D(x).dist > me).sort((a, b) => D(a).dist - D(b).dist)[0];
  const behind = others.filter((x) => D(x).dist < me).sort((a, b) => D(b).dist - D(a).dist)[0];
  return { ahead: ahead ? { nick: ahead.nick, gap: D(ahead).dist - me } : null, behind: behind ? { nick: behind.nick, gap: me - D(behind).dist } : null };
}

export const starforge: Mode = {
  start(g) { g.store.firstAt = {} as Record<number, string>; g.store.landed = 0; g.store.teamLanded = [0, 0]; },
  join(g, p) {
    // somebody arriving late starts at the back of the field, not at zero
    const others = g.players.filter((x) => x !== p && x.data && 'dist' in x.data);
    p.data = { dist: others.length ? Math.min(...others.map((x) => D(x).dist)) : 0, landed: 0 } satisfies Data;
  },
  resolve(g, rs, q) {
    const L = track(g), before = new Map(g.players.map((p) => [p, D(p).dist])), moved: GP[] = [];
    const teamBefore = [teamDist(g, 0), teamDist(g, 1)];
    for (const r of rs) {
      const d = D(r.p);
      if (!r.correct || d.landed) continue;
      const thrust = Math.round((6 + 4 * r.speed) * THRUST[q.difficulty] * (q.special ? 2 : 1));
      const from = d.dist;
      d.dist = Math.min(L, d.dist + thrust); gain(r.p, d.dist - from); moved.push(r.p);
      const a = planetAt(from, L), b = planetAt(d.dist, L);
      if (b > a) {
        r.p.outcome = g.event('sf.planet', { planet: PLANETS[b - 1] });
        if (!g.store.firstAt[b] && b < PLANETS.length) { g.store.firstAt[b] = r.p.nick; g.log('sf.firstPlanet', { nick: r.p.nick, planet: PLANETS[b - 1] }); }
      }
      if (d.dist >= L) { d.landed = g.round; g.store.landed++; r.p.outcome = g.event('sf.landed', { n: g.store.landed }); g.log('sf.landedLog', { nick: r.p.nick, n: g.store.landed }); }
    }
    // overtaking is the heart of a race: both sides hear about it
    // an overtake is bigger news than a planet, only a landing beats it
    for (const p of moved) {
      if (p.outcome?.key === 'sf.landed') continue;
      const passed = g.players.filter((x) => x !== p && before.get(x)! >= before.get(p)! && D(x).dist < D(p).dist).sort((a, b) => D(b).dist - D(a).dist);
      if (passed.length) p.outcome = g.event('sf.passed', { nick: passed[0].nick, n: passed.length });
    }
    for (const p of g.players) {
      if (p.outcome || moved.includes(p)) continue;
      const by = moved.find((x) => before.get(x)! <= before.get(p)! && D(x).dist > D(p).dist);
      if (by) p.outcome = g.event('sf.passedBy', { nick: by.nick });
    }
    if (g.teamPlay) for (const t of [0, 1] as const) {
      const now = teamDist(g, t);
      if (!g.store.teamLanded[t] && now >= L) { g.store.teamLanded[t] = g.round; g.log('sf.teamLanded', { team: t }); }
      else if (planetAt(now, L) > planetAt(teamBefore[t], L) && now < L) g.log('sf.teamPlanet', { team: t, planet: PLANETS[planetAt(now, L) - 1] });
    }
  },
  score: (_g, p) => D(p).dist,
  tie: (_g, p) => (D(p).landed ? 1000 - D(p).landed : 0),
  teamScore: (g, t) => Math.round(teamDist(g, t)),
  teamData: (g, t) => ({ dist: Math.round(teamDist(g, t)), track: track(g), landed: g.store.teamLanded[t] }),
  view: (g, p) => ({ dist: D(p).dist, track: track(g), landed: D(p).landed, ...neighbours(g, p) }),
  board: (g) => ({ track: track(g), racers: g.players.map((p) => ({ id: p.id, dist: D(p).dist, landed: D(p).landed })) }),
};
