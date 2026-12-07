import { LEVEL, Rng, T, take, type SeedQuiz, type SeedTopic, type TopicDef } from './kit.ts';
import { lowerTopics } from './lower.ts';
import { negativeTopics } from './negative.ts';
import { upperTopics } from './upper.ts';
import type { Difficulty } from '../../shared/types.ts';

const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];

/** Builds the whole starting library. Same result on every run. */
export function buildLibrary(): SeedTopic[] {
  const out: SeedTopic[] = [];
  let n = 0;
  for (const t of [...lowerTopics, ...negativeTopics, ...upperTopics] as TopicDef[]) {
    const r = new Rng(1000 + ++n * 97);
    const seen = new Set<string>();
    if (t.split) {
      out.push({
        grade: t.grade, name: t.name,
        quizzes: LEVELS.map((d): SeedQuiz => ({
          title: T(`${t.name.cs} (${LEVEL[d].cs})`, `${t.name.en} (${LEVEL[d].en})`), description: t.desc, difficulty: d, featured: d === 'easy',
          questions: take(r, t[d], 15, d, seen),
        })),
      });
    } else {
      const questions = [...take(r, t.easy, 4, 'easy', seen), ...take(r, t.medium, 5, 'medium', seen, 1), ...take(r, t.hard, 3, 'hard', seen, 2)];
      out.push({ grade: t.grade, name: t.name, quizzes: [{ title: t.name, description: t.desc, difficulty: 'mixed', questions }] });
    }
  }
  // combined quizzes across all negative-number topics
  const r = new Rng(77);
  const combined: SeedQuiz[] = LEVELS.map((d) => {
    const seen = new Set<string>();
    return {
      title: T(`Velký mix záporných čísel (${LEVEL[d].cs})`, `Big negative numbers mix (${LEVEL[d].en})`),
      description: T('Otázky ze všech devíti témat záporných čísel.', 'Questions from all nine negative-number topics.'), difficulty: d, featured: d === 'medium',
      questions: negativeTopics.flatMap((t) => take(r, t[d], 2, d, seen, r.int(0, 3))),
    };
  });
  const seen = new Set<string>();
  combined.push({
    title: T('Mistr záporných čísel', 'Negative numbers champion'), description: T('Od lehkých po těžké, ze všech témat.', 'From easy to hard, across all topics.'), difficulty: 'mixed', featured: true,
    questions: LEVELS.flatMap((d) => negativeTopics.flatMap((t) => take(r, t[d], 1, d, seen, r.int(0, 3)))),
  });
  const at = out.findLastIndex((t) => t.grade === 6) + 1;
  out.splice(at, 0, { grade: 6, name: T('Souhrnné opakování záporných čísel', 'Negative numbers: full revision'), quizzes: combined });
  return out;
}
