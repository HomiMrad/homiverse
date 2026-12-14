/**
 * Independent check of the whole question library.
 * It does not use the generator's arithmetic. It reads the text a student sees (Czech and English separately),
 * solves it with exact fractions and compares the result with the stored answer.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLibrary } from '../server/seed/library.ts';
import type { SeedQuestion } from '../server/seed/kit.ts';

class Fr {
  constructor(public n: bigint, public d: bigint) { if (d < 0n) { this.n = -n; this.d = -d; } const g = gcd(this.n < 0n ? -this.n : this.n, this.d); if (g > 1n) { this.n /= g; this.d /= g; } }
  static of(s: string) { const [i, f = ''] = s.split('.'); return new Fr(BigInt(i + f), 10n ** BigInt(f.length)); }
  add(o: Fr) { return new Fr(this.n * o.d + o.n * this.d, this.d * o.d); } neg() { return new Fr(-this.n, this.d); } sub(o: Fr) { return this.add(o.neg()); }
  mul(o: Fr) { return new Fr(this.n * o.n, this.d * o.d); } div(o: Fr) { assert.notEqual(o.n, 0n); return new Fr(this.n * o.d, this.d * o.n); }
  eq(o: Fr) { return this.n === o.n && this.d === o.d; } lt(o: Fr) { return this.n * o.d < o.n * this.d; } num() { return Number(this.n) / Number(this.d); }
}
function gcd(a: bigint, b: bigint): bigint { return b ? gcd(b, a % b) : a; }
const plain = (s: string, l: Written) => {
  s = s.replace(/−/g, '-').replace(/[·×]/g, '*').replace(/÷/g, '/');
  return l === 'cs' ? s.replace(/(\d) (?=\d)/g, '$1').replace(/(\d),(?=\d)/g, '$1.').replace(/ : /g, ' / ') : s.replace(/(\d),(?=\d{3})/g, '$1');
};
/** Recursive descent parser with variables and implicit multiplication (3x, 2(x + 1)). */
function solve(src: string, vars: Record<string, Fr> = {}): Fr {
  const t = src.match(/\d+(?:\.\d+)?|[a-z]|[-+*/(){}²³√]/g) ?? []; let i = 0;
  const sum = (): Fr => { let a = prod(); while (t[i] === '+' || t[i] === '-') a = t[i++] === '+' ? a.add(prod()) : a.sub(prod()); return a; };
  const prod = (): Fr => { let a = unary(); for (;;) { if (t[i] === '*') { i++; a = a.mul(unary()); } else if (t[i] === '/') { i++; a = a.div(unary()); } else if (t[i] && /^[a-z({]$/.test(t[i])) a = a.mul(power()); else return a; } };
  const unary = (): Fr => (t[i] === '-' ? (i++, unary().neg()) : power());
  const power = (): Fr => { let a = atom(); while (t[i] === '²' || t[i] === '³') a = t[i++] === '²' ? a.mul(a) : a.mul(a).mul(a); return a; };
  const atom = (): Fr => {
    const x = t[i++]; assert.ok(x, `unexpected end: ${src}`);
    if (x === '(') { const a = sum(); assert.equal(t[i++], ')', src); return a; }
    if (x === '{') { const a = sum(); assert.equal(t[i++], '}', src); return a; }
    if (/^[a-z]$/.test(x)) { assert.ok(vars[x], `variable ${x} in ${src}`); return vars[x]; }
    return Fr.of(x);
  };
  const r = sum(); assert.equal(i, t.length, `leftover in ${src}`); return r;
}
const nums = (s: string) => (s.match(/(?<![\d.])-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const close = (a: number, b: number) => Math.abs(a - b) < 1e-7;
const tail = (s: string) => s.slice(s.search(/[:?] /) + 2);

/** Second solution of every word problem, written from the text: n = numbers in order of appearance. */
const WORDS: Record<string, (n: number[]) => number> = {
  seq: (n) => n[3] + (n[1] - n[0]), abs: (n) => Math.abs(n[0]), opp: (n) => 0 - n[0],
  between: (n) => { let c = 0; for (let i = n[0] + 1; i < n[1]; i++) c++; return c; },
  'line-right': (n) => n[0] + n[1], 'line-left': (n) => n[0] - n[1], 'line-dist': (n) => Math.abs(n[0] - n[1]), 'line-mid': (n) => n[0] + (n[1] - n[0]) / 2, 'line-two': (n) => n[0] - n[1] + n[2],
  'line-scale': (n) => -(n[0] * n[1]), 'w-up': (n) => n[0] + n[1], 'w-down': (n) => n[0] - n[1], 'w-diff': (n) => n[1] - n[0], 'w-updown': (n) => n[0] + n[1] - n[2], 'w-hourly': (n) => n[1] - n[0] * n[2],
  'w-points': (n) => n[0] * n[2] + n[1] * n[3], 'w-avg': (n) => (n[0] + n[1] + n[2]) / 3, 'w-share': (n) => n[0] / n[1], 'w-before': (n) => n[0] + n[1],
  'w-add': (n) => n[0] + n[1], 'w-sub': (n) => n[0] - n[1], 'w-together': (n) => n[0] + (n[0] + n[1]), 'w-mul': (n) => n[0] * n[1], 'w-div': (n) => n[0] / n[1], 'w-change': (n) => n[2] - n[0] * n[1], 'w-bus': (n) => n[0] - n[1] + n[2], 'w-times': (n) => n[0] * (n[1] + 1),
  groups: (n) => n[0] * n[1], next: (n) => n[0] + 1, prev: (n) => n[0] - 1, tens: (n) => Number(`${n[0]}${n[1]}`), place: (n) => Number(`${n[0]}${n[1]}0${n[2]}0`), remainder: (n) => n[0] % n[1],
  'round-10': (n) => Math.round(n[0] / 10) * 10, 'round-100': (n) => Math.round(n[0] / 100) * 100, 'round-1000': (n) => Math.round(n[0] / 1000) * 1000,
  'conv-mix': (n) => n[0] * 1000 + n[1], 'rect-p': (n) => n[0] + n[1] + n[0] + n[1], 'rect-a': (n) => n[0] * n[1], 'sq-p': (n) => n[0] * 4, 'sq-a': (n) => n[0] ** 2, 'sq-back': (n) => n[0] / 4, 'rect-back': (n) => n[0] / n[1],
  cuboid: (n) => n[0] * n[1] * n[2], 'cube-s': (n) => n[0] ** 2 * 6, 'frac-of': (n) => (n[2] * n[0]) / n[1],
  'pct-of': (n) => (n[0] * n[1]) / 100, 'pct-sale': (n) => n[0] * (1 - n[1] / 100), 'pct-what': (n) => (100 * n[0]) / n[1], 'pct-base': (n) => n[1] / (n[0] / 100), 'pct-up': (n) => n[0] * (1 + n[1] / 100), 'pct-twice': (n) => n[0] * (1 + n[1] / 100) * (1 - n[2] / 100),
  'ratio-split': (n) => (n[0] * Math.max(n[1], n[2])) / (n[1] + n[2]), 'prop-direct': (n) => (n[1] / n[0]) * n[2], 'prop-inverse': (n) => (n[0] * n[1]) / n[2], map: (n) => (n[1] * n[2]) / 100 / 1000,
  'tri-angle': (n) => 180 - (n[0] + n[1]), 'tri-area': (n) => 0.5 * n[0] * n[1], 'par-area': (n) => n[0] * n[1], 'trap-area': (n) => 0.5 * (n[0] + n[1]) * n[2], supp: (n) => 180 - n[0],
  sqrt: (n) => Math.sqrt(n[0]), 'pyt-hyp': (n) => Math.hypot(n[0], n[1]), 'pyt-leg': (n) => Math.sqrt(n[0] ** 2 - n[1] ** 2),
  'circ-len': (n) => n[0] * 3.14, 'circ-area': (n) => n[0] ** 2 * 3.14, diam: (n) => n[0] * 2, 'circ-back': (n) => n[0] / 3.14, cyl: (n) => n[0] ** 2 * 3.14 * n[1], pyr: (n) => (n[0] ** 2 * n[1]) / 3, similar: (n) => n[0] * n[1],
  'w-sumdiff': (n) => n[1] + (n[0] - n[1]) / 2, 'w-sumdiff2': (n) => (n[0] - n[1]) / 2, 'w-heads': (n) => { for (let z = 0; z <= n[0]; z++) if (4 * z + 2 * (n[0] - z) === n[1]) return z; return NaN; },
  'w-speed': (n) => n[0] * n[1], 'w-meet': (n) => n[0] / (n[1] + n[2]), 'w-work': (n) => 1 / (1 / n[0] + 1 / n[1]),
  'w-exped': (n) => n[0] + n[1] * n[2] - n[3],
  mean: (n) => n.reduce((a, b) => a + b, 0) / n.length, median: (n) => [...n].sort((a, b) => a - b)[2],
};
const UNITS: Record<string, number> = { mm: 1, cm: 10, dm: 100, m: 1000, km: 1e6, g: 1, kg: 1000, t: 1e6, ml: 1, l: 1000, s: 1, min: 60, h: 3600 };
const NAMES: Record<string, string> = { milimetry: 'mm', centimetry: 'cm', decimetry: 'dm', metry: 'm', kilometry: 'km', gramy: 'g', kilogramy: 'kg', tuny: 't', mililitry: 'ml', litry: 'l', hodiny: 'h', minuty: 'min', sekundy: 's', millimetres: 'mm', centimetres: 'cm', decimetres: 'dm', metres: 'm', kilometres: 'km', grams: 'g', kilograms: 'kg', tonnes: 't', millilitres: 'ml', litres: 'l', hours: 'h', minutes: 'min', seconds: 's' };

const X = [2, 3, -5, 7, 11].map((n) => new Fr(BigInt(n), 1n));
/** Two expressions are equal if they agree at more points than their degree. */
/** The library is authored in Czech and English; the other languages fall back to them. */
type Written = 'cs' | 'en';
const sameExpr = (a: string, b: string) => X.every((x) => solve(a, { x }).eq(solve(b, { x })));

function value(q: SeedQuestion, l: Written): string { return q.type === 'number' ? String(q.data.answer) : plain(q.data.options![q.data.correct!][l], l); }

/** Returns true when the stored answer is right. Unknown kinds fail, so nothing is skipped silently. */
function check(q: SeedQuestion, l: Written): boolean {
  const s = plain(q.text[l], l), n = nums(s.replace(/\{(-?\d+)\/(\d+)\}/g, '$1 $2').replace(/ \/ /g, ' '));
  const onlyOne = (good: (o: string) => boolean) => q.data.options!.every((o, i) => good(plain(o[l], l)) === (i === q.data.correct));
  const numeric = (v: number) => (q.type === 'number' ? close(v, q.data.answer!) : onlyOne((o) => close(solve(o).num(), v)));
  switch (q.tag) {
    case 'calc': return numeric(solve(tail(s)).num());
    case 'calc-tf': case 'compare-tf': case 'frac-cmp': {
      const m = tail(s).match(/^(.*) ([=<>]) (.*)$/)!, a = solve(m[1]), b = solve(m[3]);
      return q.data.truth === (m[2] === '=' ? a.eq(b) : m[2] === '<' ? a.lt(b) : b.lt(a));
    }
    case 'frac-calc': { const v = solve(tail(s)); return onlyOne((o) => solve(o).eq(v)) && lowest(value(q, l)); }
    case 'frac-simplify': { const v = solve(tail(s)); return onlyOne((o) => solve(o).eq(v)) && lowest(value(q, l)); }
    case 'frac-part': return onlyOne((o) => solve(o).eq(new Fr(BigInt(n[1]), BigInt(n[0]))));
    case 'prob': return onlyOne((o) => solve(o).eq(new Fr(BigInt(n[0]), BigInt(n[0] + n[1]))));
    case 'missing': { const [a, b] = tail(s).split(' = '); const v = solve(value(q, l)); return solve(a.replace('?', '(x)'), { x: v }).eq(solve(b)) && (q.type === 'number' || onlyOne((o) => { const x = solve(o); return (x.n !== 0n || !a.includes('/')) && solve(a.replace('?', '(x)'), { x }).eq(solve(b)); })); }
    case 'eq': { const [a, b] = tail(s).split(' = '); const good = (o: string) => { const x = solve(o); return solve(a, { x }).eq(solve(b, { x })); }; return q.type === 'number' ? good(value(q, l)) : onlyOne(good); }
    case 'max': return onlyOne((o) => solve(o).num() === Math.max(...n));
    case 'min': return onlyOne((o) => solve(o).num() === Math.min(...n));
    case 'sorted': return onlyOne((o) => { const v = nums(o); return v.every((x, i) => !i || v[i - 1] < x) && [...v].sort().join() === [...n].sort().join(); });
    case 'line-side': return q.data.truth === n[0] < n[1];
    case 'sign-count': return q.data.truth === (/kladný|positive/.test(s.split(/ je | is /)[1]) === (n[0] % 2 === 0));
    case 'repeat': { const e = s.match(/\d+(?: \+ \d+)+/)![0].split(' + '); return onlyOne((o) => { const [a, b] = nums(o); return a === e.length && b === Number(e[0]); }); }
    case 'expr': return onlyOne((o) => sameExpr(o, tail(s)));
    case 'factor': return onlyOne((o) => sameExpr(o, tail(s)));
    case 'expr-val': { const m = s.match(/(?:výrazu|value of) (.*?) (?:pro|for) x = (-?\d+)\?/)!; return numeric(solve(m[1], { x: Fr.of(m[2]) }).num()); }
    case 'f-val': { const m = s.match(/y = (.*?)\. .*x = (-?\d+)\?/)!; return numeric(solve(m[1], { x: Fr.of(m[2]) }).num()); }
    case 'f-zero': { const m = s.match(/y = (.*?) (?:hodnotu|equal)/)!; return solve(m[1], { x: solve(value(q, l)) }).n === 0n && (q.type === 'number' || onlyOne((o) => solve(m[1], { x: solve(o) }).n === 0n)); }
    case 'f-grow': { const m = s.match(/y = (.*?) (?:je|is) (\S+)\./)!; const up = solve(m[1], { x: X[0] }).lt(solve(m[1], { x: X[1] })); return q.data.truth === (/rostoucí|increasing/.test(m[2]) === up); }
    case 'f-point': { const m = s.match(/y = (.*?)\?/)!; return onlyOne((o) => { const [a, b] = nums(o); return solve(m[1], { x: Fr.of(String(a)) }).num() === b; }); }
    case 'sys-x': case 'sys-y': {
      const [e1, e2] = tail(s).split('; ').map((e) => e.split(' = ')); const sol: [number, number][] = [];
      for (let x = -15; x <= 15; x++) for (let y = -15; y <= 15; y++) { const v = { x: Fr.of(String(x)), y: Fr.of(String(y)) }; if (solve(e1[0], v).eq(solve(e1[1])) && solve(e2[0], v).eq(solve(e2[1]))) sol.push([x, y]); }
      return sol.length === 1 && numeric(sol[0][q.tag === 'sys-x' ? 0 : 1]);
    }
    case 'ratio-simplify': { const [a, b] = n; const good = (o: string) => { const [x, y] = nums(o); return x * b === y * a; }; const [x, y] = nums(value(q, l)); return onlyOne(good) && gcd(BigInt(x), BigInt(y)) === 1n; }
    case 'pyt-check': return q.data.truth === (n[0] ** 2 + n[1] ** 2 === n[2] ** 2);
    case 'pow-law': {
      const sup = (t: string) => Number([...t].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)).join('')); const P = (t: string) => { const m = t.match(/(\d+)([⁰¹²³⁴-⁹]+)/)!; return BigInt(m[1]) ** BigInt(sup(m[2])); };
      const [a, op, b] = [...tail(s).split(/ ([*/]) /)]; const v = op === '*' ? P(a) * P(b) : P(a) / P(b); return onlyOne((o) => P(o) === v);
    }
    case 'fact': return true; // 32 fixed knowledge questions, listed and read by hand (see docs/TEST-REPORT.md)
  }
  if (q.tag.startsWith('conv-')) {
    if (q.tag !== 'conv-mix') { const m = s.match(/(?:na|to) (\S+): (\d+) (\S+)$/)!; return numeric((Number(m[2]) * UNITS[m[3]]) / UNITS[NAMES[m[1]]]); }
  }
  const f = WORDS[q.tag]; assert.ok(f, `no independent solution for "${q.tag}"`);
  if (q.tag === 'pyt-leg' && n[0] < n[1]) assert.fail('hypotenuse must come first');
  return numeric(f(n));
}
const lowest = (s: string) => { const m = s.match(/^\{(-?\d+)\/(\d+)\}$/); return !m || (gcd(BigInt(Math.abs(+m[1])), BigInt(m[2])) === 1n && m[2] !== '1'); };

const lib = buildLibrary();
const all = lib.flatMap((t) => t.quizzes.flatMap((z) => z.questions.map((q) => ({ t, z, q }))));

test('every answer is correct in Czech and in English, and no wrong option is also right', () => {
  const bad: string[] = [];
  for (const { q } of all) for (const l of ['cs', 'en'] as const) {
    let ok = false, note = ''; try { ok = check(q, l); } catch (e) { note = String(e).slice(0, 120); }
    if (!ok) bad.push(`${q.tag} [${l}] ${q.text[l]} → ${JSON.stringify(q.data).slice(0, 200)} ${note}`);
  }
  assert.deepEqual(bad.slice(0, 15), [], `${bad.length} problems`);
});
test('both languages contain the same numbers and signs', () => {
  for (const { q } of all) {
    const f = (l: Written) => nums(plain(q.text[l], l).replace(/\{(-?\d+)\/(\d+)\}/g, '$1 $2')).filter((x) => q.tag !== 'fact').join();
    assert.equal(f('cs'), f('en'), q.text.cs);
  }
});
test('every question is complete', () => {
  for (const { q } of all) {
    for (const l of ['cs', 'en'] as const) { assert.ok(q.text[l].length > 5 && q.explanation[l].length > 0, q.tag); assert.doesNotMatch(q.text[l] + q.explanation[l], /undefined|NaN|\[object|Infinity/); }
    assert.ok(q.timeLimit >= 20 && q.timeLimit <= 90);
    if (q.type === 'choice') for (const l of ['cs', 'en'] as const) assert.equal(new Set(q.data.options!.map((o) => o[l])).size, 4, q.text[l]);
  }
});
test('Czech texts have Czech notation, English texts have English notation', () => {
  for (const { q } of all) {
    const cs = [q.text.cs, q.explanation.cs, ...(q.data.options ?? []).map((o) => o.cs)].join(' '), en = [q.text.en, q.explanation.en, ...(q.data.options ?? []).map((o) => o.en)].join(' ');
    assert.doesNotMatch(cs, /[×÷]|\d\.\d|\b(the|what|which|is|and|of)\b/i, cs); assert.doesNotMatch(en, /[·ěščřžýůďťň]|\d,\d(?!\d\d)/i, en);
  }
});
test('no quiz repeats a question; library covers grades 1 to 9; negative numbers are the largest part', () => {
  for (const t of lib) for (const z of t.quizzes) assert.equal(new Set(z.questions.map((q) => q.text.cs)).size, z.questions.length, z.title.cs);
  for (let g = 1; g <= 9; g++) assert.ok(lib.filter((t) => t.grade === g).length >= 5, `grade ${g}`);
  const six = all.filter((x) => x.t.grade === 6);
  assert.equal(lib.filter((t) => t.grade === 6).length, 10); assert.ok(six.length >= 450, String(six.length));
  console.log(`      checked ${all.length} questions, ${lib.flatMap((t) => t.quizzes).length} quizzes, ${six.length} negative-number questions, ${all.filter((x) => x.q.tag === 'fact').length} fixed facts`);
});
test('the checker itself works: changed answers are detected', () => {
  let caught = 0, tried = 0;
  for (const { q } of all) {
    if (q.tag === 'fact') continue;
    const c = structuredClone(q); tried++;
    if (c.type === 'number') c.data.answer = -c.data.answer! + (c.data.answer === 0 ? 1 : 0); else if (c.type === 'truefalse') c.data.truth = !c.data.truth; else c.data.correct = (c.data.correct! + 1) % 4;
    let ok = false; try { ok = check(c, 'cs'); } catch { /* also detected */ }
    if (!ok) caught++;
  }
  assert.equal(caught, tried);
});
