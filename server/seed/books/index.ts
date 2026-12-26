import { subjectInfo } from '../../../shared/subjects.ts';
import { buildBook } from '../book.ts';
import type { SeedTopic } from '../kit.ts';
import { art, music } from './arts.ts';
import { czech } from './czech.ts';
import { englishMore } from './english.ts';
import { french, germanMore, russian, spanish } from './languages.ts';
import { exams, general, health, traffic } from './life.ts';
import { biology, firstScience, homeland, science } from './nature.ts';
import { civics, computing, money } from './society.ts';
import { chemistry, geography, history } from './world.ts';

/**
 * Packs of quizzes added in 2.9. A pack is written to the database once, under its own id, so one can also
 * bring new grades to a subject that already exists. To add more later, make a new pack with a new id:
 * changing a pack that has already reached the server has no effect there.
 */
const PACKS: [id: string, slug: string, book: string][] = [
  ['czech-1', 'czech', czech], ['english-2', 'english', englishMore], ['german-2', 'german', germanMore],
  ['first-science-1', 'first-science', firstScience], ['science-1', 'science', science], ['homeland-1', 'homeland', homeland],
  ['biology-1', 'biology', biology], ['geography-1', 'geography', geography], ['history-1', 'history', history],
  ['chemistry-1', 'chemistry', chemistry], ['computing-1', 'computing', computing], ['civics-1', 'civics', civics],
  ['money-1', 'money', money], ['music-1', 'music', music], ['art-1', 'art', art], ['health-1', 'health', health],
  ['traffic-1', 'traffic', traffic], ['spanish-1', 'spanish', spanish], ['french-1', 'french', french],
  ['russian-1', 'russian', russian], ['exams-1', 'exams', exams], ['general-1', 'general', general],
];

export interface Pack { id: string; slug: string; name: { cs: string; en: string }; topics: SeedTopic[] }
/** Packs are built only when asked for: a running server already has them all in its database. */
export const packs = (): { id: string; build(): Pack }[] => PACKS.map(([id, slug, book], i) => ({
  id, build: () => { const name = subjectInfo(slug)!.name; return { id, slug, name, topics: buildBook(book, slug, name, 11000 + i) }; },
}));
