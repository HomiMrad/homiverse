/**
 * Cyber Vault, Heist: every right answer cracks a lock, a wrong one sets off the alarm and a lock snaps back.
 * The first to crack all five opens the vault and takes the prize; then everybody starts on the next vault.
 */
import { jackpot, LOCKS } from '../../../shared/modes.ts';
import { betterTeam, fair, gain, members, teamRound, type G, type GP, type Mode, type Res } from '../types.ts';

type Data = { locks: number; coins: number; vaults: number };
const D = (p: GP) => p.data as Data;
const COIN = 20, SO_CLOSE = 100;
const coins = (g: G, t: 0 | 1) => fair(g, t, members(g, t).reduce((s, p) => s + D(p).coins, 0));

function solo(g: G, rs: Res[], special: boolean) {
  for (const r of rs) {
    const d = D(r.p);
    if (r.correct) { d.locks = Math.min(LOCKS, d.locks + (special ? 2 : 1)); d.coins += COIN; gain(r.p, COIN); }
    else if (r.answered && d.locks > 0) { d.locks--; r.p.outcome = g.event('cy.alarm'); }
  }
  // locks only grow with a right answer, so everybody at five got there now: the fastest wins
  const done = rs.filter((r) => r.correct && D(r.p).locks >= LOCKS).sort((a, b) => a.ms - b.ms);
  if (!done.length) return;
  const w = done[0].p, prize = jackpot(g.store.vault);
  D(w).coins += prize; D(w).vaults++; gain(w, prize);
  w.outcome = g.event('cy.opened', { n: prize });
  g.log('cy.openedLog', { nick: w.nick, n: g.store.vault });
  for (const r of done.slice(1)) { D(r.p).coins += SO_CLOSE; gain(r.p, SO_CLOSE); r.p.outcome = g.event('cy.tooSlow', { nick: w.nick }); }
  for (const p of g.players) {
    if (p !== w && !done.some((r) => r.p === p) && D(p).locks > 0 && !p.outcome) p.outcome = g.event('cy.reset', { nick: w.nick });
    D(p).locks = 0;
  }
  g.store.vault++;
}
function teams(g: G, rs: Res[], special: boolean) {
  for (const r of rs) if (r.correct) { D(r.p).coins += COIN; gain(r.p, COIN); }
  for (const t of [0, 1] as const) {
    const x = teamRound(rs, t), d = g.teams[t].data;
    if (x.share >= 0.5) d.locks = Math.min(LOCKS, d.locks + (special ? 2 : 1));
    else if (x.wrongShare > 0.5 && d.locks > 0) { d.locks--; g.log('cy.teamAlarm', { team: t }); }
  }
  const at5 = ([0, 1] as const).filter((t) => g.teams[t].data.locks >= LOCKS);
  if (!at5.length) return;
  const w = at5.length === 1 ? at5[0] : (betterTeam(rs) ?? 0), prize = jackpot(g.store.vault);
  g.teams[w].data.loot += prize; g.teams[w].data.vaults++;
  g.log('cy.teamOpened', { team: w, n: g.store.vault });
  for (const p of g.players) if (p.team !== null) p.outcome = g.event(p.team === w ? 'cy.teamWon' : 'cy.teamLost', { n: prize });
  for (const t of [0, 1] as const) g.teams[t].data.locks = 0;
  g.store.vault++;
}

export const cyber: Mode = {
  start(g) { g.store.vault = 1; for (const t of g.teams) t.data = { locks: 0, loot: 0, vaults: 0 }; },
  join(_g, p) { p.data = { locks: 0, coins: 0, vaults: 0 } satisfies Data; },
  resolve(g, rs, q) { (g.teamPlay ? teams : solo)(g, rs, q.special); },
  score: (_g, p) => D(p).coins,
  tie: (_g, p) => D(p).locks,
  teamScore: (g, t) => g.teams[t].data.loot + coins(g, t),
  teamData: (g, t) => ({ locks: g.teams[t].data.locks, vaults: g.teams[t].data.vaults }),
  view(g, p) {
    const rival = g.teamPlay ? null : g.players.filter((x) => x !== p).sort((a, b) => D(b).locks - D(a).locks)[0];
    const mine = g.teamPlay && p.team !== null ? g.teams[p.team].data.locks : D(p).locks;
    return { locks: mine, coins: D(p).coins, vault: g.store.vault, jackpot: jackpot(g.store.vault), rival: rival && D(rival).locks ? { nick: rival.nick, locks: D(rival).locks } : null };
  },
  board: (g) => ({ vault: g.store.vault, jackpot: jackpot(g.store.vault), crackers: g.teamPlay ? [] : [...g.players].sort((a, b) => D(b).locks - D(a).locks).slice(0, 6).filter((p) => D(p).locks).map((p) => ({ id: p.id, locks: D(p).locks })) }),
};
