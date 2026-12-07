import type { Difficulty, L, Question, QuestionType, Quiz, Topic } from '../shared/types.ts';
import type { Db, Queryable } from './db.ts';

export class Invalid extends Error { constructor(public code: string, public where = '') { super(code); } }
const DIFF: Difficulty[] = ['easy', 'medium', 'hard'];

const text = (x: any, max: number, where: string, required = true): L => {
  const cs = typeof x?.cs === 'string' ? x.cs.trim() : '', en = typeof x?.en === 'string' ? x.en.trim() : '';
  if (required && (!cs || !en)) throw new Invalid('both_languages', where);
  if (cs.length > max || en.length > max) throw new Invalid('too_long', where);
  return { cs, en };
};
const int = (x: any, lo: number, hi: number, where: string): number => { if (!Number.isInteger(x) || x < lo || x > hi) throw new Invalid('bad_number', where); return x; };

export type QuestionInput = { id?: number; type: QuestionType; text: L; data: any; explanation: L; difficulty: Difficulty; timeLimit: number; topicId: number | null };
export function parseQuestion(q: any, i: number): QuestionInput {
  const w = `question:${i + 1}`;
  if (!DIFF.includes(q?.difficulty)) throw new Invalid('bad_request', w);
  let data: any;
  if (q.type === 'choice') {
    if (!Array.isArray(q.data?.options) || q.data.options.length !== 4) throw new Invalid('four_options', w);
    const options = q.data.options.map((o: any) => text(o, 120, w));
    for (const l of ['cs', 'en'] as const) if (new Set(options.map((o: L) => o[l].toLowerCase())).size !== 4) throw new Invalid('same_options', w);
    data = { options, correct: int(q.data.correct, 0, 3, w) };
  } else if (q.type === 'truefalse') {
    if (typeof q.data?.truth !== 'boolean') throw new Invalid('no_correct', w);
    data = { truth: q.data.truth };
  } else if (q.type === 'number') {
    if (typeof q.data?.answer !== 'number' || !Number.isFinite(q.data.answer) || Math.abs(q.data.answer) >= 1e9) throw new Invalid('no_correct', w);
    data = { answer: q.data.answer };
  } else throw new Invalid('bad_request', w);
  return { id: Number.isInteger(q.id) ? q.id : undefined, type: q.type, text: text(q.text, 400, w), data, explanation: text(q.explanation, 400, w, false), difficulty: q.difficulty, timeLimit: int(q.timeLimit, 5, 300, w), topicId: Number.isInteger(q.topicId) ? q.topicId : null };
}

const QUIZ_SQL = `SELECT z.id, t.subject_id AS "subjectId", z.topic_id AS "topicId", t.grade, z.title, z.description, z.difficulty, z.published, z.featured,
  COUNT(q.id)::int AS "questionCount", COALESCE(SUM(q.time_limit), 0)::int AS secs
  FROM quizzes z JOIN topics t ON t.id = z.topic_id LEFT JOIN questions q ON q.quiz_id = z.id`;
// a class answers in roughly 60 % of the limit; result and game phase add about 20 s
const shape = ({ secs, ...z }: any): Quiz => ({ ...z, estMinutes: Math.max(1, Math.round((secs * 0.6 + z.questionCount * 20) / 60)) });

export const listQuizzes = async (db: Db, all = false): Promise<Quiz[]> =>
  (await db.query(`${QUIZ_SQL} ${all ? '' : 'WHERE z.published'} GROUP BY z.id, t.id ORDER BY t.grade, t.sort, t.id, z.id`)).rows.map(shape);
export const getQuiz = async (db: Db, id: number): Promise<Quiz | null> => { const r = (await db.query(`${QUIZ_SQL} WHERE z.id = $1 GROUP BY z.id, t.id`, [id])).rows[0]; return r ? shape(r) : null; };
export const getQuestions = async (db: Db, quizId: number): Promise<Question[]> =>
  (await db.query(`SELECT q.id, q.quiz_id AS "quizId", q.position, q.type, q.text, q.data, q.explanation, q.difficulty, t.grade, q.topic_id AS "topicId", q.time_limit AS "timeLimit"
    FROM questions q JOIN topics t ON t.id = q.topic_id WHERE q.quiz_id = $1 ORDER BY q.position`, [quizId])).rows;
export const listTopics = async (db: Db): Promise<Topic[]> =>
  (await db.query(`SELECT t.id, t.subject_id AS "subjectId", t.grade, t.name, t.sort, COUNT(z.id)::int AS "quizCount" FROM topics t LEFT JOIN quizzes z ON z.topic_id = t.id GROUP BY t.id ORDER BY t.grade, t.sort, t.id`)).rows;

const topicExists = async (q: Queryable, id: number) => { if (!(await q.query(`SELECT 1 FROM topics WHERE id = $1`, [id])).rows.length) throw new Invalid('no_topic'); };

export async function saveQuiz(db: Db, id: number | null, b: any): Promise<number> {
  const title = text(b?.title, 120, 'title'), description = text(b?.description, 300, 'description', false);
  const topicId = int(b?.topicId, 1, 2 ** 31 - 1, 'topic'), published = b?.published === true, featured = b?.featured === true;
  if (!Array.isArray(b?.questions) || b.questions.length > 1000) throw new Invalid('bad_request');
  const qs: QuestionInput[] = b.questions.map(parseQuestion);
  if (published && !qs.length) throw new Invalid('publish_empty');
  // the label on the quiz always matches its questions
  const kinds = new Set(qs.map((q) => q.difficulty)), difficulty = kinds.size === 1 ? [...kinds][0] : 'mixed';
  return db.tx(async (q) => {
    await topicExists(q, topicId);
    const v = [topicId, JSON.stringify(title), JSON.stringify(description), difficulty, published, featured];
    if (id === null) id = (await q.query<{ id: number }>(`INSERT INTO quizzes (topic_id, title, description, difficulty, published, featured) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, v)).rows[0].id;
    else if (!(await q.query(`UPDATE quizzes SET topic_id=$1, title=$2, description=$3, difficulty=$4, published=$5, featured=$6, updated_at=now() WHERE id=$7 RETURNING id`, [...v, id])).rows.length) throw new Invalid('not_found');
    const keep = qs.map((x) => x.id).filter((x): x is number => !!x);
    await q.query(`DELETE FROM questions WHERE quiz_id = $1 AND NOT (id = ANY($2::int[]))`, [id, keep]);
    for (const [i, x] of qs.entries()) {
      if (x.topicId !== null && x.topicId !== topicId) await topicExists(q, x.topicId);
      const p = [i, x.type, JSON.stringify(x.text), JSON.stringify(x.data), JSON.stringify(x.explanation), x.difficulty, x.topicId ?? topicId, x.timeLimit, id];
      // an id from another quiz never matches here, so it simply becomes a new question
      const hit = x.id ? (await q.query(`UPDATE questions SET position=$1, type=$2, text=$3, data=$4, explanation=$5, difficulty=$6, topic_id=$7, time_limit=$8 WHERE quiz_id=$9 AND id=$10 RETURNING id`, [...p, x.id])).rows.length : 0;
      if (!hit) await q.query(`INSERT INTO questions (position, type, text, data, explanation, difficulty, topic_id, time_limit, quiz_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, p);
    }
    return id!;
  });
}
export async function saveTopic(db: Db, id: number | null, b: any): Promise<number> {
  const name = JSON.stringify(text(b?.name, 100, 'name')), grade = int(b?.grade, 1, 13, 'grade'), subject = int(b?.subjectId, 1, 2 ** 31 - 1, 'subject');
  if (!(await db.query(`SELECT 1 FROM subjects WHERE id=$1`, [subject])).rows.length) throw new Invalid('bad_request', 'subject');
  if (id === null) return (await db.query<{ id: number }>(`INSERT INTO topics (subject_id, grade, name, sort) VALUES ($1,$2,$3,1000) RETURNING id`, [subject, grade, name])).rows[0].id;
  if (!(await db.query(`UPDATE topics SET subject_id=$1, grade=$2, name=$3 WHERE id=$4 RETURNING id`, [subject, grade, name, id])).rows.length) throw new Invalid('not_found');
  return id;
}
export async function deleteTopic(db: Db, id: number) {
  const used = (await db.query(`SELECT 1 FROM quizzes WHERE topic_id=$1 UNION SELECT 1 FROM questions WHERE topic_id=$1 LIMIT 1`, [id])).rows.length;
  if (used) throw new Invalid('topic_used');
  if (!(await db.query(`DELETE FROM topics WHERE id=$1 RETURNING id`, [id])).rows.length) throw new Invalid('not_found');
}
export async function stats(db: Db) {
  const one = async (s: string) => (await db.query(s)).rows;
  return {
    totals: (await one(`SELECT (SELECT COUNT(*)::int FROM quizzes) AS quizzes, (SELECT COUNT(*)::int FROM quizzes WHERE published) AS published, (SELECT COUNT(*)::int FROM questions) AS questions,
      COUNT(*)::int AS games, COALESCE(SUM(players),0)::int AS players, COALESCE(SUM(right_count),0)::int AS "right", COALESCE(SUM(wrong_count),0)::int AS "wrong" FROM games`))[0],
    modes: await one(`SELECT mode, COUNT(*)::int AS games, SUM(players)::int AS players FROM games GROUP BY mode ORDER BY games DESC`),
    quizzes: await one(`SELECT z.id, z.title, COUNT(*)::int AS games, SUM(g.right_count)::int AS "right", SUM(g.wrong_count)::int AS "wrong" FROM games g JOIN quizzes z ON z.id = g.quiz_id GROUP BY z.id ORDER BY games DESC, z.id LIMIT 10`),
    hardest: await one(`SELECT id, text, right_count AS "right", wrong_count AS "wrong" FROM questions WHERE right_count + wrong_count >= 5 ORDER BY wrong_count::float / (right_count + wrong_count) DESC, id LIMIT 10`),
  };
}
