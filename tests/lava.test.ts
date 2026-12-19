import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocksFor, points, riseAfter, START_TOWER } from '../server/game/modes/lava.ts';
import { Room } from '../server/game/room.ts';
import { DEFAULT_SETTINGS } from '../shared/modes.ts';
import type { Difficulty, Question } from '../shared/types.ts';

const Q = (i: number, difficulty: Difficulty = 'easy'): Question => ({ id: i, quizId: 1, position: i, type: 'choice', text: { cs: 'x', en: 'x' }, data: { options: [0, 1, 2, 3].map((n) => ({ cs: String(n), en: String(n) })), correct: 0 }, explanation: { cs: '', en: '' }, difficulty, grade: 6, topicId: 1, timeLimit: 20 });
type Plan = Record<string, 'wrong' | 'none' | number>;
function game(nicks: string[], questions = Array.from({ length: 12 }, (_, i) => Q(i)), teams = false) {
  const deps = { toHost() {}, toPlayer() {}, toMany() {}, kick() {}, onFinish() {}, timeScale: 1 };
  const room = new Room({ pin: '1', mode: 'lava', settings: { ...DEFAULT_SETTINGS, teams, autoAdvance: false }, quiz: { id: 1, title: { cs: '', en: '' }, grade: 6 }, questions }, deps);
  for (const n of nicks) room.join(n, {}, `s-${n}`, 'ip');
  const R = room as any;
  R.begin(); R.startQuestion();
  const p = (nick: string) => room.players.find((x) => x.nick === nick)!;
  const play = (plan: Plan) => {
    for (const [nick, a] of Object.entries(plan)) { if (a === 'none') continue; const x = p(nick); x.answer = a === 'wrong' ? 1 : 0; x.answered = true; x.answerMs = typeof a === 'number' ? a : 5000; }
    R.endQuestion();
  };
  const d = (nick: string) => p(nick).data as { tower: number; alive: boolean; pts: number; blocks: number };
  return { room, p, d, play, next: () => R.next(), board: () => room.hostSnapshot().board, out: (n: string) => p(n).outcome?.key };
}

test('points and blocks: 1000 at once, the bands 850/700/550/400, nothing for a wrong answer', () => {
  assert.equal(points(true, 1, true), 1000); assert.equal(points(false, 1, true), 0); assert.equal(points(true, 0, false), 1000, 'speed bonus off: every right answer is full');
  assert.equal(points(true, 0, true), 1, 'a right answer in the very last moment still counts');
  const cases: [number, number][] = [[1000, 5], [850, 5], [849, 4], [700, 4], [699, 3], [550, 3], [549, 2], [400, 2], [399, 1], [1, 1], [0, 0]];
  for (const [pts, b] of cases) assert.equal(blocksFor(pts), b, `${pts} points`);
});

test('the lava rises 1, 2, 3, 4, then 5 each time', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9].map(riseAfter), [1, 2, 3, 4, 5, 5, 5, 5]);
});

test('towers grow with fast right answers, the lava rises, a tower at the lava falls, the last one standing wins', () => {
  const g = game(['A', 'B', 'C']);
  for (const n of ['A', 'B', 'C']) assert.equal(g.d(n).tower, START_TOWER);
  g.play({ A: 0, B: 'wrong', C: 'none' });
  assert.equal(g.d('A').tower, 8, 'instant right answer: +5'); assert.equal(g.d('B').tower, 3); assert.equal(g.board().lava, 1);
  assert.ok(g.d('B').alive && g.d('C').alive, 'one mistake in round 1 does not knock you out');
  g.next(); g.play({ A: 5000, B: 'wrong', C: 'wrong' });
  assert.equal(g.d('A').tower, 12, '5 s of 20: 750 points, +4'); assert.equal(g.board().lava, 3);
  assert.equal(g.d('B').alive, false); assert.equal(g.out('B'), 'lv.fell'); assert.ok(g.room.hostSnapshot().events.some((e) => e.key === 'lv.fellMany'));
  g.next();
  assert.equal(g.room.phase, 'results', 'one tower left: the game ends early');
  assert.equal(g.room.hostSnapshot().players[0].nick, 'A');
  g.room.close('test');
});

test('a ghost keeps answering and drops a block on the lowest living tower; every 4th question the lava rests', () => {
  const g = game(['A', 'B', 'C']);
  g.play({ A: 0, B: 0, C: 'wrong' }); g.next();
  g.play({ A: 0, B: 0, C: 'wrong' });
  assert.equal(g.d('C').alive, false); g.next();
  g.play({ A: 0, B: 'wrong', C: 0 });
  assert.equal(g.d('B').tower, 14, 'B was lowest: 13 + 1 from the ghost'); assert.equal((g.d('B') as any).got, 1, 'the big screen drops 1 block on B'); assert.equal((g.d('A') as any).got, 5); assert.equal(g.out('C'), 'lv.ghostHelp'); assert.equal(g.out('B'), 'lv.helped');
  assert.equal(g.board().lava, 6); g.next();
  g.play({ A: 0, B: 0, C: 'none' });
  assert.equal(g.board().lava, 6, 'question 4: the lava rests'); assert.ok(g.room.hostSnapshot().events.some((e) => e.key === 'lv.calm'));
  g.next(); g.play({ A: 0, B: 0 });
  assert.equal(g.board().lava, 10, 'then it carries on: +4');
  g.room.close('test');
});

test('somebody joining in the middle comes in as a ghost', () => {
  const g = game(['A', 'B']);
  g.play({ A: 0, B: 0 }); g.next();
  g.room.join('Late', {}, 's-late', 'ip');
  assert.equal(g.d('Late').alive, false);
  g.room.close('test');
});

test('questions are asked easy first, then medium, then hard', () => {
  const g = game(['A'], [Q(1, 'hard'), Q(2, 'easy'), Q(3, 'medium'), Q(4, 'easy'), Q(5, 'hard')]);
  assert.deepEqual(g.room.questions.map((q) => q.difficulty), ['easy', 'easy', 'medium', 'hard', 'hard']);
  g.room.close('test');
});

test('teams: the game ends when one team has nobody standing', () => {
  const g = game(['A', 'B', 'C', 'D'], undefined, true);
  const team = (t: 0 | 1) => g.room.players.filter((p) => p.team === t).map((p) => p.nick);
  const [t0, t1] = [team(0), team(1)], plan = (a: Plan[string], b: Plan[string]) => Object.fromEntries([...t0.map((n) => [n, a]), ...t1.map((n) => [n, b])]);
  g.play(plan(0, 'wrong')); g.next(); g.play(plan(0, 'wrong'));
  assert.ok(t1.every((n) => !g.d(n).alive)); g.next();
  assert.equal(g.room.phase, 'results');
  g.room.close('test');
});
