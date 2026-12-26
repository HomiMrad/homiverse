import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { buildEnglish } from '../server/seed/english.ts';
import { SUBJECTS } from '../shared/subjects.ts';
import { LANGS, LANG_IDS } from '../shared/langs.ts';
import type { Lang, L } from '../shared/types.ts';
import { cs } from '../web/src/i18n/cs.ts';
import { en } from '../web/src/i18n/en.ts';

const DIR = new URL('../web/src/i18n/dict/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.ts'));
const load = async (f: string) => (await import(new URL(f, DIR).href)).default as Record<string, string>;
const marks = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every language in the picker is a real language, listed once', () => {
  assert.equal(new Set(LANGS.map((l) => l.id)).size, LANGS.length);
  for (const l of LANGS) assert.ok(LANG_IDS.includes(l.id), l.id);
  assert.ok(LANGS.every((l) => l.name.trim().length > 0 && /^[a-z]{2}-[A-Z]{2}$/.test(l.locale)), 'name and locale');
});

test('a language marked as finished has a dictionary, and every dictionary is in the picker', async () => {
  const have = new Set(files.map((f) => f.replace('.ts', '')));
  for (const l of LANGS) {
    if (l.full && l.id !== 'cs' && l.id !== 'en') assert.ok(have.has(l.id), `${l.id} is marked finished but has no dictionary`);
    }
  for (const f of have) assert.ok(LANG_IDS.includes(f as Lang), `dict/${f}.ts is not a language in the picker`);
});

test('no dictionary invents a key, and all of them cover the same ones', async () => {
  let first: string[] | null = null;
  for (const f of files) {
    const d = await load(f), keys = Object.keys(d).sort();
    for (const k of keys) assert.ok(k in cs, `${f}: unknown key ${k}`);
    for (const [k, v] of Object.entries(d)) assert.ok(v.trim().length > 0, `${f}: ${k} is empty`);
    if (first === null) first = keys;
    else assert.deepEqual(keys, first, `${f} covers different keys from ${files[0]}`);
  }
  assert.ok((first?.length ?? 0) > 150, 'a dictionary should cover the whole phone');
});

test('a translated string keeps every {placeholder}, or a game would print {n} at a player', async () => {
  for (const f of files) {
    const d = await load(f);
    for (const [k, v] of Object.entries(d)) {
      assert.deepEqual(marks(v), marks(en[k as keyof typeof en]), `${f}: ${k} does not carry the same placeholders as English`);
    }
  }
});

test('a player never sees a blank: every key falls back through English to Czech', async () => {
  const pick = (d: Record<string, string>, k: string) => d[k] ?? en[k as keyof typeof en] ?? cs[k as keyof typeof cs];
  for (const f of files) {
    const d = await load(f);
    // a handful of keys are deliberately empty: modes with no special question and no team rule
    for (const k of Object.keys(cs)) assert.equal(typeof pick(d, k), 'string', `${f}: ${k} resolves to nothing`);
  }
});

test('a translation question can only be answered in a language all of its options carry', () => {
  const quiz = buildEnglish()[0].quizzes.find((z) => z.questions.some((q) => q.data.translate));
  assert.ok(quiz, 'grade 6 should have a translation quiz');
  const qs = quiz.questions.filter((q) => q.data.translate);
  assert.ok(qs.length >= 10, 'enough words to play');
  const sets = qs.flatMap((q) => (q.data.options ?? []).map((o) => Object.keys(o)));
  const answerable = LANG_IDS.filter((id) => id !== 'en' && sets.every((keys) => keys.includes(id)));
  assert.ok(answerable.length >= 12, `expected at least 12 answerable languages, got ${answerable.length}`);
  assert.ok(!answerable.includes('en'), 'English is the language being translated from');
  for (const id of ['cs', 'sk', 'pl', 'uk', 'ru', 'vi', 'de'] as Lang[]) assert.ok(answerable.includes(id), `${id} should be answerable`);
});

test('every translation question has one right answer and four different words', () => {
  for (const topic of buildEnglish()) {
    for (const quiz of topic.quizzes) {
      for (const q of quiz.questions) {
        const o = q.data.options as L[];
        assert.equal(o.length, 4, `${quiz.title.en}: four options`);
        assert.ok(q.data.correct! >= 0 && q.data.correct! < 4, `${quiz.title.en}: a correct answer`);
        assert.equal(new Set(o.map((x) => x.en)).size, 4, `${quiz.title.en}: "${q.text.en}" repeats an option`);
        for (const lang of LANG_IDS) {
          const words = o.map((x) => x[lang]).filter(Boolean);
          if (words.length === 4) assert.equal(new Set(words).size, 4, `${quiz.title.en}: "${q.text.en}" repeats an option in ${lang}`);
        }
        assert.ok(q.explanation.cs.length > 0 && q.explanation.en.length > 0, `${quiz.title.en}: an explanation`);
      }
    }
  }
});

test('a new subject reaches a server that has been running for weeks, and seeding twice changes nothing', async () => {
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { openDb, migrate, seed } = await import('../server/db.ts');
  const dir = await mkdtemp(join(tmpdir(), 'homi-seed-'));
  const db = await openDb('', dir);
  try {
    await migrate(db);
    // a database as it stood before English existed: maths only
    await db.query(`INSERT INTO subjects (slug, name) VALUES ('math', $1)`, [JSON.stringify({ cs: 'Matematika', en: 'Mathematics' })]);
    const before = (await db.query<{ n: string }>(`SELECT count(*) n FROM subjects`)).rows[0].n;
    assert.equal(Number(before), 1);

    await seed(db);
    const slugs = (await db.query<{ slug: string }>(`SELECT slug FROM subjects ORDER BY id`)).rows.map((r) => r.slug);
    assert.deepEqual(slugs.slice(0, 4), ['math', 'english', 'physics', 'german'], 'new subjects are added without re-adding maths');
    assert.deepEqual([...slugs].sort(), SUBJECTS.map((x) => x.slug).sort(), 'every subject on the website is in the database');
    const english = (await db.query<{ grade: number }>(`SELECT DISTINCT t.grade FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE s.slug = 'english' ORDER BY t.grade`)).rows.map((r) => r.grade);
    assert.deepEqual(english, [1, 2, 3, 4, 5, 6, 7, 8, 9], 'a pack adds grades to a subject that was already there');
    const quizzes = Number((await db.query<{ n: string }>(`SELECT count(*) n FROM quizzes`)).rows[0].n);
    assert.ok(quizzes > 0, 'the English quizzes landed');

    await seed(db);
    const again = (await db.query<{ slug: string }>(`SELECT slug FROM subjects`)).rows.map((r) => r.slug);
    assert.deepEqual(again.sort(), [...slugs].sort(), 'seeding twice adds nothing');
    assert.equal(Number((await db.query<{ n: string }>(`SELECT count(*) n FROM quizzes`)).rows[0].n), quizzes, 'no duplicated quizzes');
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
