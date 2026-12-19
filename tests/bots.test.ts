import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { HostSnapshot } from '../shared/types.ts';
import { Client, host, player, startServer, until, type Srv } from './helpers.ts';

let srv: Srv;
before(async () => { srv = await startServer(0.05); });
after(async () => { await srv.close(); });

test('the host fills a quiz room with bots: they join, answer by themselves and finish the game; 0 takes them out', async () => {
  const h = await host(srv, 'homiquiz', { quizId: 30, settings: { rounds: 4 } }), a = await player(srv, h.pin, 'Ema');
  assert.ok((await h.call('host:bots', { n: 5 })).ok); await until(() => h.state.players.length === 6);
  assert.equal(h.state.players.filter((p) => p.bot).length, 5); assert.ok(h.state.players.find((p) => p.nick === 'Bot 1'));
  assert.ok((await h.call('host:bots', { n: 2 })).ok); await until(() => h.state.players.length === 3);
  assert.equal((await h.call('host:bots', { n: 'x' })).ok, false);
  assert.ok((await h.call('host:bots', { n: 0 })).ok); await until(() => h.state.players.length === 1);
  assert.ok((await h.call('host:bots', { n: 5 })).ok); await until(() => h.state.players.length === 6);
  assert.ok((await h.call('host:next')).ok); assert.ok((await h.call('host:next')).ok);
  const room = srv.rooms.map.get(h.pin)!;
  // the bots answer every question; the person still has to
  await until(() => room.phase === 'question'); await until(() => room.players.filter((p) => p.bot && p.answered).length === 5);
  assert.equal((await h.call('host:bots', { n: 1 })).ok, false, 'only in the waiting room');
  await until(() => room.phase === 'results', 20000);
  const bots = room.players.filter((p) => p.bot); assert.ok(bots.every((p) => p.correct + p.wrong === 4), 'every bot answered every question');
  assert.ok(bots.reduce((s, p) => s + p.correct, 0) > 6, 'right most of the time');
  for (const c of [h, a]) c.close();
});

test('Among Sums and Homi Fight start with one person and bots; bots walk to tasks and solve them, run and jump', async () => {
  for (const mode of ['sums', 'fight'] as const) {
    const h = new Client<HostSnapshot>(srv.base);
    const r = await h.call<{ pin: string }>('host:create', { mode, practice: { topic: 'negative', difficulty: 'rising' }, settings: {} }); assert.ok(r.ok);
    const pin = (r as any).pin as string; await until(() => h.state);
    const a = await player(srv, pin, 'Ema');
    assert.equal((await h.call('host:next')).ok, false, 'one is not enough');
    assert.ok((await h.call('host:bots', { n: 4 })).ok); await until(() => h.state.players.length === 5);
    assert.ok((await h.call('host:next')).ok); assert.ok((await h.call('host:next')).ok);
    const room = srv.rooms.map.get(pin)!; await until(() => room.phase === 'mission', 8000);
    if (mode === 'sums') {
      const g = room.sums!;
      assert.ok([...g.sp.values()].filter((x) => x.p.bot).every((x) => x.role === 'math'), 'a bot is never a physicist');
      await until(() => g.done > 0 || [...g.sp.values()].some((x) => x.p.bot && x.tasks.some((t) => t.step > 0)), 30000, 'a bot solved a step of a task');
    } else {
      const g = room.fight!; (g as any).stageT = 8000; await until(() => g.stage === 'run');
      const bot = [...g.fp.values()].find((x) => x.p.bot)!, x0 = bot.x;
      await until(() => bot.x > x0 + 3, 8000, 'a bot hero runs');
    }
    room.end(); for (const c of [h, a]) c.close();
  }
});

test('Zombie Outbreak: bots let a small class start; the base fills itself to 100', async () => {
  const h = await host(srv, 'zombie', { quizId: 30 }), a = await player(srv, h.pin, 'Ema');
  assert.equal((await h.call('host:next')).ok, false);
  assert.ok((await h.call('host:bots', { n: 19 })).ok);
  assert.ok((await h.call('host:next')).ok); assert.ok((await h.call('host:next')).ok);
  const room = srv.rooms.map.get(h.pin)!; await until(() => !!room.zombie, 8000);
  assert.equal(room.zombie!.zs.size, 100); assert.equal(room.players.filter((p) => p.bot).length, 0, 'its own bots, not the room\'s');
  room.end(); for (const c of [h, a]) c.close();
});
