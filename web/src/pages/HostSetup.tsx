import { useState, type CSSProperties } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_SETTINGS, defaultTeams, MODES } from '../../../shared/modes.ts';
import { MIN_PLAYERS, SUMS_CHOICES, SUMS_DEFAULTS } from '../../../shared/sums.ts';
import { FIGHT_CHOICES, FIGHT_DEFAULTS, type FightSettings } from '../../../shared/fight.ts';
import { ENGINE_MODES, isCrew, isFight } from '../../../shared/modes.ts';
import { SUBJECTS } from '../../../shared/subjects.ts';
import type { ModeId, PracticeDifficulty, PracticeTopic, RoomSettings, SumsSettings } from '../../../shared/types.ts';
import { ErrorNote, Load, Page, Select, Toggle } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { seat, send, useApi, type Library as Lib } from '../lib.ts';
import { ModeArt } from '../scenes/Scenes.tsx';
import { QuizList, type Filter } from './Library.tsx';

const LEVELS: PracticeDifficulty[] = ['easy', 'medium', 'hard', 'rising'];
const ROUNDS = [5, 8, 10, 12, 15, 20, 25, 30];

/** Three steps: what to practise, which game, how hard. Problems are generated fresh for every game. */
export function HostSetup() {
  const { t, l } = useI18n(), go = useNavigate(), [sp, setSp] = useSearchParams();
  const topics = useApi<PracticeTopic[]>('/practice'), modes = useApi<{ id: ModeId; enabled: boolean }[]>('/modes'), lib = useApi<Lib>('/library');
  const [f, setF] = useState<Filter>({ subject: 0, grade: 0, topic: 0, diff: '', q: '' }), [s, setS] = useState<Partial<RoomSettings>>({}), [sums, setSums] = useState<Partial<SumsSettings>>({}), [fight, setFight] = useState<FightSettings>(FIGHT_DEFAULTS);
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), old = seat.last('host');
  if (!topics.data || !modes.data) return <Page><h1>{t('host.title')}</h1><Load error={topics.error ?? modes.error} retry={() => { topics.reload(); modes.reload(); }} /></Page>;
  const param = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) v === null ? n.delete(k) : n.set(k, v); setSp(n, { replace: true }); };
  const grade = Number(sp.get('grade')) || 6, slug = sp.get('subject') ?? (sp.get('own') === '1' ? '' : 'math'), own = slug !== 'math' || sp.get('own') === '1' || sp.has('quiz');
  const subjectId = lib.data?.subjects.find((x) => x.slug === slug)?.id ?? 0;
  const topic = topics.data.find((x) => x.id === sp.get('topic')) ?? null, focus = sp.get('focus') === null ? null : Number(sp.get('focus'));
  const quiz = own ? lib.data?.quizzes.find((z) => z.id === Number(sp.get('quiz'))) ?? null : null;
  const picked = own ? !!quiz : !!topic;
  const open = MODES.filter((m) => modes.data!.find((x) => x.id === m.id)?.enabled), mode = (open.find((m) => m.id === sp.get('mode')) ?? open[0]).id;
  const level = (LEVELS.includes(sp.get('level') as PracticeDifficulty) ? sp.get('level') : 'rising') as PracticeDifficulty;
  const max = quiz ? quiz.questionCount : 30, rounds = [...new Set(ROUNDS.filter((n) => n <= max).concat(quiz ? [quiz.questionCount] : []))].sort((a, b) => a - b);
  const cfg: RoomSettings = { ...DEFAULT_SETTINGS, rounds: Math.min(DEFAULT_SETTINGS.rounds, max), teams: defaultTeams(mode), ...s };
  const sc: SumsSettings = { ...SUMS_DEFAULTS, ...sums };
  const set = (p: Partial<RoomSettings>) => setS({ ...s, ...p }), setSum = (p: Partial<SumsSettings>) => setSums({ ...sums, ...p });
  const grades = [...new Set(topics.data.map((x) => x.grade))].sort((a, b) => a - b);
  const create = async () => {
    setBusy(true); setError(null);
    const body = { mode, settings: { ...cfg, sums: sc, fight }, ...(own ? { quizId: quiz!.id } : { practice: { topic: topic!.id, focus, difficulty: level } }) };
    const r = await send<{ pin: string; hostToken: string }>('host:create', body);
    setBusy(false); if (!r.ok) return setError(r.error);
    seat.set('host', { pin: r.pin, token: r.hostToken }); go('/host/room');
  };
  const minutes = (n: number) => t('set.minutes', { n });
  return <Page><h1>{t('host.title')}</h1>
    {old && <p className="notice">{t('host.resume')} ({old.pin}) <Link className="btn small" to="/host/room">{t('host.resumeBtn')}</Link></p>}
    <section className="step"><h2>{t('host.step1')}</h2>
      {picked ? <div className={`picked g${quiz?.grade ?? topic!.grade}`}><b className="quiz-grade">{quiz?.grade ?? topic!.grade}</b><div><h3>{quiz ? l(quiz.title) : l(topic!.name)}</h3><p>{quiz ? l(quiz.description) : focus !== null && topic!.parts[focus] ? l(topic!.parts[focus].name) : l(topic!.desc)}</p>
        {!own && topic!.parts.length > 0 && <div className="chips" role="group" aria-label={t('host.focus')}><button type="button" aria-pressed={focus === null} onClick={() => param({ focus: null })}>{t('host.focusAll')}</button>{topic!.parts.map((p) => <button key={p.id} type="button" aria-pressed={focus === p.id} onClick={() => param({ focus: String(p.id) })}>{l(p.name)}</button>)}</div>}</div>
        <button type="button" className="btn small ghost" onClick={() => param({ topic: null, quiz: null, focus: null })}>{t('host.changeQuiz')}</button></div>
        : <><div className="subject-chips" role="group" aria-label={t('lib.subject')}>{SUBJECTS.map((x) => <button key={x.slug} type="button" aria-pressed={slug === x.slug} style={{ '--s': x.colour } as CSSProperties} onClick={() => { setF({ subject: 0, grade: 0, topic: 0, diff: '', q: '' }); param({ subject: x.slug === 'math' ? null : x.slug, own: null }); }}>{l(x.name)}</button>)}<button type="button" aria-pressed={!slug} onClick={() => { setF({ subject: 0, grade: 0, topic: 0, diff: '', q: '' }); param({ subject: null, own: '1' }); }}>{t('host.ownQuizzes')}</button></div>
          {!own && <div className="grades" role="group" aria-label={t('lib.grade')}>{grades.map((g) => <button key={g} type="button" aria-pressed={grade === g} onClick={() => param({ grade: String(g) })}>{t('lib.gradeN', { n: g })}</button>)}</div>}
          {own ? (lib.data ? <QuizList lib={lib.data} f={{ ...f, subject: subjectId }} set={(x) => { setF(x); if (x.subject !== subjectId) { const to = lib.data!.subjects.find((y) => y.id === x.subject)?.slug ?? null; param({ subject: to, own: '1' }); } }} onPick={(z) => { param({ quiz: String(z.id) }); scrollTo({ top: 0 }); }} /> : <Load error={lib.error} retry={lib.reload} />)
            : <ul className="topics">{topics.data.filter((x) => x.grade === grade).map((x) => <li key={x.id}><button type="button" className={`topic g${x.grade}`} onClick={() => { param({ topic: x.id, focus: null }); scrollTo({ top: 0 }); }}><b>{l(x.name)}</b><span>{l(x.desc)}</span><i>{t('host.endless')}</i></button></li>)}</ul>}</>}
    </section>
    {picked && <><section className="step"><h2>{t('host.step2')}</h2><div className="modes" role="radiogroup" aria-label={t('host.step2')}>{open.map((m) => <label key={m.id} className={`mode-card w-${m.id} ${ENGINE_MODES.includes(m.id) ? 'flagship' : ''}`}><input type="radio" name="mode" checked={mode === m.id} onChange={() => { param({ mode: m.id }); setS(({ teams: _, ...x }) => x); }} /><ModeArt mode={m.id} /><span className="mode-info"><b>{t(`mode.${m.id}`)}</b><span className="sub">{t(`modeSub.${m.id}`)}</span><span>{t(`modeText.${m.id}`)}</span><span className="pill">{ENGINE_MODES.includes(m.id) ? t('host.minPlayers', { n: MIN_PLAYERS }) : t(m.team ? 'host.team' : 'host.solo')}</span></span></label>)}</div></section>
      <section className="step"><h2>{t('host.step3')}</h2>
        {!own && <div className="chips big" role="radiogroup" aria-label={t('host.difficulty')}>{LEVELS.map((x) => <button key={x} type="button" role="radio" aria-checked={level === x} className={`lvl ${x}`} onClick={() => param({ level: x })}>{t(`level.${x}`)}</button>)}</div>}
        {isFight(mode) || isCrew(mode) ? <div className="settings"><Select label={t(isCrew(mode) ? 'set.power' : 'set.boss')} value={fight.boss} set={(boss) => setFight({ boss })} options={FIGHT_CHOICES.boss.map((x) => ({ v: x, label: t(isCrew(mode) ? `set.power.${x}` : `set.boss.${x}`) }))} />
          <div className="toggles"><Toggle label={t('set.late')} on={cfg.lateJoin} set={(lateJoin) => set({ lateJoin })} /></div></div>
          : mode === 'sums' ? <div className="settings"><Select label={t('set.length')} value={sc.minutes} set={(minutes) => setSum({ minutes })} options={SUMS_CHOICES.minutes.map((n) => ({ v: n, label: minutes(n) }))} />
          <Select label={t('set.physicists')} value={sc.physicists} set={(physicists) => setSum({ physicists })} options={SUMS_CHOICES.physicists.map((n) => ({ v: n, label: n ? String(n) : t('set.autoCount') }))} />
          <Select label={t('set.tasks')} value={sc.tasks} set={(tasks) => setSum({ tasks })} options={SUMS_CHOICES.tasks.map((n) => ({ v: n, label: String(n) }))} />
          <Select label={t('set.killCd')} value={sc.killCooldown} set={(killCooldown) => setSum({ killCooldown })} options={SUMS_CHOICES.killCooldown.map((n) => ({ v: n, label: t('set.seconds', { n }) }))} />
          <Select label={t('set.meeting')} value={sc.meetingSeconds} set={(meetingSeconds) => setSum({ meetingSeconds })} options={SUMS_CHOICES.meetingSeconds.map((n) => ({ v: n, label: t('set.seconds', { n }) }))} />
          <Select label={t('set.ship')} value={sc.ship} set={(ship) => setSum({ ship })} options={SUMS_CHOICES.ship.map((x) => ({ v: x, label: t(`set.ship.${x}`) }))} />
          <div className="toggles"><Toggle label={t('set.confirm')} hint={t('set.confirmHint')} on={sc.confirmEjects} set={(confirmEjects) => setSum({ confirmEjects })} /><Toggle label={t('set.late')} on={cfg.lateJoin} set={(lateJoin) => set({ lateJoin })} /></div></div>
          : <div className="settings"><Select label={t('set.rounds')} value={cfg.rounds} set={(rounds) => set({ rounds })} options={rounds.map((n) => ({ v: n, label: String(n) }))} /><Select label={t('set.time')} value={cfg.timeFactor} set={(timeFactor) => set({ timeFactor })} options={[{ v: 1, label: t('set.time1') }, { v: 1.5, label: t('set.time15') }, { v: 2, label: t('set.time2') }]} />
            <div className="toggles"><Toggle label={t('set.teams')} on={cfg.teams} set={(teams) => set({ teams })} />{own && <Toggle label={t('set.shuffle')} on={cfg.shuffle} set={(shuffle) => set({ shuffle })} />}<Toggle label={t('set.speed')} on={cfg.speedBonus} set={(speedBonus) => set({ speedBonus })} /><Toggle label={t('set.auto')} on={cfg.autoAdvance} set={(autoAdvance) => set({ autoAdvance })} /><Toggle label={t('set.chat')} on={cfg.chat} set={(chat) => set({ chat })} /><Toggle label={t('set.late')} on={cfg.lateJoin} set={(lateJoin) => set({ lateJoin })} /></div></div>}
      </section>
      <div className="sticky-go"><ErrorNote code={error} /><button type="button" className="btn primary big" disabled={busy} onClick={create}>{busy ? t('host.creating') : t('host.create')}</button></div></>}
  </Page>;
}
