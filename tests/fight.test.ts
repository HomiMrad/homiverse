import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomAvatar } from '../shared/avatar.ts';
import {
  ARENA, BODY_H, body, boxHits, course, FIGHT_CHOICES, GROUND, H, HALF_W, MAX_HEARTS, PLATFORMS, RESCUE_MS, REVIVE_HEARTS, REVIVE_STREAK, step, SWEEP, T, WALL_GAP,
  type BossDiff, type FightTick, type FightView, type Level,
} from '../shared/fight.ts';
import type { Difficulty, HostSnapshot } from '../shared/types.ts';
import { Fight } from '../server/game/fight.ts';
import type { GP } from '../server/game/types.ts';
import { practiceTopic, Stream } from '../server/practice.ts';
import { Client, player, startServer, until, wait, type Srv } from './helpers.ts';

// ───────────── the levels ─────────────
/** Every way of moving off one standing spot: walk, jump, jump and double-jump at several moments, both directions. */
function moves(lv: Level, x: number, y: number, open: number) {
  const out: [number, number][] = [];
  for (const dir of [1, -1]) for (const plan of ['walk', 'hop', 'j0', 'j20', 'j30', 'j40', 'j50'] as const) {
    const b = body(x, y); let t = 0, left = false;
    for (let i = 0; i < 240; i++) {
      const jump = (plan !== 'walk' && i === 0) || (plan.startsWith('j') && plan !== 'j0' && i === Number(plan.slice(1)));
      step(lv, b, plan === 'hop' && i > 10 ? 0 : dir, jump, 1 / 60, open); t += 1 / 60;
      if (!b.ground) left = true;
      if (b.y > H + 1) break;
      if (b.ground && (left || (plan === 'walk' && i > 12))) { out.push([Math.round(b.x * 4) / 4, b.y]); break; }
    }
  }
  return out;
}
function reachable(lv: Level, from: number, to: number) {
  const open = 0xff, seen = new Set<string>(), q: [number, number][] = [[from, GROUND]];
  const spiky = (x: number, y: number) => { for (let tx = Math.floor(x - HALF_W); tx <= Math.floor(x + HALF_W); tx++) if (lv.grid[(y - 1) * lv.W + tx] === T.SPIKE) return true; return false; };
  while (q.length) {
    const [x, y] = q.shift()!;
    if (x >= to) return true;
    for (const [nx, ny] of moves(lv, x, y, open)) {
      const k = `${nx}|${ny}`; if (seen.has(k) || spiky(nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
    if (seen.size > 20000) break;
  }
  return false;
}
test('every course can be finished with the real physics and without stepping on a spike', () => {
  for (const diff of FIGHT_CHOICES.boss) for (let seed = 1; seed <= 12; seed++) {
    const c = course(seed * 7919, diff);
    assert.equal(c.sections.length, 3);
    assert.ok(reachable(c, c.start, c.sections[2].gateX + 3), `seed ${seed * 7919} ${diff} cannot be finished`);
    // the same seed always builds the same course: the phone and the server agree
    assert.deepEqual([...course(seed * 7919, diff).grid], [...c.grid]);
  }
});
test('courses grow with the difficulty and every checkpoint has room for the whole class', () => {
  const w: Record<BossDiff, number> = { easy: 0, medium: 0, hard: 0 };
  for (const diff of FIGHT_CHOICES.boss) for (let seed = 1; seed <= 20; seed++) {
    const c = course(seed, diff); w[diff] += c.W / 20;
    for (const s of c.sections) for (let x = s.zone; x < s.gateX; x++) assert.equal(c.grid[GROUND * c.W + x], T.SOLID, 'flat floor in front of every gate');
  }
  assert.ok(w.easy < w.medium && w.medium < w.hard, JSON.stringify(w));
  assert.ok(w.easy > 180, `easy course is ${w.easy} tiles`);
});
test('the arena: platforms can be reached, the sweeps and the wall can be dodged', () => {
  assert.ok(reachable(ARENA, 2, 26), 'from the left to the boss wall');
  // standing on the floor: the high sweep misses, the low one hits; on a side platform the opposite
  const hits = (y: number, [a, b]: [number, number]) => y - BODY_H < b && y > a;
  assert.ok(!hits(GROUND, SWEEP.high) && hits(GROUND, SWEEP.low));
  assert.ok(hits(PLATFORMS[0][2], SWEEP.high) && !hits(PLATFORMS[0][2], SWEEP.low));
  const inside = (y: number, [a, b]: [number, number]) => y - BODY_H >= a && y <= b;
  assert.ok(inside(GROUND, WALL_GAP.low) && inside(PLATFORMS[0][2], WALL_GAP.high));
  // a single jump lifts the feet well above the low sweep, and lands on a side platform
  const b = body(7, GROUND); let top = GROUND;
  for (let i = 0; i < 90; i++) { step(ARENA, b, 0, i === 0, 1 / 60, 0); top = Math.min(top, b.y); }
  assert.ok(top < SWEEP.low[0] - 2, `jump top ${top}`);
  assert.equal(b.y, PLATFORMS[0][2], 'lands on the platform above');
  assert.ok(!boxHits(ARENA, 0, 30, GROUND) && boxHits(ARENA, 0, 31.2, GROUND), 'the Admin\'s wall stops everybody');
});

// ───────────── the engine on its own ─────────────
const gp = (i: number): GP => ({
  id: `p${i}`, token: `t${i}`, ip: '1', nick: `Hráč ${i}`, avatar: randomAvatar(), team: null, socketId: `s${i}`, connected: true, ready: true, correct: 0, wrong: 0, streak: 0, fastMs: 0,
  answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: {}, flags: new Map(), nickLocked: false, chatAt: [],
});
function game(n: number, boss: BossDiff = 'easy') {
  const players = Array.from({ length: n }, (_, i) => gp(i)), stream = new Stream(practiceTopic('negative')!, { difficulty: 'easy', noTrueFalse: true });
  const out: { to: string; e: string; d: any }[] = [], ticks: FightTick[] = [], o = { over: 0, paused: false };
  const g = new Fight(players, {
    settings: { boss }, seed: 4242, difficulty: () => 'easy', next: (l: Difficulty) => stream.next(l), rand: Math.random,
    toPlayer: (to, e, d) => out.push({ to, e, d }), broadcast: (e, d) => { if (e === 'fight') ticks.push(d as FightTick); }, refresh: () => {}, over: () => o.over++, paused: () => o.paused, log: () => {},
  });
  const S = (p: GP) => g.fp.get(p.id)!;
  const run = (ms: number) => { (g as any).at = Date.now() - ms; (g as any).tick(); };
  const runFor = (ms: number, stepMs = 100) => { for (let t = 0; t < ms; t += stepMs) run(stepMs); };
  const right = (p: GP) => { const q = S(p).problem!.q; return q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer; };
  const wrongA = (p: GP) => { const q = S(p).problem!.q; return q.type === 'choice' ? (q.data.correct! + 1) % 4 : q.type === 'number' ? q.data.answer! + 1 : !q.data.truth; };
  const solve = (p: GP) => g.answer(p, S(p).problem!.key, right(p));
  const put = (p: GP, x: number, y = GROUND) => Object.assign(S(p), { x, y });
  return { g, players, S, run, runFor, solve, right, wrongA, put, out, ticks, o };
}
const toRun = (x: ReturnType<typeof game>) => { x.runFor(6200, 400); assert.equal(x.g.stage, 'run'); };
const toFight = (x: ReturnType<typeof game>) => {
  toRun(x);
  for (let i = 0; i < 3; i++) { (x.g as any).sectionT = 1e9; x.run(100); }
  assert.equal(x.g.stage, 'rest'); x.runFor(20200, 400); assert.equal(x.g.stage, 'fight');
};

test('intro, then the run: phones that move during the intro are put back', () => {
  const x = game(3), [a] = x.players;
  assert.equal(x.g.stage, 'intro');
  assert.equal(x.g.move(a, 9, GROUND, 0, 0).ok, false, 'no running before the start');
  toRun(x);
  const s = x.S(a); s.moveAt = Date.now() - 100;
  assert.ok(x.g.move(a, s.x + 0.5, GROUND, 6, 0).ok, 'a normal step');
  s.moveAt = Date.now() - 100;
  assert.equal(x.g.move(a, s.x + 30, GROUND, 6, 0).ok, false, 'no teleporting');
  s.moveAt = Date.now() - 100;
  assert.equal(x.g.move(a, s.x + 0.4, GROUND + 0.5, 0, 0).ok, false, 'not into the floor');
  assert.ok(x.ticks.length > 0 && x.ticks.at(-1)!.ps.length === 3, 'every tick carries everybody');
});
test('a laser hits only once it fires, then the player blinks for a moment; five hits knock you out', () => {
  const x = game(3), [a] = x.players, s = x.S(a);
  toRun(x);
  (x.g as any).laserCd = 1e9;
  x.g.lasers.push({ id: 1, x0: 0, x1: 50, y0: GROUND - 1, y1: GROUND - 0.3, warn: 500, live: 300, t: 0 });
  x.run(300); assert.equal(s.hearts, MAX_HEARTS, 'the warning does not hurt');
  x.run(300); assert.equal(s.hearts, MAX_HEARTS - 1, 'the beam does');
  x.g.lasers.push({ id: 2, x0: 0, x1: 50, y0: GROUND - 1, y1: GROUND - 0.3, warn: 0, live: 300, t: 0 });
  x.run(100); assert.equal(s.hearts, MAX_HEARTS - 1, 'blinking: no second hit');
  const fme = x.out.filter((m) => m.to === 's0' && m.e === 'fme');
  assert.ok(fme.some((m) => m.d.hit), 'the phone is told it was hit');
  s.hearts = 1; s.inv = 0;
  x.g.lasers.push({ id: 3, x0: 0, x1: 50, y0: GROUND - 1, y1: GROUND - 0.3, warn: 0, live: 300, t: 0 });
  x.run(100);
  assert.ok(s.down); assert.equal(s.problem?.kind, 'revive'); assert.equal(s.stats.downs, 1);
});
test('falling into a pit costs a heart and puts you on the last flat spot behind', () => {
  const x = game(3), [a] = x.players, s = x.S(a);
  toRun(x);
  const pit = (() => { for (let i = 10; i < x.g.course.W; i++) if (x.g.course.grid[GROUND * x.g.course.W + i] === T.AIR) return i; return -1; })();
  assert.ok(pit > 0);
  s.x = pit + 0.5; s.y = GROUND; s.moveAt = Date.now() - 200;
  x.g.move(a, pit + 0.5, H + 1, 0, 20);
  assert.equal(s.hearts, MAX_HEARTS - 1); assert.ok(s.x < pit && s.y === GROUND, `back at ${s.x}`); assert.ok(s.fix);
});
test('five right answers in a row bring you back; a wrong one starts the count again', () => {
  const x = game(4), [a] = x.players, s = x.S(a);
  toRun(x);
  s.hearts = 1; (x.g as any).hurt(s, 0);
  assert.ok(s.down);
  for (let i = 0; i < 3; i++) assert.ok(x.solve(a).ok);
  assert.equal(s.streak, 3);
  const w = x.g.answer(a, s.problem!.key, x.wrongA(a)); assert.ok(w.ok && !w.correct);
  assert.equal(s.streak, 0, 'back to zero');
  assert.equal(x.solve(a).ok, false, 'locked for a moment');
  s.problem!.lock = 0;
  for (let i = 0; i < REVIVE_STREAK - 1; i++) { const r = x.solve(a); assert.ok(r.ok && r.correct && !r.done); }
  const last = x.solve(a); assert.ok(last.ok && last.done);
  assert.ok(!s.down); assert.equal(s.hearts, REVIVE_HEARTS); assert.equal(s.problem, null); assert.ok(s.inv > 0);
});
test('a friend standing next to a downed player saves them', () => {
  const x = game(4), [a, b] = x.players, sa = x.S(a);
  toRun(x);
  (x.g as any).laserCd = 1e9;
  x.put(a, 5); sa.hearts = 1; (x.g as any).hurt(sa, 0);
  assert.ok(sa.down); assert.equal(sa.downX, 5, 'waits where they fell');
  x.put(b, 5.5);
  x.runFor(RESCUE_MS + 300);
  assert.ok(!sa.down, 'saved'); assert.equal(x.S(b).stats.rescues, 1);
});
test('a gate opens when most of the class stands in front of it, pulls the rest along and refills hearts', () => {
  const x = game(10), [a] = x.players, sec = x.g.course.sections[0];
  toRun(x);
  (x.g as any).laserCd = 1e9;
  x.players.slice(0, 7).forEach((p) => x.put(p, sec.zone + 2));
  x.S(a).hearts = 2;
  x.runFor(1000);
  assert.equal(x.g.gates, 0, 'not before the minimum time');
  (x.g as any).sectionT = 45000; x.run(100);
  assert.equal(x.g.gates, 1);
  assert.ok(x.players.every((p) => x.S(p).x >= sec.zone - 0.1), 'nobody left behind');
  assert.equal(x.S(a).hearts, 4);
  assert.equal(x.g.section, 1);
});
test('after the third gate: a rest stop in the arena, then the fight; the Admin\'s health grows with the class', () => {
  const small = game(3), big = game(30);
  toFight(small); toFight(big);
  assert.ok(small.players.every((p) => small.S(p).hearts === MAX_HEARTS && small.S(p).x < 12));
  const per = small.g.boss.max / 3;
  assert.ok(Math.abs(big.g.boss.max / 30 - per) < 2, 'the same share per player');
  // with everybody shooting all the time the fight lasts as long as planned: about 175 s on easy, without the shields
  const secs = small.g.boss.max / (3 * (1000 / 450) * 0.65);
  assert.ok(Math.abs(secs - 175) < 2, `${secs}`);
});
test('players fire on their own: small admins close by first, then the Admin', () => {
  const x = game(3), [a] = x.players;
  toFight(x);
  (x.g.boss as any).next = 1e9; (x.g.boss as any).minions = 1e9;
  const hp = x.g.boss.hp;
  x.runFor(1000);
  assert.ok(x.g.boss.hp < hp, 'the Admin loses health'); assert.ok(x.S(a).stats.damage > 0);
  x.g.minions.push({ id: 99, x: x.S(a).x + 2, hp: 3, max: 3, fire: 1e9, touch: 1e9, left: true });
  const before = x.g.boss.hp;
  x.runFor(1000);
  assert.equal(x.g.minions.length, 0, 'the small admin is gone');
  assert.ok(x.players.reduce((n, p) => n + x.S(p).stats.minions, 0) === 1);
  assert.ok(x.ticks.some((t) => t.sh.length > 0), 'shots travel to the screens');
  void before;
});
test('at 70 % the Admin raises a shield: every right answer cracks it, attacks stop meanwhile', () => {
  const x = game(4), [a, b] = x.players;
  toFight(x);
  x.g.boss.hp = Math.floor(x.g.boss.max * 0.69); x.run(100);
  const sh = x.g.boss.shield!;
  assert.ok(sh, 'shield up'); assert.ok(sh.max >= 4);
  assert.ok(x.players.every((p) => x.S(p).problem?.kind === 'shield'));
  assert.equal(x.g.lasers.length, 0); assert.equal(x.g.boss.act, 'none');
  const hp = x.g.boss.hp; x.runFor(500); assert.equal(x.g.boss.hp, hp, 'no damage through the shield');
  let n = 0;
  while (x.g.boss.shield && n < 50) { const p = [a, b][n % 2]; x.S(p).problem!.lock = 0; assert.ok(x.solve(p).ok); n++; }
  assert.equal(n, sh.max); assert.equal(x.g.boss.shields, 1);
  assert.ok(x.players.every((p) => x.S(p).problem === null), 'questions go away');
});
test('a shield nobody breaks explodes: everybody loses a heart', () => {
  const x = game(3);
  toFight(x);
  x.g.boss.hp = Math.floor(x.g.boss.max * 0.69); x.run(100);
  x.g.boss.shield!.time = 50; x.run(100);
  assert.equal(x.g.boss.shield, null);
  assert.ok(x.players.every((p) => x.S(p).hearts === MAX_HEARTS - 1));
});
test('the slam wave hits who stands on the floor, never who jumps or stands on a platform', () => {
  const x = game(3), [a, b, c] = x.players;
  toFight(x);
  (x.g.boss as any).next = 1e9; (x.g.boss as any).minions = 1e9;
  x.put(a, 10); x.put(b, 10, GROUND - 2); x.put(c, PLATFORMS[0][0] + 1, PLATFORMS[0][2]);
  x.g.boss.act = 'slam'; x.g.boss.actT = 800; x.g.wave = 10.3;
  x.run(1);
  assert.equal(x.S(a).hearts, MAX_HEARTS - 1); assert.equal(x.S(b).hearts, MAX_HEARTS); assert.equal(x.S(c).hearts, MAX_HEARTS);
});
test('defeating the Admin opens the portal, then the game ends; everyone down at once means the Admin wins', () => {
  const x = game(3);
  toFight(x);
  x.g.boss.hp = 1; x.g.boss.shields = 3; x.runFor(600);
  assert.equal(x.g.stage, 'portal'); assert.equal(x.g.winner, 'class');
  x.runFor(9200, 400); assert.equal(x.g.stage, 'over'); assert.equal(x.o.over, 1);
  const v = x.g.view(x.players[0]) as FightView; assert.ok(v.stats && Object.keys(v.stats).length === 3);
  const y = game(3);
  toRun(y);
  for (const p of y.players) { y.S(p).hearts = 1; (y.g as any).hurt(y.S(p), 0); }
  assert.equal(y.g.stage, 'lost'); assert.equal(y.g.winner, 'boss');
});
test('a pause freezes the clock, the lasers and the boss', () => {
  const x = game(3);
  toRun(x); x.o.paused = true;
  const t = x.g.stageT; x.runFor(3000);
  assert.equal(x.g.stageT, t);
});

// ───────────── over the network ─────────────
let srv: Srv;
before(async () => { srv = await startServer(0.05); });
after(async () => { await srv.close(); });
test('a whole Homi Fight room: three phones join, the big screen and the phones get the fight, answers and moves go through', async () => {
  const h = new Client<HostSnapshot>(srv.base);
  const r = await h.call<{ pin: string }>('host:create', { mode: 'fight', practice: { topic: 'negative', difficulty: 'rising' }, settings: { fight: { boss: 'medium' } } });
  assert.ok(r.ok, JSON.stringify(r)); const pin = (r as any).pin;
  await until(() => h.state);
  const a = await player(srv, pin, 'Ada'), b = await player(srv, pin, 'Bob');
  assert.equal((await h.call('host:next')).ok, false, 'two are not enough');
  const c = await player(srv, pin, 'Cyril');
  assert.ok((await h.call('host:next')).ok); assert.ok((await h.call('host:next')).ok);
  const room = srv.rooms.map.get(pin)!;
  assert.equal(room.settings.fight?.boss, 'medium'); assert.equal(room.settings.teams, false);
  await until(() => a.state?.phase === 'mission', 4000);
  const ticks: FightTick[] = [], hostTicks: FightTick[] = [];
  a.s.on('fight', (t) => ticks.push(t)); h.s.on('fight', (t) => hostTicks.push(t));
  await until(() => ticks.length > 3 && hostTicks.length > 3);
  assert.equal(ticks.at(-1)!.ps.length, 3);
  const f = room.fight!;
  (f as any).stageT = 6000; await until(() => f.stage === 'run');
  const me = f.fp.get(room.players[0].id)!; me.moveAt = Date.now() - 100;
  a.s.emit('f:move', { x: me.x + 0.4, y: GROUND, vx: 6, vy: 0 });
  await until(() => Math.abs(f.fp.get(room.players[0].id)!.x - me.x) < 1e-9 && me.x > 3);
  // knocked out: the phone gets a question, five right answers bring it back
  me.hearts = 1; (f as any).hurt(me, 0);
  await until(() => (a.state.me.data as FightView).problem?.kind === 'revive');
  for (let i = 0; i < REVIVE_STREAK; i++) {
    const pr = me.problem!, q = pr.q, ans = q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer;
    const res = await a.call<{ correct: boolean }>('f:answer', { key: pr.key, answer: ans }); assert.ok(res.ok && res.correct);
  }
  await until(() => !(a.state.me.data as FightView).down);
  assert.equal((await b.call('f:answer', { key: 1, answer: 0 })).ok, false, 'no question, no answer');
  assert.ok((await h.call('host:end')).ok);
  await until(() => a.state.phase === 'results' && h.state.phase === 'results');
  assert.ok(h.state.board); assert.equal(a.state.me.score >= 0, true);
  await wait(50);
  const games = await srv.db.query<{ mode: string }>(`SELECT mode FROM games WHERE mode = 'fight'`);
  assert.equal(games.rows.length, 1, 'the game is in the statistics');
  for (const x of [a, b, c, h]) x.close();
});
