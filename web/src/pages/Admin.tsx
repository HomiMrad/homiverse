import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Difficulty, L, ModeId, QuestionType, Quiz, Topic } from '../../../shared/types.ts';
import { Confirm, ErrorNote, Field, LangSwitch, Load, Logo, MathText, Modal, Prefs, Select, Toggle } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { api, ApiError, useApi, type Library as Lib } from '../lib.ts';
import { Link } from 'react-router-dom';

interface Q { id?: number; key: number; type: QuestionType; text: L; data: any; explanation: L; difficulty: Difficulty; timeLimit: number; topicId: number | null }
interface Draft { id: number | null; title: L; description: L; topicId: number; published: boolean; featured: boolean; questions: Q[] }
const blank = (): L => ({ cs: '', en: '' });
let keys = 0;
const newQ = (topicId: number | null): Q => ({ key: ++keys, type: 'choice', text: blank(), data: { options: [blank(), blank(), blank(), blank()], correct: 0 }, explanation: blank(), difficulty: 'easy', timeLimit: 20, topicId });
const dataFor = (t: QuestionType) => (t === 'choice' ? { options: [blank(), blank(), blank(), blank()], correct: 0 } : t === 'truefalse' ? { truth: true } : { answer: null });

function useFail(onOut: () => void) {
  const { err, t } = useI18n(), [msg, set] = useState<string | null>(null);
  const fail = useCallback((e: unknown) => { const x = e instanceof ApiError ? e : new ApiError('server'); if (x.code === 'not_signed_in') return onOut(); const n = x.where.match(/^question:(\d+)$/)?.[1]; set(n ? t('err.inQuestion', { n, msg: err(x.code) }) : err(x.code)); }, [err, t, onOut]);
  return { msg, fail, clear: () => set(null) };
}
const Pair = ({ cs, en, v, set, area }: { cs: string; en: string; v: L; set(v: L): void; area?: boolean }) => <div className="pair">{(['cs', 'en'] as const).map((l) => <Field key={l} label={l === 'cs' ? cs : en}>{(id) => area ? <textarea id={id} lang={l} rows={2} maxLength={400} value={v[l]} onChange={(e) => set({ ...v, [l]: e.target.value })} /> : <input id={id} lang={l} maxLength={300} value={v[l]} onChange={(e) => set({ ...v, [l]: e.target.value })} />}</Field>)}</div>;

function NumberInput({ value, set, label }: { value: number | null; set(n: number | null): void; label: string }) {
  const { lang } = useI18n(), [raw, setRaw] = useState(value === null ? '' : String(value).replace('.', lang === 'cs' ? ',' : '.'));
  return <Field label={label}>{(id) => <input id={id} className="short" value={raw} onChange={(e) => { setRaw(e.target.value); const s = e.target.value.trim().replace('−', '-').replace(',', '.'), n = Number(s); set(s && Number.isFinite(n) ? n : null); }} />}</Field>;
}
function QuestionEditor({ q, i, n, topics, set, move, copy, remove }: { q: Q; i: number; n: number; topics: Topic[]; set(q: Q): void; move(d: number): void; copy(): void; remove(): void }) {
  const { t, l } = useI18n(), up = (p: Partial<Q>) => set({ ...q, ...p });
  return <li className="qe"><div className="qe-head"><b>{i + 1}</b><Select label={t('adm.type')} value={q.type} set={(type) => up({ type, data: dataFor(type) })} options={(['choice', 'truefalse', 'number'] as const).map((v) => ({ v, label: t(`adm.type.${v}`) }))} /><Select label={t('lib.difficulty')} value={q.difficulty} set={(difficulty) => up({ difficulty })} options={(['easy', 'medium', 'hard'] as const).map((v) => ({ v, label: t(`diff.${v}`) }))} /><Select label={t('lib.topic')} value={q.topicId ?? 0} set={(v) => up({ topicId: v })} options={topics.map((x) => ({ v: x.id, label: `${t('lib.gradeN', { n: x.grade })}: ${l(x.name)}` }))} /><Field label={t('adm.limit')}>{(id) => <input id={id} className="short" type="number" min={5} max={300} value={q.timeLimit || ''} onChange={(e) => up({ timeLimit: Math.round(Number(e.target.value)) })} />}</Field></div>
    <Pair area cs={t('adm.qCs')} en={t('adm.qEn')} v={q.text} set={(text) => up({ text })} />
    {q.type === 'choice' && <fieldset><legend>{t('adm.correct')}</legend>{q.data.options.map((o: L, k: number) => <div key={k} className="oe"><input type="radio" name={`c${q.key}`} aria-label={t('adm.isCorrect', { n: k + 1 })} checked={q.data.correct === k} onChange={() => up({ data: { ...q.data, correct: k } })} />{(['cs', 'en'] as const).map((g) => <input key={g} lang={g} maxLength={120} placeholder={g.toUpperCase()} aria-label={t(g === 'cs' ? 'adm.optCs' : 'adm.optEn', { n: k + 1 })} value={o[g]} onChange={(e) => up({ data: { ...q.data, options: q.data.options.map((x: L, j: number) => (j === k ? { ...x, [g]: e.target.value } : x)) } })} />)}</div>)}</fieldset>}
    {q.type === 'truefalse' && <Select label={t('adm.correct')} value={q.data.truth ? 1 : 0} set={(v) => up({ data: { truth: v === 1 } })} options={[{ v: 1, label: t('q.true') }, { v: 0, label: t('q.false') }]} />}{q.type === 'number' && <NumberInput label={t('adm.correct')} value={q.data.answer} set={(answer) => up({ data: { answer } })} />}
    <Pair area cs={t('adm.exCs')} en={t('adm.exEn')} v={q.explanation} set={(explanation) => up({ explanation })} />
    <div className="row"><button type="button" className="btn small ghost" disabled={!i} onClick={() => move(-1)}>{t('adm.up')}</button><button type="button" className="btn small ghost" disabled={i === n - 1} onClick={() => move(1)}>{t('adm.down')}</button><button type="button" className="btn small ghost" onClick={copy}>{t('adm.copy')}</button><button type="button" className="btn small danger" onClick={remove}>{t('adm.remove')}</button></div></li>;
}
function QuizPreview({ d, onClose }: { d: Draft; onClose(): void }) {
  const { t, l, num } = useI18n();
  return <Modal wide title={l(d.title) || t('adm.preview')} onClose={onClose}><ol className="preview">{d.questions.map((q) => <li key={q.key}><h3><MathText>{l(q.text)}</MathText></h3>{q.type === 'choice' ? <ul>{q.data.options.map((o: L, i: number) => <li key={i} className={i === q.data.correct ? 'yes' : ''}><MathText>{l(o)}</MathText></li>)}</ul> : <ul><li className="yes">{q.type === 'truefalse' ? t(q.data.truth ? 'q.true' : 'q.false') : q.data.answer === null ? '?' : num(q.data.answer)}</li></ul>}{l(q.explanation) && <p><MathText>{l(q.explanation)}</MathText></p>}<small>{t(`diff.${q.difficulty}`)}, {t('set.seconds', { n: q.timeLimit })}</small></li>)}</ol></Modal>;
}
function Editor({ id, topics, done, out }: { id: number | null; topics: Topic[]; done(): void; out(): void }) {
  const { t, l } = useI18n(), [d, setD] = useState<Draft | null>(id ? null : { id: null, title: blank(), description: blank(), topicId: topics[0]?.id ?? 0, published: false, featured: false, questions: [newQ(topics[0]?.id ?? null)] }), [dirty, setDirty] = useState(false), [saved, setSaved] = useState(false), [preview, setPreview] = useState(false), [leave, setLeave] = useState(false), [busy, setBusy] = useState(false), { msg, fail, clear } = useFail(out);
  const load = useCallback((x: number) => api<any>(`/admin/quizzes/${x}`).then((z) => setD({ ...z, questions: z.questions.map((q: any) => ({ ...q, key: ++keys })) }), fail), [fail]);
  useEffect(() => { if (id) void load(id); }, [id]);
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  if (!d) return msg ? <ErrorNote>{msg}</ErrorNote> : <p role="status">{t('ui.loading')}</p>;
  const up = (p: Partial<Draft>) => { setD({ ...d, ...p }); setDirty(true); setSaved(false); }, qs = (questions: Q[]) => up({ questions });
  const save = async () => { setBusy(true); clear(); try { const r = await api<{ id: number }>(d.id ? `/admin/quizzes/${d.id}` : '/admin/quizzes', d.id ? 'PUT' : 'POST', d); await load(r.id); setDirty(false); setSaved(true); } catch (e) { fail(e); } setBusy(false); };
  return <div className="editor"><button type="button" className="btn small ghost" onClick={() => (dirty ? setLeave(true) : done())}>{t('ui.back')}</button>
    <section className="panel"><Pair cs={t('adm.titleCs')} en={t('adm.titleEn')} v={d.title} set={(title) => up({ title })} /><Pair cs={t('adm.descCs')} en={t('adm.descEn')} v={d.description} set={(description) => up({ description })} />
      {/* questions that followed the old topic follow the new one */}
      <Select label={t('lib.topic')} value={d.topicId} set={(topicId) => up({ topicId, questions: d.questions.map((q) => (q.topicId === d.topicId ? { ...q, topicId } : q)) })} options={topics.map((x) => ({ v: x.id, label: `${t('lib.gradeN', { n: x.grade })}: ${l(x.name)}` }))} /><div className="toggles"><Toggle label={t('adm.published')} on={d.published} set={(published) => up({ published })} /><Toggle label={t('adm.featured')} on={d.featured} set={(featured) => up({ featured })} /></div></section>
    <h2>{t('adm.questions')} <span className="num-pill">{d.questions.length}</span></h2><p>{t('adm.fracHint')}</p>
    <ol className="qes">{d.questions.map((q, i) => <QuestionEditor key={q.key} q={q} i={i} n={d.questions.length} topics={topics} set={(x) => qs(d.questions.map((y) => (y.key === q.key ? x : y)))} move={(k) => { const a = [...d.questions]; [a[i], a[i + k]] = [a[i + k], a[i]]; qs(a); }} copy={() => { const a = [...d.questions]; a.splice(i + 1, 0, { ...structuredClone(q), id: undefined, key: ++keys }); qs(a); }} remove={() => qs(d.questions.filter((x) => x.key !== q.key))} />)}</ol>
    <button type="button" className="btn" onClick={() => qs([...d.questions, { ...newQ(d.topicId), difficulty: d.questions.at(-1)?.difficulty ?? 'easy', type: 'choice' }])}>{t('adm.addQ')}</button>
    <div className="sticky-go">{msg && <ErrorNote>{msg}</ErrorNote>}{saved && <p className="saved" role="status">{t('adm.saved')}</p>}<button type="button" className="btn ghost" onClick={() => setPreview(true)}>{t('adm.preview')}</button><button type="button" className="btn primary" disabled={busy || !dirty} onClick={save}>{t('ui.save')}</button></div>
    {preview && <QuizPreview d={d} onClose={() => setPreview(false)} />}{leave && <Confirm text={t('adm.unsaved')} yes={t('ui.yes')} onYes={done} onNo={() => setLeave(false)} />}</div>;
}
function Quizzes({ out }: { out(): void }) {
  const { t, l } = useI18n(), { data, error, reload } = useApi<Lib>('/admin/library'), [edit, setEdit] = useState<number | 'new' | null>(null), [del, setDel] = useState<Quiz | null>(null), [grade, setGrade] = useState(0), [st, setSt] = useState(''), { msg, fail, clear } = useFail(out);
  useEffect(() => { if (error === 'not_signed_in') out(); }, [error]);
  if (!data) return <Load error={error} retry={reload} />;
  if (edit !== null) return <Editor id={edit === 'new' ? null : edit} topics={data.topics} out={out} done={() => { setEdit(null); reload(); }} />;
  const list = data.quizzes.filter((z) => (!grade || z.grade === grade) && (!st || z.published === (st === 'p')));
  const run = async (f: () => Promise<unknown>) => { clear(); try { await f(); reload(); } catch (e) { fail(e); } };
  return <><div className="filters"><button type="button" className="btn primary" onClick={() => setEdit('new')}>{t('adm.newQuiz')}</button><Select label={t('lib.grade')} value={grade} set={(v) => setGrade(v)} options={[{ v: 0, label: t('lib.all') }, ...[...new Set(data.topics.map((x) => x.grade))].map((g) => ({ v: g, label: t('lib.gradeN', { n: g }) }))]} /><Select label={t('adm.status')} value={st} set={(v) => setSt(v)} options={[{ v: '', label: t('lib.all') }, { v: 'p', label: t('adm.published') }, { v: 'd', label: t('adm.draft') }]} /></div>{msg && <ErrorNote>{msg}</ErrorNote>}
    <ul className="adm-list">{list.map((z) => <li key={z.id}><b className={`quiz-grade g${z.grade}`}>{z.grade}</b><span className="grow"><b>{l(z.title)}</b><small>{t(`diff.${z.difficulty}`)}, {t('lib.questions', { n: z.questionCount })}</small></span><span className={`state ${z.published ? 'on' : ''}`}>{t(z.published ? 'adm.published' : 'adm.draft')}</span><button type="button" className="btn small" aria-label={`${t('ui.edit')}: ${l(z.title)}`} onClick={() => setEdit(z.id)}>{t('ui.edit')}</button><button type="button" className="btn small ghost" onClick={() => run(() => api(`/admin/quizzes/${z.id}`, 'PATCH', { published: !z.published }))}>{t(z.published ? 'adm.unpublish' : 'adm.publish')}</button><button type="button" className="btn small danger" aria-label={`${t('ui.delete')}: ${l(z.title)}`} onClick={() => setDel(z)}>{t('ui.delete')}</button></li>)}</ul>
    {del && <Confirm text={t('adm.deleteQuiz', { x: l(del.title) })} yes={t('ui.delete')} onNo={() => setDel(null)} onYes={() => { const id = del.id; setDel(null); void run(() => api(`/admin/quizzes/${id}`, 'DELETE')); }} />}</>;
}
function Topics({ out }: { out(): void }) {
  const { t, l } = useI18n(), { data, error, reload } = useApi<Lib>('/admin/library'), [e, setE] = useState<{ id: number | null; name: L; grade: number; subjectId: number } | null>(null), [del, setDel] = useState<Topic | null>(null), { msg, fail, clear } = useFail(out);
  if (!data) return <Load error={error} retry={reload} />;
  const run = async (f: () => Promise<unknown>) => { clear(); try { await f(); setE(null); reload(); } catch (x) { fail(x); } };
  return <><p><button type="button" className="btn primary" onClick={() => { clear(); setE({ id: null, name: blank(), grade: 6, subjectId: data.subjects[0].id }); }}>{t('adm.newTopic')}</button></p>{msg && !e && <ErrorNote>{msg}</ErrorNote>}
    <ul className="adm-list">{data.topics.map((x) => <li key={x.id}><b className={`quiz-grade g${x.grade}`}>{x.grade}</b><span className="grow"><b>{l(x.name)}</b><small>{t('adm.topicQuizzes', { n: x.quizCount ?? 0 })}</small></span><button type="button" className="btn small" aria-label={`${t('ui.edit')}: ${l(x.name)}`} onClick={() => { clear(); setE({ id: x.id, name: x.name, grade: x.grade, subjectId: x.subjectId }); }}>{t('ui.edit')}</button><button type="button" className="btn small danger" aria-label={`${t('ui.delete')}: ${l(x.name)}`} onClick={() => setDel(x)}>{t('ui.delete')}</button></li>)}</ul>
    {e && <Modal title={e.id ? t('ui.edit') : t('adm.newTopic')} onClose={() => setE(null)}><form onSubmit={(v) => { v.preventDefault(); void run(() => api(e.id ? `/admin/topics/${e.id}` : '/admin/topics', e.id ? 'PUT' : 'POST', e)); }}><Pair cs={t('adm.nameCs')} en={t('adm.nameEn')} v={e.name} set={(name) => setE({ ...e, name })} /><Select label={t('adm.grade')} value={e.grade} set={(grade) => setE({ ...e, grade })} options={Array.from({ length: 9 }, (_, i) => ({ v: i + 1, label: t('lib.gradeN', { n: i + 1 }) }))} />{msg && <ErrorNote>{msg}</ErrorNote>}<div className="row end"><button className="btn primary">{t('ui.save')}</button></div></form></Modal>}
    {del && <Confirm text={t('adm.deleteTopic', { x: l(del.name) })} yes={t('ui.delete')} onNo={() => setDel(null)} onYes={() => { const id = del.id; setDel(null); void run(() => api(`/admin/topics/${id}`, 'DELETE')); }} />}</>;
}
function Modes({ out }: { out(): void }) {
  const { t } = useI18n(), { data, error, reload } = useApi<{ id: ModeId; enabled: boolean; actionSeconds: number }[]>('/modes'), { msg, fail, clear } = useFail(out);
  if (!data) return <Load error={error} retry={reload} />;
  const save = async (m: (typeof data)[number]) => { clear(); try { await api(`/admin/modes/${m.id}`, 'PUT', m); reload(); } catch (e) { fail(e); } };
  return <>{msg && <ErrorNote>{msg}</ErrorNote>}<ul className="adm-modes">{[...data].sort((a, b) => a.id.localeCompare(b.id)).map((m) => <li key={m.id} className="panel"><h2>{t(`mode.${m.id}`)}</h2><p>{t(`modeText.${m.id}`)}</p><Toggle label={t('adm.enabled')} on={m.enabled} set={(enabled) => void save({ ...m, enabled })} /><Select label={t('adm.actionDefault')} value={m.actionSeconds} set={(actionSeconds) => void save({ ...m, actionSeconds })} options={[15, 20, 30, 45].map((n) => ({ v: n, label: t('set.seconds', { n }) }))} /></li>)}</ul></>;
}
function StatsTab() {
  const { t, l, num } = useI18n(), { data: d, error, reload } = useApi<any>('/admin/stats');
  if (!d) return <Load error={error} retry={reload} />;
  const pc = (r: number, w: number) => (r + w ? `${Math.round((100 * r) / (r + w))} %` : '–'), T = d.totals;
  return <><dl className="totals">{[['adm.sRooms', d.rooms], ['adm.sOnline', d.online], ['adm.sGames', T.games], ['adm.sPlayers', T.players], ['adm.sAcc', pc(T.right, T.wrong)], ['adm.sPublished', T.published], ['adm.sQuestions', T.questions]] .map(([k, v]) => <div key={k}><dt>{t(k as Key)}</dt><dd>{typeof v === 'number' ? num(v) : v}</dd></div>)}</dl>
    {!T.games ? <p className="empty">{t('adm.sEmpty')}</p> : <div className="two"><section className="panel"><h2>{t('adm.sTop')}</h2><ol>{d.quizzes.map((z: any) => <li key={z.id}>{l(z.title)} <small>{t('adm.sGamesN', { n: z.games })}, {pc(z.right, z.wrong)}</small></li>)}</ol><h2>{t('adm.sModes')}</h2><ol>{d.modes.map((m: any) => <li key={m.mode}>{t(`mode.${m.mode as ModeId}`)} <small>{t('adm.sGamesN', { n: m.games })}</small></li>)}</ol></section><section className="panel"><h2>{t('adm.sHard')}</h2><ol>{d.hardest.map((q: any) => <li key={q.id}><MathText>{l(q.text)}</MathText> <small>{pc(q.right, q.wrong)}</small></li>)}</ol></section></div>}<p><small>{t('adm.privacyNote')}</small></p></>;
}
export function Admin() {
  const { t } = useI18n(), [ok, setOk] = useState<boolean | null>(null), [code, setCode] = useState(''), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [tab, setTab] = useState<'quizzes' | 'topics' | 'modes' | 'stats'>('quizzes');
  useEffect(() => { api('/admin/me').then(() => setOk(true), () => setOk(false)); }, []);
  const out = useCallback(() => { setOk(false); setError('not_signed_in'); }, []);
  const login = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(null); try { await api('/admin/login', 'POST', { code }); setCode(''); setOk(true); } catch (x) { setError((x as ApiError).code); } setBusy(false); };
  return <div className="admin"><header className="top"><Link to="/" aria-label={t('nav.home')}><Logo size={22} /></Link><h1>{t('adm.title')}</h1><div className="top-tools"><LangSwitch /><Prefs />{ok && <button type="button" className="btn small ghost" onClick={async () => { await api('/admin/logout', 'POST', {}).catch(() => {}); setOk(false); }}>{t('adm.signOut')}</button>}</div></header><main id="main">
    {ok === null ? <p role="status">{t('ui.loading')}</p> : !ok ? <form className="panel login" onSubmit={login}><Field label={t('adm.code')}>{(id) => <input id={id} type="password" autoComplete="current-password" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />}</Field><ErrorNote code={error} /><button className="btn primary" disabled={busy || !code}>{t('adm.signIn')}</button></form>
      : <><div className="tabs" role="tablist">{(['quizzes', 'topics', 'modes', 'stats'] as const).map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => setTab(x)}>{t(`adm.${x}`)}</button>)}</div>{tab === 'quizzes' && <Quizzes out={out} />}{tab === 'topics' && <Topics out={out} />}{tab === 'modes' && <Modes out={out} />}{tab === 'stats' && <StatsTab />}</>}</main></div>;
}
