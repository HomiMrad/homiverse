import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DEFAULT_SETTINGS, MODES } from '../../../shared/modes.ts';
import type { ModeId, RoomSettings } from '../../../shared/types.ts';
import { ErrorNote, Load, Page, Select, Toggle } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { seat, send, useApi, type Library as Lib } from '../lib.ts';
import { ModeArt } from '../scenes/Scenes.tsx';
import { QuizList, type Filter } from './Library.tsx';

export function HostSetup() {
  const { t, l } = useI18n(), go = useNavigate(), [sp, setSp] = useSearchParams(), lib = useApi<Lib>('/library'), modes = useApi<{ id: ModeId; enabled: boolean; actionSeconds: number }[]>('/modes');
  const [f, setF] = useState<Filter>({ subject: 0, grade: 0, topic: 0, diff: '', q: '' }), [s, setS] = useState<Partial<RoomSettings>>({}), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), old = seat.last('host');
  if (!lib.data || !modes.data) return <Page><h1>{t('host.title')}</h1><Load error={lib.error ?? modes.error} retry={() => { lib.reload(); modes.reload(); }} /></Page>;
  const quiz = lib.data.quizzes.find((z) => z.id === Number(sp.get('quiz'))), open = MODES.filter((m) => modes.data!.find((x) => x.id === m.id)?.enabled), mode = (open.find((m) => m.id === sp.get('mode')) ?? open[0]).id;
  const param = (k: string, v: string | null) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  const cfg: RoomSettings = { ...DEFAULT_SETTINGS, rounds: Math.min(DEFAULT_SETTINGS.rounds, quiz?.questionCount ?? 12), actionSeconds: modes.data.find((m) => m.id === mode)!.actionSeconds, ...s };
  const set = (p: Partial<RoomSettings>) => setS({ ...s, ...p });
  const counts = quiz ? [...new Set([5, 8, 10, 12, 15, 20, 25, quiz.questionCount])].filter((n) => n <= quiz.questionCount).sort((a, b) => a - b) : [];
  const create = async () => { setBusy(true); setError(null); const r = await send<{ pin: string; hostToken: string }>('host:create', { quizId: quiz!.id, mode, settings: cfg }); setBusy(false); if (!r.ok) return setError(r.error); seat.set('host', { pin: r.pin, token: r.hostToken }); go('/host/room'); };
  return <Page><h1>{t('host.title')}</h1>
    {old && <p className="notice">{t('host.resume')} ({old.pin}) <Link className="btn small" to="/host/room">{t('host.resumeBtn')}</Link></p>}
    <section className="step"><h2>{t('host.step1')}</h2>{quiz ? <div className={`picked g${quiz.grade}`}><b className="quiz-grade">{quiz.grade}</b><div><h3>{l(quiz.title)}</h3><ul className="facts"><li>{t('lib.gradeN', { n: quiz.grade })}</li><li className={`diff ${quiz.difficulty}`}>{t(`diff.${quiz.difficulty}`)}</li><li>{t('lib.questions', { n: quiz.questionCount })}</li></ul></div><button type="button" className="btn small ghost" onClick={() => param('quiz', null)}>{t('host.changeQuiz')}</button></div> : <QuizList lib={lib.data} f={f} set={setF} onPick={(z) => { param('quiz', String(z.id)); scrollTo({ top: 0 }); }} />}</section>
    {quiz && <><section className="step"><h2>{t('host.step2')}</h2><div className="modes" role="radiogroup" aria-label={t('host.step2')}>{open.map((m) => <label key={m.id} className={`mode-card w-${m.id}`}><input type="radio" name="mode" checked={mode === m.id} onChange={() => param('mode', m.id)} /><ModeArt mode={m.id} /><span className="mode-info"><b>{t(`mode.${m.id}`)}</b><span>{t(`modeText.${m.id}`)}</span><span className="pill">{t(m.team ? 'host.team' : 'host.solo')}</span></span></label>)}</div></section>
      <section className="step"><h2>{t('host.step3')}</h2><div className="settings"><Select label={t('set.rounds')} value={cfg.rounds} set={(rounds) => set({ rounds })} options={counts.map((n) => ({ v: n, label: String(n) }))} /><Select label={t('set.time')} value={cfg.timeFactor} set={(timeFactor) => set({ timeFactor })} options={[{ v: 1, label: t('set.time1') }, { v: 1.5, label: t('set.time15') }, { v: 2, label: t('set.time2') }]} /><Select label={t('set.action')} value={cfg.actionSeconds} set={(actionSeconds) => set({ actionSeconds })} options={[15, 20, 30, 45].map((n) => ({ v: n, label: t('set.seconds', { n }) }))} />
        <div className="toggles"><Toggle label={t('set.shuffle')} on={cfg.shuffle} set={(shuffle) => set({ shuffle })} /><Toggle label={t('set.speed')} on={cfg.speedBonus} set={(speedBonus) => set({ speedBonus })} /><Toggle label={t('set.auto')} on={cfg.autoAdvance} set={(autoAdvance) => set({ autoAdvance })} /><Toggle label={t('set.chat')} on={cfg.chat} set={(chat) => set({ chat })} /><Toggle label={t('set.late')} on={cfg.lateJoin} set={(lateJoin) => set({ lateJoin })} /></div></div></section>
      <div className="sticky-go"><ErrorNote code={error} /><button type="button" className="btn primary big" disabled={busy} onClick={create}>{busy ? t('host.creating') : t('host.create')}</button></div></>}
  </Page>;
}
