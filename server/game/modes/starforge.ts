import { STATION } from '../../../shared/modes.ts';
import { PASS, type G, type GP, type Mode } from '../types.ts';

type Data = { parts: Record<string, number>; need: Record<string, number>; finished: boolean; first: boolean; charge: number };
const td = (g: G, t: 0 | 1) => g.teams[t].data as Data;
const done = (d: Data, id: string) => d.parts[id] >= d.need[id];

export const starforge: Mode = {
  start(g) {
    for (const t of [0, 1] as const) {
      const size = Math.max(1, g.players.filter((p) => p.team === t).length);
      g.teams[t].data = {
        parts: Object.fromEntries(STATION.map((s) => [s.id, 0])),
        // costs follow team size and game length, so unequal teams stay fair
        need: Object.fromEntries(STATION.map((s) => [s.id, Math.max(1, Math.ceil(s.share * g.rounds * 2.2 * size))])),
        finished: false, first: false, charge: 0,
      } satisfies Data;
    }
  },
  join(_g, p) { p.data = { given: 0 }; },
  bonus(g, p, a) {
    const d = td(g, p.team!);
    if (!a.correct) return done(d, 'habitat') && p.answered ? 1 : 0;
    return (done(d, 'solar') ? 1 : 0) + (done(d, 'lab') && a.difficulty !== 'easy' ? 1 : 0) + (done(d, 'dock') && a.special ? 3 : 0);
  },
  options(g, p) {
    const d = td(g, p.team!);
    if (d.finished) return [{ id: 'charge', cost: 1, enabled: p.res > 0, info: { res: p.res } }, PASS];
    return [...STATION.filter((s) => !done(d, s.id)).map((s) => ({
      id: `build:${s.id}`, cost: 1, enabled: p.res > 0 && (s.id === 'core' || done(d, 'core')),
      info: { have: d.parts[s.id], need: d.need[s.id], locked: s.id !== 'core' && !done(d, 'core') },
    })), PASS];
  },
  act(g, p, option) {
    const d = td(g, p.team!);
    if (option === 'charge') { const n = p.res; d.charge += n; p.data.given += n; p.res = 0; return { ok: true, event: g.event('charged', { n }) }; }
    const id = option.split(':')[1];
    const n = Math.min(p.res, d.need[id] - d.parts[id]);
    p.res -= n; d.parts[id] += n; p.data.given += n;
    if (done(d, id)) g.log('partDone', { team: p.team!, part: id });
    if (STATION.every((s) => done(d, s.id))) {
      d.finished = true; d.first = !td(g, p.team ? 0 : 1).finished;
      g.log(d.first ? 'stationFirst' : 'stationDone', { team: p.team! });
    }
    return { ok: true, event: g.event('built', { n, part: id }) };
  },
  objective: (_g, p) => p.data.given * 10,
  teamObjective(g, t) {
    const d = td(g, t), size = Math.max(1, g.teams[t].size);
    const built = STATION.reduce((s, x) => s + x.share * 1000 * Math.min(1, d.parts[x.id] / d.need[x.id]), 0);
    return Math.round(built + (d.first ? 300 : 0) + (d.charge / size) * 20);
  },
  view: (_g, p) => ({ given: p.data.given }),
};
