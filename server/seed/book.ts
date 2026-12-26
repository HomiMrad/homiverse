import type { Difficulty, L } from '../../shared/types.ts';
import { Rng, T, type SeedQuestion, type SeedQuiz, type SeedTopic } from './kit.ts';

/**
 * Quizzes written as plain text, so a teacher can read and correct them without knowing TypeScript:
 *
 *   # 7 | Title in Czech | Title in English | Description in Czech | Description in English
 *   1 Question in Czech | Question in English        (1 easy, 2 medium, 3 hard)
 *   = right ~ wrong ~ wrong ~ wrong                  (each option: Czech | English, or one text for both)
 *   = ano / = ne                                     (a true or false question)
 *   = #12                                            (a number the player types in)
 *   ! Why, in Czech | Why, in English
 *
 * The right option always comes first here; the players see the four in a mixed order.
 * A * at the start of a title marks a recommended quiz.
 */
const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
const TIME: Record<Difficulty, number> = { easy: 20, medium: 30, hard: 45 };

function pair(s: string, where: string): L {
  const p = s.split(' | ').map((x) => x.trim());
  if (p.length > 2 || p.some((x) => !x)) throw new Error(`${where}: expected "Czech | English", got "${s}"`);
  return T(p[0], p[1] ?? p[0]);
}

export function parseBook(book: string, tag: string, r: Rng): { grade: number; quiz: SeedQuiz }[] {
  const out: { grade: number; quiz: SeedQuiz }[] = [];
  let q: { text: L; difficulty: Difficulty; answer?: string } | null = null;
  for (const [i, raw] of book.split('\n').entries()) {
    const line = raw.trim(), where = `${tag} line ${i + 1}`;
    if (!line) continue;
    if (line.startsWith('# ')) {
      if (q) throw new Error(`${where}: the question before this quiz is not finished`);
      const p = line.slice(2).split(' | ').map((x) => x.trim());
      if (p.length !== 5) throw new Error(`${where}: a quiz needs a grade, two titles and two descriptions`);
      const featured = p[1].startsWith('*');
      out.push({ grade: Number(p[0]), quiz: { title: T(p[1].replace(/^\*/, ''), p[2]), description: T(p[3], p[4]), difficulty: 'mixed', featured, questions: [] } });
    } else if (/^[123] /.test(line)) {
      if (q) throw new Error(`${where}: the question before this one is not finished`);
      q = { text: pair(line.slice(2), where), difficulty: LEVELS[Number(line[0]) - 1] };
    } else if (line.startsWith('= ')) {
      if (!q || q.answer) throw new Error(`${where}: an answer without a question`);
      q.answer = line.slice(2).trim();
    } else if (line.startsWith('! ')) {
      if (!q?.answer) throw new Error(`${where}: an explanation without an answer`);
      out.at(-1)!.quiz.questions.push(build(r, tag, where, q.text, q.difficulty, q.answer, pair(line.slice(2), where)));
      q = null;
    } else throw new Error(`${where}: cannot read "${line}"`);
  }
  if (q) throw new Error(`${tag}: the last question is not finished`);
  for (const { quiz } of out) {
    const kinds = new Set(quiz.questions.map((x) => x.difficulty));
    if (kinds.size === 1) quiz.difficulty = [...kinds][0];
  }
  return out;
}

function build(r: Rng, tag: string, where: string, text: L, difficulty: Difficulty, answer: string, explanation: L): SeedQuestion {
  const base = { tag, text, explanation, difficulty }, long = text.cs.split(' ').length > 12 ? 15 : 0;
  if (answer === 'ano' || answer === 'ne') return { ...base, type: 'truefalse', data: { truth: answer === 'ano' }, timeLimit: TIME[difficulty] + long };
  if (answer.startsWith('#')) {
    const n = Number(answer.slice(1));
    if (!Number.isFinite(n)) throw new Error(`${where}: "${answer}" is not a number`);
    return { ...base, type: 'number', data: { answer: n }, timeLimit: TIME[difficulty] + long + 5 };
  }
  const all = answer.split(' ~ ').map((o) => pair(o, where));
  if (all.length !== 4) throw new Error(`${where}: ${all.length} options instead of 4`);
  for (const k of ['cs', 'en'] as const) if (new Set(all.map((x) => x[k].toLowerCase())).size !== 4) throw new Error(`${where}: two options are the same`);
  const options = r.shuffle(all);
  return { ...base, type: 'choice', data: { options, correct: options.indexOf(all[0]) }, timeLimit: TIME[difficulty] + long };
}

/** One topic per grade, named like the older subjects: "Dějepis, 7. třída". */
export function buildBook(book: string, slug: string, name: L, seed: number): SeedTopic[] {
  const topics = new Map<number, SeedTopic>();
  for (const { grade, quiz } of parseBook(book, slug, new Rng(seed))) {
    if (!topics.has(grade)) topics.set(grade, { grade, name: T(`${name.cs}, ${grade}. třída`, `${name.en}, grade ${grade}`), quizzes: [] });
    topics.get(grade)!.quizzes.push(quiz);
  }
  return [...topics.values()].sort((a, b) => a.grade - b.grade);
}
