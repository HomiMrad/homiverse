import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CHAT_COUNT, isTeamMode, REVEAL_OK_MS, REVEAL_WRONG_MS } from '../../../shared/modes.ts';
import type { ActionOption, Answer, PlayerSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { AvatarEditor } from '../components/AvatarEditor.tsx';
import { Icon, RES_ICON, Shape } from '../components/Creatures.tsx';
import { Confirm, ErrorNote, LangSwitch, Logo, MathText, Modal, Prefs, Timer } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { play, seat, send, useCountdown, useRoom, useWakeLock } from '../lib.ts';
import { Backdrop, Island } from '../scenes/Scenes.tsx';
import { answerText, Badges, Hearts, Podium, SoloScene, teamKey, TeamScene, TeamWinner } from './HostRoom.tsx';

const LETTERS = ['A', 'B', 'C', 'D'];
type P = { s: PlayerSnapshot };

/** Phones often have no minus key on the number keyboard, so the game brings its own. */
function Keypad({ send: go, busy }: { send(n: number): void; busy: boolean }) {
  const { t, lang } = useI18n(), [v, set] = useState(''), sep = lang === 'cs' ? ',' : '.', value = Number(v.replace(',', '.')), ok = /\d/.test(v) && Number.isFinite(value);
  const key = (k: string) => set((x) => (k === '-' ? (x.startsWith('-') ? x.slice(1) : `-${x}`) : k === '<' ? x.slice(0, -1) : k === '.' ? (/[.,]/.test(x) ? x : `${/\d/.test(x) ? x : `${x}0`}${sep}`) : x.replace(/\D/g, '').length >= 9 ? x : x + k));
  const enter = () => { if (ok && !busy) go(value); };
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.target as Element).closest?.('dialog,input')) return; if (/^\d$/.test(e.key)) key(e.key); else if (e.key === '-' || e.key === '−') key('-'); else if (e.key === ',' || e.key === '.') key('.'); else if (e.key === 'Backspace') key('<'); else if (e.key === 'Enter') { e.preventDefault(); enter(); } }; document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f); });
  return <div className="keypad"><output aria-label={t('q.yourNumber')} aria-live="polite">{v.replace('-', '−') || ' '}</output><div>{['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" onClick={() => key(k)}>{k}</button>)}<button type="button" className="fn" aria-label={t('q.sign')} onClick={() => key('-')}>+/−</button><button type="button" onClick={() => key('0')}>0</button><button type="button" className="fn" aria-label={t('q.comma')} onClick={() => key('.')}>{sep}</button></div><div className="keypad-go"><button type="button" className="btn ghost" aria-label={t('q.erase')} onClick={() => key('<')}>⌫</button><button type="button" className="btn primary big" disabled={!ok || busy} onClick={enter}>{t('q.send')}</button></div></div>;
}
function Question({ s, secs, part }: P & { secs: number; part: number }) {
  const { t, l } = useI18n(), q = s.question!, [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), me = s.me;
  const go = async (answer: Answer) => { if (busy) return; setBusy(true); const r = await send('player:answer', { round: s.round, answer }); if (!r.ok) { setBusy(false); if (r.error !== 'already_answered') setError(r.error); } };
  if (me.answered) return <div className="wait"><Avatar a={me.avatar} size={150} className="bob" /><h1>{t(me.answer === null ? 'lob.in' : 'pg.sent')}</h1><p>{t(me.answer === null ? 'pg.late' : 'pg.sentHint')}</p></div>;
  return <div className="pq"><div className="qv-top"><div><p className="q-no">{t('q.of', { n: s.round, m: s.rounds })}</p><Badges s={s} /></div><Timer secs={secs} part={part} label={t('q.timeLeft')} /></div><h1 className="q-text"><MathText>{l(q.text)}</MathText></h1>{q.storm && <p className="q-hint">{t('q.stormHint')}</p>}
    {q.type === 'number' ? <Keypad send={go} busy={busy || s.paused} /> : <div className={`opts n${q.type === 'choice' ? 4 : 2}`}>{q.type === 'choice' ? q.options!.map((o, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy || s.paused} onClick={() => go(i)}><i aria-hidden>{LETTERS[i]}</i><MathText>{l(o)}</MathText></button>) : [true, false].map((v, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy || s.paused} onClick={() => go(v)}>{t(v ? 'q.true' : 'q.false')}</button>)}</div>}<ErrorNote code={error} /></div>;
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
  if (over) return <div className="wait"><Avatar a={s.me.avatar} size={150} className="bob" /><h1>{t(ok ? 'pg.correct' : 'pg.nextUp')}</h1><p role="status">{t('pg.nextSoon')}</p></div>;
  return <div className={`rv ${ok ? 'ok' : 'nok'}`}><Avatar a={s.me.avatar} size={120} className={ok ? 'jump' : ''} /><h1>{t(ok ? 'pg.correct' : x?.answered ? 'pg.wrong' : 'pg.noAnswer')}</h1>{ok ? <p className="gain"><b>{t('pg.points', { n: num(x!.points) })}</b></p> : <p className="right-is"><small>{t('q.correctIs')}</small><b><MathText>{answerText(s, l, num, t)}</MathText></b></p>}
    {!!x?.resource && <p className="gain"><Icon id={RES_ICON[s.mode]} size={28} /><b>+{x.resource}</b> {t(`resrc.${s.mode}`)}</p>}{s.me.outcome && <p className="outcome">{event('ev', s.me.outcome, s.mode)}</p>}{s.me.streak > 1 && <p>{t('pg.streak', { n: s.me.streak })}</p>}{s.reveal && l(s.reveal.explanation) && <p className="explain"><MathText>{l(s.reveal.explanation)}</MathText></p>}</div>;
}
function useOptionText() {
  const { t } = useI18n();
  return (o: ActionOption): [string, string, string | null] => {
    const [k, x] = o.id.split(':'), i = (o.info ?? {}) as Record<string, number>, K = (s: string) => t(s as Key);
    switch (k) {
      case 'build': return [t('act.build', { x: K(`part6.${x}`) }), o.info?.locked ? t('act.locked') : `${t('act.progress', { a: i.have, b: i.need })}. ${K(`partFx.${x}`)}`, 'energy'];
      case 'charge': return [t('act.charge'), t('act.chargeFx'), 'energy']; case 'grow': return [t('act.grow', { x: K(`area.${x}`) }), i.level >= i.max ? t('act.growMax') : t('act.growFx', { l: i.level, m: i.max, n: i.need - i.have }), x === 'flora' ? 'leaf' : x === 'water' ? 'spring' : 'goldenegg'];
      case 'scout': return [t('act.scout'), t('act.scoutFx', { a: i.have, b: i.need }), 'starfossil']; case 'firewall': return [t('act.firewall'), t('act.firewallFx', { n: i.layers }), 'shield']; case 'challenge': return [t('act.challenge'), t('act.challengeFx'), 'token']; case 'investigate': return [t('act.investigate'), t('act.investigateFx'), 'map']; case 'audit': return [t('act.audit'), t('act.auditFx'), 'map']; case 'bank': return [t('act.bank'), t('act.bankFx', { n: i.gain }), 'coin'];
      case 'explore': return [t('act.explore'), t('act.exploreFx'), 'map']; case 'buy': return [t('act.buy', { x: K(`build.${x}`) }), K(`buildFx.${x}`), x]; case 'invite': return [t('act.invite', { x: K(`biome.${x}`) }), t('act.inviteFx', { a: i.have, b: i.max }), 'leaf']; case 'expand': return [t('act.expand', { x: K(`biome.${x}`) }), t('act.expandFx', { l: i.level }), 'leaf']; case 'ranger': return [t('act.ranger'), t('act.rangerFx', { n: i.rangers }), 'ranger'];
      default: return [t('act.save'), t('act.saveFx'), null];
    }
  };
}
function Action({ s, secs, part }: P & { secs: number; part: number }) {
  const { t, event } = useI18n(), me = s.me, text = useOptionText(), [target, setTarget] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), team = isTeamMode(s.mode);
  const go = async (option: string, to?: string | number) => { if (busy) return; setBusy(true); setError(null); const r = await send('player:act', { round: s.round, option, target: to }); setBusy(false); setTarget(null); if (!r.ok && r.error !== 'already_acted') setError(r.error); };
  const top = <div className="qv-top"><h1>{t(me.acted ? 'pg.moveDone' : 'pg.yourMove')}</h1><Timer secs={secs} part={part} label={t('q.timeLeft')} /></div>, scene = team ? <TeamScene mode={s.mode} team={me.team!} data={s.teams![me.team!].data} /> : <SoloScene mode={s.mode} data={me.data} season={s.season} />;
  if (me.acted) return <div className="act">{top}{me.outcome && <p className="outcome" role="status">{event('ev', me.outcome, s.mode)}</p>}<div className="my-scene">{scene}</div><p>{t('pg.waitMove')}</p></div>;
  if (me.puzzle) { const z = me.puzzle, row = (q: number[]) => q.map((n, i) => <Shape key={i} n={n} size={32} />); return <div className="act">{top}<section className="puzzle"><h2>{t(`pz.${z.kind}`)}</h2><p className="code" role="img" aria-label={z.sequence.map((n) => t(`shape.${n}` as Key)).join(', ')}>{row(z.sequence)}{z.kind === 'next' && <b>?</b>}</p><div className="pz-opts">{z.options.map((o, i) => <button key={i} type="button" disabled={busy} aria-label={`${t('pz.option', { n: i + 1 })}: ${o.map((n) => t(`shape.${n}` as Key)).join(', ')}`} onClick={() => go('solve', i)}>{row(o)}</button>)}</div></section><ErrorNote code={error} /></div>; }
  const chosen = me.options.find((o) => o.id === target);
  if (chosen) return <div className="act">{top}<h2>{t(chosen.id === 'explore' ? 'pg.pickTile' : 'pg.pickTarget')}</h2>{chosen.id === 'explore' ? <Island data={me.data} pick={(i) => go('explore', String(i))} /> : <div className="targets">{chosen.targets!.map((x) => <button key={x.id} type="button" disabled={busy} onClick={() => go(chosen.id, x.id)}><Avatar a={x.avatar!} size={72} /><b>{x.label}</b></button>)}</div>}<button type="button" className="btn ghost" onClick={() => setTarget(null)}>{t('ui.back')}</button></div>;
  return <div className="act">{top}{s.mode === 'wild' && s.season && <p className="q-hint">{t('pg.season', { s: t(`season.${s.season}` as Key) })}. {t('pg.seasonHint', { b: t(`biome.${s.season}` as Key) })}</p>}<ErrorNote code={error} /><div className="my-scene">{scene}</div>
    <ul className="moves">{me.options.map((o) => { const [name, fx, icon] = text(o); return <li key={o.id}><button type="button" disabled={!o.enabled || busy || s.paused} className={o.id === 'save' ? 'save' : ''} onClick={() => (o.targets ? setTarget(o.id) : go(o.id))}>{icon && <Icon id={icon} size={36} />}<span><b>{name}</b><small>{fx}</small></span>{o.cost > 1 && <em aria-label={t('pg.costs', { n: o.cost })}><Icon id={RES_ICON[s.mode]} size={18} />{o.cost}</em>}</button></li>; })}</ul></div>;
}
function Lobby({ s, chat }: P & { chat: { id: number; nick: string; msg: number; playerId: string }[] }) {
  const { t } = useI18n(), [edit, setEdit] = useState(false), [a, setA] = useState(s.me.avatar), [error, setError] = useState<string | null>(null), [cool, setCool] = useState(false);
  const say = async (msg: number) => { setCool(true); setTimeout(() => setCool(false), 1100); const r = await send('player:chat', { msg }); setError(r.ok ? null : r.error); };
  return <div className="plobby"><section className="me-card"><Avatar a={s.me.avatar} size={150} className="bob" /><h1>{s.me.nick}</h1><p>{t('lob.wait')}</p>{s.me.team !== null && <p className={`team-tag t${s.me.team}`}>{t('lob.yourTeam', { team: t(teamKey(s.mode, s.me.team)) })}</p>}<p className="small-info">{t(`mode.${s.mode}`)}, {t('room.pin')} {s.pin}</p><button type="button" className="btn small" onClick={() => { setA(s.me.avatar); setEdit(true); }}>{t('av.edit')}</button></section>
    {s.settings.chat && <section className="chat"><h2>{t('lob.chat')}</h2><ul className="chat-log" aria-live="polite">{chat.slice(-5).map((m) => <li key={m.id} className={m.playerId === s.me.id ? 'mine' : ''}><b>{m.nick}</b> {t(`chat.${m.msg}` as Key)}</li>)}</ul><div className="chat-btns">{Array.from({ length: CHAT_COUNT }, (_, i) => <button key={i} type="button" disabled={cool} onClick={() => say(i)}>{t(`chat.${i}` as Key)}</button>)}</div><ErrorNote code={error} /></section>}
    <section><h2>{t('room.players')} <span className="num-pill">{s.playerCount}</span></h2><ul className="crowd small">{s.players.map((p) => <li key={p.id} className={p.connected ? '' : 'off'}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b></li>)}</ul></section>
    {edit && <Modal wide title={t('av.title')} onClose={() => setEdit(false)}><AvatarEditor a={a} set={setA} /><div className="row end"><button type="button" className="btn primary" onClick={async () => { await send('player:avatar', { avatar: a }); setEdit(false); }}>{t('ui.save')}</button></div></Modal>}</div>;
}
function Tutorial({ s }: P) {
  const { t } = useI18n(), [i, set] = useState(1), ready = () => void send('player:ready');
  if (s.me.ready) return <div className="wait"><Avatar a={s.me.avatar} size={150} className="bob" /><h1>{t(`mode.${s.mode}`)}</h1><p role="status">{t('tut.waiting')}</p></div>;
  return <div className="ptut"><h1>{t('tut.title')}: {t(`mode.${s.mode}`)}</h1>{s.me.team !== null && <p className={`team-tag t${s.me.team}`}>{t('lob.yourTeam', { team: t(teamKey(s.mode, s.me.team)) })}</p>}<p className="tut-card" key={i}><Icon id={RES_ICON[s.mode]} size={48} /><span>{t(`tut.${s.mode}.${i}` as Key)}</span></p><p className="dots" aria-hidden>{[1, 2, 3].map((n) => <i key={n} className={n === i ? 'on' : ''} />)}</p><div className="row"><button type="button" className="btn ghost" onClick={ready}>{t('tut.skip')}</button><button type="button" className="btn primary big" onClick={() => (i < 3 ? set(i + 1) : ready())}>{t(i < 3 ? 'tut.next' : 'tut.done')}</button></div></div>;
}
function Results({ s }: P) {
  const { t, num } = useI18n();
  return <div className="presults"><TeamWinner s={s} /><section className="me-card"><Avatar a={s.me.avatar} size={130} className="jump" /><p>{t('res.you')}</p><h1>{t('pg.rank', { n: s.me.rank })}</h1><p>{t('side.points')}: <b>{num(s.me.score)}</b></p><p>{t('res.correct', { n: s.me.correct, m: s.round })}</p></section>{s.players.length > 1 && <Podium players={s.players.slice(0, 3)} />}<Link className="btn primary" to="/join" onClick={() => { void send('player:leave'); seat.set('player', null); }}>{t('res.newGame')}</Link></div>;
}
export function PlayerRoom() {
  const { t, num } = useI18n(), go = useNavigate(), { state: s, online, gone, chat } = useRoom('player'), [leave, setLeave] = useState(false), time = useCountdown(s?.remainingMs ?? null, s?.durationMs ?? null, !!s?.paused, s?.phase), last = useRef('');
  useWakeLock();
  useEffect(() => { if (!s) return; if (last.current && last.current !== s.phase) { if (s.phase === 'reveal') { play(s.me.last?.correct ? 'correct' : 'wrong'); navigator.vibrate?.(s.me.last?.correct ? 40 : [30, 60, 30]); } if (s.phase === 'countdown') play('start'); if (s.phase === 'results') play('end'); scrollTo({ top: 0 }); } last.current = s.phase; }, [s?.phase]);
  if (gone) return <div className="center-page"><Logo /><ErrorNote code={gone} /><Link className="btn primary" to="/join">{t('join.title')}</Link></div>;
  if (!s) return <div className="center-page"><Logo /><p role="status">{online ? t('ui.loading') : t('pg.reconnect')}</p></div>;
  const playing = !['lobby', 'tutorial', 'results'].includes(s.phase);
  return <div className={`phone m-${s.mode} ph-${s.phase}`}><Backdrop mode={s.mode} /><header className="phone-top">{playing ? <><Avatar a={s.me.avatar} size={42} /><p className="who"><b>{s.me.nick}</b><span>{t('pg.rank', { n: s.me.rank })}, {num(s.me.score)}</span></p>{s.me.hearts !== null && <Hearts n={s.me.hearts} />}<p className="res" aria-label={`${t(`resrc.${s.mode}`)}: ${s.me.resource}`}><Icon id={RES_ICON[s.mode]} size={24} /><b>{s.me.resource}</b></p></> : <><Logo size={18} /><span className="grow" /><LangSwitch /></>}<Prefs />{s.phase !== 'results' && <button type="button" className="icon-btn" aria-label={t('lob.leave')} title={t('lob.leave')} onClick={() => setLeave(true)}><svg viewBox="0 0 24 24" width="20" aria-hidden><path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9" fill="none" stroke="currentColor" strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" /></svg></button>}</header>
    {(!online || s.paused || s.hostAway) && <p className="strip" role="status">{t(!online ? 'pg.reconnect' : s.hostAway ? 'pg.hostAway' : 'ctl.paused')}</p>}{s.me.out && playing && <p className="strip out">{t('pg.out')}</p>}
    <main id="main">{s.phase === 'lobby' && <Lobby s={s} chat={chat} />}{s.phase === 'tutorial' && <Tutorial s={s} />}{s.phase === 'countdown' && <p key={time.secs} className="big-count">{Math.max(1, time.secs)}</p>}{s.phase === 'question' && <Question key={s.round} s={s} {...time} />}{s.phase === 'reveal' && <Reveal key={s.round} s={s} />}{s.phase === 'action' && <Action key={s.round} s={s} {...time} />}{s.phase === 'results' && <Results s={s} />}</main>
    {leave && <Confirm text={t('lob.leaveAsk')} yes={t('lob.leave')} onNo={() => setLeave(false)} onYes={async () => { await send('player:leave'); seat.set('player', null); go('/'); }} />}</div>;
}
