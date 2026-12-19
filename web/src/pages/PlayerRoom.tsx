import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CHAT_COUNT, REVEAL_OK_MS, REVEAL_WRONG_MS } from '../../../shared/modes.ts';
import type { Answer, Lang, PlayerSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { AvatarEditor } from '../components/AvatarEditor.tsx';
import { Icon, UNIT_ICON } from '../components/Creatures.tsx';
import { Confirm, ErrorNote, LangPicker, LangSwitch, Logo, MathText, Modal, Prefs, Timer } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { LANGS, langName } from '../../../shared/langs.ts';
import type { Key } from '../i18n/cs.ts';
import { play, seat, send, useCountdown, useRoom, useWakeLock } from '../lib.ts';
import { Backdrop, Moved, MyStatus, teamKey, Unit } from '../scenes/Scenes.tsx';
import { answerText, Badges, Podium, TeamWinner } from './HostRoom.tsx';
import { SumsPlay, SumsResults, SumsRole } from '../sums/SumsPlayer.tsx';
import { FightIntro, FightPlay, FightResults } from '../fight/FightPlay.tsx';
const ZombiePlay = lazy(() => import('../zombie/ZombiePlay.tsx').then((m) => ({ default: m.ZombiePlay })));
const ZombieEnd = lazy(() => import('../zombie/ZombieEnd.tsx').then((m) => ({ default: m.ZombieEnd })));
import { FightTutorial } from '../fight/Rules.tsx';
import { Coins } from '../components/AvatarEditor.tsx';

const LETTERS = ['A', 'B', 'C', 'D'];
type P = { s: PlayerSnapshot };

/** Phones often have no minus key on the number keyboard, so the game brings its own. */
export function Keypad({ send: go, busy }: { send(n: number): void; busy: boolean }) {
  const { t, lang } = useI18n(), [v, set] = useState(''), sep = lang === 'cs' ? ',' : '.', value = Number(v.replace(',', '.')), ok = /\d/.test(v) && Number.isFinite(value);
  const key = (k: string) => set((x) => (k === '-' ? (x.startsWith('-') ? x.slice(1) : `-${x}`) : k === '<' ? x.slice(0, -1) : k === '.' ? (/[.,]/.test(x) ? x : `${/\d/.test(x) ? x : `${x}0`}${sep}`) : x.replace(/\D/g, '').length >= 9 ? x : x + k));
  const enter = () => { if (ok && !busy) go(value); };
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.target as Element).closest?.('dialog,input')) return; if (/^\d$/.test(e.key)) key(e.key); else if (e.key === '-' || e.key === '−') key('-'); else if (e.key === ',' || e.key === '.') key('.'); else if (e.key === 'Backspace') key('<'); else if (e.key === 'Enter') { e.preventDefault(); enter(); } }; document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f); });
  return <div className="keypad"><output aria-label={t('q.yourNumber')} aria-live="polite">{v.replace('-', '−') || ' '}</output><div>{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" onClick={() => key(k)}>{k}</button>)}<button type="button" className="fn" aria-label={t('q.sign')} onClick={() => key('-')}>+/−</button><button type="button" onClick={() => key('0')}>0</button><button type="button" className="fn" aria-label={t('q.comma')} onClick={() => key('.')}>{sep}</button></div><div className="keypad-go"><button type="button" className="btn ghost" aria-label={t('q.erase')} onClick={() => key('<')}>⌫</button><button type="button" className="btn primary big" disabled={!ok || busy} onClick={enter}>{t('q.send')}</button></div></div>;
}
/**
 * Which languages this translation question can be answered in: the ones every option carries a
 * word for, minus the language being translated from. Derived from the options rather than stored,
 * so adding a word list to a question widens the choice by itself.
 */
function targetsOf(q: { translate?: Lang; options?: { [k: string]: string }[] }): Lang[] {
  if (!q.translate || !q.options?.length) return [];
  const sets = q.options.map((o) => Object.keys(o));
  return LANGS.map((x) => x.id).filter((id) => id !== q.translate && sets.every((keys) => keys.includes(id)));
}

/**
 * A translation question wants the word in the player's own language, so the bar names that
 * language and doubles as the shortcut: changing it switches the language for this game only,
 * for a player who would rather answer in another one. The saved setting is left alone.
 */
function TranslateBar({ targets }: { targets: Lang[] }) {
  const { t, lang, setPlayLang } = useI18n();
  return <div className="tr-bar"><span>{t('lng.translateTo')}</span><LangPicker value={lang} onPick={setPlayLang} label={t('lng.needPick')} only={targets} /></div>;
}

/**
 * Asking an English-speaking player what "blue" is in English has no answer, so instead of
 * letting them lose the round they choose a language to translate into, for this game only.
 */
function NeedLanguage({ targets }: { targets: Lang[] }) {
  const { t, setPlayLang } = useI18n();
  const [pick, set] = useState<Lang>(() => targets.find((id) => LANGS.find((x) => x.id === id)?.full) ?? targets[0]);
  return <div className="need-lang">
    <h2>{t('lng.needHead')}</h2>
    <p>{t('lng.needWhy')}</p>
    <LangPicker value={pick} onPick={set} label={t('lng.needPick')} only={targets} />
    <button type="button" className="btn primary big" onClick={() => setPlayLang(pick)}>{t('lng.needPick')}: {langName(pick)}</button>
  </div>;
}

function Question({ s, secs, part }: P & { secs: number; part: number }) {
  const { t, l, lang } = useI18n(), q = s.question!, [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), me = s.me;
  const targets = targetsOf(q), stuck = q.translate !== undefined && !targets.includes(lang);
  const go = async (answer: Answer) => { if (busy) return; setBusy(true); const r = await send('player:answer', { round: s.round, answer }); if (!r.ok) { setBusy(false); if (r.error !== 'already_answered') setError(r.error); } };
  if (me.answered) return <div className="wait"><h1>{t(me.answer === null ? 'lob.in' : 'pg.sent')}</h1><p>{t(me.answer === null ? 'pg.late' : 'pg.sentHint')}</p><MyStatus s={s} /></div>;
  return <div className="pq"><div className="qv-top"><div><p className="q-no">{t('q.of', { n: s.round, m: s.rounds })}</p><Badges s={s} /></div><Timer secs={secs} part={part} label={t('q.timeLeft')} /></div><h1 className="q-text"><MathText>{l(q.text)}</MathText></h1>{q.special && <p className="q-hint">{t(`specialHint.${s.mode}`)}</p>}
    {q.translate && !stuck && <TranslateBar targets={targets} />}
    {stuck ? <NeedLanguage targets={targets} /> : q.type === 'number' ? <Keypad send={go} busy={busy || s.paused} /> : <div className={`opts n${q.type === 'choice' ? 4 : 2}`}>{q.type === 'choice' ? q.options!.map((o, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy || s.paused} onClick={() => go(i)}><i aria-hidden>{LETTERS[i]}</i><MathText>{l(o)}</MathText></button>) : [true, false].map((v, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy || s.paused} onClick={() => go(v)}>{t(v ? 'q.true' : 'q.false')}</button>)}</div>}<ErrorNote code={error} /></div>;
}
/** Each phone keeps its own result on screen: a moment when right, longer when wrong so the correct answer can be read. */
function Reveal({ s }: P) {
  const { t, l, num, event } = useI18n(), x = s.me.last, ok = !!x?.correct, [over, setOver] = useState(false);
  useEffect(() => {
    // with auto-advance off the teacher decides, and a pause freezes the answer on screen
    if (!s.settings.autoAdvance || s.paused) return;
    const id = setTimeout(() => setOver(true), ok ? REVEAL_OK_MS : REVEAL_WRONG_MS);
    return () => clearTimeout(id);
  }, [ok, s.settings.autoAdvance, s.paused]);
  if (over) return <div className="wait"><MyStatus s={s} /><p role="status">{t('pg.nextSoon')}</p></div>;
  const g = x?.gain ?? 0;
  return <div className={`rv ${ok ? 'ok' : 'nok'}`}><Avatar a={s.me.avatar} size={110} className={ok ? 'jump' : ''} /><h1>{t(ok ? 'pg.correct' : x?.answered ? 'pg.wrong' : 'pg.noAnswer')}</h1>{!ok && <p className="right-is"><small>{t('q.correctIs')}</small><b><MathText>{answerText(s, l, num, t)}</MathText></b></p>}
    {g !== 0 && <p className={`gain ${g < 0 ? 'loss' : ''}`}><Icon id={UNIT_ICON[s.mode]} size={30} /><b>{t(g > 0 ? 'pg.gain' : 'pg.loss', { n: num(Math.abs(g)) })}</b> {t(`unit.${s.mode}`)}</p>}
    {s.me.outcome && <p className="outcome">{event('ev', s.me.outcome, s.mode)}</p>}<p className="rank-line">{t('pg.rank', { n: s.me.rank })} <Moved n={s.me.moved} /></p>{s.reveal && l(s.reveal.explanation) && <p className="explain"><MathText>{l(s.reveal.explanation)}</MathText></p>}</div>;
}
/**
 * The quiz translates out of this player's own language, so the first question would be
 * unanswerable. Better to settle it in the waiting room than to lose a round finding out.
 */
function LobbyLanguage({ targets }: { targets: Lang[] }) {
  const { t, setPlayLang } = useI18n(), [done, setDone] = useState(false);
  const [pick, set] = useState<Lang>(() => targets.find((id) => LANGS.find((x) => x.id === id)?.full) ?? targets[0]);
  if (done || targets.length === 0) return null;
  return <section className="panel need-lang">
    <p>{t('lng.lobbyAsk')}</p>
    <LangPicker value={pick} onPick={set} label={t('lng.needPick')} only={targets} />
    <div className="need-row">
      <button type="button" className="btn primary" onClick={() => { setPlayLang(pick); setDone(true); }}>{langName(pick)}</button>
      <button type="button" className="btn ghost small" onClick={() => setDone(true)}>{t('lng.lobbySkip')}</button>
    </div>
  </section>;
}

function Lobby({ s, chat }: P & { chat: { id: number; nick: string; msg: number; playerId: string }[] }) {
  const { t, lang } = useI18n(), [edit, setEdit] = useState(false), [a, setA] = useState(s.me.avatar), [error, setError] = useState<string | null>(null), [cool, setCool] = useState(false);
  const say = async (msg: number) => { setCool(true); setTimeout(() => setCool(false), 1100); const r = await send('player:chat', { msg }); setError(r.ok ? null : r.error); };
  return <div className="plobby">{s.quiz.translate && !s.quiz.translate.to.includes(lang) && <LobbyLanguage targets={s.quiz.translate.to} />}<section className="me-card"><Avatar a={s.me.avatar} size={150} className="bob" /><h1>{s.me.nick}</h1><p>{t('lob.wait')}</p>{s.me.team !== null && <p className={`team-tag t${s.me.team}`}>{t('lob.yourTeam', { team: t(teamKey(s.mode, s.me.team)) })}</p>}<p className="small-info">{t(`mode.${s.mode}`)}, {t('room.pin')} {s.pin}</p><button type="button" className="btn small" onClick={() => { setA(s.me.avatar); setEdit(true); }}>{t('av.edit')}</button></section>
    {s.settings.chat && <section className="chat"><h2>{t('lob.chat')}</h2><ul className="chat-log" aria-live="polite">{chat.slice(-5).map((m) => <li key={m.id} className={m.playerId === s.me.id ? 'mine' : ''}><b>{m.nick}</b> {t(`chat.${m.msg}` as Key)}</li>)}</ul><div className="chat-btns">{Array.from({ length: CHAT_COUNT }, (_, i) => <button key={i} type="button" disabled={cool} onClick={() => say(i)}>{t(`chat.${i}` as Key)}</button>)}</div><ErrorNote code={error} /></section>}
    <section><h2>{t('room.players')} <span className="num-pill">{s.playerCount}</span></h2><ul className="crowd small">{s.players.map((p) => <li key={p.id} className={p.connected ? '' : 'off'}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b></li>)}</ul></section>
    {edit && <Modal wide title={t('av.title')} onClose={() => setEdit(false)}><AvatarEditor a={a} set={setA} /><div className="row end"><button type="button" className="btn primary" onClick={async () => { await send('player:avatar', { avatar: a }); setEdit(false); }}>{t('ui.save')}</button></div></Modal>}</div>;
}
/** One card: two short rules, one button. */
function Tutorial({ s }: P) {
  const { t } = useI18n(), ready = () => void send('player:ready');
  if (s.me.ready) return <div className="wait"><Avatar a={s.me.avatar} size={150} className="bob" /><h1>{t(`mode.${s.mode}`)}</h1><p role="status">{t('tut.waiting')}</p></div>;
  if (s.mode === 'fight') return <FightTutorial avatar={s.me.avatar} ready={ready} />;
  return <div className="ptut"><h1>{t(`mode.${s.mode}`)}</h1><p className="sub">{t(`modeSub.${s.mode}`)}</p>{s.me.team !== null && <p className={`team-tag t${s.me.team}`}>{t('lob.yourTeam', { team: t(teamKey(s.mode, s.me.team)) })}</p>}<div className="tut-card"><Icon id={UNIT_ICON[s.mode]} size={52} /><ul><li>{t(`tut.${s.mode}.1` as Key)}</li><li>{t(`tut.${s.mode}.2` as Key)}</li>{s.me.team !== null && <li>{t(`tut.teamRule.${s.mode}`)}</li>}</ul></div><button type="button" className="btn primary big" onClick={ready}>{t('tut.done')}</button></div>;
}
function Results({ s }: P) {
  const { t } = useI18n();
  return <div className="presults"><TeamWinner s={s} /><section className="me-card"><Avatar a={s.me.avatar} size={130} className="jump" /><p>{t('res.you')}</p><h1>{t('pg.rank', { n: s.me.rank })}</h1><p>{t(`unit.${s.mode}`)}: <Unit mode={s.mode} n={s.me.score} /></p><p>{t('res.correct', { n: s.me.correct, m: s.round })}</p></section>{s.players.length > 1 && <Podium players={s.players.slice(0, 3)} mode={s.mode} />}<Link className="btn primary" to="/join" onClick={() => { void send('player:leave'); seat.set('player', null); }}>{t('res.newGame')}</Link></div>;
}
export function PlayerRoom() {
  const { t } = useI18n(), go = useNavigate(), { state: s, online, gone, chat } = useRoom('player'), [leave, setLeave] = useState(false), time = useCountdown(s?.remainingMs ?? null, s?.durationMs ?? null, !!s?.paused, s?.phase), last = useRef('');
  useWakeLock();
  useEffect(() => { if (!s) return; if (last.current && last.current !== s.phase) { if (s.phase === 'reveal') { play(s.me.last?.correct ? 'correct' : 'wrong'); navigator.vibrate?.(s.me.last?.correct ? 40 : [30, 60, 30]); } if (s.phase === 'countdown') play('start'); if (s.phase === 'results') play('end'); scrollTo({ top: 0 }); } last.current = s.phase; }, [s?.phase]);
  if (gone) return <div className="center-page"><Logo /><ErrorNote code={gone} /><Link className="btn primary" to="/join">{t('join.title')}</Link></div>;
  if (!s) return <div className="center-page"><Logo /><p role="status">{online ? t('ui.loading') : t('pg.reconnect')}</p></div>;
  const playing = !['lobby', 'tutorial', 'results'].includes(s.phase) && s.mode !== 'sums' && s.mode !== 'fight' && s.mode !== 'zombie';
  return <div className={`phone m-${s.mode} ph-${s.phase}`}><Backdrop mode={s.mode} /><header className="phone-top">{playing ? <><Avatar a={s.me.avatar} size={42} /><p className="who"><b>{s.me.nick}</b><span>{t('pg.rank', { n: s.me.rank })}</span></p><p className="res"><Unit mode={s.mode} n={s.me.score} size={24} /></p></> : <><Logo size={18} /><span className="grow" /><LangSwitch /></>}<Prefs />{s.phase !== 'results' && <button type="button" className="icon-btn" aria-label={t('lob.leave')} title={t('lob.leave')} onClick={() => setLeave(true)}><svg viewBox="0 0 24 24" width="20" aria-hidden><path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9" fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}</header>
    {(!online || s.paused || s.hostAway) && <p className="strip" role="status">{t(!online ? 'pg.reconnect' : s.hostAway ? 'pg.hostAway' : 'ctl.paused')}</p>}
    <main id="main">{s.phase === 'lobby' && <Lobby s={s} chat={chat} />}{s.phase === 'tutorial' && <Tutorial s={s} />}
      {s.mode === 'zombie' ? <Suspense fallback={<p role="status">{t('ui.loading')}</p>}>{s.phase === 'countdown' && <div className="z-black" />}{s.phase === 'mission' && <ZombiePlay s={s} />}{s.phase === 'results' && <><ZombieEnd /><Coins s={s} /></>}</Suspense>
        : s.mode === 'fight' ? <>{s.phase === 'countdown' && <FightIntro s={s} />}{s.phase === 'mission' && <FightPlay s={s} />}{s.phase === 'results' && <><FightResults s={s} /><Coins s={s} /></>}</>
        : s.mode === 'sums' ? <>{s.phase === 'countdown' && <SumsRole s={s} />}{s.phase === 'mission' && <SumsPlay s={s} />}{s.phase === 'results' && <><SumsResults s={s} /><Coins s={s} /></>}</>
        : <>{s.phase === 'countdown' && <p key={time.secs} className="big-count">{Math.max(1, time.secs)}</p>}{s.phase === 'question' && <Question key={s.round} s={s} {...time} />}{s.phase === 'reveal' && <Reveal key={s.round} s={s} />}{s.phase === 'results' && <><Results s={s} /><Coins s={s} /></>}</>}</main>
    {leave && <Confirm text={t('lob.leaveAsk')} yes={t('lob.leave')} onNo={() => setLeave(false)} onYes={async () => { await send('player:leave'); seat.set('player', null); go('/'); }} />}</div>;
}
