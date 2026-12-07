import { DINO_AREAS, DINO_MAX_LEVEL, DINOS, RELICS } from '../../../shared/modes.ts';
import { PASS, pick, type G, type Mode } from '../types.ts';

type Area = (typeof DINO_AREAS)[number];
type Data = { progress: Record<Area, number>; step: number; levels: Record<Area, number>; dinos: string[]; relics: string[]; clues: number; clueNeed: number };
const td = (g: G, t: 0 | 1) => g.teams[t].data as Data;

function findRelic(g: G, t: 0 | 1) {
  const d = td(g, t), left = RELICS.filter((r) => !d.relics.includes(r));
  if (!left.length) return;
  const relic = pick(g, left); d.relics.push(relic); g.log('relic', { team: t, relic });
}

export const dino: Mode = {
  start(g) {
    for (const t of [0, 1] as const) {
      const size = Math.max(1, g.players.filter((p) => p.team === t).length);
      g.teams[t].data = {
        progress: { flora: 0, water: 0, nest: 0 }, levels: { flora: 0, water: 0, nest: 0 }, step: Math.max(1, Math.ceil(size * g.rounds * 0.2)),
        dinos: [], relics: [], clues: 0, clueNeed: Math.max(1, Math.ceil(size * 0.6)),
      } satisfies Data;
    }
  },
  join(_g, p) { p.data = { given: 0 }; },
  afterQuestion(g, results) {
    // an amber question is won by the team, not by one fast player
    for (const t of [0, 1] as const) {
      const mine = results.filter((r) => r.p.team === t && r.p.connected);
      if (mine[0]?.a.special && mine.filter((r) => r.a.correct).length * 2 >= mine.length) findRelic(g, t);
    }
  },
  options(g, p) {
    const d = td(g, p.team!);
    return [
      ...DINO_AREAS.map((a) => ({
        id: `grow:${a}`, cost: 1, enabled: p.res > 0 && d.levels[a] < DINO_MAX_LEVEL,
        info: { level: d.levels[a], max: DINO_MAX_LEVEL, have: d.progress[a] % d.step, need: d.step },
      })),
      { id: 'scout', cost: 4, enabled: p.res >= 4 && d.relics.length < RELICS.length, info: { have: d.clues, need: d.clueNeed } },
      PASS,
    ];
  },
  act(g, p, option) {
    const t = p.team!, d = td(g, t);
    if (option === 'scout') {
      p.res -= 4; d.clues++; p.data.given += 4;
      if (d.clues >= d.clueNeed) { d.clues = 0; findRelic(g, t); }
      return { ok: true, event: g.event('scouted') };
    }
    const a = option.split(':')[1] as Area;
    const n = Math.min(p.res, d.step * DINO_MAX_LEVEL - d.progress[a]);
    p.res -= n; d.progress[a] += n; p.data.given += n;
    const level = Math.floor(d.progress[a] / d.step);
    if (level > d.levels[a]) {
      d.levels[a] = level; g.log('areaUp', { team: t, area: a, level });
      for (const x of DINOS) if (!d.dinos.includes(x.id) && DINO_AREAS.every((k) => d.levels[k] >= x.need[k])) { d.dinos.push(x.id); g.log('dino', { team: t, dino: x.id }); }
    }
    return { ok: true, event: g.event('grown', { n, area: a }) };
  },
  objective: (_g, p) => p.data.given * 10,
  teamObjective(g, t) {
    const d = td(g, t), lv = DINO_AREAS.map((a) => d.levels[a]);
    return lv.reduce((a, b) => a + b, 0) * 60 + Math.min(...lv) * 80 + d.relics.length * 150 + DINOS.filter((x) => d.dinos.includes(x.id)).reduce((s, x) => s + x.value, 0);
  },
  view: (_g, p) => ({ given: p.data.given }),
};
