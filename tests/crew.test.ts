import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { CHIPS, DECK, LOOPS, PARTS, split, type CrewView, type Power } from '../shared/crew.ts';
import type { ModeId, Question } from '../shared/types.ts';
import { Blackout, Loop, newCrew, Robot, type Crew, type CrewDeps } from '../server/game/crew.ts';
import type { GP } from '../server/game/types.ts';
import { Rng } from '../server/seed/kit.ts';
import { Client, player, startServer, until, wait, type Srv } from './helpers.ts';
import type { HostSnapshot } from '../shared/types.ts';

const gp = (i: number, bot = true) => ({ id: `p${i}`, nick: `P${i}`, connected: true, bot, correct: 0, wrong: 0, data: {}, socketId: null }) as unknown as GP;
export function make<T extends Crew>(mode: ModeId, n: number, o: { power?: Power; seed?: number; bots?: boolean; quiz?: number } = {}) {
  const r = new Rng(o.seed ?? 1), out = { over: 0, paused: false, logs: [] as string[] }; let k = 0;
  const q = (): Question => { const i = o.quiz ? k++ % o.quiz : k++; return { id: i, type: 'choice', text: { cs: `Q${i}`, en: `Q${i}` }, data: { options: ['a', 'b', 'c', 'd'].map((x) => ({ cs: x, en: x })), correct: i % 4 }, explanation: { cs: 'x', en: 'x' }, difficulty: 'easy' } as unknown as Question; };
  const deps: CrewDeps = { power: o.power ?? 'medium', difficulty: () => 'easy', next: q, rand: () => r.next(), broadcast: () => {}, refresh: () => {}, over: () => out.over++, paused: () => out.paused, log: (key) => { out.logs.push(key); } };
  const players = Array.from({ length: n }, (_, i) => gp(i, o.bots ?? true)), g = newCrew(mode, players, deps) as T; g.open();
  const run = (ms: number) => { for (let t = 0; t < ms && !out.over; t += 200) g.advance(200); };
  const give = (p: GP, ok = true) => { const x = g.cp.get(p.id)!; x.lock = 0; const pr = x.problem!; return g.answer(p, pr.key, ok ? pr.q.data.correct : (pr.q.data.correct! + 1) % 4); };
  return { g, players, out, run, give };
}

test('split: whole units by the votes, nothing lost, equal without votes', () => {
  assert.deepEqual(split(10, [5, 3, 2, 0]), [5, 3, 2, 0]); assert.deepEqual(split(8, [0, 0, 0, 0]), [2, 2, 2, 2]); assert.deepEqual(split(0, [1, 0, 0, 0]), [0, 0, 0, 0]);
  for (let u = 0; u <= 12; u++) assert.equal(split(u, [3, 1, 4, 1]).reduce((a, b) => a + b), u);
});

test('Robot: four even groups; right answers charge only your own part, wrong ones lock you for a moment', () => {
  const { g, players, give } = make<Robot>('robot', 8, { bots: false });
  for (const p of PARTS) assert.equal([...g.parts.values()].filter((x) => x === p).length, 2, p);
  const left = players.filter((p) => g.parts.get(p.id) === 'left');
  const part = 100 / 3; assert.ok(give(left[0]).ok); assert.equal(g.charge.left, part); assert.equal(g.charge.right, 0);
  give(left[0], false); assert.equal(g.charge.left, part, 'a mistake takes nothing');
  const x = g.cp.get(left[0].id)!; assert.deepEqual(g.answer(left[0], x.problem!.key, 0), { ok: false, error: 'locked' });
  assert.deepEqual(g.act(left[0]), { ok: false, error: 'no_charge' });
});

test('Robot: a punch needs both arms within the time, together it hits harder, alone it misses', () => {
  const { g, players, run } = make<Robot>('robot', 8, { bots: false }), of = (part: string) => players.find((p) => g.parts.get(p.id) === part)!;
  g.charge.left = 100; assert.deepEqual(g.act(of('left')), { ok: false, error: 'other_arm' });
  g.charge.right = 100; assert.ok(g.act(of('left')).ok); run(400); assert.ok(g.act(of('right')).ok);
  assert.equal(g.monster, 100 - 6, 'a perfect punch'); assert.equal(g.charge.left, 0);
  g.charge.left = g.charge.right = 100; g.act(of('right')); run(1600); g.act(of('left')); assert.equal(g.monster, 100 - 6 - 4.4, 'a slower one');
  g.charge.left = g.charge.right = 100; g.act(of('left')); run(2800); assert.equal(g.monster, 89.6, 'a miss does nothing'); assert.equal(g.charge.left, 60); assert.equal(g.charge.right, 100);
});

test('Robot: the shield stops the fire, the legs dodge the stomp, nobody else can', () => {
  const { g, players, run } = make<Robot>('robot', 8, { bots: false }), of = (part: string) => players.find((p) => g.parts.get(p.id) === part)!;
  g.charge.shield = g.charge.legs = 100; assert.deepEqual(g.act(of('shield')), { ok: false, error: 'no_attack' });
  g.attack = { kind: 'fire', left: 3000, guarded: false }; assert.deepEqual(g.act(of('legs')), { ok: false, error: 'no_attack' }); assert.ok(g.act(of('shield')).ok);
  run(3200); assert.equal(g.robot, 100); assert.ok(g.stun > 0, 'the monster is stunned');
  g.attack = { kind: 'stomp', left: 400, guarded: false }; run(600); assert.equal(g.robot, 83, 'nobody jumped');
});

test('Robot: at each third of the monster everybody moves to another part; the end is a win', () => {
  const { g, players, run, out } = make<Robot>('robot', 8, { bots: false }), was = new Map(g.parts), of = (part: string) => players.find((p) => g.parts.get(p.id) === part)!;
  g.monster = 68; g.charge.left = g.charge.right = 100; g.act(of('left')); g.act(of('right'));
  assert.equal(g.stage, 'swap'); assert.equal(g.round, 2); for (const [id, part] of g.parts) assert.equal(part, PARTS[(PARTS.indexOf(was.get(id)!) + 1) % 4]);
  run(7400); assert.equal(g.stage, 'fight'); g.monster = 5; g.charge.left = g.charge.right = 100; g.act(of('left')); g.act(of('right')); assert.equal(g.winner, 'class'); run(7000); assert.equal(out.over, 1);
});

test('Smyčka: a wrong question comes back until it is right on two days, a solved one never; helpers take over; all solved is the escape', () => {
  const { g, players, run, give } = make<Loop>('loop', 3, { bots: false }), size = DECK.medium;
  assert.equal(g.cards.length, 3 * size); const [a, b, c] = players;
  for (let i = 0; i < size - 1; i++) give(a); const missed = g.cp.get(a.id)!.problem!.q; give(a, false);
  assert.equal(g.cp.get(a.id)!.problem, null, 'nothing left to try today');
  assert.equal((g.view(a) as CrewView).deck!.left, 1);
  for (let i = 0; i < size; i++) give(b);
  assert.equal(g.cp.get(b.id)!.problem!.q, missed, 'b is done and helps with what a got wrong'); give(b, false);
  run(60200); assert.equal(g.stage, 'rewind'); assert.equal(g.cp.get(c.id)!.problem, null); assert.equal(g.state().d.hardest!.text.cs, missed.text.cs); assert.equal(g.state().d.hardest!.wrong, 2);
  run(9200); assert.equal(g.stage, 'day'); assert.equal(g.loop, 2); assert.equal(g.cp.get(a.id)!.problem!.q, missed, 'it is back');
  give(a); assert.equal((g.view(a) as CrewView).deck!.left, 1, 'once is not enough after a mistake'); for (let i = 0; i < size; i++) give(c); assert.equal(g.winner, null); run(600); assert.equal(g.stage, 'rewind', 'nothing left today, so the day ends early');
  run(9200); assert.equal(g.loop, 3); give(a); assert.equal(g.winner, 'class'); assert.equal(g.cp.get(c.id)!.stats.right, size);
});

test('Smyčka: a short quiz never repeats in one deck, somebody who left does not block the escape, the last day is the end', () => {
  const short = make<Loop>('loop', 3, { bots: false, quiz: 4 }); assert.equal(short.g.cards.length, 12); assert.equal(new Set(short.g.cards.filter((c) => c.owner === 'p0').map((c) => c.q.text.cs)).size, 4);
  const { g, players, give } = make<Loop>('loop', 3, { bots: false }); (players[2] as any).connected = false;
  for (const p of players.slice(0, 2)) for (let i = 0; i < DECK.medium; i++) give(p);
  for (let i = 0; i < 40 && !g.winner; i++) { g.advance(200); for (const p of players.slice(0, 2)) if (!g.winner && g.cp.get(p.id)!.problem) give(p); } assert.equal(g.winner, 'class');
  const lost = make<Loop>('loop', 3, { bots: false }); lost.run(LOOPS.medium * 70000); assert.equal(lost.g.winner, 'lost');
});

test('Blackout: energy from answers, chips decide, the storm takes lights, a dark hospital ends the game', () => {
  const { g, players, run, give } = make<Blackout>('blackout', 4, { bots: false }), [a, b] = players;
  for (let i = 0; i < 3; i++) for (const p of players) give(p); assert.ok(g.units >= 9 && g.units <= 12, String(g.units));
  assert.deepEqual(g.act(a, { votes: [3, 0, 0, 0] }), { ok: false, error: 'not_now' }); run(40200); assert.equal(g.stage, 'vote'); assert.equal(g.cp.get(a.id)!.problem, null);
  for (const v of [[4, 0, 0, 0], [1, 1], [-1, 1, 1, 1], ['x', 0, 0, 0], null]) assert.equal(g.act(a, { votes: v }).ok, false); assert.ok(g.act(a, { votes: [CHIPS, 0, 0, 0] }).ok); assert.ok(g.act(b, { votes: [0, 2, 1, 0] }).ok); assert.deepEqual(g.state().d.votes, [3, 2, 1, 0]);
  g.bolts = [2, 2, 2, 2]; g.units = 12; run(18200); assert.equal(g.stage, 'storm'); assert.deepEqual(g.share, [6, 4, 2, 0]); assert.equal(g.lights[0], 3); assert.ok(g.lights[3] <= 1, 'no energy, two lights gone');
  g.lights[0] = 0; run(9200); assert.equal(g.winner, 'lost');
});

test('a pause stops the clock, a newcomer gets a question, an old answer is refused', () => {
  for (const m of ['robot', 'loop', 'blackout'] as const) { const { g, players, give } = make(m, 4, { bots: false }); const n = gp(9, false); g.join(n); assert.ok(g.cp.get(n.id)!.problem, m); const key = g.cp.get(players[0].id)!.problem!.key; give(players[0]); assert.equal(g.answer(players[0], key, 0).ok, false); assert.equal(g.answer(players[1], g.cp.get(players[1].id)!.problem!.key, 9).ok, false); g.remove(n); assert.equal(g.cp.size, 4); }
});

test('a class that gets about seven in ten right usually makes it, small or big, and nobody plays for ever', () => {
  for (const [mode, power, least] of [['robot', 'medium', 0.8], ['loop', 'medium', 0.6], ['blackout', 'easy', 0.5], ['blackout', 'medium', 0.2]] as const) for (const n of [3, 12, 25, 60]) {
    let won = 0; for (let k = 0; k < 12; k++) { const x = make(mode, n, { power, seed: k * 13 + 5 }); x.run(12 * 60000); assert.equal(x.out.over, 1, `${mode} with ${n} is over within 12 minutes`); if (x.g.winner === 'class') won++; }
    assert.ok(won / 12 >= least, `${mode} ${power} with ${n}: won ${won} of 12`);
  }
});

let srv: Srv; before(async () => { srv = await startServer(0.05); }); after(async () => { await srv.close(); });
test('over the network: every crew game and the teacher as Admin from the waiting room to the results', async () => {
  for (const mode of ['robot', 'loop', 'blackout', 'teacher'] as const) {
    const h = new Client<HostSnapshot>(srv.base), r = await h.call<{ pin: string }>('host:create', { mode, quizId: 150, settings: { fight: { boss: 'easy' } } }); assert.ok(r.ok); const pin = (r as any).pin; await until(() => h.state);
    const a = await player(srv, pin, 'Ada'); assert.equal((await h.call('host:next')).ok, false, 'three are needed'); assert.ok((await h.call('host:bots', { n: 5 })).ok); await until(() => h.state.players.length === 6);
    assert.equal((await a.call('host:boss', { act: 'laser' })).ok, false, 'only the teacher'); await h.call('host:next'); await h.call('host:next'); await until(() => a.state.phase === 'mission', 9000);
    const room = srv.rooms.map.get(pin)!;
    if (mode === 'teacher') {
      const f = room.fight! as any; f.stageT = 8000; await until(() => f.stage === 'run'); assert.equal((await h.call('host:boss', { act: 'stomp' })).ok, false, 'no stomping on the run');
      f.laserCd = 500; assert.equal((await h.call('host:boss', { act: 'laser' })).ok, false, 'not ready'); f.laserCd = 0; f.lasers = []; assert.ok((await h.call('host:boss', { act: 'laser' })).ok); await until(() => f.lasers.length === 1, 2000); assert.equal((await h.call('host:boss', { act: 'x' })).ok, false);
    } else {
      const v = () => a.state.me.data as CrewView; assert.doesNotMatch(JSON.stringify((a.state.me.data as CrewView).problem ?? {}), /correct|explanation|answer/); const x = room.crew!.cp.get(a.state.me.id)!; await until(() => v().problem); const q = x.problem!.q;
      const res = await a.call<{ correct: boolean }>('c:answer', { key: x.problem!.key, answer: q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer }); assert.ok(res.ok && res.correct); await until(() => v().mine.right === 1);
      assert.equal((await a.call('c:act', { votes: 'x' })).ok, false); assert.equal((await h.call('host:boss', { act: 'laser' })).ok, false);
      const n: unknown[] = []; a.s.on('crew', (t) => n.push(t)); await until(() => n.length > 1, 4000);
    }
    assert.ok((await h.call('host:end')).ok); await until(() => a.state.phase === 'results' && h.state.phase === 'results'); assert.ok(h.state.board); await wait(60);
    if (mode !== 'teacher') assert.equal((await srv.db.query(`SELECT 1 FROM games WHERE mode = $1`, [mode])).rows.length, 1); for (const c of [a, h]) c.close();
  }
});
