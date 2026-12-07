import type { Difficulty, L, QuestionData, QuestionType } from '../../shared/types.ts';

export interface SeedQuestion {
  tag: string; type: QuestionType; text: L; data: QuestionData; explanation: L; difficulty: Difficulty; timeLimit: number;
}
export type Draft = Omit<SeedQuestion, 'difficulty' | 'timeLimit'> & { extraTime?: number };

/** Deterministic random numbers, so every installation gets the same verified library. */
export class Rng {
  constructor(private s: number) {}
  next() {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a: number, b: number) { return a + Math.floor(this.next() * (b - a + 1)); }
  pick<T>(a: readonly T[]): T { return a[this.int(0, a.length - 1)]; }
  shuffle<T>(a: readonly T[]): T[] {
    const r = [...a];
    for (let i = r.length - 1; i > 0; i--) { const j = this.int(0, i); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
  }
}

export const T = (cs: string, en: string): L => ({ cs, en });
export const pl = (n: number, one: string, few: string, many: string) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
export const round = (x: number) => Math.round(x * 1e6) / 1e6;

const group = (digits: string, sep: string) => (digits.length > 4 ? digits.replace(/\B(?=(\d{3})+$)/g, sep) : digits);
function num(s: string, cs: boolean) {
  const [i, d] = s.split('.');
  return group(i, cs ? ' ' : ',') + (d ? (cs ? ',' : '.') + d : '');
}
/** Canonical "5 + (-3) * 2" to Czech "5 + (−3) · 2" and English "5 + (−3) × 2". {a/b} stays a fraction. */
export function X(expr: string): L {
  const conv = (cs: boolean) =>
    expr.split(/(\{[^}]*\})/).map((p) => p.startsWith('{') ? p.replace(/-/g, '−')
      : p.replace(/\d+(\.\d+)?/g, (m) => num(m, cs)).replace(/-/g, '−').replace(/\*/g, cs ? '·' : '×').replace(/\//g, cs ? ':' : '÷')).join('');
  return { cs: conv(true), en: conv(false) };
}
export const N = (v: number): L => X(String(round(v)));
export const par = (v: number) => (v < 0 ? `(${v})` : String(v));
export const ev = (expr: string): number =>
  round(Function(`return (${expr.replace(/\{(-?\d+)\/(\d+)\}/g, '($1/$2)').replace(/²/g, '**2').replace(/³/g, '**3')})`)());

/** Build texts from pieces: strings are shared, L values are localized. */
export function J(...parts: (string | number | L)[]): L {
  const f = (l: 'cs' | 'en') => parts.map((p) => (typeof p === 'number' ? N(p)[l] : typeof p === 'string' ? p : p[l])).join('');
  return { cs: f('cs'), en: f('en') };
}

const same = (a: L, b: L) => a.cs === b.cs;

export function choice(r: Rng, tag: string, text: L, right: L, wrong: L[], explanation: L): Draft {
  const opts: L[] = [];
  for (const w of wrong) if (!same(w, right) && !opts.some((o) => same(o, w)) && opts.length < 3) opts.push(w);
  if (opts.length < 3) throw new Error(`Not enough wrong answers: ${tag} ${text.cs}`);
  const options = r.shuffle([right, ...opts]);
  return { tag, type: 'choice', text, data: { options, correct: options.indexOf(right) }, explanation };
}
export const truefalse = (tag: string, text: L, truth: boolean, explanation: L): Draft => ({ tag, type: 'truefalse', text, data: { truth }, explanation });
export const numeric = (tag: string, text: L, answer: number, explanation: L): Draft => ({ tag, type: 'number', text, data: { answer: round(answer) }, explanation });

/** Plausible wrong numbers: the given mistakes first, then near misses of the same kind. */
export function near(r: Rng, v: number, mistakes: number[] = [], signed = v < 0): number[] {
  const step = Number.isInteger(v) ? 1 : 10 ** -(String(round(v)).split('.')[1]?.length ?? 1);
  const big = Math.abs(v) >= 20 ? [10, -10, 2, -2, 1, -1, 5, -5, 20] : [1, -1, 2, -2, 3, -3, 4, 5];
  const pool = [...r.shuffle(mistakes), ...(signed ? [-v] : []), ...r.shuffle(big).map((d) => v + d * step)];
  const out: number[] = [];
  for (const raw of pool) {
    const x = round(raw);
    if (Object.is(x, -0) || !Number.isFinite(x) || x === round(v) || out.includes(x) || (!signed && x < 0)) continue;
    if (Number.isInteger(v) && !Number.isInteger(x)) continue;
    out.push(x);
  }
  return out;
}

export type Gen = (r: Rng, k: number) => Draft;

/** Number question: alternates between four options and typed answers. */
export function ask(r: Rng, k: number, tag: string, text: L, answer: number, how: string | L, mistakes: number[] = [], signed?: boolean): Draft {
  const expl = typeof how === 'string' ? J(X(how), ' = ', answer) : how;
  if (typeof how === 'string' && Math.abs(ev(how) - round(answer)) > 1e-6) throw new Error(`${tag}: ${how} is not ${answer}`);
  return k % 2 ? numeric(tag, text, answer, expl) : choice(r, tag, text, N(answer), near(r, answer, mistakes, signed).map(N), expl);
}

/** Pure calculation. Rotates choice, number, choice, true/false. */
export function calc(make: (r: Rng) => string, rule?: L | ((e: string, v: number) => L), opt: { signed?: boolean; frac?: boolean } = {}): Gen {
  return (r, k) => {
    let e = make(r), v = ev(e);
    for (let i = 0; i < 400 && (!Number.isFinite(v) || String(v).length > 9); i++) { e = make(r); v = ev(e); }
    const mistakes = opt.signed === false ? [] : flips(e);
    const signed = opt.signed ?? false;
    const why = rule ? J(typeof rule === 'function' ? rule(e, v) : rule, ' ', X(e), ' = ', v) : J(X(e), ' = ', v);
    const kind = k % 4;
    if (kind === 1) return numeric('calc', J(T('Vypočítej: ', 'Calculate: '), X(e)), v, why);
    if (kind === 3) {
      const truth = r.next() < 0.5;
      const shown = truth ? v : near(r, v, mistakes, signed)[0];
      return truefalse('calc-tf', J(T('Platí? ', 'Is this true? '), X(e), ' = ', shown), truth, why);
    }
    return choice(r, 'calc', J(T('Vypočítej: ', 'Calculate: '), X(e)), N(v), near(r, v, mistakes, signed).map(N), why);
  };
}
/** Results of typical sign mistakes in an expression. */
function flips(e: string): number[] {
  const out: number[] = [];
  const re = /\((-)(\d+(?:\.\d+)?)\)|^-(\d+(?:\.\d+)?)/g;
  for (const m of e.matchAll(re)) out.push(ev(e.slice(0, m.index) + (m[2] ?? m[3]) + e.slice(m.index! + m[0].length)));
  for (const m of e.matchAll(/ ([+-]) /g)) out.push(ev(e.slice(0, m.index) + (m[1] === '+' ? ' - ' : ' + ') + e.slice(m.index! + 3)));
  return out;
}

export const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
/** Fraction in lowest terms as display text; whole numbers stay whole. */
export function F(a: number, b: number): L {
  const g = gcd(a, b) || 1; let x = a / g, y = b / g; if (y < 0) { x = -x; y = -y; }
  return y === 1 ? N(x) : X(`{${x}/${y}}`);
}

export interface TopicDef {
  grade: number; name: L; desc: L;
  easy: Gen[]; medium: Gen[]; hard: Gen[];
  /** split: one quiz per difficulty (used for negative numbers) */
  split?: boolean;
}
export interface SeedQuiz { title: L; description: L; difficulty: Difficulty | 'mixed'; featured?: boolean; questions: SeedQuestion[] }
export interface SeedTopic { grade: number; name: L; quizzes: SeedQuiz[] }

const TIME: Record<Difficulty, number> = { easy: 20, medium: 30, hard: 45 };
export const LEVEL: Record<Difficulty, L> = { easy: T('lehké', 'easy'), medium: T('střední', 'medium'), hard: T('těžké', 'hard') };

export function take(r: Rng, gens: Gen[], count: number, difficulty: Difficulty, seen: Set<string>, kStart = 0): SeedQuestion[] {
  const out: SeedQuestion[] = [];
  for (let i = 0, tries = 0; out.length < count; tries++) {
    if (tries > 4000) throw new Error('Generator cannot produce enough different questions');
    // a generator that keeps repeating itself gives its turn to the next one
    const d = gens[(i + Math.floor(tries / 60)) % gens.length](r, kStart + i + Math.floor(i / gens.length));
    if (seen.has(d.text.cs)) continue;
    seen.add(d.text.cs);
    const { extraTime = 0, ...q } = d;
    const words = q.text.cs.split(' ').length;
    out.push({ ...q, difficulty, timeLimit: TIME[difficulty] + extraTime + (words > 12 ? 15 : 0) + (q.type === 'number' ? 5 : 0) });
    i++;
  }
  return out;
}
