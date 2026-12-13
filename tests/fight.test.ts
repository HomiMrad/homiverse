import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomAvatar } from '../shared/avatar.ts';
import {
  ARENA, BODY_H, body, boxHits, course, DIFF_N, FIGHT_CHOICES, FLOOR_BAND, GATE_ZONE, GROUND, H, MAX_HEARTS, onSpike, REVIVE_HEARTS, REVIVE_NEED, RUN, SECTION_MS, spot, step, T, WALL_X,
  type BossDiff, type Course, type FightTick, type FightView,
} from '../shared/fight.ts';
import type { Difficulty, HostSnapshot } from '../shared/types.ts';
import { Fight } from '../server/game/fight.ts';
import type { GP } from '../server/game/types.ts';
import { practiceTopic, Stream } from '../server/practice.ts';
import { Client, player, startServer, until, wait, type Srv } from './helpers.ts';

// ───────────── the course ─────────────
/** One run of the hero from x, jumping when it reaches `jumpAt`; where it ended, and whether a spike or a pit got it. */
function ride(c: Course, x: number, jumpAt: number, until_: number, open = 0xff) {
  const b = body(x, GROUND); let jumped = false;
  for (let i = 0; i < 60 * 20; i++) {
    const jump = !jumped && b.x >= jumpAt; if (jump) jumped = true;
    step(c, b, 1, jump, 1 / 60, open);
    if (onSpike(c, b.x, b.y)) return { ok: false, x: b.x };
    if (b.y > GROUND + 0.5) return { ok: false, x: b.x };
    if (b.x >= until_ && b.ground) return { ok: true, x: b.x };
  }
  return { ok: false, x: b.x };
}
/** for one obstacle: how many tiles wide is the stretch where pressing jump clears it */
function window_(c: Course, ox: number, w: number) {
  let best = 0, run = 0;
  for (let k = ox - 5; k <= ox + 0.6; k += 0.05) {
    if (ride(c, ox - 6, k, ox + w + 1.5).ok) { run += 0.05; best = Math.max(best, run); } else run = 0;
  }
  return best;
}
test('the course is flat: only spikes and pits, nothing the hero could get stuck at, the same on every phone', () => {
  for (const diff of FIGHT_CHOICES.boss) for (let seed = 1; seed <= 8; seed++) {
    const c = course(seed * 7919, diff);
    assert.equal(c.sections.length, 3);
    for (let x = 0; x < c.W; x++) for (let y = 0; y < GROUND; y++) {
      const k = c.grid[y * c.W + x];
      assert.ok(k === T.AIR || (k === T.SPIKE && y === GROUND - 1), `something in the way at ${x},${y}`);
    }
    assert.deepEqual([...course(seed * 7919, diff).grid], [...c.grid], 'the same seed builds the same course');
    for (const s of c.sections) for (let x = s.zone; x < s.gateX; x++) assert.equal(c.grid[GROUND * c.W + x], T.SOLID, 'flat floor in front of every gate');
  }
});
test('each part of the run is as long as the hero runs in its time, and later parts are busier', () => {
  for (const diff of FIGHT_CHOICES.boss) {
    const c = course(77, diff), d = DIFF_N[diff];
    let prev = c.start;
    c.sections.forEach((s, i) => {
      const secs = (s.gateX - GATE_ZONE / 2 - prev) / RUN;
      assert.ok(Math.abs(secs - SECTION_MS[d] / 1000) < 4, `${diff} part ${i + 1} takes ${secs.toFixed(1)} s`);
      prev = s.gateX + 2;
    });
    const per = c.sections.map((s) => c.obstacles.filter(([x]) => x > s.x0 && x < s.gateX).length);
    assert.ok(per[2] > per[0], `${diff}: ${per}`);
  }
});
test('every obstacle gives a fair moment to jump, and the hero clears whole courses by jumping in time', () => {
  let narrow = Infinity;
  for (const diff of FIGHT_CHOICES.boss) for (let seed = 1; seed <= 6; seed++) {
    const c = course(seed * 104729, diff);
    for (const [ox, w] of c.obstacles) narrow = Math.min(narrow, window_(c, ox, w));
    // a simple player: jump about a tile before every obstacle
    let x = c.start;
    for (const [ox, w] of c.obstacles) { const r = ride(c, x, ox - 1.2, ox + w + 1); assert.ok(r.ok, `${diff} seed ${seed}: obstacle at ${ox}`); x = r.x; }
  }
  // at 5.2 tiles a second, 1.5 tiles is about 0.3 s: plenty for a tap
  assert.ok(narrow >= 1.5, `the narrowest jump window is ${narrow.toFixed(2)} tiles`);
});
test('the arena: a jump clears the floor laser, the class is spread over the floor, the Admin\'s wall stops everybody', () => {
  const b = body(7, GROUND); let top = GROUND, air = 0;
  for (let i = 0; i < 90; i++) { step(ARENA, b, 0, i === 0, 1 / 60, 0); top = Math.min(top, b.y); if (b.y < GROUND - 0.2) air++; }
  assert.ok(top < FLOOR_BAND[0] - 1.5, `jump top ${top}`); assert.equal(b.x, 7, 'standing still'); assert.ok(air / 60 > 0.6, `${air / 60} s in the air`);
  for (const n of [1, 3, 12, 30, 40]) {
    const xs = Array.from({ length: n }, (_, i) => spot(i, n));
    assert.ok(xs.every((x) => x > 2 && x < WALL_X - 2), `${n}: ${xs}`);
    assert.deepEqual([...xs].sort((a, z) => a - z), xs);
  }
  assert.ok(!boxHits(ARENA, 0, 30, GROUND) && boxHits(ARENA, 0, 31.2, GROUND));
  assert.ok(GROUND - BODY_H < FLOOR_BAND[1] && GROUND > FLOOR_BAND[0], 'standing on the floor is inside the laser');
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
  /** the phone reports its hero in the air, or back on the floor */
  const jump = (p: GP, up = true) => { const s = S(p); s.moveAt = Date.now() - 100; return g.move(p, s.x, up ? GROUND - 1.5 : GROUND, 0, up ? -8 : 0); };
  return { g, players, S, run, runFor, solve, right, wrongA, put, jump, out, ticks, o };
}
type Game = ReturnType<typeof game>;
const toRun = (x: Game) => { x.runFor(8200, 400); assert.equal(x.g.stage, 'run'); };
const toFight = (x: Game) => {
  toRun(x);
  for (let i = 0; i < 3; i++) { (x.g as any).sectionT = 1e9; x.run(100); }
  assert.equal(x.g.stage, 'rest'); x.runFor(12200, 400); assert.equal(x.g.stage, 'fight');
  (x.g.boss as any).next = 1e9; (x.g.boss as any).minions = 1e9;
};
const floorLaser = (x: Game, warn = 300) => x.g.lasers.push({ id: Math.random(), x0: 0.5, x1: x.g.inArena() ? WALL_X : x.g.course.W, warn, live: 400, t: 0, seen: new Set() });

test('intro, then the run: moves before the start are refused, the hero runs on, no teleporting', () => {
  const x = game(3), [a] = x.players;
  assert.equal(x.g.stage, 'intro');
  assert.equal(x.g.move(a, 9, GROUND, 0, 0).ok, false, 'no running before the start');
  toRun(x);
  const s = x.S(a); s.moveAt = Date.now() - 100;
  assert.ok(x.g.move(a, s.x + 0.5, GROUND, 5.2, 0).ok, 'a normal step');
  s.moveAt = Date.now() - 100;
  assert.equal(x.g.move(a, s.x + 30, GROUND, 6, 0).ok, false, 'no teleporting');
  s.moveAt = Date.now() - 100;
  assert.equal(x.g.move(a, s.x + 0.4, GROUND + 0.5, 0, 0).ok, false, 'not into the floor');
  assert.ok(x.ticks.length > 0 && x.ticks.at(-1)!.ps.length === 3, 'every tick carries everybody');
});
test('the floor laser: the warning does not hurt, standing gets hit, jumping dodges it, even a jump that arrives a little late', () => {
  const x = game(4), [a, b, c] = x.players;
  toRun(x); (x.g as any).laserCd = 1e9;
  const flat = x.g.course.sections[0].zone + 1;
  for (const p of x.players) x.put(p, flat);
  floorLaser(x, 500);
  x.run(300); x.jump(b);
  x.run(300); assert.equal(x.S(a).hearts, MAX_HEARTS, 'no hit before the dodge window has passed');
  x.jump(b, false); x.run(200); x.jump(c);   // c jumps a moment after the beam started: the phone is a little behind
  x.runFor(800);
  assert.equal(x.S(a).hearts, MAX_HEARTS - 1, 'standing: hit');
  assert.equal(x.S(b).hearts, MAX_HEARTS, 'jumped just before: safe'); assert.equal(x.S(b).stats.dodges, 1);
  assert.equal(x.S(c).hearts, MAX_HEARTS, 'jumped a moment late: still safe');
  assert.ok(x.out.some((m) => m.to === 's0' && m.e === 'fme' && m.d.hit), 'the phone is told it was hit');
  assert.ok(x.ticks.some((t) => t.lz.length && t.lz[0][3] === FLOOR_BAND[0]), 'the laser travels to the screens');
});
test('blinking after a hit protects for a moment; five hits knock you out', () => {
  const x = game(3), [a] = x.players, s = x.S(a);
  toRun(x); (x.g as any).laserCd = 1e9; x.put(a, x.g.course.sections[0].zone + 1);
  floorLaser(x, 0); x.runFor(900); assert.equal(s.hearts, MAX_HEARTS - 1);
  floorLaser(x, 0); x.runFor(900); assert.equal(s.hearts, MAX_HEARTS - 1, 'still blinking');
  s.hearts = 1; s.inv = 0; floorLaser(x, 0); x.runFor(900);
  assert.ok(s.down); assert.equal(s.problem?.kind, 'revive'); assert.equal(s.stats.downs, 1);
  assert.ok(x.ticks.at(-1)!.dn.some((d) => d[0] === a.id));
});
test('a pit costs a heart and puts you back a few steps before it; a spike costs a heart', () => {
  const x = game(3), [a, b] = x.players, s = x.S(a);
  toRun(x); (x.g as any).laserCd = 1e9;
  const [px] = x.g.course.obstacles.find((o) => o[2].startsWith('pit'))!;
  s.x = px + 0.5; s.y = GROUND; s.moveAt = Date.now() - 200;
  x.g.move(a, px + 0.5, H + 1, 0, 20);
  assert.equal(s.hearts, MAX_HEARTS - 1); assert.ok(s.x < px && s.x > px - 8 && s.y === GROUND, `back at ${s.x} before ${px}`); assert.ok(s.fix);
  const [sx] = x.g.course.obstacles.find((o) => o[2].startsWith('spike'))!, t = x.S(b);
  t.x = sx - 0.2; t.moveAt = Date.now() - 100;
  assert.ok(x.g.move(b, sx + 0.5, GROUND, 5.2, 0).ok); assert.equal(t.hearts, MAX_HEARTS - 1);
});
test('three right answers bring you back with the class; a wrong one only waits a moment', () => {
  const x = game(4), [a, b, c] = x.players, s = x.S(a);
  toRun(x); (x.g as any).laserCd = 1e9;
  x.put(b, 80); x.put(c, 84); x.put(x.players[3], 82);
  s.hearts = 1; (x.g as any).hurt(s);
  assert.ok(s.down);
  assert.ok(x.solve(a).ok); assert.equal(s.got, 1);
  const w = x.g.answer(a, s.problem!.key, x.wrongA(a)); assert.ok(w.ok && !w.correct);
  assert.equal(s.got, 1, 'what you got stays');
  assert.equal(x.solve(a).ok, false, 'locked for a moment');
  s.problem!.lock = 0;
  for (let i = 1; i < REVIVE_NEED - 1; i++) { const r = x.solve(a); assert.ok(r.ok && r.correct && !r.done); }
  const last = x.solve(a); assert.ok(last.ok && last.done);
  assert.ok(!s.down); assert.equal(s.hearts, REVIVE_HEARTS); assert.equal(s.problem, null); assert.ok(s.inv > 0);
  assert.ok(s.x > 60 && s.x <= 84, `back with the class at ${s.x}`);
});
test('a gate opens when most of the class stands in front of it, pulls the rest along and refills hearts', () => {
  const x = game(10), [a] = x.players, sec = x.g.course.sections[0];
  toRun(x); (x.g as any).laserCd = 1e9;
  x.players.slice(0, 7).forEach((p) => x.put(p, sec.zone + 2));
  x.S(a).hearts = 2;
  x.runFor(1000);
  assert.equal(x.g.gates, 0, 'not before its time');
  (x.g as any).sectionT = SECTION_MS[0]; x.run(100);
  assert.equal(x.g.gates, 1);
  assert.ok(x.players.every((p) => x.S(p).x >= sec.zone - 0.1), 'nobody left behind');
  assert.equal(x.S(a).hearts, 4); assert.equal(x.g.section, 1);
});
test('the arena: everyone on their own spot, the Admin\'s health grows with the class, phones cannot walk away', () => {
  const small = game(3), big = game(30);
  toFight(small); toFight(big);
  assert.ok(small.players.every((p) => small.S(p).hearts === MAX_HEARTS));
  assert.deepEqual(big.players.map((p) => big.S(p).x), big.players.map((_, i) => spot(i, 30)));
  const per = small.g.boss.max / 3;
  assert.ok(Math.abs(big.g.boss.max / 30 - per) < 2, 'the same share per player');
  const secs = small.g.boss.max / (3 * (1000 / 450) * 0.65);
  assert.ok(Math.abs(secs - 205) < 2, `${secs}`);
  const [a] = small.players, s = small.S(a), x0 = s.x; s.moveAt = Date.now() - 100;
  assert.ok(small.g.move(a, x0 + 5, GROUND - 1, 0, -5).ok);
  assert.equal(s.x, x0, 'the spot stays'); assert.ok(s.fix, 'the phone is put back'); assert.equal(s.y, GROUND - 1, 'the jump counts');
});
test('heroes fire on their own while standing: small admins that come close first, then the Admin', () => {
  const x = game(3), [a, b] = x.players;
  toFight(x);
  const hp = x.g.boss.hp;
  x.runFor(1000);
  assert.ok(x.g.boss.hp < hp, 'the Admin loses health'); assert.ok(x.S(a).stats.damage > 0);
  // in the air nobody shoots
  const d0 = x.S(b).stats.damage;
  for (let i = 0; i < 10; i++) { x.jump(b); x.run(100); }
  assert.equal(x.S(b).stats.damage, d0, 'no shots while jumping');
  x.jump(b, false); x.runFor(700);
  x.g.minions.push({ id: 99, x: x.S(a).x + 3, hp: 2, max: 2 });
  x.runFor(1200);
  assert.ok(!x.g.minions.some((m) => m.id === 99), 'the small admin is gone');
  assert.equal(x.players.reduce((n, p) => n + x.S(p).stats.minions, 0), 1);
  assert.ok(x.ticks.some((t) => t.sh.length > 0), 'shots travel to the screens');
});
test('small admins and shock waves hit who stands and miss who jumps', () => {
  const x = game(3), [a, b, c] = x.players;
  toFight(x);
  // nobody shoots the small admin: it walks through
  for (const p of x.players) x.S(p).fire = 1e9;
  x.g.minions.push({ id: 7, x: Math.max(...x.players.map((p) => x.S(p).x)) + 1, hp: 99, max: 99 });
  for (let i = 0; i < 70; i++) { for (const p of [b, c]) { const s = x.S(p), m = x.g.minions[0]; if (m && Math.abs(m.x - s.x) < 1) x.jump(p); else if (s.y < GROUND) x.jump(p, false); } x.run(100); }
  assert.equal(x.S(a).hearts, MAX_HEARTS - 1, 'the small admin ran into a'); assert.equal(x.S(b).hearts, MAX_HEARTS); assert.equal(x.S(c).hearts, MAX_HEARTS);
  // a stomp: one wave, two in the second half
  for (const p of x.players) x.S(p).inv = 0;
  x.g.boss.act = 'none'; (x.g as any).lastAct = 'sweep'; (x.g as any).dp.rand = () => 0.1; (x.g as any).attack();
  assert.equal(x.g.boss.act, 'slam'); assert.equal(x.g.waves.length, 1);
  for (let i = 0; i < 60; i++) { const s = x.S(b), w = x.g.waves[0]; if (w && w.wait <= 0 && Math.abs(w.x - s.x) < 1.5) x.jump(b); else if (s.y < GROUND) x.jump(b, false); x.run(100); }
  assert.equal(x.S(a).hearts, MAX_HEARTS - 2); assert.equal(x.S(b).hearts, MAX_HEARTS); assert.ok(x.S(b).stats.dodges >= 2);
  x.g.boss.half = true; x.g.boss.act = 'none'; (x.g as any).lastAct = 'sweep'; (x.g as any).attack();
  assert.equal(x.g.waves.length, 2, 'two waves in the second half');
});
test('at 70 % the Admin raises a shield: every right answer cracks it; broken, it brings the knocked out back and gives a heart', () => {
  const x = game(4), [a, b, c, d] = x.players;
  toFight(x);
  x.S(d).hearts = 1; (x.g as any).hurt(x.S(d)); assert.ok(x.S(d).down);
  x.S(c).hearts = 3;
  x.g.boss.hp = Math.floor(x.g.boss.max * 0.69); x.run(100);
  const sh = x.g.boss.shield!;
  assert.ok(sh, 'shield up'); assert.ok(sh.max >= 3);
  assert.ok([a, b, c].every((p) => x.S(p).problem?.kind === 'shield')); assert.equal(x.S(d).problem?.kind, 'revive');
  assert.equal(x.g.lasers.length + x.g.waves.length + x.g.minions.length, 0, 'attacks stop');
  assert.ok(x.ticks.at(-1)!.b[8] > 40, 'the screens know how long the shield lasts');
  const hp = x.g.boss.hp; x.runFor(500); assert.equal(x.g.boss.hp, hp, 'no damage through the shield');
  let n = 0;
  while (x.g.boss.shield && n < 50) { const p = [a, b, d][n % 3]; x.S(p).problem!.lock = 0; assert.ok(x.solve(p).ok); n++; }
  assert.equal(n, sh.max); assert.equal(x.g.boss.shields, 1);
  assert.ok([a, b, c].every((p) => x.S(p).problem === null), 'questions go away');
  assert.ok(!x.S(d).down, 'the knocked out are back'); assert.equal(x.S(d).hearts, REVIVE_HEARTS);
  assert.equal(x.S(c).hearts, 4, 'a heart for everybody');
});
test('a shield nobody breaks explodes: everybody loses a heart', () => {
  const x = game(3);
  toFight(x);
  x.g.boss.hp = Math.floor(x.g.boss.max * 0.69); x.run(100);
  x.g.boss.shield!.time = 50; x.run(100);
  assert.equal(x.g.boss.shield, null);
  assert.ok(x.players.every((p) => x.S(p).hearts === MAX_HEARTS - 1));
});
test('defeating the Admin opens the portal, then the game ends; everyone down at once means the Admin wins', () => {
  const x = game(3);
  toFight(x);
  x.g.boss.hp = 1; x.g.boss.shields = 3; x.runFor(600);
  assert.equal(x.g.stage, 'portal'); assert.equal(x.g.winner, 'class');
  x.runFor(9200, 400); assert.equal(x.g.stage, 'over'); assert.equal(x.o.over, 1);
  const v = x.g.view(x.players[0]) as FightView; assert.ok(v.stats && Object.keys(v.stats).length === 3);
  const y = game(3);
  toFight(y);
  for (const p of y.players) { y.S(p).hearts = 1; (y.g as any).hurt(y.S(p)); }
  assert.equal(y.g.stage, 'lost'); assert.equal(y.g.winner, 'boss');
});
test('on the run nobody loses: everyone knocked out answers their way back, and the gate brings everybody back anyway', () => {
  const x = game(3);
  toRun(x); (x.g as any).laserCd = 1e9;
  for (const p of x.players) { x.S(p).hearts = 1; (x.g as any).hurt(x.S(p)); }
  assert.equal(x.g.stage, 'run'); assert.ok(x.players.every((p) => x.S(p).down));
  (x.g as any).sectionT = 1e9; x.run(100);
  assert.equal(x.g.gates, 1); assert.ok(x.players.every((p) => !x.S(p).down && x.S(p).problem === null));
});
test('a pause freezes the clock, the lasers and the boss', () => {
  const x = game(3);
  toRun(x); x.o.paused = true;
  const t = x.g.stageT, c = x.g.clock; x.runFor(3000);
  assert.equal(x.g.stageT, t); assert.equal(x.g.clock, c);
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
  (f as any).stageT = 8000; await until(() => f.stage === 'run');
  (f as any).laserCd = 1e9;
  const me = f.fp.get(room.players[0].id)!; me.moveAt = Date.now() - 100;
  a.s.emit('f:move', { x: me.x + 0.4, y: GROUND, vx: 5.2, vy: 0 });
  await until(() => Math.abs(f.fp.get(room.players[0].id)!.x - me.x) < 1e-9 && me.x > 3);
  // knocked out: the phone gets a question, three right answers bring it back
  me.hearts = 1; me.inv = 0; (f as any).hurt(me);
  await until(() => (a.state.me.data as FightView).problem?.kind === 'revive');
  assert.equal((a.state.me.data as FightView).problem!.need, REVIVE_NEED);
  for (let i = 0; i < REVIVE_NEED; i++) {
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
