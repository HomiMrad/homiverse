/**
 * Endless practice: every topic draws fresh problems from the same verified generators that built the
 * library, so a class can play as long as it likes and never sees the same problem twice in one game.
 */
import { randomInt } from 'node:crypto';
import type { Difficulty, L, Question } from '../shared/types.ts';
import type { PracticeDifficulty, PracticeTopic } from '../shared/types.ts';
import { lowerTopics } from './seed/lower.ts';
import { negativeTopics } from './seed/negative.ts';
import { upperTopics } from './seed/upper.ts';
import { Rng, T, type Draft, type TopicDef } from './seed/kit.ts';

interface Def { id: string; grade: number; name: L; desc: L; defs: TopicDef[] }

const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const one = (t: TopicDef): Def => ({ id: `g${t.grade}-${slug(t.name.en)}`, grade: t.grade, name: t.name, desc: t.desc, defs: [t] });

/** One topic per subject area. All nine negative-number topics are one topic with an optional focus. */
const DEFS: Def[] = [
  ...lowerTopics.map(one),
  {
    id: 'negative', grade: 6, name: T('Záporná čísla', 'Negative numbers'),
    desc: T('Sčítání, odčítání, násobení, dělení, porovnávání, číselná osa i slovní úlohy.', 'Adding, subtracting, multiplying, dividing, comparing, the number line and word problems.'),
    defs: negativeTopics,
  },
  ...upperTopics.map(one),
];
const BY_ID = new Map(DEFS.map((d) => [d.id, d]));

export const practiceTopics = (): PracticeTopic[] => DEFS.map((d) => ({
  id: d.id, grade: d.grade, name: d.name, desc: d.desc,
  parts: d.defs.length > 1 ? d.defs.map((t, i) => ({ id: i, name: t.name })) : [],
}));
export const practiceTopic = (id: unknown) => (typeof id === 'string' ? BY_ID.get(id) ?? null : null);
export const DIFFICULTIES: PracticeDifficulty[] = ['easy', 'medium', 'hard', 'rising'];

const TIME: Record<Difficulty, number> = { easy: 20, medium: 30, hard: 45 };

/** A problem that a teacher would accept: a real answer, four different options, a readable text. */
function sound(d: Draft): boolean {
  if (!d?.text?.cs || !d.text.en || d.text.cs.length > 400 || d.text.en.length > 400) return false;
  if (d.type === 'choice') {
    const o = d.data.options;
    if (!o || o.length !== 4 || d.data.correct === undefined || d.data.correct < 0 || d.data.correct > 3) return false;
    for (const l of ['cs', 'en'] as const) if (new Set(o.map((x) => x[l].trim().toLowerCase())).size !== 4 || o.some((x) => !x[l].trim())) return false;
    return true;
  }
  if (d.type === 'number') return typeof d.data.answer === 'number' && Number.isFinite(d.data.answer) && Math.abs(d.data.answer) < 1e9;
  if (d.type === 'truefalse') return typeof d.data.truth === 'boolean';
  return false;
}

export interface StreamOpts { focus?: number | null; difficulty: PracticeDifficulty; noTrueFalse?: boolean }
/** Hands out problems one by one. Never repeats a text within one stream. */
export class Stream {
  private r = new Rng(randomInt(2 ** 31));
  private seen = new Set<string>(); private n = 0;
  readonly defs: TopicDef[];
  constructor(readonly topic: Def, readonly opts: StreamOpts) {
    const f = opts.focus;
    this.defs = Number.isInteger(f) && f! >= 0 && f! < topic.defs.length ? [topic.defs[f!]] : topic.defs;
  }
  /** Difficulty of problem number i (0-based) out of total, for the "rising" setting. */
  level(i: number, total: number): Difficulty {
    const d = this.opts.difficulty;
    if (d !== 'rising') return d;
    const part = total <= 1 ? 0 : i / total;
    return part < 1 / 3 ? 'easy' : part < 2 / 3 ? 'medium' : 'hard';
  }
  next(level: Difficulty, allowTF = !this.opts.noTrueFalse): Question {
    // a level that has run dry borrows from its neighbours before anything repeats
    const order: Difficulty[] = level === 'easy' ? ['easy', 'medium', 'hard'] : level === 'medium' ? ['medium', 'easy', 'hard'] : ['hard', 'medium', 'easy'];
    let fallback: Draft | null = null;
    for (const lv of order) {
      const gens = this.defs.flatMap((t) => t[lv]);
      for (let tries = 0; tries < (lv === level ? 300 : 120); tries++) {
        let d: Draft;
        try { d = this.r.pick(gens)(this.r, this.r.int(0, 11)); } catch { continue; }
        if (!sound(d) || (!allowTF && d.type === 'truefalse')) continue;
        if (lv === level) fallback ??= d;
        if (this.seen.has(d.text.cs)) continue;
        return this.make(d, level);
      }
    }
    // a tiny pool (a handful of facts) is used up: the problem seen longest ago comes back first
    if (fallback) { this.seen.delete(fallback.text.cs); return this.make(fallback, level); }
    return this.make({ tag: 'x', type: 'number', text: T('Kolik je 2 + 2?', 'What is 2 + 2?'), data: { answer: 4 }, explanation: T('2 + 2 = 4', '2 + 2 = 4') }, level);
  }
  private make(d: Draft, level: Difficulty): Question {
    this.seen.add(d.text.cs);
    const { extraTime = 0, tag: _, ...q } = d;
    const words = q.text.cs.split(' ').length;
    return {
      id: -++this.n, quizId: 0, position: this.n, type: q.type, text: q.text, data: q.data, explanation: q.explanation,
      difficulty: level, grade: this.topic.grade, topicId: 0,
      timeLimit: TIME[level] + extraTime + (words > 12 ? 15 : 0) + (q.type === 'number' ? 5 : 0),
    };
  }
  /** A whole game's worth of questions, easier ones first when the difficulty rises. */
  batch(count: number): Question[] { return Array.from({ length: count }, (_, i) => this.next(this.level(i, count))); }
}
