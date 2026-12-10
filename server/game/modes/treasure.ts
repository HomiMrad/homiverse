/**
 * Treasure Frontier, Island Grab: a right answer claims a tile, the fastest get the best ones.
 * When the island is full, a right answer takes a tile from somebody who just answered wrong, the richest first.
 * Nobody loses more than one tile per question, so a single mistake never empties a whole island,
 * and a right answer that finds no land at all digs up a chest worth 1, so it always counts.
 */
import { islandSize } from '../../../shared/modes.ts';
import { fair, gain, members, type G, type GP, type Mode, type Res } from '../types.ts';

type Store = { owner: (string | null)[]; value: number[]; full: boolean };
const S = (g: G) => g.store as Store;
const land = (g: G, id: string) => { const s = S(g); let v = 0, n = 0; s.owner.forEach((o, i) => { if (o === id) { v += s.value[i]; n++; } }); return { value: v, tiles: n }; };
const chests = (p: GP) => (p.data?.chests ?? 0) as number;
const holdings = (g: G, p: GP) => { const h = land(g, p.id); return { ...h, chests: chests(p), value: h.value + chests(p) }; };

export const treasure: Mode = {
  start(g) {
    const n = islandSize(g.players.length);
    // most of the island is beach and jungle (1), some hills with gold (2), a few treasure spots (3)
    const value = Array.from({ length: n }, (_, i): number => (i < Math.max(1, Math.round(n * 0.1)) ? 3 : i < Math.round(n * 0.4) ? 2 : 1));
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(g.rand() * (i + 1)); [value[i], value[j]] = [value[j], value[i]]; }
    g.store = { owner: Array(n).fill(null), value, full: false } satisfies Store;
  },
  join(_g, p) { p.data = { chests: 0 }; },
  resolve(g, rs, q) {
    const s = S(g), winners = rs.filter((r) => r.correct).sort((a, b) => a.order - b.order);
    const losers = (r: Res) => rs.filter((x) => !x.correct && x.exposed && x.p !== r.p && (!g.teamPlay || x.p.team !== r.p.team));
    let steals = 0;
    const robbed = new Set<GP>();
    for (const r of winners) for (let k = 0; k < (q.special ? 2 : 1); k++) {
      const free = s.owner.map((o, i) => (o ? -1 : i)).filter((i) => i >= 0).sort((a, b) => s.value[b] - s.value[a] || a - b)[0];
      if (free !== undefined) { s.owner[free] = r.p.id; gain(r.p, s.value[free]); r.p.outcome ??= g.event('tr.claimed', { n: s.value[free] }); continue; }
      if (!s.full) { s.full = true; g.log('tr.full'); }
      const victim = losers(r).map((x) => x.p).filter((p) => !robbed.has(p) && land(g, p.id).tiles).sort((a, b) => land(g, b.id).value - land(g, a.id).value)[0];
      if (!victim) { r.p.data.chests++; gain(r.p, 1); r.p.outcome ??= g.event('tr.chest'); continue; }
      const tile = s.owner.map((o, i) => (o === victim.id ? i : -1)).filter((i) => i >= 0).sort((a, b) => s.value[b] - s.value[a])[0];
      s.owner[tile] = r.p.id; gain(r.p, s.value[tile]); gain(victim, -s.value[tile]); robbed.add(victim);
      r.p.outcome = g.event('tr.stole', { nick: victim.nick, n: s.value[tile] });
      victim.outcome = g.event('tr.robbed', { nick: r.p.nick, n: s.value[tile] });
      if (steals++ < 2) g.log('tr.stoleLog', { nick: r.p.nick, victim: victim.nick });
    }
  },
  score: (g, p) => holdings(g, p).value,
  tie: (g, p) => land(g, p.id).tiles,
  teamScore: (g, t) => fair(g, t, members(g, t).reduce((s, p) => s + holdings(g, p).value, 0)),
  teamData(g, t) { const ids = new Set(members(g, t).map((p) => p.id)); return { tiles: S(g).owner.filter((o) => o && ids.has(o)).length }; },
  view(g, p) {
    const h = holdings(g, p), s = S(g), team = new Set(g.teamPlay ? members(g, p.team!).map((x) => x.id) : []);
    // 0 free, 1 mine, 2 my team, 3 somebody else: the phone draws its own island without other players' ids
    const map = s.owner.map((o) => (!o ? 0 : o === p.id ? 1 : team.has(o) ? 2 : 3));
    return { ...h, free: s.owner.filter((o) => !o).length, size: s.owner.length, map, value: s.value };
  },
  board: (g) => ({ owner: S(g).owner, value: S(g).value }),
};
