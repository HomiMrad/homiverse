import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SUBJECTS, subjectInfo } from '../../../shared/subjects.ts';
import type { Quiz } from '../../../shared/types.ts';
import { Load, Page, Select } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { useApi, type Library as Lib } from '../lib.ts';

/** The order of the website; subjects a teacher added come last. */
const sortSubjects = <T extends { slug: string }>(list: T[]) => { const at = (s: string) => { const i = SUBJECTS.findIndex((x) => x.slug === s); return i < 0 ? 999 : i; }; return [...list].sort((a, b) => at(a.slug) - at(b.slug)); };
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export interface Filter { subject: number; grade: number; topic: number; diff: string; q: string }
export function QuizList({ lib, f, set, onPick }: { lib: Lib; f: Filter; set(f: Filter): void; onPick?: (z: Quiz) => void }) {
  const { t, l } = useI18n(), grades = [...new Set(lib.topics.filter((x) => !f.subject || x.subjectId === f.subject).map((x) => x.grade))].sort((a, b) => a - b), [more, setMore] = useState(24);
  const topics = lib.topics.filter((x) => (!f.grade || x.grade === f.grade) && (!f.subject || x.subjectId === f.subject) && lib.quizzes.some((z) => z.topicId === x.id));
  const name = useMemo(() => new Map(lib.topics.map((x) => [x.id, x.name])), [lib]);
  const list = lib.quizzes.filter((z) => (!f.subject || z.subjectId === f.subject) && (!f.grade || z.grade === f.grade) && (!f.topic || z.topicId === f.topic) && (!f.diff || z.difficulty === f.diff) && (!f.q || fold(`${l(z.title)} ${l(z.description)} ${l(name.get(z.topicId)!)}`).includes(fold(f.q))));
  const any = f.subject || f.grade || f.topic || f.diff || f.q, shown = any ? list : [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
  // two quick changes in a row: the second one must not forget the first
  const now = useRef(f), key = JSON.stringify(f), seen = useRef(key); if (seen.current !== key) { seen.current = key; now.current = f; }
  const upd = (p: Partial<Filter>) => { setMore(24); now.current = { ...now.current, ...p }; set(now.current); };
  return <>
    <div className="grades" role="group" aria-label={t('lib.grade')}><button type="button" aria-pressed={!f.grade} onClick={() => upd({ grade: 0, topic: 0 })}>{t('lib.all')}</button>{grades.map((g) => <button key={g} type="button" aria-pressed={f.grade === g} onClick={() => upd({ grade: g, topic: 0 })}>{t('lib.gradeN', { n: g })}</button>)}</div>
    <div className="filters"><Select label={t('lib.subject')} value={f.subject} set={(subject) => upd({ subject, topic: 0, grade: lib.topics.some((x) => x.subjectId === subject && x.grade === now.current.grade) ? now.current.grade : 0 })} options={[{ v: 0, label: t('lib.all') }, ...sortSubjects(lib.subjects).map((s) => ({ v: s.id, label: l(subjectInfo(s.slug)?.name ?? s.name) }))]} /><Select label={t('lib.topic')} value={f.topic} set={(topic) => upd({ topic })} options={[{ v: 0, label: t('lib.all') }, ...topics.map((x) => ({ v: x.id, label: f.grade ? l(x.name) : `${t('lib.gradeN', { n: x.grade })}: ${l(x.name)}` }))]} /><Select label={t('lib.difficulty')} value={f.diff} set={(diff) => upd({ diff })} options={[{ v: '', label: t('lib.all') }, ...(['easy', 'medium', 'hard', 'mixed'] as const).map((d) => ({ v: d, label: t(`diff.${d}`) }))]} /><div className="field"><label htmlFor="q">{t('lib.search')}</label><input id="q" type="search" value={f.q} onChange={(e) => upd({ q: e.target.value })} /></div></div>
    <p className="count" role="status">{t('lib.count', { n: list.length })}</p>
    {!list.length && <div className="center-box"><p>{t('lib.empty')}</p><button type="button" className="btn" onClick={() => upd({ subject: 0, grade: 0, topic: 0, diff: '', q: '' })}>{t('lib.reset')}</button></div>}
    <ul className="quizzes">{shown.slice(0, more).map((z) => <li key={z.id} className={`quiz g${z.grade}`}><b className="quiz-grade" aria-label={t('lib.gradeN', { n: z.grade })}>{z.grade}</b><div className="quiz-text"><h3>{l(z.title)}</h3><p>{l(z.description)}</p><ul className="facts"><li className={`diff ${z.difficulty}`}>{t(`diff.${z.difficulty}`)}</li><li>{t('lib.questions', { n: z.questionCount })}</li><li>{t('lib.minutes', { n: z.estMinutes })}</li>{z.featured && <li className="star">{t('lib.featured')}</li>}</ul></div>{onPick ? <button type="button" className="btn small" aria-label={`${t('lib.choose')}: ${l(z.title)}`} onClick={() => onPick(z)}>{t('lib.choose')}</button> : <Link className="btn small" aria-label={`${t('lib.host')}: ${l(z.title)}`} to={`/host?quiz=${z.id}`}>{t('lib.host')}</Link>}</li>)}</ul>
    {shown.length > more && <p className="center-box"><button type="button" className="btn ghost" onClick={() => setMore(more + 40)}>+ {shown.length - more}</button></p>}
  </>;
}
export function LibraryPage() {
  const { t } = useI18n(), { data, error, reload } = useApi<Lib>('/library'), [sp, setSp] = useSearchParams();
  const n = (k: string) => Number(sp.get(k)) || 0;
  // ?subject= takes an id or a slug, so a link can say subject=english without knowing its number
  const sub = sp.get('subject') ?? '';
  const f: Filter = { subject: Number(sub) || data?.subjects.find((x) => x.slug === sub)?.id || 0, grade: n('grade'), topic: n('topic'), diff: sp.get('diff') ?? '', q: sp.get('q') ?? '' };
  return <Page><h1>{t('lib.title')}</h1>{data ? <QuizList lib={data} f={f} set={(x) => setSp(Object.fromEntries(Object.entries(x).filter(([, v]) => v).map(([k, v]) => [k, String(v)])), { replace: true })} /> : <Load error={error} retry={reload} />}</Page>;
}
