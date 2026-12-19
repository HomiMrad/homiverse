import { useLavaMusic } from '../scenes/Lava.tsx';
import QRCode from 'qrcode';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { HostPlayer, HostSnapshot, ModeId, PublicPlayer, Snapshot, TeamView } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Confirm, ErrorNote, LangSwitch, Logo, MathText, Modal, Prefs, Timer } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { play, send, useApi, useCountdown, useRoom, useWakeLock } from '../lib.ts';
import { Backdrop, ModeBoard, teamKey, Unit } from '../scenes/Scenes.tsx';
import { SumsHost, SumsHostResults } from '../sums/SumsHost.tsx';
import { FightHost, FightHostResults } from '../fight/FightHost.tsx';
import { Rules } from '../fight/Rules.tsx';
import { MIN_PLAYERS } from '../../../shared/sums.ts';
import { ENGINE_MODES } from '../../../shared/modes.ts';
import { Z_MIN_PLAYERS } from '../../../shared/zombie.ts';
// the 3D game loads only when it is played
const ZombieHost = lazy(() => import('../zombie/ZombieHost.tsx').then((m) => ({ default: m.ZombieHost })));
const ZombieHostResults = lazy(() => import('../zombie/ZombieEnd.tsx').then((m) => ({ default: m.ZombieEnd })));
const LETTERS = ['A', 'B', 'C', 'D'];

function Qr({ url }: { url: string }) {
  const { t } = useI18n(), [svg, set] = useState('');
  useEffect(() => { void QRCode.toDataURL(url, { margin: 1, width: 640, color: { dark: '#2A1248', light: '#FFFFFF' }, errorCorrectionLevel: 'M' }).then(set); }, [url]);
  return svg ? <img src={svg} className="qr" alt={t('room.qr')} /> : <div className="qr" />;
}
/** Not enough players? The host fills the room with bots that play by themselves. */
function BotFill({ s, need, call }: { s: HostSnapshot; need: number; call(e: string, d?: object): Promise<void> }) {
  const { t } = useI18n(), people = s.players.filter((p) => !p.bot).length, have = s.mode === 'zombie' ? null : s.players.length - people;
  const [n, setN] = useState(String(have ?? 0)), min = Math.max(0, (s.mode === 'zombie' ? 20 : need) - people);
  return <form className="bot-fill" onSubmit={(e) => { e.preventDefault(); void call('host:bots', { n: Math.max(0, Math.min(64, Math.floor(Number(n) || 0))) }); }}>
    <b>🤖 {t('room.bots')}</b>
    <label><input type="number" min={0} max={64} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} aria-label={t('room.botsCount')} /></label>
    <button type="submit" className="btn small">{t('room.botsSet')}</button>
    {min > 0 && <button type="button" className="btn small ghost" onClick={() => { setN(String(min)); void call('host:bots', { n: min }); }}>{t('room.botsMin')} ({min})</button>}
    <small>{t('room.botsHint')}</small>
  </form>;
}
function PlayerMenu({ p, team, lobby, onClose }: { p: HostPlayer; team: boolean; lobby: boolean; onClose(): void }) {
  const { t } = useI18n(), [nick, setNick] = useState(p.nick), [error, setError] = useState<string | null>(null);
  const act = async (e: string, d: object) => { const r = await send(e, { id: p.id, ...d }); r.ok ? onClose() : setError(r.error); };
  return <Modal title={p.nick} onClose={onClose}><div className="pm"><Avatar a={p.avatar} size={96} />
    {p.flags.length > 0 && <div className="flags"><h3>{t('pl.flags')}</h3><ul>{p.flags.map((f) => <li key={f.key}>{t(`flag.${f.key}`, { n: f.count })}</li>)}</ul><small>{t('pl.flagNote')}</small></div>}
    <form onSubmit={(e) => { e.preventDefault(); void act('host:rename', { nick }); }} className="row"><input aria-label={t('pl.rename')} maxLength={16} value={nick} onChange={(e) => setNick(e.target.value)} /><button className="btn small">{t('pl.rename')}</button></form><ErrorNote code={error} />
    {lobby && team && <button type="button" className="btn ghost" onClick={() => act('host:team', {})}>{t('pl.switch')}</button>}
    <div className="row"><button type="button" className="btn danger" onClick={() => act('host:remove', { ban: false })}>{t('pl.remove')}</button><button type="button" className="btn danger" onClick={() => act('host:remove', { ban: true })}>{t('pl.ban')}</button></div></div></Modal>;
}
function Lobby({ s, manage, chat }: { s: HostSnapshot; manage(id: string): void; chat: { playerId: string; msg: number; id: number }[] }) {
  const { t } = useI18n(), info = useApi<{ joinOrigin: string | null }>('/info'), origin = info.data?.joinOrigin ?? location.origin, url = `${origin}/join/${s.pin}`, team = s.settings.teams;
  const [now, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(i); }, []);
  const seen = useRef(new Map<number, number>()); for (const m of chat) if (!seen.current.has(m.id)) seen.current.set(m.id, Date.now());
  const say = (id: string) => { const m = chat.findLast((x) => x.playerId === id); return m && (now || Date.now()) - seen.current.get(m.id)! < 5000 ? m.msg : null; };
  const P = (p: HostPlayer) => { const msg = say(p.id); return <li key={p.id} className={p.connected ? '' : 'off'}><button type="button" aria-label={t('pl.manage', { nick: p.nick })} onClick={() => manage(p.id)}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b>{!p.connected && <small>{t('pl.offline')}</small>}</button>{msg !== null && <span className="bubble">{t(`chat.${msg}` as Key)}</span>}</li>; };
  return <div className="lobby"><section className="lobby-join"><div><p className="join-at">{t('room.joinAt')} <b>{(info.data || info.error) && origin.replace(/^https?:\/\//, '')}</b></p><p className="pin-label">{t('room.pin')}</p><p className="pin" aria-label={s.pin.split('').join(' ')}>{s.pin.slice(0, 3)}<span />{s.pin.slice(3)}</p>{/^http:/.test(origin) && <small>{t('room.onlyLocal')}</small>}</div>{info.data || info.error ? <Qr url={url} /> : <div className="qr" />}</section>
    <section className="lobby-players"><h2>{t('room.players')} <span className="num-pill">{s.players.length}</span></h2>{!s.players.length && <p className="empty">{t('room.waiting')}</p>}{team ? <div className="two">{[0, 1].map((n) => <div key={n} className={`team-col t${n}`}><h3>{t(teamKey(s.mode, n))}</h3><ul className="crowd">{s.players.filter((p) => p.team === n).map(P)}</ul></div>)}</div> : <ul className="crowd">{s.players.map(P)}</ul>}</section></div>;
}
function Tutorial({ s }: { s: HostSnapshot }) { const { t } = useI18n(); if (s.mode === 'fight') return <div className="tut-host fight-tut-host"><h1>{t('mode.fight')}</h1><p className="sub">{t('modeSub.fight')}</p><Rules big /><p className="num-pill big" role="status">{t('room.ready', { n: s.players.filter((p) => p.ready).length, m: s.players.filter((p) => p.connected).length })}</p></div>; return <div className="tut-host"><h1>{t(`mode.${s.mode}`)}</h1><p className="sub">{t(`modeSub.${s.mode}`)}</p><ol>{[1, 2].map((n) => <li key={n}>{t(`tut.${s.mode}.${n}` as Key)}</li>)}{s.teams && <li>{t(`tut.teamRule.${s.mode}`)}</li>}</ol><p className="num-pill big" role="status">{t('room.ready', { n: s.players.filter((p) => p.ready).length, m: s.players.filter((p) => p.connected).length })}</p></div>; }

export function Badges({ s }: { s: Snapshot }) { const { t } = useI18n(), q = s.question!; return <p className="badges"><span className={`diff ${q.difficulty}`}>{t(`diff.${q.difficulty}`)}</span>{q.special && <span className="badge special" title={t(`specialHint.${s.mode}`)}>{t(`special.${s.mode}`)}</span>}</p>; }
export const answerText = (s: Snapshot, l: (x: any) => string, num: (n: number) => string, t: (k: Key) => string) => { const q = s.question!, c = s.reveal!.correct; return q.type === 'choice' ? l(q.options![c as number]) : q.type === 'truefalse' ? t(c ? 'q.true' : 'q.false') : num(c as number); };
function QuestionView({ s, secs, part }: { s: HostSnapshot; secs: number; part: number }) {
  const { t, l, num } = useI18n(), q = s.question!, r = s.reveal, opts = q.type === 'choice' ? q.options!.map(l) : q.type === 'truefalse' ? [t('q.true'), t('q.false')] : null, right = r && (q.type === 'choice' ? r.correct : q.type === 'truefalse' ? (r.correct ? 0 : 1) : -1), on = s.players.filter((p) => p.connected).length;
  return <div className={`qv ${r ? 'revealed' : ''}`}><div className="qv-top"><div><p className="q-no">{t('q.of', { n: s.round, m: s.rounds })}</p><Badges s={s} /></div>{!r && <><p className="num-pill big" role="status">{t('q.answered', { n: s.answeredCount, m: on })}</p><Timer secs={secs} part={part} label={t('q.timeLeft')} /></>}</div>
    <h1 className="q-text"><MathText>{l(q.text)}</MathText></h1>{q.special && !r && <p className="q-hint">{t(`specialHint.${s.mode}`)}</p>}
    {opts ? <ol className={`opts n${opts.length}`}>{opts.map((o, i) => <li key={i} className={`opt o${i} ${r ? (i === right ? 'yes' : 'no') : ''}`}>{opts.length === 4 && <i aria-hidden>{LETTERS[i]}</i>}<MathText>{o}</MathText>{r && <b className="votes">{r.distribution[i]}</b>}</li>)}</ol> : r && <p className="num-answer"><small>{t('q.correctIs')}</small><b>{num(r.correct as number)}</b></p>}
    {r && <div className="why"><ul className="split" style={{ gridTemplateColumns: `${r.right || 0.001}fr ${r.wrong || 0.001}fr ${r.none || 0.001}fr` }} aria-hidden><li className="y" /><li className="n" /><li className="z" /></ul><p className="split-text"><span className="y">{t('q.right')}: {r.right}</span><span className="n">{t('q.wrong')}: {r.wrong}</span>{r.none > 0 && <span>{t('q.none')}: {r.none}</span>}</p>{l(r.explanation) && <p className="explain"><MathText>{l(r.explanation)}</MathText></p>}</div>}
    <ModeBoard s={s} compact={!r} />{r && <Feed s={s} />}
  </div>;
}
function Feed({ s }: { s: HostSnapshot }) { const { t, event } = useI18n(); return s.events.length ? <ul className="feed" aria-label={t('log.title')}>{s.events.slice(-3).map((e) => <li key={e.id}>{event('log', e, s.mode)}</li>)}</ul> : null; }
export function TeamHead({ mode, n, team }: { mode: ModeId; n: 0 | 1; team: TeamView }) { const { t, num } = useI18n(); return <div className={`team-head t${n}`}><b>{t(teamKey(mode, n))}</b><span>{num(team.score)}</span></div>; }
function Board({ s, manage }: { s: HostSnapshot; manage(id: string): void }) {
  const { t, num } = useI18n();
  return <>{s.teams && <div className="team-bars">{([0, 1] as const).map((n) => <TeamHead key={n} mode={s.mode} n={n} team={s.teams![n]} />)}</div>}
    <table className="board"><thead><tr><th scope="col"><span className="sr">{t('side.rank')}</span></th><th scope="col">{t('side.player')}</th><th scope="col" title={t('q.right')}><span className="sr">{t('q.right')}</span>✓</th><th scope="col" title={t('q.wrong')}><span className="sr">{t('q.wrong')}</span>✗</th><th scope="col">{t(`unit.${s.mode}`)}</th></tr></thead><tbody>{s.players.map((p) => <tr key={p.id} className={`${p.connected ? '' : 'off'} ${p.team === null ? '' : `t${p.team}`}`}><td>{p.rank}</td><td><button type="button" onClick={() => manage(p.id)} aria-label={t('pl.manage', { nick: p.nick })}><Avatar a={p.avatar} size={34} /><span><b>{p.nick}</b></span>{p.flags.length > 0 && <i className="flag" title={t('pl.flags')}>!</i>}</button></td><td>{p.correct}</td><td>{p.wrong}</td><td><b>{num(p.score)}</b></td></tr>)}</tbody></table></>;
}
export function Stats({ s }: { s: HostSnapshot }) {
  const { t, l, num } = useI18n(), a = s.analytics, pc = (c: number, w: number) => (c + w ? Math.round((100 * c) / (c + w)) : 0);
  if (!a.questions.length) return <p className="empty">{t('side.noData')}</p>;
  const Bar = ({ label, c, w }: { label: string; c: number; w: number }) => <div className="meter"><span>{label}</span><i><u style={{ width: `${pc(c, w)}%` }} /></i><b>{c + w ? `${pc(c, w)} %` : '–'}</b></div>;
  return <div className="stats"><div className="stat-row"><p><b>{a.accuracy ?? 0} %</b>{t('side.class')}</p><p><b>{num(a.correct)}</b>{t('side.correct')}</p><p><b>{num(a.wrong)}</b>{t('side.wrong')}</p></div>
    {s.teams && ([0, 1] as const).map((n) => { const m = s.players.filter((p) => p.team === n); return <Bar key={n} label={t(teamKey(s.mode, n))} c={m.reduce((x, p) => x + p.correct, 0)} w={m.reduce((x, p) => x + p.wrong, 0)} />; })}
    <h3>{t('side.byDiff')}</h3>{(['easy', 'medium', 'hard'] as const).map((d) => <Bar key={d} label={t(`diff.${d}`)} c={a.byDifficulty[d].correct} w={a.byDifficulty[d].wrong} />)}
    <h3>{t('side.byQ')}</h3><ol className="by-q">{a.questions.map((q) => <li key={q.round}><MathText>{l(q.text)}</MathText><Bar label={String(q.round)} c={q.right} w={q.wrong + q.none} /></li>)}</ol>
    <h3>{t('side.manage')}</h3>{s.players.map((p) => <Bar key={p.id} label={p.nick} c={p.correct} w={p.wrong} />)}</div>;
}
export function Podium({ players, mode }: { players: PublicPlayer[]; mode: ModeId }) { const [a, b, c] = players; return <div className="podium">{[b, a, c].map((p, i) => p && <div key={p.id} className={`place p${[2, 1, 3][i]}`}><Avatar a={p.avatar} size={i === 1 ? 150 : 110} className="bob" /><b>{p.nick}</b><div><strong>{[2, 1, 3][i]}</strong><Unit mode={mode} n={p.score} /></div></div>)}</div>; }
export function TeamWinner({ s }: { s: Snapshot }) { const { t } = useI18n(); if (!s.teams) return null; const [x, y] = s.teams.map((v) => v.score); return <><h1>{x === y ? t('res.tie') : t('res.teamWins', { team: t(teamKey(s.mode, x > y ? 0 : 1)) })}</h1><div className="two final-teams">{([0, 1] as const).map((n) => <TeamHead key={n} mode={s.mode} n={n} team={s.teams![n]} />)}</div></>; }

export function HostRoom() {
  const { t, l } = useI18n(), go = useNavigate(), { state: s, online, gone, chat } = useRoom('host'), [menu, setMenu] = useState<string | null>(null), [ask, setAsk] = useState<'end' | 'close' | null>(null), [tab, setTab] = useState<'board' | 'stats'>('board'), [error, setError] = useState<string | null>(null);
  const time = useCountdown(s?.remainingMs ?? null, s?.durationMs ?? null, !!s?.paused, s?.phase), count = s?.players.length ?? 0, need = s?.mode === 'zombie' ? (s.settings.zombie?.trial ? 1 : Z_MIN_PLAYERS) : MIN_PLAYERS, prev = useRef({ count: 0, phase: '', secs: 0 });
  useWakeLock();
  useLavaMusic(s);
  useEffect(() => { if (!s) return; const p = prev.current; if (s.phase === 'lobby' && count > p.count) play('join'); if (s.phase !== p.phase) { if (p.phase && s.phase === 'countdown') play('start'); if (p.phase && s.phase === 'results') play('end'); if (s.phase === 'reveal') play('achieve'); setError(null); } prev.current = { ...p, count, phase: s.phase }; }, [count, s?.phase]);
  useEffect(() => { if (s && !s.paused && ((s.phase === 'question' && time.secs <= 5 && time.secs > 0) || (s.phase === 'countdown' && time.secs > 0))) play('tick'); }, [time.secs]);
  const managed = useMemo(() => s?.players.find((p) => p.id === menu), [s, menu]);
  if (gone) return <div className="center-page"><Logo /><ErrorNote code={gone === 'no_room' ? 'closed' : gone} /><Link className="btn primary" to="/host">{t('res.again')}</Link></div>;
  if (!s) return <div className="center-page"><Logo /><p role="status">{t('ui.loading')}</p></div>;
  const call = async (e: string, d: object = {}) => { const r = await send(e, d); setError(r.ok ? null : r.error); }, playing = !['lobby', 'tutorial', 'results'].includes(s.phase);
  return <div className={`stage m-${s.mode} ph-${s.phase}`}><Backdrop mode={s.mode} />
    <header className="stage-top"><Logo size={22} /><p className="stage-info"><b>{t(`mode.${s.mode}`)}</b><span>{l(s.quiz.title)}</span></p>{s.phase !== 'lobby' && s.phase !== 'results' && <p className="pin-mini">{t('room.pin')} <b>{s.pin}</b></p>}<div className="top-tools"><LangSwitch /><Prefs /><button type="button" className="icon-btn" aria-label={t('room.full')} title={t('room.full')} onClick={() => { document.fullscreenElement ? void document.exitFullscreen() : void document.documentElement.requestFullscreen?.(); }}><svg viewBox="0 0 24 24" width="20" aria-hidden><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg></button></div></header>
    <main id="main" className={playing && s.mode !== 'fight' && s.mode !== 'zombie' ? 'with-side' : ''}>
      {s.phase === 'lobby' && <Lobby s={s} manage={setMenu} chat={chat} />}{s.phase === 'tutorial' && <Tutorial s={s} />}
      {s.phase === 'results' && <div className="results">{s.round === 0 && !s.board ? <h1>{t('res.noGame')}</h1> : s.mode === 'fight' ? <FightHostResults s={s} /> : s.mode === 'zombie' ? <Suspense fallback={null}><ZombieHostResults /></Suspense> : <>{s.mode === 'sums' ? <SumsHostResults s={s} /> : s.teams ? <TeamWinner s={s} /> : <h1>{t('res.title')}</h1>}<Podium players={s.players} mode={s.mode} />{s.mode === 'sums' ? <section className="panel"><Board s={s} manage={setMenu} /></section> : <div className="two"><section className="panel"><Board s={s} manage={setMenu} /></section><section className="panel"><Stats s={s} /></section></div>}</>}</div>}
      {playing && s.mode === 'fight' && <FightHost s={s} />}{playing && s.mode === 'zombie' && <Suspense fallback={<p className="center-box">{t('ui.loading')}</p>}>{s.phase === 'countdown' ? <div className="z-black" /> : <ZombieHost s={s} />}</Suspense>}{playing && s.mode !== 'fight' && s.mode !== 'zombie' && <><div className="main-col">{s.mode === 'sums' ? <SumsHost s={s} /> : <>{s.phase === 'countdown' && <p key={time.secs} className="big-count">{Math.max(1, time.secs)}</p>}{s.question && <QuestionView s={s} {...time} />}</>}</div><aside className="panel side"><div className="tabs" role="tablist"><button type="button" role="tab" aria-selected={tab === 'board'} onClick={() => setTab('board')}>{t('side.board')}</button><button type="button" role="tab" aria-selected={tab === 'stats'} onClick={() => setTab('stats')}>{t('side.stats')}</button></div>{tab === 'board' ? <Board s={s} manage={setMenu} /> : <Stats s={s} />}</aside></>}
    </main>
    <footer className="stage-bar"><ErrorNote code={error} />{!online && <p className="error">{t('pg.reconnect')}</p>}{s.paused && <p className="paused" role="status">{t('ctl.paused')}</p>}
      {s.phase === 'lobby' && <><button type="button" className="btn ghost" onClick={() => setAsk('close')}>{t('room.closeRoom')}</button><button type="button" className="btn ghost" onClick={() => call('host:chat', { on: !s.settings.chat })}>{t(s.settings.chat ? 'room.chatOff' : 'room.chatOn')}</button></>}
      {s.phase !== 'results' && <button type="button" className="btn ghost" onClick={() => call('host:lock', { on: !s.settings.locked })}>{t(s.settings.locked ? 'room.unlock' : 'room.lock')}</button>}
      {s.phase === 'lobby' && <BotFill s={s} need={ENGINE_MODES.includes(s.mode) ? need : 1} call={call} />}{s.phase === 'lobby' && ENGINE_MODES.includes(s.mode) && count < need && <p className="paused">{t(s.mode === 'zombie' ? 'err.need_twenty' : 'err.need_three')}</p>}{s.phase === 'lobby' && <button type="button" className="btn primary big" disabled={!count || (ENGINE_MODES.includes(s.mode) && count < need)} onClick={() => call('host:next')}>{t('room.start')}</button>}{s.phase === 'tutorial' && <button type="button" className="btn primary big" onClick={() => call('host:next')}>{t('room.begin')}</button>}
      {playing && <><button type="button" className="btn ghost" onClick={() => setAsk('end')}>{t('ctl.end')}</button><button type="button" className="btn" onClick={() => call(s.paused ? 'host:continue' : 'host:pause')}>{t(s.paused ? 'ctl.resume' : 'ctl.pause')}</button>{s.phase !== 'countdown' && !ENGINE_MODES.includes(s.mode) && <button type="button" className="btn primary" disabled={s.paused} onClick={() => call('host:next')}>{t(s.phase === 'question' ? 'ctl.skip' : 'ctl.next')}</button>}</>}
      {s.phase === 'results' && <button type="button" className="btn primary big" onClick={async () => { await send('host:close'); go('/host'); }}>{t('res.again')}</button>}
    </footer>
    {managed && <PlayerMenu key={managed.id} p={managed} team={s.settings.teams} lobby={s.phase === 'lobby'} onClose={() => setMenu(null)} />}
    {ask && <Confirm text={t(ask === 'end' ? 'ctl.endAsk' : 'room.closeAsk')} yes={t(ask === 'end' ? 'ctl.end' : 'room.closeRoom')} onNo={() => setAsk(null)} onYes={async () => { setAsk(null); if (ask === 'end') void call('host:end'); else { await send('host:close'); go('/host'); } }} />}
  </div>;
}
