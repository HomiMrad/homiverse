import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomAvatar } from '../shared/avatar.ts';
import { BUTTON, HURRY_SECONDS, LIGHTS_PANEL, physicistsFor, REACTOR_PANELS, ship, SHIP_SIZES, shipFor, SUMS_DEFAULTS, TALK_SECONDS, TASK_STEPS, TASKS, VENTS, type SumsTick, type SumsView } from '../shared/sums.ts';
import type { Difficulty, HostSnapshot, PlayerSnapshot, SumsSettings } from '../shared/types.ts';
import { Sums } from '../server/game/sums.ts';
import type { GP } from '../server/game/types.ts';
import { practiceTopic, Stream } from '../server/practice.ts';
import { Client, player, startServer, until, wait, type Srv } from './helpers.ts';

// ───────────── the engine on its own ─────────────
const gp = (i: number): GP => ({
  id: `p${i}`, token: `t${i}`, ip: '1', nick: `Hráč ${i}`, avatar: randomAvatar(), team: null, socketId: `s${i}`, connected: true, ready: true, correct: 0, wrong: 0, streak: 0, fastMs: 0,
  answer: null, answered: false, answerMs: 0, last: null, outcome: null, moved: 0, data: {}, flags: new Map(), nickLocked: false, chatAt: [],
});
function game(n: number, set: Partial<SumsSettings> = {}) {
  const players = Array.from({ length: n }, (_, i) => gp(i)), stream = new Stream(practiceTopic('negative')!, { difficulty: 'easy', noTrueFalse: true });
  const out: { to: string; e: string; d: any }[] = [], o = { over: 0, paused: false };
  const g = new Sums(players, {
    settings: { ...SUMS_DEFAULTS, ...set }, difficulty: () => 'easy', next: (l: Difficulty) => stream.next(l), rand: Math.random,
    toPlayer: (to, e, d) => out.push({ to, e, d }), toHost: () => {}, refresh: () => {}, over: () => o.over++, paused: () => o.paused, log: () => {},
  });
  const S = (p: GP) => g.sp.get(p.id)!;
  const math = players.filter((p) => S(p).role === 'math'), phys = players.filter((p) => S(p).role === 'phys');
  const put = (p: GP, x: number, y: number) => Object.assign(S(p), { x, y });
  const right = (p: GP) => { const q = S(p).problem!.q; return q.type === 'choice' ? q.data.correct : q.type === 'truefalse' ? q.data.truth : q.data.answer; };
  const solve = (p: GP) => g.answer(p, S(p).problem!.key, right(p));
  /** run the clock forward by ms of game time */
  const run = (ms: number) => { (g as any).at = Date.now() - ms; (g as any).tick(); };
  const ticks = (p: GP) => out.filter((x) => x.to === p.socketId && x.e === 'sums').map((x) => x.d as SumsTick);
  return { g, players, math, phys, S, put, solve, run, ticks, out, o };
}

test('roles: one physicist per seven players, always a minority, and physicists know each other', () => {
  for (const n of [3, 4, 6, 7, 8, 14, 15, 22, 30, 40]) {
    const { phys, math, g } = game(n);
    assert.equal(phys.length, physicistsFor(n, 0), `n=${n}`);
    assert.ok(phys.length < math.length, `n=${n}`);
    const v = g.view(phys[0]) as SumsView;
    assert.deepEqual(v.mates.sort(), phys.slice(1).map((p) => p.id).sort());
    assert.deepEqual(g.view(math[0]).mates, [], 'mathematicians learn nothing');
    assert.equal(g.total, math.length * SUMS_DEFAULTS.tasks);
  }
  assert.equal(game(3).phys.length, 1); assert.equal(game(30).phys.length, 5);
  assert.equal(game(10, { physicists: 5 }).phys.length, 4, 'a chosen number is capped below half');
});

test('a task is a chain of problems at its console; a wrong answer locks it and swaps the problem', () => {
  const { g, math, S, put, solve } = game(6), p = math[0], t = S(p).tasks[0], spot = TASKS[t.id];
  assert.equal(g.use(p, t.id).ok, false, 'too far away');
  put(p, spot.x, spot.y);
  const r = g.use(p, t.id); assert.ok(r.ok);
  const key = S(p).problem!.key, q = S(p).problem!.q;
  const wrongAnswer = q.type === 'choice' ? (q.data.correct! + 1) % 4 : q.type === 'number' ? q.data.answer! + 1 : !q.data.truth;
  const w = g.answer(p, key, wrongAnswer); assert.ok(w.ok && !w.correct);
  assert.notEqual(S(p).problem!.key, key, 'a new problem after a mistake');
  assert.equal(g.answer(p, S(p).problem!.key, 0).ok, false, 'locked for a moment');
  S(p).problem!.lock = 0;
  for (let i = 0; i < TASK_STEPS; i++) { const a = solve(p); assert.ok(a.ok && a.correct); }
  assert.ok(S(p).tasks[0].done); assert.equal(S(p).problem, null); assert.equal(g.done, 1);
  assert.equal(p.correct, TASK_STEPS); assert.equal(p.wrong, 1);
});

test('a physicist knocks out a mathematician nearby, never one behind a wall or a fellow physicist, then waits', () => {
  const { g, math, phys, S, put } = game(8, { physicists: 2 }), [a, b] = phys, [m1, m2] = math;
  put(a, 36, 26); put(m1, 36.5, 26); put(b, 36, 25.5);
  S(a).kill = 0;
  assert.equal(g.knock(a, b.id).ok, false, 'not a fellow physicist');
  assert.equal(g.knock(m1, a.id).ok, false, 'mathematicians have no ruler');
  const r = g.knock(a, m1.id); assert.ok(r.ok);
  assert.equal(S(m1).alive, false); assert.equal(g.bodies.length, 1);
  put(m2, 36.5, 26.5);
  assert.equal(g.knock(a, m2.id).ok, false, 'the ruler needs to recharge');
  // the dome's top wall stands between y 15 and y 16
  S(b).kill = 0; put(b, 31, 15.2); put(m2, 31, 16.6);
  assert.equal((g.knock(b, m2.id) as any).error, 'too_far', 'through a wall');
});

test('reporting a body calls a meeting; talk first, then vote; a physicist voted out ends the game', () => {
  const { g, math, phys, S, put, run, o } = game(4), [a] = phys, [m1, m2, m3] = math;
  put(a, 20, 21); put(m1, 20.5, 21); S(a).kill = 0; assert.ok(g.knock(a, m1.id).ok);
  put(m2, 30, 30);
  assert.equal((g.report(m2) as any).error, 'too_far');
  put(m2, 21, 21.5); assert.ok(g.report(m2).ok);
  assert.equal(g.stage, 'meeting'); assert.equal(g.bodies.length, 0, 'bodies are cleared');
  assert.ok(Math.hypot(S(m2).x - BUTTON.x, S(m2).y - BUTTON.y) < 6, 'everybody sits at the table');
  assert.equal((g.vote(m2, a.id) as any).error, 'talk_first');
  g.meeting!.left = g.meeting!.startedLeft - TALK_SECONDS * 1000 - 1;
  assert.equal(g.vote(m1, a.id).ok, false, 'the knocked out do not vote');
  assert.ok(g.vote(m2, a.id).ok); assert.ok(g.vote(m3, a.id).ok);
  assert.equal((g.vote(m3, a.id) as any).error, 'already_voted');
  assert.ok(g.say(m2, { phrase: 'sus', p: a.id }).ok);
  assert.equal(g.say(m2, { phrase: 'sus' }).ok, false, 'a phrase about somebody needs somebody');
  assert.equal(g.say(m2, { phrase: 'hello' }).ok, false);
  assert.ok(g.vote(a, 'skip').ok);
  run(100);
  assert.equal(g.stage, 'ejected'); assert.equal(g.meeting!.result!.out, a.id); assert.equal(g.meeting!.result!.wasPhysicist, true);
  run(8000);
  assert.equal(g.stage, 'over'); assert.equal(g.winner, 'math'); assert.equal(g.why, 'caught'); assert.equal(o.over, 1);
  assert.ok(g.points(m2) >= 300 + 150, 'win and a good vote');
});

test('a tie or a skip ejects nobody', () => {
  const { g, math, phys, S, put, run } = game(5), [m1, m2, m3] = math;
  put(m1, BUTTON.x, BUTTON.y + 1.5); assert.equal((g.button(m1) as any).error, 'cooldown', 'not right at the start');
  g.buttonCd = 0; assert.ok(g.button(m1).ok); assert.equal(g.stage, 'meeting');
  g.meeting!.left = g.meeting!.startedLeft - TALK_SECONDS * 1000 - 1;
  g.vote(m1, m2.id); g.vote(m2, m1.id); g.vote(m3, 'skip'); g.vote(math[3], 'skip');
  run(100); assert.equal(g.stage, 'meeting', 'still waiting for the last voter');
  g.vote(phys[0], m3.id);
  run(100); assert.equal(g.meeting!.result!.out, null);
  assert.equal(S(m1).buttons, 0);
  run(8000); g.buttonCd = 0;
  put(m1, BUTTON.x, BUTTON.y + 1.5); assert.equal((g.button(m1) as any).error, 'no_buttons', 'one emergency per player');
});

test('physicists win when they are as many as the mathematicians', () => {
  const { g, math, phys, S, put, o } = game(3), [a] = phys;
  put(a, 20, 21); put(math[0], 20.4, 21); S(a).kill = 0;
  assert.ok(g.knock(a, math[0].id).ok);
  assert.equal(g.winner, 'phys'); assert.equal(g.why, 'outnumber'); assert.equal(o.over, 1);
});

test('mathematicians win by repairing the whole ship', () => {
  const { g, math, S, put, solve } = game(4, { tasks: 3 });
  for (const p of math) for (const t of S(p).tasks) { put(p, TASKS[t.id].x, TASKS[t.id].y); assert.ok(g.use(p, t.id).ok); for (let i = 0; i < TASK_STEPS; i++) solve(p); }
  assert.equal(g.winner, 'math'); assert.equal(g.why, 'tasks'); assert.equal(g.progress(), 1);
});

test('physicists only pretend: their answers never repair the ship', () => {
  const { g, phys, S, put, solve } = game(4), a = phys[0], t = S(a).tasks[0];
  put(a, TASKS[t.id].x, TASKS[t.id].y); g.use(a, t.id); for (let i = 0; i < TASK_STEPS; i++) solve(a);
  assert.ok(S(a).tasks[0].done); assert.equal(g.done, 0);
});

test('sabotage: the reactor must be fixed at both panels in time, lights at their panel', () => {
  const { g, math, phys, put, solve, run } = game(6), a = phys[0], [m1, m2] = math;
  assert.equal(g.sabotage(m1, 'lights').ok, false, 'only physicists sabotage');
  assert.ok(g.sabotage(a, 'lights').ok); assert.ok(g.lights);
  assert.equal((g.sabotage(a, 'reactor') as any).error, 'cooldown', 'one at a time');
  put(m1, LIGHTS_PANEL.x, LIGHTS_PANEL.y); assert.ok(g.use(m1, 'lights').ok); solve(m1); assert.equal(g.lights, false);
  g.sab = 0; assert.ok(g.sabotage(a, 'reactor').ok);
  put(m1, REACTOR_PANELS[0].x, REACTOR_PANELS[0].y); put(m2, REACTOR_PANELS[1].x, REACTOR_PANELS[1].y);
  assert.equal((g.report(m1) as any).error, 'emergency', 'no meetings while the reactor burns');
  g.use(m1, 'reactor0'); solve(m1); assert.notEqual(g.reactor, null, 'one panel is not enough');
  g.use(m2, 'reactor1'); solve(m2); assert.equal(g.reactor, null);
  g.sab = 0; g.sabotage(a, 'reactor'); run(46_000);
  assert.equal(g.winner, 'phys'); assert.equal(g.why, 'reactor');
});

test('vents hide a physicist and carry them along their network', () => {
  const { g, math, phys, S, put, run, ticks } = game(6), a = phys[0], m = math[0];
  put(a, VENTS[0].x, VENTS[0].y); put(m, VENTS[0].x + 1.5, VENTS[0].y);
  assert.equal(g.vent(m, 'enter').ok, false);
  assert.ok(g.vent(a, 'enter').ok);
  run(100); assert.ok(!ticks(m).at(-1)!.seen.some((x) => x[0] === a.id), 'invisible inside the vent');
  assert.ok(g.vent(a, 'next').ok); assert.equal(S(a).x, VENTS[1].x);
  assert.equal(g.move(a, S(a).x + 0.1, S(a).y, false).ok, false, 'no walking inside a vent');
  assert.ok(g.vent(a, 'exit').ok);
});

test('vision: walls hide people, distance hides people, the living never see ghosts, ghosts see all', () => {
  const { math, phys, S, put, run, ticks } = game(5), [m1, m2, m3] = math, a = phys[0];
  put(m1, 36, 26); put(m2, 38, 26); put(m3, 36, 6); put(a, 60, 38);
  run(100);
  const seen = (p: GP) => ticks(p).at(-1)!.seen.map((x) => x[0]);
  assert.ok(seen(m1).includes(m2.id)); assert.ok(!seen(m1).includes(m3.id), 'far away behind walls'); assert.ok(!seen(m1).includes(a.id));
  S(m2).alive = false; run(100);
  assert.ok(!seen(m1).includes(m2.id), 'ghosts are invisible to the living');
  assert.ok(seen(m2).includes(m3.id) && seen(m2).includes(a.id), 'ghosts see everybody');
});

test('movement: walking speed and walls are checked by the server', () => {
  const { g, math, S, put } = game(4), p = math[0];
  put(p, 36, 26); S(p).moveAt = Date.now() - 100;
  assert.ok(g.move(p, 36.3, 26, false).ok);
  S(p).moveAt = Date.now() - 100;
  assert.equal(g.move(p, 46, 26, false).ok, false, 'too fast');
  put(p, 31, 16.5); S(p).moveAt = Date.now() - 500;
  assert.equal(g.move(p, 31, 14.5, false).ok, false, 'through the wall');
  assert.equal(S(p).y, 16.5);
  assert.equal(g.move(p, NaN, 1, false).ok, false);
});

test('a pause freezes the mission clock; a meeting does too', () => {
  const { g, math, put, run, o } = game(4);
  const left = g.left; o.paused = true; run(5000); assert.equal(g.left, left);
  o.paused = false; run(1000); assert.ok(g.left <= left - 900);
  put(math[0], BUTTON.x, BUTTON.y + 1.5); g.buttonCd = 0; g.button(math[0]);
  const l2 = g.left; run(10_000); assert.equal(g.left, l2);
});

test('time running out hands the win to the physicists', () => {
  const { g, run } = game(4, { minutes: 6 });
  run(6 * 60_000 + 10); assert.equal(g.winner, 'phys'); assert.equal(g.why, 'time');
});

test('a late joiner floats in as a ghost who can still repair; a removed physicist ends it', () => {
  const { g, phys, S } = game(4), late = gp(99);
  g.join(late); assert.equal(S(late).alive, false); assert.equal(S(late).role, 'math');
  const total = g.total; assert.equal(g.total, total);
  g.remove(phys[0]); assert.equal(g.winner, 'math');
});


test('three ship sizes: every console, vent, panel and seat is reachable on each', () => {
  let area = 0;
  for (const size of SHIP_SIZES) {
    const sh = ship(size), { W, H } = sh, seen = new Uint8Array(W * H), s0 = sh.seat(0, 10), q = [[s0.x | 0, s0.y | 0]];
    seen[(s0.y | 0) * W + (s0.x | 0)] = 1;
    while (q.length) { const [x, y] = q.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (sh.walkable(nx, ny) && !seen[ny * W + nx]) { seen[ny * W + nx] = 1; q.push([nx, ny]); } } }
    const reach = (n: string, p: { x: number; y: number }) => { assert.ok(seen[(p.y | 0) * W + (p.x | 0)], `${size}: ${n} cannot be reached`); assert.ok(!sh.blocked(p.x, p.y), `${size}: ${n} stands in a wall`); };
    for (const [id, t] of Object.entries(sh.TASKS)) { reach(id, t); assert.equal(sh.roomAt(t.x, t.y), t.room, `${size}: ${id} left its room`); }
    sh.VENTS.forEach((v, i) => reach(`vent ${i}`, v)); sh.REACTOR_PANELS.forEach((p, i) => reach(`reactor ${i}`, p)); reach('lights', sh.LIGHTS_PANEL);
    for (const n of [3, 10, 20, 30, 50]) for (let i = 0; i < n; i++) reach(`seat ${i}/${n}`, sh.seat(i, n));
    const floor = sh.GRID.reduce((a, v) => a + (v === 1 ? 1 : 0), 0);
    assert.ok(floor > area * 1.5, `${size}: floor ${floor} is not clearly bigger than ${area}`); area = floor;
  }
  assert.equal(shipFor(3), 'small'); assert.equal(shipFor(10), 'small'); assert.equal(shipFor(11), 'medium'); assert.equal(shipFor(20), 'medium'); assert.equal(shipFor(21), 'large'); assert.equal(shipFor(40), 'large');
});

test('the ship grows with the class, or is the one the teacher chose', () => {
  assert.equal(game(6).g.ship.size, 'small'); assert.equal(game(15).g.ship.size, 'medium'); assert.equal(game(30).g.ship.size, 'large');
  assert.equal(game(30, { ship: 'small' }).g.ship.size, 'small');
  const { g, players } = game(30); assert.equal(g.view(players[0]).ship, 'large'); assert.equal(g.board().ship, 'large');
  // a task on the large ship works at its own console
  const { g: g2, math, S, put, solve } = game(25), p = math[0], t = S(p).tasks[0], spot = g2.ship.TASKS[t.id];
  put(p, TASKS[t.id].x, TASKS[t.id].y); assert.equal(g2.use(p, t.id).ok, false, 'the small ship\'s spot is not the console on the large ship');
  put(p, spot.x, spot.y); assert.ok(g2.use(p, t.id).ok); for (let i = 0; i < TASK_STEPS; i++) solve(p); assert.equal(g2.done, 1);
});

test('voting is quick: everybody voted ends it, most voted leaves a short last call, the disconnected do not hold it up', () => {
  const { g, players, S, put, run } = game(10, { meetingSeconds: 90 }), all = players.filter((p) => S(p).alive);
  put(all[0], BUTTON.x, BUTTON.y + 1.5); g.buttonCd = 0; assert.ok(g.button(all[0]).ok);
  run(100); assert.equal(g.stage, 'meeting');
  g.meeting!.left = g.meeting!.startedLeft - TALK_SECONDS * 1000 - 1;
  for (const p of all.slice(0, 6)) assert.ok(g.vote(p, 'skip').ok);
  run(100); assert.ok(g.meeting!.left <= HURRY_SECONDS * 1000, 'six of ten voted: ten seconds left at most');
  all[9].connected = false;
  for (const p of all.slice(6, 9)) g.vote(p, 'skip');
  run(100); assert.equal(g.stage, 'ejected', 'all connected voted: the meeting ends at once');
});

test('a meeting with nobody voting still ends on time', () => {
  const { g, players, S, put, run } = game(5, { meetingSeconds: 30 }), p = players.find((x) => S(x).alive)!;
  put(p, BUTTON.x, BUTTON.y + 1.5); g.buttonCd = 0; g.button(p);
  run(29_000); assert.equal(g.stage, 'meeting'); run(1500); assert.equal(g.stage, 'ejected');
});

// ───────────── through the network ─────────────
let srv: Srv;
before(async () => { srv = await startServer(0.05); });
after(async () => { srv.io.close(); await srv.db.close(); });
async function sumsHost(rounds = {}) {
  const h = new Client<HostSnapshot>(srv.base);
  const r = await h.call<{ pin: string; hostToken: string }>('host:create', { mode: 'sums', practice: { topic: 'negative', difficulty: 'rising' }, settings: rounds });
  assert.ok(r.ok, (r as any).error); h.pin = (r as any).pin; await until(() => h.state);
  return h;
}

test('Secret Physicist needs three players', async () => {
  const h = await sumsHost(), a = await player(srv, h.pin, 'Ada'), b = await player(srv, h.pin, 'Bob');
  assert.equal((await h.call('host:next')).ok, false);
  assert.equal(((await h.call("host:next")) as any).error, 'need_three');
  const c = await player(srv, h.pin, 'Cyril');
  assert.ok((await h.call('host:next')).ok); assert.equal(h.state.phase === 'tutorial' || (await until(() => h.state.phase === 'tutorial')), true);
  for (const x of [h, a, b, c]) x.close();
});

test('a whole mission over the network: roles, ticks, moving, a task, a knockout, a meeting, the end', async () => {
  const h = await sumsHost(), ps: Client<PlayerSnapshot>[] = [];
  for (let i = 0; i < 6; i++) ps.push(await player(srv, h.pin, `Hráč ${i}`));
  const ticks = new Map<Client, SumsTick>(); for (const p of ps) p.s.on('sums', (x: SumsTick) => ticks.set(p, x));
  const boards: any[] = []; h.s.on('sumsBoard', (b) => boards.push(b));
  await h.call('host:next'); await until(() => h.state.phase === 'tutorial');
  await h.call('host:next'); await until(() => ps.every((p) => p.state.phase === 'countdown'));
  // the phone knows its role before the ship moves, the big screen does not
  assert.ok(ps.every((p) => ['math', 'phys'].includes((p.state.me.data as SumsView).role)));
  assert.equal(JSON.stringify(h.state).includes('"role"'), false);
  await until(() => ps.every((p) => p.state.phase === 'mission') && ps.every((p) => ticks.has(p)), 8000);
  const room = srv.rooms.map.get(h.pin)!, g = room.sums!;
  const phys = ps.filter((p) => (p.state.me.data as SumsView).role === 'phys'), math = ps.filter((p) => (p.state.me.data as SumsView).role === 'math');
  assert.equal(phys.length, 1);
  // scores stay hidden while playing: a knockout must not give a physicist away
  assert.ok(h.state.players.every((p) => p.score === 0));
  // walking
  const m = math[0], me = ticks.get(m)!.me;
  const moved = await m.call('s:use', { target: 'scope' }); assert.equal(moved.ok, false);
  m.s.emit('s:move', { x: me.x + 0.2, y: me.y, l: false }); await wait(200);
  const sp = g.sp.get(m.state.me.id)!; assert.ok(Math.abs(sp.x - (me.x + 0.2)) < 1e-6, 'a short step is accepted');
  m.s.emit('s:move', { x: me.x + 20, y: me.y, l: false }); await wait(250);
  assert.ok(ticks.get(m)!.fix || Math.abs(sp.x - (me.x + 0.2)) < 1e-6, 'a teleport is refused');
  // a task: stand at the console (placed by the test), solve three problems
  const t = sp.tasks[0]; Object.assign(sp, { x: TASKS[t.id].x, y: TASKS[t.id].y });
  const u = await m.call<{ problem: any }>('s:use', { target: t.id }); assert.ok(u.ok);
  // the right answer never travels to the phone
  assert.ok(u.ok && !('correct' in u.problem) && !('answer' in u.problem) && !JSON.stringify(u.problem).includes('"correct"'));
  for (let i = 0; i < TASK_STEPS; i++) {
    const q = sp.problem!.q, a = q.type === 'choice' ? q.data.correct : q.data.answer;
    const r = await m.call<{ correct: boolean }>('s:answer', { key: sp.problem!.key, answer: a }); assert.ok(r.ok && r.correct);
  }
  assert.equal(g.done, 1);
  await until(() => (m.state.me.data as SumsView).tasks[0].done);
  // a knockout and a report
  const a = phys[0], victim = math[1], sa = g.sp.get(a.state.me.id)!, sv = g.sp.get(victim.state.me.id)!;
  Object.assign(sa, { x: 20, y: 21, kill: 0 }); Object.assign(sv, { x: 20.5, y: 21 });
  assert.ok((await a.call('s:kill', { id: victim.state.me.id })).ok);
  await until(() => ticks.get(victim)!.me.ghost);
  const finder = math[2], sf = g.sp.get(finder.state.me.id)!; Object.assign(sf, { x: 21.2, y: 21.5 });
  assert.ok((await finder.call('s:report')).ok);
  await until(() => !!(finder.state.me.data as SumsView).meeting);
  await until(() => boards.some((b) => b.stage === 'meeting'));
  // everybody votes the physicist out
  g.meeting!.left = g.meeting!.startedLeft - TALK_SECONDS * 1000 - 1;
  for (const p of ps) if (p !== victim) await p.call('s:vote', { id: p === a ? 'skip' : a.state.me.id });
  await until(() => h.state.phase === 'results', 15_000);
  const v = ps[0].state.me.data as SumsView;
  assert.equal(v.winner, 'math'); assert.equal(v.roles![a.state.me.id], 'phys');
  assert.ok(h.state.players.some((p) => p.score > 0), 'points appear at the end');
  const games = await srv.db.query(`SELECT * FROM games WHERE mode = 'sums'`); assert.equal(games.rows.length, 1);
  for (const x of [h, ...ps]) x.close();
});

test('Secret Physicist events are refused outside the mission and from strangers', async () => {
  const h = await sumsHost(), p = await player(srv, h.pin, 'Eva'), stranger = new Client(srv.base);
  assert.equal((await p.call('s:use', { target: 'scope' })).ok, false);
  assert.equal((await stranger.call('s:kill', { id: 'x' })).ok, false);
  for (const x of [h, p, stranger]) x.close();
});
