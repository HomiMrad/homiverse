import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGerman } from '../server/seed/german.ts';

const [topic] = buildGerman();

test('German grade 6 has one quiz for each of the nine Beste Freunde A1.1 lessons, in order', () => {
  assert.equal(topic.grade, 6);
  assert.deepEqual(topic.quizzes.map((z) => z.title.en.match(/^Lesson (\d)/)![1]), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  for (const z of topic.quizzes) assert.equal(z.questions.length, 8, z.title.en);
});

test('every German question has four different options, one right answer and no repeats', () => {
  const seen = new Set<string>();
  for (const z of topic.quizzes) for (const q of z.questions) {
    assert.equal(q.data.options!.length, 4);
    assert.ok(q.data.correct! >= 0 && q.data.correct! < 4);
    const key = q.text.en + ' → ' + q.data.options![q.data.correct!].en;
    assert.ok(!seen.has(key), `repeated: ${key}`); seen.add(key);
    for (const x of [q.text, q.explanation, ...q.data.options!]) assert.ok(x.cs.trim() && x.en.trim());
  }
});
