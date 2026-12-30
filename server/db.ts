import { mkdirSync } from 'node:fs';
import { buildEnglish } from './seed/english.ts';
import { buildPhysics } from './seed/physics.ts';
import { packs } from './seed/books/index.ts';
import { buildGerman } from './seed/german.ts';
import { buildLibrary } from './seed/library.ts';
import type { SeedTopic } from './seed/kit.ts';

export interface Queryable { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> }
export interface Db extends Queryable { tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>; close(): Promise<void>; kind: string }

/**
 * DATABASE_URL set   → a normal PostgreSQL server (recommended for a public website).
 * DATABASE_URL empty → the built-in PostgreSQL (PGlite) saving to ./data, nothing to install.
 */
export async function openDb(url = process.env.DATABASE_URL, dir = process.env.DATA_DIR ?? './data'): Promise<Db> {
  if (url) {
    const pg = (await import('pg')).default;
    const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined;
    const pool = new pg.Pool({ connectionString: url, max: 10, ssl });
    pool.on('error', (e) => console.error(JSON.stringify({ level: 'error', msg: 'database', error: e.message })));
    return {
      kind: 'postgres', query: (s, p) => pool.query(s, p as any[]) as any, close: () => pool.end(),
      async tx(fn) {
        const c = await pool.connect();
        try { await c.query('BEGIN'); const r = await fn(c as any); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir !== 'memory://') mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir === 'memory://' ? dir : `${dir}/db`);
  return { kind: 'built-in', query: (s, p) => lite.query(s, p as any[]) as any, tx: (fn) => lite.transaction((t) => fn(t as any)) as any, close: () => lite.close() };
}

/** Append only. Never edit a migration that has been released. */
const MIGRATIONS: string[][] = [[
  `CREATE TABLE subjects (id SERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name JSONB NOT NULL)`,
  `CREATE TABLE topics (id SERIAL PRIMARY KEY, subject_id INT NOT NULL REFERENCES subjects(id), grade INT NOT NULL CHECK (grade BETWEEN 1 AND 13), name JSONB NOT NULL, sort INT NOT NULL DEFAULT 0)`,
  `CREATE TABLE quizzes (id SERIAL PRIMARY KEY, topic_id INT NOT NULL REFERENCES topics(id), title JSONB NOT NULL, description JSONB NOT NULL,
     difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard','mixed')), published BOOLEAN NOT NULL DEFAULT FALSE, featured BOOLEAN NOT NULL DEFAULT FALSE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
  `CREATE TABLE questions (id SERIAL PRIMARY KEY, quiz_id INT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE, position INT NOT NULL,
     type TEXT NOT NULL CHECK (type IN ('choice','truefalse','number','matching','ordering')), text JSONB NOT NULL, data JSONB NOT NULL, explanation JSONB NOT NULL,
     difficulty TEXT NOT NULL CHECK (difficulty IN ('easy','medium','hard')), topic_id INT NOT NULL REFERENCES topics(id), time_limit INT NOT NULL CHECK (time_limit BETWEEN 5 AND 300),
     right_count INT NOT NULL DEFAULT 0, wrong_count INT NOT NULL DEFAULT 0)`,
  `CREATE INDEX questions_quiz ON questions(quiz_id, position)`,
  `CREATE INDEX quizzes_topic ON quizzes(topic_id)`,
  `CREATE TABLE modes (id TEXT PRIMARY KEY, enabled BOOLEAN NOT NULL DEFAULT TRUE, action_seconds INT NOT NULL DEFAULT 20)`,
  `INSERT INTO modes (id) VALUES ('starforge'),('dino'),('cyber'),('treasure'),('wild')`,
  `CREATE TABLE admin_sessions (token_hash TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  // anonymous totals only: no nicknames, no addresses, no individual answers
  `CREATE TABLE games (id SERIAL PRIMARY KEY, quiz_id INT REFERENCES quizzes(id) ON DELETE SET NULL, mode TEXT NOT NULL, players INT NOT NULL, rounds INT NOT NULL,
     right_count INT NOT NULL, wrong_count INT NOT NULL, seconds INT NOT NULL, played_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
], [
  // 1.1: HomiQuiz joins the five worlds. Game moves are gone, so action_seconds is no longer read.
  `INSERT INTO modes (id) VALUES ('homiquiz') ON CONFLICT (id) DO NOTHING`,
], [
  // 1.2: Secret Physicist, the free-roaming mission
  `INSERT INTO modes (id) VALUES ('sums') ON CONFLICT (id) DO NOTHING`,
], [
  // 2.0: Homi Fight, the boss fight of the whole class
  `INSERT INTO modes (id) VALUES ('fight') ON CONFLICT (id) DO NOTHING`,
], [
  // 2.4: Floor is Lava
  `INSERT INTO modes (id) VALUES ('lava') ON CONFLICT (id) DO NOTHING`,
], [
  // 2.6: Zombie Outbreak (removed in 2.8; the row stays, server/app.ts hides it)
  `INSERT INTO modes (id) VALUES ('zombie') ON CONFLICT (id) DO NOTHING`,
], [
  // 3.0: the whole class is one crew, and the teacher plays the Admin
  `INSERT INTO modes (id) VALUES ('robot'),('loop'),('blackout'),('teacher') ON CONFLICT (id) DO NOTHING`,
]];

export async function migrate(db: Db) {
  await db.query(`CREATE TABLE IF NOT EXISTS migrations (version INT PRIMARY KEY)`);
  const { rows } = await db.query<{ v: number }>(`SELECT COALESCE(MAX(version), 0)::int AS v FROM migrations`);
  for (let v = rows[0].v; v < MIGRATIONS.length; v++) {
    await db.tx(async (q) => { for (const s of MIGRATIONS[v]) await q.query(s); await q.query(`INSERT INTO migrations VALUES ($1)`, [v + 1]); });
  }
}

/** Fills the database with the libraries. Existing content is never touched. */
export async function seed(db: Db) {
  await db.tx(async (q) => {
    await subject(q, 'math', { cs: 'Matematika', en: 'Mathematics' }, buildLibrary);
    await subject(q, 'english', { cs: 'Angličtina', en: 'English' }, buildEnglish);
    await subject(q, 'physics', { cs: 'Fyzika', en: 'Physics' }, buildPhysics);
    await subject(q, 'german', { cs: 'Němčina', en: 'German' }, buildGerman);
  });
  for (const p of packs()) await db.tx(async (q) => {
    // the key is taken first, so a pack can never be written twice
    if (!(await q.query(`INSERT INTO settings (key, value) VALUES ($1, 'done') ON CONFLICT (key) DO NOTHING RETURNING key`, [`pack:${p.id}`])).rows.length) return;
    const { slug, name, topics } = p.build();
    await q.query(`INSERT INTO subjects (slug, name) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING`, [slug, JSON.stringify(name)]);
    await write(q, (await q.query<{ id: number }>(`SELECT id FROM subjects WHERE slug = $1`, [slug])).rows[0].id, topics);
  });
}

/**
 * Writes one subject with its topics, quizzes and questions, and does nothing if that subject is
 * already there. Checking per subject rather than per database is what lets a new subject reach a
 * server that has been running for weeks: the database is not empty, but it has no English in it.
 * Anything a teacher wrote through the admin panel is left alone.
 */
async function subject(q: Queryable, slug: string, name: { cs: string; en: string }, build: () => SeedTopic[]) {
  if ((await q.query(`SELECT 1 FROM subjects WHERE slug = $1`, [slug])).rows.length) return;
  const s = await q.query<{ id: number }>(`INSERT INTO subjects (slug, name) VALUES ($1, $2) RETURNING id`, [slug, JSON.stringify(name)]);
  await write(q, s.rows[0].id, build());
}
async function write(q: Queryable, subjectId: number, lib: SeedTopic[]) {
  for (const [i, t] of lib.entries()) {
    const topic = (await q.query<{ id: number }>(`INSERT INTO topics (subject_id, grade, name, sort) VALUES ($1,$2,$3,$4) RETURNING id`, [subjectId, t.grade, JSON.stringify(t.name), i])).rows[0].id;
    for (const z of t.quizzes) {
      const quiz = (await q.query<{ id: number }>(`INSERT INTO quizzes (topic_id, title, description, difficulty, published, featured) VALUES ($1,$2,$3,$4,TRUE,$5) RETURNING id`,
        [topic, JSON.stringify(z.title), JSON.stringify(z.description), z.difficulty, !!z.featured])).rows[0].id;
      await q.query(
        `INSERT INTO questions (quiz_id, position, type, text, data, explanation, difficulty, topic_id, time_limit)
         SELECT $1, (x->>'p')::int, x->>'type', x->'text', x->'data', x->'explanation', x->>'difficulty', $2, (x->>'timeLimit')::int FROM jsonb_array_elements($3::jsonb) x`,
        [quiz, topic, JSON.stringify(z.questions.map((x, p) => ({ ...x, p })))]);
    }
  }
}
