import { BUILDINGS, ISLAND_TILES, LEGEND_VALUE, LEGENDS, TREASURES } from '../../../shared/modes.ts';
import { PASS, pick, shuffle, type GP, type Mode } from '../types.ts';

type Data = { tiles: string[]; open: number[]; hint: number | null; buildings: string[]; treasures: string[]; legends: string[] };
const D = (p: GP) => p.data as Data;
/** Every island hides the same things in a different order, so nobody starts richer. */
const CONTENT = ['shells', 'shells', 'map', 'map', 'pearls', 'pearls', 'idol', 'crown', 'spring', 'spring', 'cove', 'cove'];
const worth = (t: string) => (TREASURES as Record<string, number>)[t] ?? 0;
const collection = (d: Data) => Math.round((d.treasures.reduce((s, t) => s + worth(t), 0) + d.legends.length * LEGEND_VALUE) * (d.buildings.includes('museum') ? 1.3 : 1));

export const treasure: Mode = {
  start() {},
  join(g, p) { p.data = { tiles: shuffle(g, CONTENT).slice(0, ISLAND_TILES), open: [], hint: null, buildings: [], treasures: [], legends: [] } satisfies Data; },
  guard: (_g, p) => D(p).buildings.includes('lighthouse'),
  afterQuestion(g, results) {
    for (const { p, a } of results) {
      if (!a.special || !a.correct) continue;
      const left = LEGENDS.filter((l) => !D(p).legends.includes(l));
      if (left.length) { const item = pick(g, left); D(p).legends.push(item); p.outcome = g.event('legend', { item }); }
    }
  },
  startAction(g) { for (const p of g.players) if (p.connected && D(p).buildings.includes('market')) p.res += 2; },
  options(_g, p) {
    const d = D(p), cost = d.buildings.includes('harbor') ? 1 : 2;
    const closed = d.tiles.map((_, i) => i).filter((i) => !d.open.includes(i));
    return [
      { id: 'explore', cost, enabled: p.res >= cost && closed.length > 0, targets: closed.map((i) => ({ id: String(i) })) },
      ...Object.entries(BUILDINGS).filter(([b]) => !d.buildings.includes(b)).map(([b, c]) => ({ id: `buy:${b}`, cost: c, enabled: p.res >= c })),
      PASS,
    ];
  },
  act(g, p, option, target) {
    const d = D(p);
    if (option.startsWith('buy:')) {
      const b = option.slice(4) as keyof typeof BUILDINGS; p.res -= BUILDINGS[b]; d.buildings.push(b);
      return { ok: true, event: g.event('bought', { building: b }) };
    }
    p.res -= d.buildings.includes('harbor') ? 1 : 2;
    const i = Number(target), what = d.tiles[i]; d.open.push(i);
    if (d.hint === i) d.hint = null;
    if (what === 'spring') p.res += 4;
    else if (what === 'cove') p.res += 1;
    else d.treasures.push(what);
    if (what === 'map') {
      const best = d.tiles.map((t, k) => [worth(t), k]).filter(([, k]) => !d.open.includes(k)).sort((a, b) => b[0] - a[0])[0];
      if (best) d.hint = best[1];
    }
    if (what === 'crown') g.log('crownFound', { nick: p.nick });
    return { ok: true, event: g.event('found', { item: what, n: worth(what) }) };
  },
  objective: (_g, p) => collection(D(p)) + p.res * 8,
  view: (_g, p) => { const d = D(p); return { tiles: d.tiles.map((t, i) => (d.open.includes(i) ? t : null)), hint: d.hint, buildings: d.buildings, treasures: d.treasures, legends: d.legends, worth: collection(d) }; },
};
