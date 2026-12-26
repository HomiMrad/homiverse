import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CHIPS, GUARD, MAX_LIGHTS, NIGHTS, PLACES, type CityD, type CrewProblem, type CrewView, type LoopD, type RobotD } from '../../../shared/crew.ts';
import type { L, PlayerSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { MathText } from '../components/ui.tsx';
import type { Key } from '../i18n/cs.ts';
import { useI18n } from '../i18n/index.tsx';
import { longWords, play, seat, send } from '../lib.ts';
import { Keypad } from '../pages/PlayerRoom.tsx';
import { Bolt, Building, Bulb, PART_COLOR, PartIcon, PLACE_COLOR } from './art.tsx';
import { useCrew } from './useCrew.ts';

type M = 'robot' | 'loop' | 'blackout';
const LETTERS = ['A', 'B', 'C', 'D'], LOCK = 2300;

interface Feedback { ok: boolean; q: CrewProblem; right: unknown; explanation: L }
/** One question at a time, at your own pace. After a mistake the right answer and the reason stay until you go on. */
function Question({ problem, paused, waiting }: { problem: CrewProblem | null; paused: boolean; waiting: string }) {
  const { t, l, num } = useI18n(), [fb, setFb] = useState<Feedback | null>(null), [busy, setBusy] = useState(false), [locked, setLocked] = useState(false), timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);
  const answer = async (a: number | boolean) => {
    if (!problem || busy || fb) return;
    const q = problem; setBusy(true);
    const r = await send<{ correct: boolean; right: unknown; explanation: L }>('c:answer', { key: q.key, answer: a }); setBusy(false);
    if (!r.ok) return;
    play(r.correct ? 'correct' : 'wrong'); navigator.vibrate?.(r.correct ? 30 : [30, 60, 30]);
    clear(); setFb({ ok: r.correct, q, right: r.right, explanation: r.explanation });
    if (r.correct) timers.current.push(setTimeout(() => setFb(null), 650));
    else { setLocked(true); timers.current.push(setTimeout(() => setLocked(false), LOCK), setTimeout(() => setFb(null), 9000)); }
  };
  if (fb?.ok) return <div className="cq fb ok" role="status"><h2>✓ {t('pg.correct')}</h2></div>;
  if (fb) {
    const text = fb.q.type === 'choice' ? l(fb.q.options![fb.right as number]) : fb.q.type === 'truefalse' ? t(fb.right ? 'q.true' : 'q.false') : num(fb.right as number);
    return <div className="cq fb nok" role="status"><h2>{t('pg.wrong')}</h2><p className="asked"><MathText>{l(fb.q.text)}</MathText></p><p className="right-is"><small>{t('q.correctIs')}</small><b><MathText>{text}</MathText></b></p>{l(fb.explanation) && <p className="explain"><MathText>{l(fb.explanation)}</MathText></p>}<button type="button" className="btn primary big" disabled={locked} onClick={() => { clear(); setFb(null); }}>{t('crew.next')}</button></div>;
  }
  if (!problem) return <div className="cq idle"><p role="status">{waiting}</p></div>;
  const off = busy || paused;
  return <div className="cq" key={problem.key}><h1 className="q-text"><MathText>{l(problem.text)}</MathText></h1>
    {problem.type === 'number' ? <Keypad send={answer} busy={off} /> : <div className={`opts n${problem.type === 'choice' ? 4 : 2} ${problem.type === 'choice' && longWords(problem.options!.map(l)) ? 'long' : ''}`}>{problem.type === 'choice' ? problem.options!.map((o, i) => <button key={i} type="button" className={`opt o${i}`} disabled={off} onClick={() => answer(i)}><i aria-hidden>{LETTERS[i]}</i><MathText>{l(o)}</MathText></button>) : [true, false].map((v, i) => <button key={i} type="button" className={`opt o${i}`} disabled={off} onClick={() => answer(v)}>{t(v ? 'q.true' : 'q.false')}</button>)}</div>}</div>;
}
const Meter = ({ label, n, c }: { label: string; n: number; c: string }) => <div className="c-meter"><span>{label}</span><i role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(n)}><u style={{ width: `${n}%`, background: c }} /></i><b>{Math.round(n)}</b></div>;

function RobotPanel({ v, d, live, paused }: { v: CrewView; d: RobotD; live: string; paused: boolean }) {
  const { t } = useI18n(), part = v.part!, name = t(`robot.part.${part}`), c = d.charge[part], full = c >= 100, arm = part === 'left' || part === 'right', other = part === 'left' ? 'right' : 'left', mine = !!d.attack && GUARD[d.attack.kind] === part, was = useRef(part), [fresh, setFresh] = useState(false);
  useEffect(() => { if (was.current === part) return; was.current = part; setFresh(true); play('meeting'); navigator.vibrate?.([60, 40, 60]); const i = setTimeout(() => setFresh(false), 6500); return () => clearTimeout(i); }, [part]);
  const can = !paused && live === 'fight' && full && (arm ? d.charge[other] >= 100 && d.punch?.arm !== part : mine && !d.attack!.guarded), now = can && (arm ? !!d.punch : true);
  useEffect(() => { if (now) { play('alarm'); navigator.vibrate?.([80, 40, 80]); } }, [now]);
  const hint: Key = arm ? (d.punch?.arm === part ? 'robot.hint.swung' : !full ? 'robot.hint.charge' : d.punch ? 'robot.hint.follow' : d.charge[other] < 100 ? 'robot.hint.other' : 'robot.hint.punch')
    : mine && d.attack!.guarded ? 'robot.hint.done' : mine ? (full ? 'robot.hint.now' : 'robot.hint.weak') : full ? 'robot.hint.keep' : 'robot.hint.charge';
  const hit = () => { play(arm ? 'slam' : part === 'legs' ? 'jump' : 'pickup'); navigator.vibrate?.(40); void send('c:act', {}); };
  return <section className={`c-robot ${now ? 'now' : ''}`} style={{ ['--pc' as string]: PART_COLOR[part] }}>
    <div className="hp"><Meter label={t('robot.robot')} n={d.robot} c="#7BE495" /><Meter label={t('robot.monster')} n={d.monster} c="#C78BFF" /></div>
    <div className="part"><PartIcon part={part} size={46} /><div><b>{t(fresh ? 'robot.new' : 'robot.you', { part: name })}</b><i className="charge"><u style={{ width: `${c}%` }} /></i><small>{t('robot.charge', { n: c })}</small></div></div>
    <button type="button" className="c-act" disabled={!can} onPointerDown={(e) => { if (can) { e.preventDefault(); hit(); } }} onClick={(e) => { if (e.detail === 0 && can) hit(); }}>{t(arm ? 'robot.punch' : part === 'shield' ? 'robot.block' : 'robot.jump')}</button>
    <p className="c-hint" role="status">{t(hint)}</p></section>;
}
function LoopPanel({ v, d, stage, left }: { v: CrewView; d: LoopD; stage: string; left: number }) {
  const { t } = useI18n(), k = v.deck!, back = stage === 'rewind';
  return <section className="c-loop"><div className="row-line"><b>{t('loop.day', { n: d.loop, m: d.loops })}</b><span className={`c-clock ${!back && left < 10000 ? 'low' : ''}`}>{back ? '⟲' : Math.ceil(left / 1000)}</span></div>
    <i className="c-day" aria-hidden><u style={{ width: `${back ? 0 : (left / 60000) * 100}%` }} /></i>
    <ol className="c-deck" aria-label={t('loop.left', { n: k.left, m: k.total })}>{Array.from({ length: k.total }, (_, i) => <li key={i} className={i < k.total - k.left ? 'on' : ''} />)}</ol>
    <p className="c-hint">{k.helping !== null ? t('loop.help', { nick: k.helping }) : t('loop.left', { n: k.left, m: k.total })}</p></section>;
}
function Lights({ n }: { n: number }) { const { t } = useI18n(); return <span className="c-lights" role="img" aria-label={t('city.lights', { n })}>{n ? Array.from({ length: MAX_LIGHTS }, (_, i) => <Bulb key={i} on={i < n} />) : <b>{t('city.dark')}</b>}</span>; }
function CityPanel({ v, d, stage, left, paused }: { v: CrewView; d: CityD; stage: string; left: number; paused: boolean }) {
  const { t } = useI18n(), [chips, setChips] = useState<number[]>(v.votes ?? [0, 0, 0, 0]), night = useRef(d.night), used = chips.reduce((a, b) => a + b, 0), sent = (v.votes ?? []).reduce((a, b) => a + b, 0);
  useEffect(() => { if (night.current !== d.night || stage === 'power') { night.current = d.night; setChips([0, 0, 0, 0]); } }, [d.night, stage]);
  const put = (i: number, by: number) => { const x = chips.map((n, k) => (k === i ? n + by : n)); if (x[i] < 0 || x.reduce((a, b) => a + b, 0) > CHIPS) return; setChips(x); void send('c:act', { votes: x }); };
  return <section className="c-city"><div className="row-line"><b>{t('city.night', { n: d.night, m: NIGHTS })}</b><span className="c-units"><Bolt size={20} />{t('city.units', { n: d.units })}</span><span className={`c-clock ${left < 6000 ? 'low' : ''}`}>{Math.ceil(left / 1000)}</span></div>
    {stage === 'power' && <h2>{t('city.power')}</h2>}
    {stage === 'vote' && <><h2>{t('city.vote')}</h2><p className="c-hint" role="status">{used === CHIPS && sent === CHIPS ? t('city.sent') : t('city.chips', { n: CHIPS - used })}</p>
      <ul className="c-vote">{PLACES.map((p, i) => <li key={p} style={{ ['--pc' as string]: PLACE_COLOR[p] }}><svg viewBox="-10 -345 320 355" width="56" height="62" aria-hidden><Building place={p} lights={d.lights[i]} /></svg><b className="c-name">{t(`city.${p}`)}</b><div className="c-place"><span className="c-need" aria-hidden>{Array.from({ length: d.bolts[i] }, (_, k) => <Bolt key={k} size={17} />)}</span><Lights n={d.lights[i]} /></div>
        <div className="c-chips"><button type="button" aria-label={t('city.less', { place: t(`city.${p}`) })} disabled={!chips[i] || paused} onClick={() => put(i, -1)}>−</button><output aria-live="polite">{chips[i]}</output><button type="button" aria-label={t('city.more', { place: t(`city.${p}`) })} disabled={used >= CHIPS || paused} onClick={() => put(i, 1)}>+</button></div></li>)}</ul><p className="small-info">{t('city.voteHint')}</p></>}
    {(stage === 'storm' || stage === 'end') && <><h2>{t('city.storm')}</h2><ul className="c-vote after">{PLACES.map((p, i) => { const x = d.change?.[i] ?? 0; return <li key={p} style={{ ['--pc' as string]: PLACE_COLOR[p] }}><svg viewBox="-10 -345 320 355" width="56" height="62" aria-hidden><Building place={p} lights={d.lights[i]} /></svg><b className="c-name">{t(`city.${p}`)}</b><div className="c-place"><Lights n={d.lights[i]} /></div><b className={x > 0 ? 'up' : x < 0 ? 'down' : ''}>{x > 0 ? t('city.up', { n: x }) : x < 0 ? t('city.down', { n: -x }) : t('city.same')}</b></li>; })}</ul></>}
  </section>;
}

export function CrewPlay({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), v = s.me.data as CrewView | null, { state, left } = useCrew<any>(v?.state ?? null, s.paused), last = useRef(state?.fxN);
  useEffect(() => { if (state && last.current !== undefined && state.fxN !== last.current) { if (state.fx === 'hit' || state.fx === 'storm') navigator.vibrate?.(200); if (state.fx === 'rewind') play('portal'); } last.current = state?.fxN; }, [state?.fxN]);
  if (!v || !state?.stage) return <div className="wait"><p role="status">{t('ui.loading')}</p></div>;
  if (state.winner) return <div className={`wait c-over ${state.winner}`}><h1>{t(`crew.${state.winner === 'class' ? 'win' : 'lost'}.${s.mode as M}`)}</h1><Avatar a={s.me.avatar} size={150} className={state.winner === 'class' ? 'jump' : ''} /></div>;
  const idle = s.mode === 'loop' ? (v.deck?.left ? 'loop.tomorrow' : 'loop.free') : 'pg.nextSoon', asks = s.mode === 'robot' || (s.mode === 'loop' && state.stage === 'day') || (s.mode === 'blackout' && state.stage === 'power');
  return <div className={`crew-play cp-${s.mode}`}>
    {s.mode === 'robot' && v.part && <RobotPanel v={v} d={state.d} live={state.stage} paused={s.paused} />}
    {s.mode === 'loop' && v.deck && <LoopPanel v={v} d={state.d} stage={state.stage} left={left} />}
    {s.mode === 'blackout' && <CityPanel v={v} d={state.d} stage={state.stage} left={left} paused={s.paused} />}
    {asks ? <Question problem={v.problem} paused={s.paused} waiting={t(idle as Key)} /> : s.mode === 'loop' && <div className="cq idle rewinding"><h2>{t('loop.rewind')}</h2><p>{t('loop.again')}</p></div>}
  </div>;
}
export function CrewResults({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), v = s.me.data as CrewView | null, m = s.mode as M, won = v?.state.winner === 'class', x = v?.mine;
  return <div className={`presults crew-res ${won ? 'won' : ''}`}><h1>{t(`crew.${won ? 'win' : 'lost'}.${m}`)}</h1><p>{t(`crew.${won ? 'winSub' : 'lostSub'}.${m}`)}</p>
    <section className="me-card"><Avatar a={s.me.avatar} size={130} className={won ? 'jump' : ''} /><h2>{t('crew.mine')}</h2>{x && <ul className="c-stats"><li><b>{num(x.right)}</b>{t('crew.right')}</li>{m === 'loop' ? <li><b>{num(x.help)}</b>{t('crew.help')}</li> : <li><b>{num(x.acts)}</b>{t(`crew.acts.${m}`)}</li>}</ul>}</section>
    <Link className="btn primary" to="/join" onClick={() => { void send('player:leave'); seat.set('player', null); }}>{t('res.newGame')}</Link></div>;
}
