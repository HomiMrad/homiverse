import { useEffect, useRef } from 'react';
import { DAY_MS, MAX_LIGHTS, NIGHTS, PARTS, PLACES, REWIND_MS, TELEGRAPH_MS, type CityD, type CrewBoard, type CrewState, type CrewStats, type LoopD, type RobotD } from '../../../shared/crew.ts';
import type { HostSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { MathText } from '../components/ui.tsx';
import type { Key } from '../i18n/cs.ts';
import { useI18n } from '../i18n/index.tsx';
import { play } from '../lib.ts';
import { Bolt, Bulb, CityScene, LoopScene, PART_COLOR, PartIcon, PLACE_COLOR, RobotScene } from './art.tsx';
import { clock, useCrew } from './useCrew.ts';

type M = 'robot' | 'loop' | 'blackout';
const SOUND: Record<string, Parameters<typeof play>[0]> = { full: 'pickup', swing: 'jump', punch: 'slam', perfect: 'slam', whiff: 'wrong', fire: 'alarm', stomp: 'alarm', guard: 'pickup', block: 'zap', dodge: 'jump', hit: 'hurt', swap: 'meeting', rewind: 'portal', morning: 'start', dusk: 'start', unit: 'tick', vote: 'meeting', storm: 'zap', won: 'end', lost: 'eject' };
const SAY = ['fire', 'stomp', 'punch', 'perfect', 'whiff', 'swing', 'block', 'dodge', 'hit', 'swap'];

function RobotHost({ s, st, ms }: { s: HostSnapshot; st: CrewState<RobotD>; ms: number }) {
  const { t } = useI18n(), d = st.d, said = useRef({ key: 'start', n: -1 }), power = TELEGRAPH_MS[{ easy: 0, medium: 1, hard: 2 }[s.settings.fight?.boss ?? 'medium']], byId = new Map(s.players.map((p) => [p.id, p]));
  // small things, such as a charged part, do not wipe the last message
  if (SAY.includes(st.fx) && st.fxN !== said.current.n) said.current = { key: st.fx, n: st.fxN };
  const key = st.winner ? st.winner : d.attack && !d.attack.guarded ? d.attack.kind : d.punch ? 'swing' : said.current.key;
  return <div className="crew-host ch-robot"><div className="ch-stage"><RobotScene d={d} fx={st.fx} n={st.fxN} />
    <div className="ch-hp">{([['robot.robot', d.robot, '#7BE495'], ['robot.monster', d.monster, '#C78BFF']] as [Key, number, string][]).map(([k, n, c]) => <div key={k}><b>{t(k)}</b><i><u style={{ width: `${n}%`, background: c }} /></i><span>{n}</span></div>)}</div>
    <p className={`ch-say k-${key}`} role="status" key={key}>{t((st.winner ? `crew.${st.winner === 'class' ? 'win' : 'lost'}.robot` : `robot.say.${key}`) as Key)}</p>
    {d.attack && <i className={`ch-warn ${d.attack.guarded ? 'safe' : ''}`} aria-hidden><u style={{ width: `${Math.max(0, ((d.attack.left - ms) / power) * 100)}%` }} /></i>}</div>
    <ul className="ch-parts">{PARTS.map((p) => { const who = d.crew.filter((c) => c[1] === p).map((c) => byId.get(c[0])).filter((x) => !!x); return <li key={p} className={d.charge[p] >= 100 ? 'full' : ''} style={{ ['--pc' as string]: PART_COLOR[p] }}><PartIcon part={p} size={58} /><div><b>{t(`robot.part.${p}`)}</b><i className="charge"><u style={{ width: `${d.charge[p]}%` }} /></i><small>{d.charge[p] >= 100 ? t('robot.ready') : t('robot.charge', { n: d.charge[p] })}</small></div><p className="faces">{who.length ? who.slice(0, 16).map((x) => <Avatar key={x.id} a={x.avatar} size={34} scene={false} />) : <em>{t('robot.auto')}</em>}</p></li>; })}</ul></div>;
}
function LoopHost({ s, st, left }: { s: HostSnapshot; st: CrewState<LoopD>; left: number }) {
  const { t, l, num } = useI18n(), d = st.d, back = st.stage === 'rewind', p = back ? Math.max(0, Math.min(1, (left - 1500) / (REWIND_MS - 3500))) : st.stage === 'end' ? 1 : 1 - left / DAY_MS, byId = new Map(s.players.map((x) => [x.id, x])), h = d.hardest;
  return <div className="crew-host ch-loop"><div className="ch-stage"><LoopScene p={p} back={back} />
    <p className="ch-tag">{t('loop.day', { n: d.loop, m: d.loops })}</p>{!back && <p className={`ch-clock ${left < 10000 ? 'low' : ''}`}>{Math.ceil(left / 1000)}</p>}
    {back && <div className="ch-card side" role="status"><h1>⟲ {t('loop.rewind')}</h1>{h ? <><p className="k">{t('loop.hardest')} · {t('loop.missed', { n: h.wrong })}</p><h2><MathText>{l(h.text)}</MathText></h2><p className="a"><MathText>{l(h.answer)}</MathText></p>{l(h.explanation) && <p><MathText>{l(h.explanation)}</MathText></p>}</> : <p className="a">{t('loop.noMiss')}</p>}</div>}</div>
    <div className="ch-row"><div className="ch-goal"><b>{t('loop.class', { n: num(d.done), m: num(d.total) })}</b><i><u style={{ width: `${(100 * d.done) / Math.max(1, d.total)}%` }} /></i><small>{t('loop.twice')}</small></div>
      <ul className="ch-people" aria-label={t('loop.who')}>{[...d.crew].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([id, n]) => { const x = byId.get(id); return x && <li key={id} className={n ? '' : 'done'} title={x.nick}><Avatar a={x.avatar} size={40} scene={false} /><b>{n || '✓'}</b></li>; })}</ul></div></div>;
}
function CityHost({ st, left }: { st: CrewState<CityD>; left: number }) {
  const { t } = useI18n(), d = st.d, storm = st.stage === 'storm' || st.stage === 'end', vote = st.stage === 'vote';
  return <div className="crew-host ch-city"><div className="ch-stage"><CityScene d={d} stage={st.stage} n={d.night} />
    <p className="ch-tag">{t('city.night', { n: d.night, m: NIGHTS })}</p>{st.stage !== 'end' && <p className={`ch-clock ${left < 6000 ? 'low' : ''}`}>{Math.ceil(left / 1000)}</p>}
    <div className="ch-power"><h1>{t(storm ? 'city.storm' : vote ? 'city.vote' : 'city.power')}</h1><p className="units" role="img" aria-label={t('city.units', { n: d.units })}>{Array.from({ length: 12 }, (_, i) => <Bolt key={i} size={30} on={i < d.units} />)}<b>{d.units}</b></p>{vote && <p>{t('city.voted', { n: d.voted, m: d.voters })}</p>}</div></div>
    <ul className="ch-places">{PLACES.map((p, i) => { const x = d.change?.[i] ?? 0, need = d.bolts[i], gets = d.share[i], dark = !d.lights[i]; return <li key={p} className={`${dark ? 'dark' : ''} ${storm ? (x < 0 ? 'down' : x > 0 ? 'up' : '') : ''}`} style={{ ['--pc' as string]: PLACE_COLOR[p] }}><div className="ch-top"><b>{t(`city.${p}`)}</b><span role="img" aria-label={t('city.lights', { n: d.lights[i] })}>{dark ? <em>{t('city.dark')}</em> : Array.from({ length: MAX_LIGHTS }, (_, k) => <Bulb key={k} on={k < d.lights[i]} size={28} />)}</span></div>
      <p className="need">{dark && !storm ? t('city.repair') : <><span>{t('city.need', { n: need })}</span>{Array.from({ length: need }, (_, k) => <Bolt key={k} size={22} />)}{storm && d.surprise === i && <strong>+<Bolt size={22} /> {t('city.surprise')}</strong>}</>}</p>
      {(vote || storm) && <p className={`gets ${gets >= need ? 'ok' : 'low'}`}>{t('city.gets', { n: gets })}</p>}{storm && <p className="res">{x > 0 ? t('city.up', { n: x }) : x < 0 ? t('city.down', { n: -x }) : t('city.same')}</p>}</li>; })}</ul><p className="ch-rule">{t('city.rule')}</p></div>;
}
export function CrewHost({ s }: { s: HostSnapshot }) {
  const b = s.board as CrewBoard | null, { state, ms, left } = useCrew<any>(b?.state ?? null, s.paused), last = useRef<number | undefined>(undefined);
  useEffect(() => { if (!state) return; if (last.current !== undefined && last.current !== state.fxN && SOUND[state.fx]) play(SOUND[state.fx]); last.current = state.fxN; }, [state?.fxN]);
  if (!state?.stage) return null;
  return s.mode === 'robot' ? <RobotHost s={s} st={state} ms={ms} /> : s.mode === 'loop' ? <LoopHost s={s} st={state} left={left} /> : <CityHost st={state} left={left} />;
}
/** praise for different things, never the same person twice while there is somebody else */
function awards(stats: Record<string, CrewStats>, m: M) {
  const used = new Set<string>(), list: { key: Key; sub: Key; get: (x: CrewStats) => number }[] = [{ key: 'crew.brain', sub: 'crew.right', get: (x) => x.right }, m === 'loop' ? { key: 'crew.helper', sub: 'crew.help', get: (x) => x.help } : { key: 'crew.hands', sub: `crew.acts.${m}`, get: (x) => (m === 'robot' ? x.acts : 0) }, { key: 'crew.never', sub: 'crew.neverSub', get: (x) => x.right + x.wrong }];
  return list.map((a) => { const top = Object.entries(stats).filter(([id, x]) => a.get(x) > 0 && !used.has(id)).sort((x, y) => a.get(y[1]) - a.get(x[1]))[0]; if (!top) return null; used.add(top[0]); return { ...a, id: top[0], n: a.get(top[1]) }; }).filter((x) => !!x);
}
export function CrewHostResults({ s }: { s: HostSnapshot }) {
  const { t, num } = useI18n(), b = s.board as CrewBoard | null, m = s.mode as M; if (!b) return null;
  const won = b.state.winner === 'class', stats = b.stats ?? {}, byId = new Map(s.players.map((p) => [p.id, p])), list = [...s.players].sort((x, y) => x.nick.localeCompare(y.nick)), cols: { k: keyof CrewStats; label: Key }[] = [{ k: 'right', label: 'crew.right' }, m === 'loop' ? { k: 'help', label: 'crew.help' } : { k: 'acts', label: `crew.acts.${m}` }];
  return <div className={`fight-host-res crew-hres ${won ? 'won' : 'lost'}`}><div className="fhr-inner"><h1 className="win">{t(`crew.${won ? 'win' : 'lost'}.${m}`)}</h1><p className="why">{t(`crew.${won ? 'winSub' : 'lostSub'}.${m}`)} {t('crew.time', { t: clock(b.seconds * 1000) })}</p>
    <ul className="awards">{awards(stats, m).map((a) => { const p = byId.get(a.id); return p && <li key={a.key}><Avatar a={p.avatar} size={70} className="bob" /><b>{t(a.key)}</b><span>{p.nick}</span><small>{t(a.sub)}: {num(a.n)}</small></li>; })}</ul>
    <h2>{t('fight.classPart')}</h2><table className="fight-table"><thead><tr><th scope="col">{t('side.player')}</th>{cols.map((c) => <th key={c.k} scope="col">{t(c.label)}</th>)}</tr></thead><tbody>{list.map((p) => <tr key={p.id}><td><span className="who"><Avatar a={p.avatar} size={30} /><b>{p.nick}</b></span></td>{cols.map((c) => <td key={c.k}>{num(stats[p.id]?.[c.k] ?? 0)}</td>)}</tr>)}</tbody></table></div></div>;
}
