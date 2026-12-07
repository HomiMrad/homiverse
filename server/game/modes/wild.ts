import { BIOMES, SPECIES } from '../../../shared/modes.ts';
import type { ActionOption } from '../../../shared/types.ts';
import { PASS, pick, type GP, type Mode } from '../types.ts';

type Biome = (typeof BIOMES)[number];
type Data = { levels: Record<Biome, number>; animals: string[]; rangers: number };
const D = (p: GP) => p.data as Data;
const commons = (d: Data, b: Biome) => SPECIES[b].common.filter((a) => d.animals.includes(a));
const rares = (d: Data) => BIOMES.filter((b) => d.animals.includes(SPECIES[b].rare));

export const wild: Mode = {
  start(g) { g.season = pick(g, BIOMES); },
  join(_g, p) { p.data = { levels: { meadow: 1, wetland: 0, forest: 0, polar: 0 }, animals: [], rangers: 0 } satisfies Data; },
  guard: (_g, p) => { if (!D(p).rangers) return false; D(p).rangers--; return true; },
  afterQuestion(g, results) {
    for (const { p, a } of results) {
      if (!a.special || !a.correct) continue;
      const d = D(p), free = BIOMES.filter((b) => !rares(d).includes(b)), open = free.filter((b) => d.levels[b] > 0);
      if (!free.length) continue;
      const animal = SPECIES[pick(g, open.length ? open : free)].rare; d.animals.push(animal); p.outcome = g.event('rare', { animal });
    }
  },
  startAction(g) {
    // season challenge: announced one round ahead, rewards a sanctuary that is ready for it
    const b = g.season as Biome;
    for (const p of g.players) if (p.connected && (commons(D(p), b).length || rares(D(p)).includes(b))) p.res += 2;
  },
  options(_g, p) {
    const d = D(p);
    return [
      ...BIOMES.flatMap((b): ActionOption[] => {
        const lv = d.levels[b], n = commons(d, b).length;
        return [
          ...(lv > n ? [{ id: `invite:${b}`, cost: 2, enabled: p.res >= 2, info: { have: n, max: lv } }] : []),
          ...(lv < 3 ? [{ id: `expand:${b}`, cost: 2 + lv, enabled: p.res >= 2 + lv, info: { level: lv } }] : []),
        ];
      }),
      { id: 'ranger', cost: 3, enabled: p.res >= 3 && d.rangers < 2, info: { rangers: d.rangers } },
      PASS,
    ];
  },
  act(g, p, option) {
    const d = D(p), [kind, b] = option.split(':') as [string, Biome];
    if (kind === 'ranger') { p.res -= 3; d.rangers++; return { ok: true, event: g.event('ranger') }; }
    if (kind === 'expand') { p.res -= 2 + d.levels[b]; d.levels[b]++; return { ok: true, event: g.event('expanded', { biome: b }) }; }
    p.res -= 2;
    const animal = pick(g, SPECIES[b].common.filter((a) => !d.animals.includes(a))); d.animals.push(animal);
    if (commons(d, b).length === 3) g.log('biomeFull', { nick: p.nick, biome: b });
    return { ok: true, event: g.event('arrived', { animal }) };
  },
  endAction(g) { g.season = pick(g, BIOMES.filter((b) => b !== g.season)); },
  objective(_g, p) {
    const d = D(p);
    return BIOMES.reduce((s, b) => s + commons(d, b).length * 80 + (commons(d, b).length === 3 ? 150 : 0) + d.levels[b] * 30, 0) + rares(d).length * 220;
  },
  view: (_g, p) => D(p),
};
