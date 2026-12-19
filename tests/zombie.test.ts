import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomAvatar } from '../shared/avatar.ts';
import type { HostSnapshot, Question } from '../shared/types.ts';
import { PUNISH_N, ROLES, Z_TOTAL, type ZView } from '../shared/zombie.ts';
import { Zombie } from '../server/game/zombie.ts';
import type { GP } from '../server/game/types.ts';
import { MAX_GAME_S, mulberry, simulate } from './zsim.ts';

const Q = (): Question => ({ id: 0, quizId: 0, position: 0, type: 'choice', text: { cs: 'x', en: 'x' }, data: { options: ['a', 'b', 'c', 'd'].map((x) => ({ cs: x, en: x })), correct: 0 }, explanation: { cs: '', en: '' }, difficulty: 'easy', grade: 6, topicId: 0, timeLimit: 20 } as Question);
const gp = (i: number): GP => ({ id: `p${i}`, token: '', ip: '', nick: `Hráč ${i}`, avatar: randomAvatar(), team: null, socketId: null, connected: true, ready: true, correct: 0, wrong: 0, streak: 0, fastMs: 0, answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: null, flags: new Map(), nickLocked: false, chatAt: [] });
function game(n: number, seed = 7) {
  const ps = Array.from({ length: n }, (_, i) => gp(i)), logs: string[] = []; let over = false;
  const g = new Zombie(ps, { seed, difficulty: () => 'easy', next: Q, rand: mulberry(seed), toPlayer() {}, broadcast() {}, refresh() {}, over: () => { over = true; }, paused: () => false, log: (k) => logs.push(k) });
  g.start(); g.stop();
  const run = (ms: number) => { for (let t = 0; t < ms; t += 250) g.step(250); };
  const to = (stage: string) => { let i = 0; while (g.stage !== stage && i++ < 4000) g.step(250); };
  return { g, ps, logs, run, to, over: () => over };
}

test('the base always holds 100: people plus bots, and bots have no name', () => {
  for (const n of [20, 37, 65]) {
    const { g } = game(n);
    assert.equal(g.zs.size, Z_TOTAL);
    const bots = [...g.zs.values()].filter((z) => z.bot);
    assert.equal(bots.length, Z_TOTAL - n); assert.ok(bots.every((b) => b.nick === ''));
  }
});

test('roles follow 30 / 15 / 5 / 35 / 15, among the people as well as among the bots', () => {
  const { g } = game(40), real = [...g.zs.values()].filter((z) => !z.bot);
  const count = (r: string) => real.filter((z) => z.role === r).length;
  assert.deepEqual(ROLES.map(count), [12, 6, 2, 14, 6]);
  const all = (r: string) => [...g.zs.values()].filter((z) => z.role === r).length;
  assert.deepEqual(ROLES.map(all), [30, 15, 5, 35, 15]);
});

test('one secret zombie per 20 people, each with 3 lives; humans have 1', () => {
  for (const [n, z] of [[20, 1], [40, 2], [60, 3], [65, 3]] as const) {
    const { g } = game(n), zs = [...g.zs.values()].filter((x) => x.side === 'zombie');
    assert.equal(zs.length, z, `${n} people`);
    assert.ok(zs.every((x) => !x.bot && x.lives === 3 && x.first && x.shown === 'human'), 'a person, hidden, three lives');
    assert.ok([...g.zs.values()].filter((x) => x.side === 'human').every((x) => x.lives === 1));
  }
});

test('the public lists never give a secret zombie away', () => {
  const { g } = game(30);
  const secret = [...g.zs.values()].find((z) => z.first)!;
  const pub = g.players().find((p) => p.id === secret.id)!;
  assert.equal(pub.shown, 'human');
  assert.equal(g.world(true).zombiesLeft, null);
  assert.ok(!JSON.stringify(g.players()).includes('"side"'));
});

test('the game has a fixed shape: briefing, three shifts and waves, the vote, the core, the end', () => {
  assert.deepEqual(game(20).g.steps.map((s) => s.st), ['brief', 'work', 'scene', 'wave', 'scene', 'work', 'scene', 'wave', 'scene', 'work', 'scene', 'wave', 'scene', 'traitor', 'scene', 'core', 'over']);
});

test('roles rotate after a shift: nobody keeps the same job if it can be helped', () => {
  const { g, to } = game(40);
  to('work'); const before = new Map([...g.zs.values()].map((z) => [z.id, z.role]));
  to('wave'); to('work');
  const same = [...g.zs.values()].filter((z) => !z.bot && z.role === before.get(z.id)).length;
  assert.ok(same <= 2, `${same} people kept their role`);
});

test('skipping the shift: no gun in the next wave until five problems are solved', () => {
  const { g, ps, to } = game(20);
  to('work');
  const p = ps.find((x) => g.zs.get(x.id)!.side === 'human' && g.zs.get(x.id)!.role === 'warrior')!;
  to('wave');
  const v = g.view(p)!;
  assert.equal(v.benched, true); assert.equal(v.punish, PUNISH_N); assert.equal(v.act, 'punish');
  for (let i = 0; i < PUNISH_N; i++) { const q = g.view(p)!.q!; g.answer(p, q.key, 0); }
  assert.equal(g.view(p)!.benched, false); assert.equal(g.view(p)!.punish, 0);
});

test('doing the shift: two right answers at your station keep you in the fight', () => {
  const { g, ps, to, run } = game(20);
  to('work'); run(8000); // everybody has walked to work
  const p = ps.find((x) => g.zs.get(x.id)!.side === 'human')!;
  for (let i = 0; i < 2; i++) { run(1600); const q = g.view(p)!.q!; g.answer(p, q.key, 0); }
  assert.equal(g.view(p)!.shiftDone, true);
  to('wave'); assert.equal(g.view(p)!.benched, false);
});

test('a bite only lands on somebody who has not answered right lately', () => {
  const { g, ps, to, run } = game(20);
  to('work'); run(8000);
  const zp = ps.find((x) => g.zs.get(x.id)!.first)!, z = g.zs.get(zp.id)!;
  const prey = [...g.zs.values()].find((x) => x.side === 'human' && !x.bot)!;
  prey.at = z.at; prey.to = null; z.charges = 2; z.biteAt = -1e9;
  prey.alertUntil = g.clock + 5000;
  assert.deepEqual(g.bite(zp, prey.id), { ok: true, hit: false }); assert.equal(prey.side, 'human');
  z.biteAt = -1e9; prey.alertUntil = 0;
  assert.deepEqual(g.bite(zp, prey.id), { ok: true, hit: true }); assert.equal(prey.side, 'zombie'); assert.equal(prey.shown, 'human', 'still secret');
});

test('shooting a zombie unmasks it and takes a life; shooting a friend costs your gun', () => {
  const { g, ps, to, run } = game(20);
  to('wave'); run(6000);
  const shooter = ps.map((p) => g.zs.get(p.id)!).find((z) => z.side === 'human' && !z.first)!;
  shooter.role = 'warrior'; shooter.at = 'barrier'; shooter.to = null; shooter.benched = false; shooter.punish = 0;
  const zom = [...g.zs.values()].find((z) => z.first)!; zom.at = 'barrier'; zom.to = null;
  const sp = ps.find((p) => p.id === shooter.id)!;
  assert.equal(g.target(sp, zom.id).ok, true);
  let q = g.view(sp)!.q!; g.answer(sp, q.key, 0);
  assert.equal(zom.lives, 2); assert.equal(zom.shown, 'zombie');
  const friend = [...g.zs.values()].find((z) => z.side === 'human' && z !== shooter)!; friend.at = 'barrier'; friend.to = null;
  g.target(sp, friend.id); q = g.view(sp)!.q!; g.answer(sp, q.key, 0);
  assert.equal(friend.side, 'human'); assert.ok(friend.stunUntil > g.clock); assert.equal(shooter.benched, true); assert.equal(shooter.punish, PUNISH_N);
});

test('the vote scans the most named person: a zombie found this way is out', () => {
  const { g, ps, to } = game(20);
  to('traitor');
  const zom = [...g.zs.values()].find((z) => z.first && z.shown !== 'dead')!;
  for (const p of ps.filter((p) => p.id !== zom.id).slice(0, 5)) g.vote(p, zom.id);
  to('scene');
  assert.equal(zom.shown, 'dead');
});

test('wiping out every zombie ends the game early with the humans winning', () => {
  const { g, to, run, over } = game(20);
  to('work');
  for (const z of g.zs.values()) if (z.side === 'zombie') { z.lives = 0; z.shown = 'dead'; }
  run(500);
  assert.equal(g.stage, 'over'); assert.equal(g.winner, 'humans');
  run(9000); assert.equal(over(), true);
});

test('every class size from 20 to 65 plays a whole game to an end, never longer than the fixed shape', () => {
  for (let n = 20; n <= 65; n += 5) {
    const s = simulate(n, 0.7, 900 + n);
    assert.ok(s.winner === 'humans' || s.winner === 'zombies', `${n}: ${s.winner}`);
    assert.ok(s.seconds <= MAX_GAME_S + 1, `${n}: ${s.seconds} s`);
    assert.ok(s.stagesSeen.includes('wave') && s.stagesSeen.includes('work'), `${n}: ${s.stagesSeen}`);
  }
});

// ───────────── over the network ─────────────
test('a whole Zombie Outbreak room: fewer than 20 need the practice switch, phones get their own view, answers go through, results at the end', async () => {
  const { startServer, player, until, Client } = await import('./helpers.ts');
  const srv = await startServer(0.05);
  try {
    const open = async (trial: boolean) => {
      const h = new Client<HostSnapshot>(srv.base);
      const r = await h.call<{ pin: string }>('host:create', { mode: 'zombie', quizId: 30, settings: { zombie: { trial } } });
      assert.ok(r.ok, JSON.stringify(r)); await until(() => h.state); return { h, pin: (r as any).pin as string };
    };
    // a real game needs twenty people
    const real = await open(false); const x = await player(srv, real.pin, 'Ada'), y = await player(srv, real.pin, 'Bob');
    const no = await real.h.call('host:next'); assert.equal(no.ok, false); assert.equal((no as any).error, 'need_twenty');
    for (const c of [real.h, x, y]) c.close();
    // the practice game runs with two, filled with bots to a hundred
    const { h, pin } = await open(true); const a = await player(srv, pin, 'Ema'), b = await player(srv, pin, 'Kuba');
    assert.ok((await h.call('host:next')).ok); assert.ok((await h.call('host:next')).ok);
    const room = srv.rooms.map.get(pin)!; await until(() => !!room.zombie && a.state?.phase === 'mission', 6000);
    const g = room.zombie!; assert.equal(g.zs.size, Z_TOTAL); assert.equal(room.settings.teams, false);
    const worlds: unknown[] = []; h.s.on('z:w', (w) => worlds.push(w)); await until(() => worlds.length > 2);
    // a phone sees only its own secrets
    const synced = await a.call<{ roster: unknown[]; world: { stage: string } }>('z:sync', {}); assert.ok(synced.ok); assert.equal((synced as any).roster.length, Z_TOTAL);
    while (g.stage !== 'work') g.step(250);
    await until(() => (a.state.me.data as ZView | null)?.q != null, 4000);
    const v = a.state.me.data as ZView, q = v.q!, me = g.zs.get(room.players[0].id)!, right = me.q!.q.type === 'choice' ? me.q!.q.data.correct : me.q!.q.type === 'truefalse' ? me.q!.q.data.truth : me.q!.q.data.answer;
    assert.equal(JSON.stringify(q).includes('"correct"'), false, 'the phone never gets the answer');
    me.lockUntil = 0; const res = await a.call<{ correct: boolean }>('z:answer', { key: q.key, answer: right }); assert.ok(res.ok && (res as any).correct, JSON.stringify(res));
    assert.equal((await b.call('z:answer', { key: 'nope', answer: 1 })).ok, false);
    // to the end: results for everybody
    let i = 0; while (!g.isOver() && i++ < 20000) g.step(250); while (room.phase === 'mission' && i++ < 21000) g.step(250);
    await until(() => a.state.phase === 'results' && h.state.phase === 'results', 6000);
    for (const c of [h, a, b]) c.close();
  } finally { await srv.close(); }
});
