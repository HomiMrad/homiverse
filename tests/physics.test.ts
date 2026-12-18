import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPhysics } from '../server/seed/physics.ts';

const lib = buildPhysics();

test('physics covers grades 6 to 12, two quizzes of eight questions each', () => {
  assert.deepEqual(lib.map((t) => t.grade), [6, 7, 8, 9, 10, 11, 12]);
  for (const t of lib) {
    assert.equal(t.quizzes.length, 2, `grade ${t.grade}`);
    for (const z of t.quizzes) assert.equal(z.questions.length, 8, z.title.en);
  }
});

test('every physics question has four different options, one right answer, and Czech and English text', () => {
  const seen = new Set<string>();
  for (const t of lib) for (const z of t.quizzes) for (const q of z.questions) {
    const o = q.data.options!;
    assert.equal(o.length, 4, q.text.en);
    assert.ok(Number.isInteger(q.data.correct) && q.data.correct! >= 0 && q.data.correct! < 4, q.text.en);
    for (const x of [q.text, q.explanation, ...o]) { assert.ok(x.cs.trim() && x.en.trim(), `blank text in ${q.text.en}`); }
    assert.ok(!seen.has(q.text.en), `repeated question ${q.text.en}`); seen.add(q.text.en);
    // English text must not use a Czech decimal comma, and Czech must not use the English decimal point
    for (const x of [q.text, q.explanation, ...o]) {
      assert.ok(!/\d,\d/.test(x.en.replace(/\d,\d{3}/g, '')), `Czech decimal in English: ${x.en}`);
      assert.ok(!/\d\.\d/.test(x.cs), `English decimal in Czech: ${x.cs}`);
    }
  }
});

/** The worked numbers, recomputed, so a typo in an answer cannot slip through. */
test('the calculated answers are right', () => {
  const answer = (en: string) => {
    for (const t of lib) for (const z of t.quizzes) for (const q of z.questions) if (q.text.en.startsWith(en)) return q.data.options![q.data.correct!].en;
    throw new Error(`not found: ${en}`);
  };
  const g = 10;
  const cases: [string, string][] = [
    ['2.5 kg', '2,500 g'],
    ['An object has a mass of 200 g', `${200 / 100} g/cm³`],
    ['A car travels 120 km', `${120 / 2} km/h`],
    ['36 km/h', `${36 / 3.6} m/s`],
    ['You walk at 5 km/h', `${5 * 3} km`],
    ['How long does it take to run 100 m', `${100 / 5} s`],
    ['What is the weight of a 10 kg', `${10 * g} N`],
    ['A lever', `${(30 * 2) / 3} N`],
    ['You lift a 50 N box', `${50 * 2} J`],
    ['A machine does 600 J', `${600 / 3} W`],
    ['U = 12 V', `${12 / 4} A`],
    ['A 2 kW heater', `${2 * 3} kWh`],
    ['A car speeds up', `${20 / 4} m/s²`],
    ['An object falls freely', `${g * 3} m/s`],
    ['How far does a freely falling', `${0.5 * g * 2 ** 2} m`],
    ['A 6 N force', `${6 / 2} m/s²`],
    ['What does a 70 kg person weigh', `${Math.round(70 * 1.6)} N`],
    ['Friction', `${Math.round(0.3 * 100)} N`],
    ['A 2 kg object moves', `${0.5 * 2 * 3 ** 2} J`],
    ['What potential energy', `${5 * g * 10} J`],
    ['A machine takes in 500 J', `${(400 / 500) * 100} %`],
    ['27 °C', `${27 + 273} K`],
    ['λ = 2 m', `${2 * 5} m/s`],
    ['Resistors of 6 Ω', `${1 / (1 / 6 + 1 / 3)} Ω`],
  ];
  for (const [q, want] of cases) assert.equal(answer(q), want, q);
  assert.equal(answer('A kettle'), '2,300 W');
  assert.equal(answer('How much heat warms 2 kg'), `${(2 * 4200 * 10).toLocaleString('en')} J`);
});
