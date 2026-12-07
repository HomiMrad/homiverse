/** Everything here is a fictional pattern puzzle. Nothing touches real systems, accounts or passwords. */
import { PASS, shuffle, type G, type GP, type Mode } from '../types.ts';

type Data = { layers: number; down: boolean; downRound: number; vault: number; hitBy: string | null; targets: string[]; suspects: string[] };
const D = (p: GP) => p.data as Data;

function puzzle(g: G, then: (ok: boolean) => any): GP['puzzle'] {
  const kind = g.rand() < 0.5 ? 'mirror' : 'next';
  const sym = shuffle(g, [0, 1, 2, 3, 4, 5]);
  let sequence: number[], right: number[], wrong: number[][];
  if (kind === 'mirror') {
    sequence = sym.slice(0, 4); right = [...sequence].reverse();
    const [a, b, c, d] = right;
    wrong = [[b, a, c, d], [a, c, b, d], [a, b, d, c]];
  } else {
    const len = g.rand() < 0.5 ? 2 : 3, base = sym.slice(0, len), shown = 5 + Math.floor(g.rand() * 2);
    sequence = Array.from({ length: shown }, (_, i) => base[i % len]);
    right = [base[shown % len]];
    wrong = sym.filter((s) => s !== right[0]).slice(0, 3).map((s) => [s]);
  }
  const options = shuffle(g, [right, ...wrong]);
  return { kind, sequence, options, right: options.indexOf(right), then };
}
const alive = (g: G, p: GP) => g.players.filter((x) => x !== p && x.connected);

export const cyber: Mode = {
  start() {},
  join(_g, p) { p.data = { layers: 1, down: false, downRound: 0, vault: 0, hitBy: null, targets: [], suspects: [] } satisfies Data; },
  guard(_g, p) { const d = D(p); if (d.down || d.layers < 1) return false; d.layers--; return true; },
  afterQuestion(g, results) {
    for (const { p, a } of results) {
      const d = D(p);
      if (!d.down) continue;
      if (!a.correct) d.vault = Math.max(0, d.vault - 40);
      if (g.round > d.downRound) d.down = false; // shields restart after one question
    }
  },
  startAction(g) {
    for (const p of g.players) {
      const others = alive(g, p), d = D(p);
      const top = [...others].sort((a, b) => b.points + D(b).vault - a.points - D(a).vault).slice(0, 2);
      d.targets = [...top, ...shuffle(g, others.filter((x) => !top.includes(x))).slice(0, 2)].map((x) => x.id);
      const culprit = g.players.find((x) => x.id === d.hitBy);
      d.suspects = culprit ? shuffle(g, [culprit, ...shuffle(g, others.filter((x) => x !== culprit)).slice(0, 2)]).map((x) => x.id) : [];
      if (!culprit) d.hitBy = null;
    }
  },
  options(g, p) {
    const d = D(p), T = (ids: string[]) => ids.map((id) => g.players.find((x) => x.id === id)).filter((x): x is GP => !!x).map((x) => ({ id: x.id, label: x.nick, avatar: x.avatar }));
    return [
      { id: 'firewall', cost: 3, enabled: p.res >= 3 && d.layers < 3, info: { layers: d.layers } },
      { id: 'challenge', cost: 2, enabled: p.res >= 2 && d.targets.length > 0, targets: T(d.targets) },
      d.hitBy ? { id: 'investigate', cost: 1, enabled: p.res >= 1, targets: T(d.suspects) } : { id: 'audit', cost: 1, enabled: p.res >= 1 },
      { id: 'bank', cost: 1, enabled: p.res >= 1, info: { gain: p.res * 30 } },
      PASS,
    ];
  },
  act(g, p, option, target) {
    const d = D(p);
    if (option === 'firewall') { p.res -= 3; d.layers++; return { ok: true, event: g.event('firewall', { n: d.layers }) }; }
    if (option === 'bank') { const gain = p.res * 30; d.vault += gain; p.res = 0; return { ok: true, event: g.event('banked', { n: gain }) }; }
    if (option === 'investigate') {
      p.res -= 1; const ok = target === d.hitBy; d.hitBy = null;
      if (ok) d.vault += 100;
      return { ok: true, event: g.event(ok ? 'traced' : 'notTraced') };
    }
    if (option === 'audit') {
      p.res -= 1;
      p.puzzle = puzzle(g, (ok) => { if (ok) d.vault += 60; return g.event(ok ? 'auditOk' : 'puzzleFail'); });
      return { ok: true, event: null, pending: true };
    }
    const victim = g.players.find((x) => x.id === target)!;
    p.res -= 2;
    p.puzzle = puzzle(g, (ok) => {
      if (!ok) return g.event('puzzleFail');
      const v = D(victim);
      if (v.down) { d.vault += 60; return g.event('alreadyDown', { nick: victim.nick }); }
      v.hitBy = p.id;
      if (v.layers > 0) { v.layers--; d.vault += 60; return g.event('layerOff', { nick: victim.nick }); }
      v.down = true; v.downRound = g.round; d.vault += 120;
      g.log('shieldDown', { nick: victim.nick });
      return g.event('shieldOff', { nick: victim.nick });
    });
    return { ok: true, event: null, pending: true };
  },
  endAction(g) { for (const p of g.players) if (p.connected && !D(p).down) D(p).vault += D(p).layers * 15; },
  objective: (_g, p) => D(p).vault,
  // hitBy stays on the server, otherwise the investigation would be given away
  view: (_g, p) => ({ layers: D(p).layers, down: D(p).down, vault: D(p).vault, incident: !!D(p).hitBy }),
};
