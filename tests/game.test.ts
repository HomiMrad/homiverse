import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MODES as ALL_MODES } from '../shared/modes.ts';
// Among Sums, Homi Fight and Zombie Outbreak have no questions in rounds; they have their own tests (sums, fight, zombie)
const MODES = ALL_MODES.filter((m) => m.id !== 'sums' && m.id !== 'fight' && m.id !== 'zombie');
import type { HostSnapshot, ModeId } from '../shared/types.ts';
import { Client, host, player, right, startServer, until, wait, wrong, type Srv } from './helpers.ts';

let srv: Srv;
before(async () => { srv = await startServer(); });
after(async () => { await srv.close(); });

/** Plays a whole game with bots that behave like a class: most answers right, at different speeds. */
async function playGame(mode: ModeId, count: number, rounds: number, o: { skill?: number; teams?: boolean } = {}) {
  const h = await host(srv, mode, { quizId: 30, settings: { rounds, ...(o.teams === undefined ? {} : { teams: o.teams }) } });
  const ps = await Promise.all(Array.from({ length: count }, (_, i) => player(srv, h.pin, `Hráč ${i + 1}`)));
  await until(() => h.state.players.length === count);
  assert.equal((await h.call('host:next')).ok, true);
  await until(() => ps.every((p) => p.state.phase === 'tutorial'));
  assert.equal((await h.call('host:next')).ok, true);
  const problems: string[] = [];
  for (let r = 1; r <= rounds; r++) {
    await until(() => ps.every((p) => p.state.phase === 'question' && p.state.round === r), 8000, `question ${r}`);
    const acks = await Promise.all(ps.map(async (p, i) => { await wait(i % 7); return p.call('player:answer', { round: r, answer: Math.random() < (o.skill ?? 0.75) ? right(srv, h.pin) : wrong(srv, h.pin) }); }));
    problems.push(...acks.filter((a) => !a.ok).map((a: any) => a.error));
    await until(() => ps.every((p) => (p.state.phase === 'reveal' && p.state.round === r) || p.state.round > r || p.state.phase === 'results'), 8000, `reveal ${r}`);
  }
  await until(() => h.state.phase === 'results' && ps.every((p) => p.state.phase === 'results'));
  return { h, ps, problems };
}

for (const m of MODES) for (const teams of [false, true]) test(`${m.id}${teams ? ' in teams' : ''}: 30 players play a full game from lobby to results`, async () => {
  const { h, ps, problems } = await playGame(m.id, 30, 8, { teams });
  assert.deepEqual(problems, []);
  const s = h.state;
  assert.equal(s.players.length, 30); assert.equal(s.analytics.questions.length, 8);
  assert.equal(s.analytics.correct + s.analytics.wrong, 240);
  assert.ok(s.players.every((p, i) => !i || s.players[i - 1].score >= p.score), 'sorted by score');
  assert.ok(s.players[0].score > 0, 'somebody scored');
  for (const p of ps) { const x = s.players.find((y) => y.id === p.state.me.id)!; assert.equal(p.state.me.score, x.score); assert.equal(p.state.me.rank, x.rank); assert.equal(x.correct + x.wrong, 8); assert.ok(p.state.me.data, 'the phone has its game'); }
  if (teams) { assert.equal(s.teams!.length, 2); assert.ok(s.teams!.every((t) => t.size === 15)); assert.ok(s.teams!.some((t) => t.score > 0)); assert.ok(ps.every((p) => p.state.me.team !== null)); }
  else { assert.equal(s.teams, null); assert.ok(ps.every((p) => p.state.me.team === null)); }
  assert.ok(s.board !== undefined); assert.ok(s.events.length > 0 || m.id === 'homiquiz', 'something happened on the big screen');
  for (const c of [h, ...ps]) c.close();
});

test('every mode starts solo or in teams as designed, and the host can switch it', async () => {
  for (const m of MODES) {
    const h = await host(srv, m.id, { quizId: 30 }); assert.equal(h.state.settings.teams, m.team, m.id); h.close();
    const h2 = await host(srv, m.id, { quizId: 30, settings: { teams: !m.team } }); assert.equal(h2.state.settings.teams, !m.team, m.id); h2.close();
  }
  const h3 = await host(srv, 'homiquiz', { quizId: 30, settings: { teams: 'yes' } as any }); assert.equal(h3.state.settings.teams, false, 'only a real true/false is accepted'); h3.close();
});

test('50 players fit in one room', async () => {
  const { h, ps } = await playGame('wild', 50, 2);
  assert.equal(h.state.players.length, 50); for (const c of [h, ...ps]) c.close();
});

test('a room of every mode runs at the same time without mixing', async () => {
  const games = await Promise.all(MODES.map((m) => playGame(m.id, 12, 4)));
  assert.equal(new Set(games.map((g) => g.h.pin)).size, MODES.length);
  for (const [i, g] of games.entries()) { assert.equal(g.h.state.mode, MODES[i].id); assert.equal(g.h.state.players.length, 12); assert.deepEqual(g.problems, []); for (const c of [g.h, ...g.ps]) c.close(); }
});

async function inQuestion(mode: ModeId = 'homiquiz', n = 3, settings = {}) {
  const h = await host(srv, mode, { quizId: 30, settings: { rounds: 6, ...settings } }), ps: Client[] = [];
  for (let i = 0; i < n; i++) ps.push(await player(srv, h.pin, `Bot${'ABCDEFGH'[i]}`));
  await h.call('host:next'); await h.call('host:next'); await until(() => ps.every((p) => p.state.phase === 'question'));
  return { h, ps };
}
test('a right answer scores, a wrong one does not, harder and faster is worth more', async () => {
  const { h, ps: [a, b, c] } = await inQuestion();
  await a.call('player:answer', { round: 1, answer: right(srv, h.pin) }); await wait(400);
  await b.call('player:answer', { round: 1, answer: right(srv, h.pin) }); await c.call('player:answer', { round: 1, answer: wrong(srv, h.pin) });
  await until(() => [a, b, c].every((x) => x.state.phase === 'reveal'));
  const L = [a, b, c].map((x) => x.state.me.last!);
  assert.ok(L[0].gain > L[1].gain, 'faster is worth more'); assert.ok(L[1].gain >= 500); assert.equal(L[2].gain, 0);
  assert.equal(a.state.me.score, L[0].gain); assert.equal(a.state.me.rank, 1);
  for (const x of [h, a, b, c]) x.close();
});
test('second answers, late answers, wrong rounds and malformed answers are refused', async () => {
  const { h, ps: [a, b] } = await inQuestion('cyber', 2);
  const g = right(srv, h.pin);
  for (const bad of [null, 'x', {}, [], 1e99, undefined]) assert.equal((await a.call('player:answer', { round: 1, answer: bad })).ok, false);
  assert.deepEqual(await a.call('player:answer', { round: 2, answer: g }), { ok: false, error: 'too_late' });
  assert.equal((await a.call('player:answer', { round: 1, answer: wrong(srv, h.pin) })).ok, true);
  for (let i = 0; i < 5; i++) assert.deepEqual(await a.call('player:answer', { round: 1, answer: g }), { ok: false, error: 'already_answered' });
  await b.call('player:answer', { round: 1, answer: g }); await until(() => a.state.phase === 'reveal');
  assert.equal(a.state.me.last!.correct, false);
  assert.deepEqual(await a.call('player:answer', { round: 1, answer: g }), { ok: false, error: 'too_late' });
  await until(() => h.state.players.some((p) => p.flags.some((f) => f.key === 'duplicate')));
  assert.equal(h.state.players.length, 2, 'flagged, not punished');
  for (const x of [h, a, b]) x.close();
});
test('the right answer never reaches phones before the reveal', async () => {
  const { h, ps: [a, b] } = await inQuestion('wild', 2);
  a.keep = true; await a.call('player:answer', { round: 1, answer: wrong(srv, h.pin) }); await until(() => a.state.me.answered);
  const s = JSON.stringify(a.state);
  assert.equal(a.state.reveal, null); assert.equal(a.state.me.last, null); assert.doesNotMatch(s, /"(correct)":(?!0)\d|truth|explanation|token|hostToken|"ip"/);
  for (const x of [h, a, b]) x.close();
});
test('a dropped phone comes back with its score, and the class does not wait for it', async () => {
  const { h, ps: [a, b] } = await inQuestion('treasure', 2);
  for (const p of [a, b]) await p.call('player:answer', { round: 1, answer: right(srv, h.pin) });
  await until(() => a.state.phase === 'reveal'); const before = a.state.me;
  a.close(); await until(() => h.state.players.find((p) => p.id === before.id)?.connected === false);
  await until(() => b.state.round === 2 && b.state.phase === 'question');
  const a2 = new Client(srv.base); assert.equal((await a2.call('player:resume', { pin: h.pin, token: a.token })).ok, true);
  await until(() => a2.state); assert.equal(a2.state.me.id, before.id); assert.equal(a2.state.me.correct, 1); assert.ok(before.score > 0); assert.equal(a2.state.me.score, before.score); assert.equal(a2.state.me.data.tiles, before.data.tiles);
  assert.equal(a2.state.phase, 'question'); assert.ok(a2.state.remainingMs! > 0);
  assert.equal((await a2.call('player:answer', { round: 2, answer: right(srv, h.pin) })).ok, true);
  const x = new Client(srv.base); assert.equal((await x.call('player:resume', { pin: h.pin, token: 'guess' })).ok, false);
  for (const c of [h, a2, b, x]) c.close();
});
test('everybody drops at once (Wi-Fi restart) and comes back', async () => {
  const { h, ps } = await inQuestion('wild', 6); for (const p of ps) p.close();
  await until(() => h.state.players.every((p) => !p.connected)); assert.equal(h.state.phase, 'question');
  const back = await Promise.all(ps.map(async (p) => { const c = new Client(srv.base); assert.equal((await c.call('player:resume', { pin: h.pin, token: p.token })).ok, true); await until(() => c.state); return c; }));
  assert.equal(new Set(back.map((c) => c.state.me.id)).size, 6); for (const c of [h, ...back]) c.close();
});
test('the teacher can reload the page and keeps control', async () => {
  const { h, ps } = await inQuestion('dino', 2); h.close(); await until(() => ps[0].state.hostAway);
  const h2 = new Client<HostSnapshot>(srv.base); assert.equal((await h2.call('host:resume', { pin: h.pin, hostToken: 'x' })).ok, false);
  assert.equal((await h2.call('host:resume', { pin: h.pin, hostToken: h.token })).ok, true); await until(() => h2.state);
  assert.equal((await h2.call('host:pause')).ok, true); for (const c of [h2, ...ps]) c.close();
});
test('pause stops the clock and answers, resume continues, skip and end work', async () => {
  const { h, ps: [a, b] } = await inQuestion('cyber', 2);
  await h.call('host:pause'); await until(() => a.state.paused); const left = a.state.remainingMs!;
  await wait(2500); assert.equal(h.state.phase, 'question'); assert.equal((await a.call('player:answer', { round: 1, answer: 0 })).ok, false);
  await h.call('host:continue'); await until(() => !a.state.paused); assert.ok(Math.abs(a.state.remainingMs! - left) < 60);
  await h.call('host:next'); await until(() => a.state.phase === 'reveal'); await h.call('host:pause'); await wait(400); assert.equal(a.state.phase, 'reveal', 'a pause also holds the result');
  await h.call('host:continue'); await h.call('host:next'); await until(() => a.state.round === 2 && a.state.phase === 'question'); await h.call('host:end'); await until(() => a.state.phase === 'results');
  assert.equal(h.state.analytics.questions.length, 1); for (const c of [h, a, b]) c.close();
});
test('timers belong to the server: a silent class still moves on', async () => {
  const { h, ps } = await inQuestion('wild', 2); await until(() => h.state.round === 2, 12000, 'round 2 without any clicks'); assert.equal(h.state.analytics.questions[0].none, 2); for (const c of [h, ...ps]) c.close();
});
test('teams: the host can move a player in the lobby, a team cannot be empty, a late joiner goes to the smaller team', async () => {
  const h = await host(srv, 'starforge', { quizId: 30 }), four = await Promise.all([0, 1, 2, 3].map((i) => player(srv, h.pin, `Tým ${i}`)));
  await until(() => h.state.players.length === 4); assert.deepEqual([0, 1].map((t) => h.state.players.filter((p) => p.team === t).length), [2, 2]);
  const t0 = h.state.players.filter((p) => p.team === 0);
  for (const p of t0) assert.equal((await h.call('host:team', { id: p.id })).ok, true);
  await until(() => h.state.players.every((p) => p.team === 1)); assert.deepEqual(await h.call('host:next'), { ok: false, error: 'empty_team' });
  assert.equal((await h.call('host:team', { id: t0[0].id })).ok, true); await until(() => h.state.players.filter((p) => p.team === 0).length === 1);
  await h.call('host:next'); await h.call('host:next'); await until(() => four[0].state.phase === 'question');
  assert.equal((await h.call('host:team', { id: t0[0].id })).ok, false, 'teams are fixed once the game runs');
  const late = await player(srv, h.pin, 'Pozdě'); assert.equal(late.state.me.team, 0); await until(() => h.state.teams![0].size === 2);
  for (const c of [h, late, ...four]) c.close();
});
test('late joiner waits for the next question; late join can be switched off; room can be locked', async () => {
  const { h, ps } = await inQuestion('wild', 2); const late = await player(srv, h.pin, 'Pozdě'); assert.equal(late.state.me.answered, true);
  for (const p of ps) await p.call('player:answer', { round: 1, answer: 0 }); await until(() => h.state.phase !== 'question'); await h.call('host:lock', { on: true }); await assert.rejects(player(srv, h.pin, 'Zamčeno'), /room_locked/);
  const g2 = await inQuestion('wild', 1, { lateJoin: false }); await assert.rejects(player(srv, g2.h.pin, 'Nikdy'), /game_started/); for (const c of [h, late, ...ps, g2.h, ...g2.ps]) c.close();
});
test('skipping the tutorial only marks the player ready, the teacher starts', async () => {
  const h = await host(srv, 'dino', { quizId: 30 }), a = await player(srv, h.pin, 'Rychlík'), b = await player(srv, h.pin, 'Pomalka'); await h.call('host:next'); await until(() => a.state.phase === 'tutorial');
  await a.call('player:ready'); await b.call('player:ready'); await until(() => h.state.players.every((p) => p.ready)); await wait(500); assert.equal(h.state.phase, 'tutorial'); await h.call('host:next'); await until(() => a.state.phase === 'countdown'); for (const c of [h, a, b]) c.close();
});
test('finished games are stored as anonymous totals', async () => {
  const { h, ps } = await playGame('treasure', 3, 2); await wait(300); const g = (await srv.db.query(`SELECT * FROM games WHERE mode = 'treasure' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(g.players, 3); assert.equal(g.right_count + g.wrong_count, 6); assert.doesNotMatch(JSON.stringify(g), /Hráč/); for (const c of [h, ...ps]) c.close();
});
test('room PINs are unique', async () => {
  // earlier tests used up part of this address's room allowance; start the count afresh
  (srv.rooms as any).creates.hits.clear();
  const c = new Client<HostSnapshot>(srv.base), pins = new Set<string>();
  for (let i = 0; i < 60; i++) { const r = await c.call<{ pin: string }>('host:create', { mode: 'dino', quizId: 1 }); if (r.ok) { pins.add(r.pin); assert.match(r.pin, /^\d{6}$/); } await wait(90); }
  assert.ok(pins.size >= 15); assert.ok([...pins].every((p) => srv.rooms.map.has(p))); c.close();
});

