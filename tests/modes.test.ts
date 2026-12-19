/** The rules of the six games, checked on the engine directly so every case is exact. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, islandSize, jackpot, LOCKS, TRACK_PER_ROUND } from '../shared/modes.ts';
import type { Difficulty, ModeId, Question } from '../shared/types.ts';
import { Room } from '../server/game/room.ts';
import type { GP } from '../server/game/types.ts';

const Q = (i: number, difficulty: Difficulty = 'medium'): Question => ({ id: i, quizId: 1, position: i, type: 'choice', text: { cs: 'x', en: 'x' }, data: { options: [0, 1, 2, 3].map((n) => ({ cs: String(n), en: String(n) })), correct: 0 }, explanation: { cs: '', en: '' }, difficulty, grade: 6, topicId: 1, timeLimit: 20 });
type Plan = Record<string, 'right' | 'wrong' | 'none' | number>;
/** A room with players, already in question 1. `play` answers one question: a number is a right answer after that many ms. */
function game(mode: ModeId, nicks: string[], o: { teams?: boolean; rounds?: number; speedBonus?: boolean; difficulty?: Difficulty } = {}) {
  const deps = { toHost() {}, toPlayer() {}, toMany() {}, kick() {}, onFinish() {}, timeScale: 1 };
  const room = new Room({ pin: '1', mode, settings: { ...DEFAULT_SETTINGS, teams: !!o.teams, autoAdvance: false, speedBonus: o.speedBonus ?? true }, quiz: { id: 1, title: { cs: '', en: '' }, grade: 6 }, questions: Array.from({ length: o.rounds ?? 12 }, (_, i) => Q(i, o.difficulty)) }, deps);
  for (const n of nicks) room.join(n, {}, `s-${n}`, 'ip');
  const R = room as any;
  R.begin(); R.startQuestion();
  const p = (nick: string) => room.players.find((x) => x.nick === nick)!;
  const play = (plan: Plan) => {
    for (const [nick, a] of Object.entries(plan)) {
      const x = p(nick);
      if (a === 'none') continue;
      x.answer = a === 'wrong' ? 1 : 0; x.answered = true; x.answerMs = typeof a === 'number' ? a : 5000;
    }
    R.endQuestion();
  };
  const next = () => R.next();
  /** answers question after question until round r is the open one */
  const until = (r: number, plan: Plan) => { while (room.round < r) { play(plan); next(); } };
  return { room, p, play, next, until, score: (nick: string) => room.score(p(nick)), gain: (nick: string) => p(nick).last!.gain, out: (nick: string) => p(nick).outcome?.key };
}
const close = (g: { room: Room }) => g.room.close('test');

test('HomiQuiz: fast is worth more, up to 1,000 points; the 4th question counts double; a streak adds a bonus', () => {
  const g = game('homiquiz', ['A', 'B', 'C']);
  g.play({ A: 0, B: 15000, C: 'wrong' });
  assert.equal(g.gain('A'), 1250, 'medium question, instant answer: 1000 × 1.25');
  assert.ok(g.gain('B') > 625 && g.gain('B') < g.gain('A')); assert.equal(g.gain('C'), 0);
  g.next(); g.play({ A: 0, B: 0, C: 0 }); g.next();
  g.play({ A: 0, B: 0, C: 0 });
  assert.equal(g.gain('A'), 1350, 'third right in a row: +100'); assert.equal(g.out('A'), 'hq.streak'); assert.equal(g.gain('C'), 1250, 'C has only two in a row');
  g.next(); g.play({ A: 0, B: 'wrong', C: 0 });
  assert.equal(g.gain('A'), 2600, 'special question: double, then the streak bonus'); assert.equal(g.gain('B'), 0);
  g.next(); g.play({ A: 'none', B: 0, C: 0 });
  assert.equal(g.p('A').streak, 0, 'no answer breaks the streak');
  const off = game('homiquiz', ['X'], { speedBonus: false }); off.play({ X: 0 }); assert.equal(off.gain('X'), 625, 'without the speed bonus every right answer is equal');
  close(g); close(off);
});

test('Starforge: a right answer moves the rocket, faster further, warp doubles, overtaking is announced, landing ranks first', () => {
  const g = game('starforge', ['Fast', 'Slow', 'Miss'], { rounds: 6, difficulty: 'easy' });
  const L = 6 * TRACK_PER_ROUND;
  assert.deepEqual(g.room.hostSnapshot().board.track, L);
  g.play({ Fast: 0, Slow: 19000, Miss: 'wrong' });
  assert.equal(g.gain('Fast'), 10); assert.equal(g.gain('Slow'), 6); assert.equal(g.gain('Miss'), 0);
  g.next(); g.play({ Fast: 'wrong', Slow: 'wrong', Miss: 0 }); g.next();
  g.play({ Fast: 'wrong', Slow: 'wrong', Miss: 0 });
  assert.equal(g.score('Miss'), 20); assert.equal(g.out('Miss'), 'sf.passed', 'Miss passed both'); assert.equal(g.out('Fast'), 'sf.passedBy');
  g.next(); g.play({ Fast: 0, Slow: 'wrong', Miss: 'wrong' });
  assert.equal(g.gain('Fast'), 20, 'question 4 is a warp');
  // force a landing: a rocket at the finish line keeps first place over one with the same distance later
  g.next(); g.p('Fast').data.dist = L - 1; g.p('Slow').data.dist = L - 1; g.play({ Fast: 0, Slow: 0, Miss: 'wrong' });
  assert.equal(g.p('Fast').data.landed, 5); assert.equal(g.out('Fast'), 'sf.landed');
  assert.equal(g.score('Fast'), L, 'never past the finish');
  const rank = g.room.ranking().map((r) => r.p.nick); assert.equal(rank[2], 'Miss');
  const v = g.room.playerSnapshot(g.p('Miss')).me.data; assert.equal(v.ahead.nick !== undefined, true);
  close(g);
});

test('Starforge in teams: each team rocket flies at the average of its members', () => {
  const g = game('starforge', ['A', 'B', 'C'], { teams: true, difficulty: 'easy' });
  const team0 = g.room.players.filter((x) => x.team === 0).map((x) => x.nick), team1 = g.room.players.filter((x) => x.team === 1).map((x) => x.nick);
  assert.deepEqual([team0.length, team1.length], [2, 1]);
  g.play(Object.fromEntries([...team0.map((n) => [n, 0]), ...team1.map((n) => [n, 0])]));
  assert.equal(g.room.teamScore(0), 10); assert.equal(g.room.teamScore(1), 10, 'one fast player flies as far as two fast players');
  close(g);
});

test('Dino: eggs for right answers, the fastest third gets one more, the T-rex eats half on question 4', () => {
  const g = game('dino', ['A', 'B', 'C', 'D', 'E', 'F']);
  g.play({ A: 100, B: 200, C: 3000, D: 4000, E: 'wrong', F: 'none' });
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map(g.gain), [3, 3, 2, 2, 0, 0], 'four right answers: the fastest two (a third, rounded up) get 3');
  g.next(); g.until(4, { A: 100, B: 200, C: 3000, D: 4000, E: 0, F: 0 });
  const before = ['A', 'B', 'C', 'D', 'E', 'F'].map(g.score);
  g.play({ A: 0, B: 'wrong', C: 'none', D: 'wrong', E: 0, F: 0 });
  assert.equal(g.out('A'), 'dn.escaped');
  assert.equal(g.score('B'), before[1] - Math.floor(before[1] / 2)); assert.equal(g.gain('B'), -Math.floor(before[1] / 2)); assert.equal(g.out('B'), 'dn.eaten');
  assert.equal(g.score('C'), before[2] - Math.floor(before[2] / 2), 'no answer is not safe from the T-rex');
  assert.equal(g.room.hostSnapshot().board.eaten, Math.floor(before[1] / 2) + Math.floor(before[2] / 2) + Math.floor(before[3] / 2));
  assert.equal(g.room.playerSnapshot(g.p('A')).me.data.trexIn, 4, 'next T-rex: question 8');
  close(g);
});

test('Dino: somebody who joins during the T-rex question cannot be eaten; teams are scaled to the same size', () => {
  const g = game('dino', ['A', 'B', 'C', 'D'], { teams: true });
  g.until(4, { A: 0, B: 0, C: 0, D: 0 });
  g.room.join('Late', {}, 's-late', 'ip'); const late = g.p('Late'); late.answered = true; late.data.eggs = 10;
  g.play({ A: 0, B: 0, C: 0, D: 0 });
  assert.equal(late.data.eggs, 10);
  const t0 = g.room.players.filter((x) => x.team === 0), t1 = g.room.players.filter((x) => x.team === 1);
  for (const x of g.room.players) x.data.eggs = 6;
  const sum = (m: GP[]) => m.length * 6, big = Math.max(t0.length, t1.length);
  assert.equal(g.room.teamScore(0), Math.round((sum(t0) * big) / t0.length)); assert.equal(g.room.teamScore(0), g.room.teamScore(1), 'equal eggs per player means a draw, whatever the team sizes');
  close(g);
});

test('Cyber: right answers crack locks, wrong ones snap one back, the fastest to five opens the vault and everybody starts again', () => {
  const g = game('cyber', ['A', 'B', 'C']);
  g.play({ A: 0, B: 0, C: 'wrong' });
  assert.equal(g.p('A').data.locks, 1); assert.equal(g.p('C').data.locks, 0, 'never below zero'); g.next();
  g.play({ A: 'wrong', B: 0, C: 0 });
  assert.equal(g.p('A').data.locks, 0); assert.equal(g.out('A'), 'cy.alarm'); assert.equal(g.p('B').data.locks, 2); g.next();
  g.play({ A: 0, B: 0, C: 0 }); g.next();
  g.play({ A: 0, B: 0, C: 0 });
  assert.equal(g.p('B').data.locks, 0, 'question 4 is the master key: B reached 3 + 2 = 5 and the vault opened');
  assert.equal(g.out('B'), 'cy.opened'); assert.equal(g.gain('B'), 20 + jackpot(1)); assert.equal(g.out('A'), 'cy.reset');
  assert.equal(g.room.store.vault, 2);
  g.next();
  for (const x of ['A', 'B']) g.p(x).data.locks = LOCKS - 1;
  g.play({ A: 900, B: 300, C: 'wrong' });
  assert.equal(g.out('B'), 'cy.opened', 'both reached five, the faster wins'); assert.equal(g.out('A'), 'cy.tooSlow'); assert.equal(g.gain('A'), 20 + 100);
  assert.equal(g.score('B'), 20 * 5 + jackpot(1) + jackpot(2));
  close(g);
});

test('Cyber in teams: a team lock opens when at least half the team is right, the vault prize goes to the team', () => {
  const g = game('cyber', ['A', 'B', 'C', 'D'], { teams: true });
  const [a1, a2] = g.room.players.filter((x) => x.team === 0).map((x) => x.nick), [b1, b2] = g.room.players.filter((x) => x.team === 1).map((x) => x.nick);
  g.play({ [a1]: 0, [a2]: 'wrong', [b1]: 'wrong', [b2]: 'wrong' });
  assert.equal(g.room.teams[0].data.locks, 1, 'half is enough'); assert.equal(g.room.teams[1].data.locks, 0);
  g.next(); g.room.teams[0].data.locks = LOCKS - 1; g.play({ [a1]: 0, [a2]: 0, [b1]: 0, [b2]: 'wrong' });
  assert.equal(g.room.teams[0].data.loot, jackpot(1)); assert.equal(g.out(a2), 'cy.teamWon'); assert.equal(g.out(b1), 'cy.teamLost');
  assert.ok(g.room.teamScore(0) > g.room.teamScore(1));
  close(g);
});

test('Treasure: the fastest get the best tiles, then right answers take tiles from wrong ones, never more than one each, and chests when nothing is left', () => {
  const nicks = Array.from({ length: 6 }, (_, i) => `P${i}`), g = game('treasure', nicks), size = islandSize(6), s = g.room.store;
  assert.equal(s.owner.length, size);
  g.play({ P0: 100, P1: 200, P2: 300, P3: 'wrong', P4: 'wrong', P5: 'wrong' });
  assert.equal(s.value[s.owner.indexOf(g.p('P0').id)], Math.max(...s.value), 'fastest took the most valuable tile');
  g.next();
  // fill the island: P3 is rich, P4 poor, P5 has nothing
  s.owner = s.owner.map((_: unknown, i: number) => (i < 6 ? g.p('P3').id : i < 8 ? g.p('P4').id : g.p('P0').id));
  const tiles = (n: string) => s.owner.filter((o: string | null) => o === g.p(n).id).length, had = ['P0', 'P3', 'P4'].map(tiles);
  g.play({ P0: 'wrong', P1: 100, P2: 200, P3: 'wrong', P4: 'wrong', P5: 300 });
  assert.deepEqual([g.out('P1'), g.out('P2'), g.out('P5')], ['tr.stole', 'tr.stole', 'tr.stole'], 'three thieves, three wrong players with land');
  assert.deepEqual(['P0', 'P3', 'P4'].map(tiles), had.map((n) => n - 1), 'each wrong player loses exactly one tile');
  assert.equal(g.out('P3'), 'tr.robbed');
  g.next(); g.play({ P0: 'wrong', P1: 100, P2: 200, P3: 300, P4: 400, P5: 500 });
  assert.equal([g.out('P1'), g.out('P2'), g.out('P3'), g.out('P4'), g.out('P5')].filter((x) => x === 'tr.stole').length, 1, 'P0 loses one tile, not five');
  assert.equal(g.out('P5'), 'tr.chest'); assert.equal(g.p('P5').data.chests, 1); assert.equal(g.gain('P5'), 1);
  const v = g.room.playerSnapshot(g.p('P1')).me.data; assert.equal(v.map.length, size); assert.ok(v.map.every((x: number) => [0, 1, 3].includes(x))); assert.doesNotMatch(JSON.stringify(v), new RegExp(g.p('P0').id));
  close(g);
});

test('Treasure in teams: tiles are only taken from the other team', () => {
  const g = game('treasure', ['A', 'B', 'C', 'D'], { teams: true }), s = g.room.store;
  const mate = g.room.players.filter((x) => x.team === 0), foe = g.room.players.filter((x) => x.team === 1);
  s.owner = s.owner.map((_: unknown, i: number) => (i % 2 ? mate[1].id : foe[1].id));
  g.play({ [mate[0].nick]: 0, [mate[1].nick]: 'wrong', [foe[0].nick]: 'wrong', [foe[1].nick]: 'wrong' });
  assert.equal(g.gain(mate[1].nick), 0, 'a team-mate is never robbed'); assert.ok(g.gain(foe[1].nick) < 0);
  close(g);
});

test('Wild: the fastest right answer is the alpha and catches paw prints from wrong answers, at most three', () => {
  const nicks = ['A', 'B', 'C', 'D', 'E', 'F', 'G'], g = game('wild', nicks);
  g.play({ A: 100, B: 900, C: 2000, D: 'wrong', E: 'wrong', F: 'wrong', G: 'wrong' });
  assert.equal(g.out('A'), 'wd.alpha'); assert.equal(g.gain('A'), 3 + 2, 'quick bonus and alpha bonus, nothing to catch yet');
  assert.equal(g.gain('B'), 2); assert.equal(g.room.hostSnapshot().board.alpha, g.p('A').id);
  for (const n of ['D', 'E', 'F', 'G']) g.p(n).data.paws = 5;
  g.next(); g.play({ A: 'wrong', B: 100, C: 200, D: 'wrong', E: 'wrong', F: 'wrong', G: 'wrong' });
  assert.equal(g.out('B'), 'wd.alpha'); assert.equal(g.gain('B'), 3 + 2 + 3, 'caught three, the limit');
  assert.equal(['A', 'D', 'E', 'F', 'G'].filter((n) => g.out(n) === 'wd.caught').length, 3, 'five wrong, three caught');
  assert.equal(g.room.playerSnapshot(g.p('B')).me.data.alpha, true);
  close(g);
});

test('Wild in teams: the better pack hunts, the other loses paw prints, nobody catches across teams', () => {
  const g = game('wild', ['A', 'B', 'C', 'D'], { teams: true });
  const [a1, a2] = g.room.players.filter((x) => x.team === 0).map((x) => x.nick), [b1, b2] = g.room.players.filter((x) => x.team === 1).map((x) => x.nick);
  g.room.teams[1].data.paws = 5; g.p(b1).data.paws = 4;
  g.play({ [a1]: 100, [a2]: 200, [b1]: 'wrong', [b2]: 300 });
  assert.equal(g.room.teams[0].data.paws, 3); assert.equal(g.room.teams[1].data.paws, 3);
  assert.equal(g.p(b1).data.paws, 4, 'no catching in teams'); assert.equal(g.out(a2), 'wd.packHunts'); assert.equal(g.out(b2), 'wd.packHunted');
  close(g);
});

test('every mode: rank changes are reported and the lead change is logged', () => {
  for (const m of ['homiquiz', 'starforge', 'dino', 'cyber', 'treasure', 'wild', 'lava'] as ModeId[]) {
    const g = game(m, ['A', 'B']);
    g.play({ A: 0, B: 'wrong' }); g.next(); g.play({ A: 'wrong', B: 0 }); g.next(); g.play({ A: 'wrong', B: 0 });
    const snap = g.room.hostSnapshot(), b = snap.players.find((x) => x.nick === 'B')!;
    assert.equal(b.rank, 1, m); assert.ok(snap.events.some((e) => e.key === 'lead' && e.params.nick === 'B'), `${m}: lead change logged`);
    close(g);
  }
});
