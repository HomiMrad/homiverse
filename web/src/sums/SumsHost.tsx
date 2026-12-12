import { useEffect, useRef, useState } from 'react';
import type { SumsBoard } from '../../../shared/sums.ts';
import type { HostSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { live, play } from '../lib.ts';
import { Ejection, phraseText, RoleList } from './SumsPlayer.tsx';
import { SumsMap } from './SumsMap.tsx';

const fmt = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The big screen never shows where anybody is: it shows the ship, the repairs, the alarms and the meetings. */
export function SumsHost({ s }: { s: HostSnapshot }) {
  const { t, event } = useI18n(), [b, setB] = useState<SumsBoard | null>(s.board as SumsBoard | null), last = useRef<SumsBoard | null>(null);
  useEffect(() => { if (s.board) setB(s.board as SumsBoard); }, [s.board]);
  useEffect(() => { const sock = live(), on = (x: SumsBoard) => setB(x); sock.on('sumsBoard', on); return () => { sock.off('sumsBoard', on); }; }, []);
  useEffect(() => {
    const p = last.current; last.current = b;
    if (!p || !b) return;
    if ((!p.lights && b.lights) || (p.reactor === null && b.reactor !== null)) play('alarm');
    if (p.stage !== 'meeting' && b.stage === 'meeting') play('meeting');
  }, [b]);
  if (s.phase === 'countdown') return <div className="sums-host intro"><h1>{t('sums.rolesHost')}</h1><p>{t('sums.rolesHostSub')}</p><ul className="crowd">{s.players.map((p) => <li key={p.id}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b></li>)}</ul></div>;
  if (!b) return null;
  const byId = new Map(s.players.map((p) => [p.id, p])), nick = (id: string) => byId.get(id)?.nick ?? '?';
  const m = b.meeting, out = (id: string) => b.dead.includes(id) || b.ejected.includes(id);
  return <div className={`sums-host ${b.reactor !== null ? 'alarm' : ''} ${b.lights ? 'dark' : ''}`}>
    <div className="sh-top"><div className="bar big"><span className="bar-label">{t('sums.repair')}</span><i><u style={{ width: `${Math.round(b.progress * 100)}%` }} /></i><b>{Math.round(b.progress * 100)} %</b></div><p className="clock big">{fmt(b.left)}</p></div>
    {b.reactor !== null && <p className="banner danger big" role="alert">{t('sums.reactorHost', { t: fmt(b.reactor) })}</p>}
    {b.lights && <p className="banner warn big">{t('sums.lightsHost')}</p>}
    <div className="sh-main">
      {m?.result ? <div className="meeting result"><Ejection s={s} v={{ meeting: m }} /></div>
        : m ? <div className="meeting host"><header><h1>{m.body ? t('sums.bodyFound', { nick: nick(m.body) }) : t('sums.emergencyBy', { nick: nick(m.by) })}</h1><p className="clock">{m.talkLeft > 0 ? t('sums.talk', { n: Math.ceil(m.talkLeft / 1000) }) : t('sums.voteNow', { n: Math.ceil(m.endsIn / 1000) })}</p></header>
          <ul className="crew">{s.players.map((p) => { const v = m.votes.find((x) => x.id === p.id); return <li key={p.id} className={`${out(p.id) || !v ? 'out' : ''} ${p.id === m.by ? 'caller' : ''}`}><div><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b>{v?.voted && <i className="voted">{t('sums.voted')}</i>}{(out(p.id) || !v) && <i className="x">✕</i>}</div></li>; })}</ul>
          <ul className="m-chat-big" aria-live="polite">{m.chat.slice(-6).map((c) => <li key={c.id}><Avatar a={byId.get(c.from)?.avatar ?? s.players[0].avatar} size={36} /><b>{nick(c.from)}:</b> {phraseText(t, c, nick)}</li>)}</ul></div>
        : <SumsMap size={b.ship} big dark={b.lights} lights={b.lights} reactor={b.reactor !== null} />}
      <aside className="sh-crew"><h2>{t('sums.crew')}</h2><p className="small">{t('sums.amongYou', { n: b.physCount })}</p><ul>{s.players.map((p) => <li key={p.id} className={out(p.id) ? 'out' : ''}><Avatar a={p.avatar} size={40} /><b>{p.nick}</b>{b.ejected.includes(p.id) ? <small>{t('sums.ejectedTag')}</small> : b.dead.includes(p.id) ? <small>{t('sums.deadTag')}</small> : null}</li>)}</ul>
        <ul className="feed">{s.events.filter((e) => e.key.startsWith('sums.')).slice(-4).map((e) => <li key={e.id}>{event('log', e, s.mode)}</li>)}</ul></aside>
    </div>
  </div>;
}
export function SumsHostResults({ s }: { s: HostSnapshot }) {
  const { t } = useI18n(), b = s.board as SumsBoard | null;
  if (!b) return null;
  return <div className="sums-host-res"><h1 className={`win ${b.winner ?? ''}`}>{b.winner ? t(b.winner === 'math' ? 'sums.mathWin' : 'sums.physWin') : t('res.title')}</h1>{b.why && <p className="why">{t(`sums.why.${b.why}` as Key)}</p>}<RoleList players={s.players} roles={b.roles ?? {}} /></div>;
}
