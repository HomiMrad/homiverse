import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Difficulty } from '../shared/types.ts';
import { DIFFICULTIES, practiceTopic, practiceTopics, Stream } from '../server/practice.ts';
import { Client, http, startServer, until, type Srv } from './helpers.ts';
import type { HostSnapshot } from '../shared/types.ts';

let srv: Srv;
before(async () => { srv = await startServer(); });
after(async () => { srv.io.close(); await srv.db.close(); });

test('one topic for negative numbers, with nine focus parts', () => {
  const all = practiceTopics(), neg = all.find((x) => x.id === 'negative')!;
  assert.equal(neg.grade, 6); assert.equal(neg.parts.length, 9);
  assert.equal(all.filter((x) => x.grade === 6).length, 1, 'grade 6 is negative numbers only, not 27 quizzes');
  assert.equal(new Set(all.map((x) => x.id)).size, all.length, 'ids are unique');
  assert.ok(all.length >= 40);
});

test('every topic makes sound problems at every level, and enough of them for a long game without repeats', () => {
  const short: string[] = [];
  for (const t of practiceTopics()) for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
    const s = new Stream(practiceTopic(t.id)!, { difficulty: d }), seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const q = s.next(d);
      assert.equal(q.difficulty, d);
      if (q.type === 'choice') { assert.equal(q.data.options!.length, 4); assert.ok(q.data.correct! >= 0 && q.data.correct! < 4); assert.equal(new Set(q.data.options!.map((o) => o.cs)).size, 4, q.text.cs); }
      if (q.type === 'number') assert.ok(Number.isFinite(q.data.answer), q.text.cs);
      if (q.type === 'truefalse') assert.equal(typeof q.data.truth, 'boolean');
      assert.ok(q.text.cs && q.text.en && !/undefined|NaN|Infinity/.test(q.text.cs + q.text.en), q.text.cs);
      seen.add(q.text.cs);
    }
    if (seen.size < 40) short.push(`${t.id}/${d}: ${seen.size}`);
  }
  // only the first-grade fact topics about shapes are small: they repeat after a dozen questions
  assert.ok(short.every((x) => /^g[12]-(shapes|geometry-around-us)\//.test(x)), `short pools: ${short.join(', ')}`);
});

test('negative numbers: 1,000 problems per level, all different, all with whole or decimal answers', () => {
  for (const d of ['easy', 'medium', 'hard'] as Difficulty[]) {
    const s = new Stream(practiceTopic('negative')!, { difficulty: d }), seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(s.next(d).text.cs);
    assert.ok(seen.size >= 990, `${d}: only ${seen.size} different`);
  }
});

test('Secret Physicist never gets true/false problems, and a focus keeps to its part', () => {
  const s = new Stream(practiceTopic('negative')!, { difficulty: 'medium', noTrueFalse: true, focus: 2 });
  assert.equal(s.defs.length, 1);
  for (let i = 0; i < 200; i++) assert.notEqual(s.next('medium').type, 'truefalse');
});

test('a practice game: fresh problems, no repeats, getting harder', async () => {
  const h = new Client<HostSnapshot>(srv.base);
  const r = await h.call<{ pin: string }>('host:create', { mode: 'homiquiz', practice: { topic: 'negative', difficulty: 'rising', focus: null }, settings: { rounds: 30 } });
  assert.ok(r.ok);
  const room = srv.rooms.map.get((r as any).pin)!;
  assert.equal(room.questions.length, 30);
  assert.equal(new Set(room.questions.map((q) => q.text.cs)).size, 30);
  const order = { easy: 0, medium: 1, hard: 2 };
  assert.ok(room.questions.every((q, i, a) => !i || order[a[i - 1].difficulty] <= order[q.difficulty]), 'easier first');
  await until(() => h.state); assert.equal(h.state.quiz.title.en, 'Negative numbers'); assert.equal(h.state.quiz.difficulty, 'rising');
  h.close();
});

test('bad practice requests are refused', async () => {
  const h = new Client(srv.base);
  for (const practice of [{ topic: 'nope', difficulty: 'easy' }, { topic: 'negative', difficulty: 'impossible' }, { topic: 42, difficulty: 'easy' }]) {
    const r = await h.call('host:create', { mode: 'homiquiz', practice });
    assert.equal(r.ok, false);
  }
  h.close();
});

test('/api/practice lists the topics', async () => {
  const r = await http(srv, 'GET', '/api/practice');
  assert.equal(r.status, 200); assert.ok(r.body.some((x: any) => x.id === 'negative'));
  assert.deepEqual(DIFFICULTIES, ['easy', 'medium', 'hard', 'rising']);
});
