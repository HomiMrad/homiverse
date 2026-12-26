import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuestion } from '../server/content.ts';
import { packs } from '../server/seed/books/index.ts';
import { parseBook } from '../server/seed/book.ts';
import { buildEnglish } from '../server/seed/english.ts';
import { buildGerman } from '../server/seed/german.ts';
import { Rng } from '../server/seed/kit.ts';
import { buildPhysics } from '../server/seed/physics.ts';
import { SUBJECTS } from '../shared/subjects.ts';

const all = packs().map((p) => p.build());
const rows = all.flatMap((p) => p.topics.flatMap((t) => t.quizzes.flatMap((z) => z.questions.map((q) => ({ slug: p.slug, grade: t.grade, z, q })))));

test('every pack has its own id and every quiz eight questions', () => {
  assert.equal(new Set(all.map((p) => p.id)).size, all.length);
  for (const p of all) for (const t of p.topics) for (const z of t.quizzes) assert.equal(z.questions.length, 8, `${p.slug} ${t.grade}: ${z.title.en}`);
});

test('every question passes the same rules as one a teacher writes, and explains its answer in both languages', () => {
  for (const { slug, z, q } of rows) {
    const where = `${slug}, ${z.title.en}: ${q.text.cs}`;
    assert.doesNotThrow(() => parseQuestion(q, 0), where);
    assert.ok(q.explanation.cs && q.explanation.en, where);
    assert.ok(z.title.cs.length <= 120 && z.description.cs.length <= 300 && z.title.en.length <= 120, where);
  }
});

test('no question is asked twice within a subject', () => {
  for (const p of all) {
    const seen = new Set<string>();
    for (const { q } of rows.filter((x) => x.slug === p.slug)) {
      const right = q.type === 'choice' ? q.data.options![q.data.correct!].cs : String(q.data.answer ?? q.data.truth), key = `${q.text.cs} → ${right}`;
      assert.ok(!seen.has(key), `${p.slug}: ${key}`); seen.add(key);
    }
  }
});

test('nothing Czech is left in the English texts', () => {
  // names, quoted Czech and the subjects that teach another language may keep their letters
  const LANGUAGE = ['czech', 'english', 'german', 'spanish', 'french', 'russian', 'exams'];
  for (const { slug, z, q } of rows) {
    if (LANGUAGE.includes(slug)) continue;
    assert.ok(!/[ěřů]/.test(q.explanation.en.replace(/\p{Lu}\S*/gu, '')), `${z.title.en}: ${q.explanation.en}`);
    assert.notEqual(q.text.cs, q.text.en, `${z.title.en}: ${q.text.cs}`);
    for (const x of [q.text, q.explanation, ...(q.data.options ?? [])]) {
      assert.ok(!/\d,\d(?!\d\d)/.test(x.en), `Czech decimal in English: ${x.en}`);
      assert.ok(!/(?<![\d.])\d+\.\d+(?!\d*\.)/.test(x.cs), `English decimal in Czech: ${x.cs}`);
    }
  }
});

test('the grades on the tiles match the quizzes', () => {
  const have = new Map<string, Set<number>>(); const add = (s: string, g: number) => (have.get(s) ?? have.set(s, new Set()).get(s)!).add(g);
  for (const p of all) for (const t of p.topics) add(p.slug, t.grade);
  for (const t of buildEnglish()) add('english', t.grade); for (const t of buildGerman()) add('german', t.grade); for (const t of buildPhysics()) add('physics', t.grade);
  for (let g = 1; g <= 9; g++) add('math', g); // tests/math.test.ts looks at these
  for (const s of SUBJECTS) { const [a, b] = s.grades, want = Array.from({ length: b - a + 1 }, (_, i) => a + i); assert.deepEqual([...(have.get(s.slug) ?? [])].sort((x, y) => x - y), want, s.slug); }
  assert.deepEqual([...have.keys()].sort(), SUBJECTS.map((x) => x.slug).sort());
});

test('the calculated answers are right', () => {
  const find = (en: string) => { const hit = rows.filter((x) => x.q.text.en.startsWith(en)); assert.equal(hit.length, 1, `${hit.length} questions start with "${en}"`); const { q } = hit[0]; return q.type === 'number' ? q.data.answer! : q.data.options![q.data.correct!].en; };
  const cases: [string, number | string][] = [
    ['You get 100 CZK a week', (100 / 2) * 4], ['You buy something for 135', 200 - 135], ['A hoodie cost 800', 800 * 0.75], ['A product costs 100 CZK, goes up', Math.round(100 * 1.1 * 0.9)],
    ['Three yoghurts cost 45', (45 / 3) * 5], ['You save 1,000 CZK for a year at 5%', 1000 * 0.05], ['You borrow 10,000', 12 * 1000 - 10000], ['You invest 1,000 CZK at 10%', Math.round(1000 * 1.1 ** 2)],
    ['What is 15% of 240', 240 * 0.15], ['Solve: 3x − 7 = 11', (11 + 7) / 3], ['Divide 45 in the ratio', (45 / 5) * 3], ['A right triangle has legs of 6', Math.hypot(6, 8)], ['Four workers', (4 * 6) / 3],
    ['What is the area of a right triangle with legs of 5', (5 * 12) / 2], ['After a 20% discount', 960 / 0.8], ['The mean of four', 4 * 8 - 5 - 9 - 10], ['A triangle has angles', 180 - 35 - 65],
    ['A train travels at 90', (90 * 40) / 60], ['Mum is 36', 36 - 2 * 12], ['A cuboid', 2 * 5 * 7], ['200 g of solution', (20 / 200) * 100], ['How many atoms are there in one molecule of H₂SO₄', 2 + 1 + 4],
    ['What is binary 101', 0b101], ['In Python, print(7 % 3)', 7 % 3], ['A sprite repeats', 5 * 2], ['Program: x = 3', 3 + 2], ['How many squares does a chessboard', 8 * 8], ['How many seconds are in two minutes', 2 * 60],
    ['You find a number from 1 to 100', Math.ceil(Math.log2(101))], ['How much is “einundzwanzig”', 21], ['What is −3²', '−9'], ['Calculate: {3/4} + {2/3}', '{17/12}'], ['Simplify: 2³', '2⁷'],
  ];
  for (const [en, want] of cases) assert.equal(find(en), want, en);
  assert.ok(Math.abs(3 / 4 + 2 / 3 - 17 / 12) < 1e-9);
});

test('the format reports mistakes with a line number', () => {
  const bad = (s: string) => () => parseBook(s, 'x', new Rng(1));
  assert.throws(bad('# 1 | A | A | B | B\n1 Q\n= a ~ b ~ c\n! w'), /line 4: 3 options/);
  assert.throws(bad('# 1 | A | A | B | B\n1 Q\n= a ~ b ~ c ~ A\n! w'), /same/);
  assert.throws(bad('# 1 | A | A | B | B\n1 Q\n1 R'), /not finished/);
  assert.throws(bad('# 1 | A | A'), /two titles/);
});
