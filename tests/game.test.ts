import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { MODES } from '../shared/modes.ts';
import type { HostSnapshot, ModeId } from '../shared/types.ts';
import { Client, host, player, right, startServer, until, wait, wrong, type Srv } from './helpers.ts';

let srv: Srv;
before(async () => { srv = await startServer(); });
after(async () => { await srv.close(); });

/** Plays a whole game with bots that behave like a class: most answers right, random choices in the game phase. */
async function playGame(mode: ModeId, count: number, rounds: number, skill = 0.75) {
  const h = await host(srv, mode, { quizId: 30, settings: { rounds } });
  const ps = await Promise.all(Array.from({ length: count }, (_, i) => player(srv, h.pin, `Hráč ${i + 1}`)));
  await until(() => h.state.players.length === count);
  assert.equal((await h.call('host:next')).ok, true);
  await until(() => ps.every((p) => p.state.phase === 'tutorial'));
  assert.equal((await h.call('host:next')).ok, true);
  const used = new Set<string>(), problems: string[] = [];
  for (let r = 1; r <= rounds; r++) {
    await until(() => ps.every((p) => p.state.phase === 'question' && p.state.round === r), 8000, `question ${r}`);
    const acks = await Promise.all(ps.map((p) => p.call('player:answer', { round: r, answer: Math.random() < skill ? right(srv, h.pin) : wrong(srv, h.pin) })));
    problems.push(...acks.filter((a) => !a.ok).map((a: any) => a.error));
    await until(() => ps.every((p) => p.state.phase === 'action' && p.state.round === r), 8000, `action ${r}`);
    await Promise.all(ps.map(async (p) => {
      for (let i = 0; i < 25; i++) {
        if (p.state.phase !== 'action' || p.state.round !== r || p.state.me.acted) return;
        const z = p.state.me.puzzle, open = p.state.me.options.filter((x) => x.enabled);
        let a;
        if (z) a = await p.call('player:act', { round: r, option: 'solve', target: srv.rooms.map.get(h.pin)!.byToken(p.token)!.puzzle?.right ?? 0 });
        else {
          const real = open.filter((x) => x.id !== 'save'), o = (real.length ? real : open)[Math.floor(Math.random() * (real.length || open.length))];
          if (!o) { await wait(5); continue; }
          a = await p.call('player:act', { round: r, option: o.id, target: o.targets?.[Math.floor(Math.random() * o.targets.length)]?.id });
          if (a.ok) used.add(o.id.split(':')[0]);
        }
        if (!a.ok && !['option_gone', 'too_late', 'already_acted'].includes(a.error)) problems.push(a.error);
        await wait(8);
      }
    }));
  }
  await until(() => h.state.phase === 'results' && ps.every((p) => p.state.phase === 'results'));
  return { h, ps, used, problems };
}

const EXPECT: Record<ModeId, string[]> = { starforge: ['build'], dino: ['grow', 'scout'], cyber: ['firewall', 'challenge', 'bank', 'audit'], treasure: ['explore', 'buy'], wild: ['invite', 'expand', 'ranger'] };
for (const m of MODES) test(`${m.id}: 30 players play a full game from lobby to results`, async () => {
  const { h, ps, used, problems } = await playGame(m.id, 30, 8);
  assert.deepEqual(problems, []);
  for (const e of EXPECT[m.id]) assert.ok(used.has(e), `action ${e} was used`);
  const s = h.state;
  assert.equal(s.players.length, 30); assert.equal(s.analytics.questions.length, 8);
  assert.equal(s.analytics.correct + s.analytics.wrong, 240);
  assert.ok(s.players.every((p, i) => !i || s.players[i - 1].score >= p.score), 'sorted by score');
  for (const p of ps) { const x = s.players.find((y) => y.id === p.state.me.id)!; assert.equal(p.state.me.score, x.score); assert.equal(p.state.me.rank, x.rank); assert.equal(x.correct + x.wrong, 8); }
  if (m.team) { assert.equal(s.teams!.length, 2); assert.ok(s.teams!.every((t) => t.score > 0 && t.size === 15)); } else assert.ok(s.standing! >= 0 && s.standing! <= 30);
  for (const c of [h, ...ps]) c.close();
});

test('50 players fit in one room', async () => {
  const { h, ps } = await playGame('wild', 50, 2);
  assert.equal(h.state.players.length, 50); for (const c of [h, ...ps]) c.close();
});

test('five rooms run at the same time without mixing', async () => {
  const games = await Promise.all(MODES.map((m) => playGame(m.id, 12, 4)));
  assert.equal(new Set(games.map((g) => g.h.pin)).size, 5);
  for (const [i, g] of games.entries()) { assert.equal(g.h.state.mode, MODES[i].id); assert.equal(g.h.state.players.length, 12); assert.deepEqual(g.problems, []); for (const c of [g.h, ...g.ps]) c.close(); }
});

async function inQuestion(mode: ModeId = 'treasure', n = 3, settings = {}) {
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
  assert.ok(L[0].points > L[1].points, 'faster is worth more'); assert.ok(L[1].points >= 100); assert.equal(L[2].points, 0); assert.equal(L[2].resource, 0);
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
test('clicking a game action many times counts once', async () => {
  const { h, ps: [a, b] } = await inQuestion('treasure', 2);
  for (const p of [a, b]) await p.call('player:answer', { round: 1, answer: right(srv, h.pin) });
  await until(() => a.state.phase === 'action');
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => a.call('player:act', { round: 1, option: 'explore', target: String(i) })));
  assert.equal(rs.filter((r) => r.ok).length, 1);
  assert.equal((await b.call('player:act', { round: 1, option: 'buy:museum' })).ok, false, 'cannot buy without coins');
  assert.equal((await b.call('player:act', { round: 1, option: 'explore', target: '99' })).ok, false);
  await until(() => a.state.me.data.tiles.filter(Boolean).length === 1);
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
  await until(() => a.state.phase === 'action'); const before = a.state.me;
  a.close(); await until(() => h.state.players.find((p) => p.id === before.id)?.connected === false);
  await b.call('player:act', { round: 1, option: 'save' }); await until(() => b.state.round === 2);
  const a2 = new Client(srv.base); assert.equal((await a2.call('player:resume', { pin: h.pin, token: a.token })).ok, true);
  await until(() => a2.state); assert.equal(a2.state.me.id, before.id); assert.equal(a2.state.me.correct, 1); assert.ok(a2.state.me.score >= before.score); assert.equal(a2.state.me.resource, before.resource);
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
  await h.call('host:next'); await until(() => a.state.phase === 'reveal'); await h.call('host:next'); await until(() => a.state.phase === 'action');
  await h.call('host:next'); await until(() => a.state.round === 2); await h.call('host:end'); await until(() => a.state.phase === 'results');
  assert.equal(h.state.analytics.questions.length, 1); for (const c of [h, a, b]) c.close();
});
test('timers belong to the server: a silent class still moves on', async () => {
  const { h, ps } = await inQuestion('wild', 2); await until(() => h.state.round === 2, 12000, 'round 2 without any clicks'); assert.equal(h.state.analytics.questions[0].none, 2); for (const c of [h, ...ps]) c.close();
});
test('storm: wrong answers cost hearts, out players still play and can return', async () => {
  const { h, ps: [a, b] } = await inQuestion('treasure', 2, { rounds: 15 }); const room = srv.rooms.map.get(h.pin)!; let sawOut = false, back = false;
  for (let r = 1; r <= 11; r++) {
    await until(() => a.state.phase === 'question' && a.state.round === r && b.state.round === r && b.state.phase === 'question', 8000, `q${r}`);
    const me = room.byToken(a.token)!; await a.call('player:answer', { round: r, answer: sawOut ? right(srv, h.pin) : wrong(srv, h.pin) }); await b.call('player:answer', { round: r, answer: right(srv, h.pin) });
    await until(() => a.state.phase !== 'question'); if (me.out) sawOut = true; if (sawOut && !me.out) back = true; if (r === 3) assert.equal(me.hearts, 2);
    await until(() => h.state.phase === 'reveal' || h.state.phase === 'action'); if (h.state.phase === 'reveal') await h.call('host:next'); await until(() => h.state.phase === 'action'); await h.call('host:next');
  }
  assert.ok(sawOut, 'was out after three storms'); assert.ok(back, 'returned after two right answers'); assert.equal(room.byToken(b.token)!.hearts, 3); for (const c of [h, a, b]) c.close();
});
test('cyber: a solved challenge switches a shield off, the victim can trace it', async () => {
  const { h, ps: [a, b] } = await inQuestion('cyber', 2); const room = srv.rooms.map.get(h.pin)!, A = room.byToken(a.token)!, B = room.byToken(b.token)!; B.data.layers = 0;
  for (const p of [a, b]) await p.call('player:answer', { round: 1, answer: right(srv, h.pin) }); await until(() => a.state.phase === 'action');
  assert.equal((await a.call('player:act', { round: 1, option: 'challenge', target: B.id })).ok, true); await until(() => a.state.me.puzzle); assert.equal('right' in a.state.me.puzzle!, false, 'solution stays on the server');
  await a.call('player:act', { round: 1, option: 'solve', target: A.puzzle!.right }); assert.equal(B.data.down, true); assert.ok(A.data.vault >= 120);
  await b.call('player:act', { round: 1, option: 'save' }); await until(() => b.state.round === 2); assert.equal(b.state.me.data.down, true); assert.doesNotMatch(JSON.stringify(b.state.me.data), new RegExp(A.id));
  B.res = 5; for (const p of [a, b]) await p.call('player:answer', { round: 2, answer: right(srv, h.pin) }); await until(() => b.state.phase === 'action' && b.state.round === 2); assert.equal(B.data.down, false, 'shield is back after one question');
  const v = B.data.vault; assert.equal((await b.call('player:act', { round: 2, option: 'investigate', target: A.id })).ok, true); assert.equal(B.data.vault, v + 100); for (const c of [h, a, b]) c.close();
});
test('uneven teams are fair: one against three can finish the station too', async () => {
  const { h, ps } = await inQuestion('starforge', 4); const room = srv.rooms.map.get(h.pin)!; assert.deepEqual(room.teams.map((t) => t.size), [2, 2]);
  const need = room.teams[0].data.need.core; assert.ok(need > 0); for (const c of [h, ...ps]) c.close();
  const h2 = await host(srv, 'starforge', { quizId: 30 }), four = await Promise.all([0, 1, 2, 3].map((i) => player(srv, h2.pin, `Tým ${i}`))); const mover = h2.state.players.find((p) => p.team === 0)!;
  assert.equal((await h2.call('host:team', { id: mover.id })).ok, true); await h2.call('host:next'); await h2.call('host:next'); await until(() => four[0].state.phase === 'question'); const t = srv.rooms.map.get(h2.pin)!.teams;
  const sum = (d: any) => Object.values(d.need as Record<string, number>).reduce((x, y) => x + y, 0); assert.ok(Math.abs(sum(t[1].data) / sum(t[0].data) - 3) < 0.5); for (const c of [h2, ...four]) c.close();
});
test('late joiner waits for the next question; late join can be switched off; room can be locked', async () => {
  const { h, ps } = await inQuestion('wild', 2); const late = await player(srv, h.pin, 'Pozdě'); assert.equal(late.state.me.answered, true);
  for (const p of ps) await p.call('player:answer', { round: 1, answer: 0 }); await h.call('host:next'); await until(() => h.state.phase !== 'question'); await h.call('host:lock', { on: true }); await assert.rejects(player(srv, h.pin, 'Zamčeno'), /room_locked/);
  const g2 = await inQuestion('wild', 1, { lateJoin: false }); await assert.rejects(player(srv, g2.h.pin, 'Nikdy'), /game_started/); for (const c of [h, late, ...ps, g2.h, ...g2.ps]) c.close();
});
test('skipping the tutorial only marks the player ready, the teacher starts', async () => {
  const h = await host(srv, 'dino', { quizId: 30 }), a = await player(srv, h.pin, 'Rychlík'), b = await player(srv, h.pin, 'Pomalka'); await h.call('host:next'); await until(() => a.state.phase === 'tutorial');
  await a.call('player:ready'); await b.call('player:ready'); await until(() => h.state.players.every((p) => p.ready)); await wait(500); assert.equal(h.state.phase, 'tutorial'); await h.call('host:next'); await until(() => a.state.phase === 'countdown'); for (const c of [h, a, b]) c.close();
});
test('finished games are stored as anonymous totals', async () => {
  const { h, ps } = await playGame('treasure', 3, 2); await wait(300); const g = (await srv.db.query(`SELECT * FROM games ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(g.players, 3); assert.equal(g.right_count + g.wrong_count, 6); assert.doesNotMatch(JSON.stringify(g), /Hráč/); for (const c of [h, ...ps]) c.close();
});
test('room PINs are unique', async () => {
  const c = new Client<HostSnapshot>(srv.base), pins = new Set<string>();
  for (let i = 0; i < 60; i++) { const r = await c.call<{ pin: string }>('host:create', { mode: 'dino', quizId: 1 }); if (r.ok) { pins.add(r.pin); assert.match(r.pin, /^\d{6}$/); } await wait(90); }
  assert.ok(pins.size >= 15); assert.ok([...pins].every((p) => srv.rooms.map.has(p))); c.close();
});

