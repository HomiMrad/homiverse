import { Rider } from '../components/Rides.tsx';
import { Admin } from '../fight/Admin.tsx';
import type { ReactNode } from 'react';
import { LOCKS, nextSpecial, planetAt, PLANETS } from '../../../shared/modes.ts';
import type { HostSnapshot, ModeId, PlayerSnapshot, PublicPlayer, Snapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Animal, Dino, Icon, UNIT_ICON } from '../components/Creatures.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';

export const teamKey = (m: ModeId, t: number) => `team.${m}.${t}` as Key;
const PACK_ANIMAL = ['lynx', 'arcticfox'];
const RANK_COLORS = ['#FFC629', '#C7D3E0', '#E6A05C', '#B79CFF', '#5CF2D6'];
const pct = (n: number, of: number) => `${Math.max(0, Math.min(100, (100 * n) / Math.max(1, of)))}%`;

/** A number with the icon of what the mode counts. */
export function Unit({ mode, n, size = 22 }: { mode: ModeId; n: number; size?: number }) {
  const { t, num } = useI18n();
  return <span className="unit"><Icon id={UNIT_ICON[mode]} size={size} /><span className="sr">{t(`unit.${mode}`)}: </span><b>{num(n)}</b></span>;
}
export function Moved({ n }: { n: number }) {
  const { t } = useI18n();
  if (!n) return null;
  return <span className={`moved ${n > 0 ? 'up' : 'down'}`}><span aria-hidden>{n > 0 ? '▲' : '▼'}{Math.abs(n)}</span><span className="sr">{t(n > 0 ? 'pg.up' : 'pg.down', { n: Math.abs(n) })}</span></span>;
}
export function TeamScore({ s, mine }: { s: Snapshot; mine?: 0 | 1 | null }) {
  const { t, num } = useI18n();
  if (!s.teams) return null;
  return <div className="team-score">{([0, 1] as const).map((n) => <p key={n} className={`team-head t${n} ${mine === n ? 'mine' : ''}`}><b>{t(teamKey(s.mode, n))}</b><span>{num(s.teams![n].score)}</span></p>)}</div>;
}

// ───────────── HomiQuiz ─────────────
function Leaders({ players, mode, n }: { players: PublicPlayer[]; mode: ModeId; n: number }) {
  return <ol className="leaders">{players.slice(0, n).map((p) => <li key={p.id} className={p.team === null ? '' : `t${p.team}`}><b className="rank">{p.rank}</b><Avatar a={p.avatar} size={44} scene={false} /><span className="nick">{p.nick}</span><Moved n={p.moved} /><Unit mode={mode} n={p.score} /></li>)}</ol>;
}

// ───────────── Starforge: Rocket Race ─────────────
function Planets({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  return <div className="planets" aria-hidden>{PLANETS.map((p, i) => <span key={p} className={`orb pl-${p}`} style={{ left: pct(i + 1, PLANETS.length) }}><i />{!compact && <small>{t(`planet.${p}`)}</small>}</span>)}</div>;
}
function Race({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t, num } = useI18n(), b = s.board as { track: number; racers: { id: string; dist: number; landed: number }[] }, at = new Map(b.racers.map((r) => [r.id, r]));
  if (s.teams) return <div className={`race teams ${compact ? 'compact' : ''}`} role="img" aria-label={([0, 1] as const).map((n) => `${t(teamKey(s.mode, n))}: ${num(s.teams![n].data.dist)} / ${num(b.track)}`).join(', ')}><Planets compact={compact} />
    {([0, 1] as const).map((n) => <div key={n} className={`lane t${n}`}><span className="lane-name">{t(teamKey(s.mode, n))}</span>{s.players.filter((p) => p.team === n).map((p) => <i key={p.id} className="dot" style={{ left: pct(at.get(p.id)?.dist ?? 0, b.track) }} />)}<span className="rocket big" style={{ left: pct(s.teams![n].data.dist, b.track) }}><Icon id="rocket" size={compact ? 40 : 64} /></span></div>)}</div>;
  const lanes = s.players.slice(0, compact ? 3 : 5), rest = s.players.slice(lanes.length);
  return <div className={`race ${compact ? 'compact' : ''}`} role="img" aria-label={lanes.map((p) => `${p.rank}. ${p.nick} ${num(p.score)}`).join(', ')}><Planets compact={compact} />
    {lanes.map((p) => { const r = at.get(p.id); return <div key={p.id} className={`lane ${r?.landed ? 'landed' : ''}`}><span className="lane-name">{p.rank}. {p.nick}</span><span className="rocket" style={{ left: pct(r?.dist ?? 0, b.track) }}><Icon id="rocket" size={compact ? 26 : 34} /><Avatar a={p.avatar} size={compact ? 30 : 40} scene={false} /></span></div>; })}
    {rest.length > 0 && <div className="lane pack">{rest.map((p) => <i key={p.id} className="dot" style={{ left: pct(at.get(p.id)?.dist ?? 0, b.track) }} />)}</div>}</div>;
}
function MyRace({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), d = s.me.data, team = s.teams && s.me.team !== null ? s.teams[s.me.team].data : null;
  return <div className="my-race"><div className="race mini" aria-hidden><Planets compact /><div className="lane">{d.behind && <i className="dot" style={{ left: pct(d.dist - d.behind.gap, d.track) }} />}{d.ahead && <i className="dot ahead" style={{ left: pct(d.dist + d.ahead.gap, d.track) }} />}<span className="rocket" style={{ left: pct(d.dist, d.track) }}><Icon id="rocket" size={34} /></span></div>{team && <div className="lane"><span className={`rocket team t${s.me.team}`} style={{ left: pct(team.dist, team.track) }}><Icon id="rocket" size={26} /></span></div>}</div>
    <p className="big-line">{d.landed ? t('sf.landedYou') : !d.ahead ? t('sf.leading') : t('sf.ahead', { nick: d.ahead.nick, n: num(d.ahead.gap) })}</p>
    {!d.landed && <p>{t('sf.toGo', { n: num(d.track - d.dist) })}</p>}{d.behind && <p>{t('sf.behind', { nick: d.behind.nick, n: num(d.behind.gap) })}</p>}
    <p className="small-info">{PLANETS[planetAt(d.dist, d.track) - 1] ? t(`planet.${PLANETS[planetAt(d.dist, d.track) - 1]}`) : ''}</p></div>;
}

// ───────────── Dino Dominion: Egg Rush ─────────────
function Eggs({ n, max = 14 }: { n: number; max?: number }) {
  const { num } = useI18n();
  return <span className="eggs" aria-hidden>{Array.from({ length: Math.min(n, max) }, (_, i) => <Icon key={i} id="egg" size={22} />)}{n > max && <b>+{num(n - max)}</b>}</span>;
}
function Trex({ s, host }: { s: Snapshot; host?: boolean }) {
  const { t, num } = useI18n(), now = !!s.question?.special, eaten = host ? (s as HostSnapshot).board?.eaten : null, left = nextSpecial(s.round, s.rounds);
  if (now) return <p className="trex now" role="status"><Dino id="thunderking" size={host ? 90 : 80} /><b>{s.phase === 'reveal' && host && eaten !== null ? `${t('dn.trexNow')} ${t('log.dn.trex', { n: num(eaten) })}` : t('dn.trexNow')}</b></p>;
  return <p className="trex"><Dino id="thunderking" size={host ? 60 : 46} /><span>{left === null ? t('dn.trexNone') : left === 1 ? t('dn.trexNext') : t('dn.trexIn', { n: left })}</span></p>;
}
function Nests({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t, num } = useI18n();
  return <div className={`nests ${compact ? 'compact' : ''}`}><Trex s={s} host />
    {s.teams ? <div className="two">{([0, 1] as const).map((n) => <div key={n} className={`nest big t${n}`}><h3>{t(teamKey(s.mode, n))}</h3><Eggs n={s.teams![n].data.eggs} max={compact ? 10 : 30} /><p>{t('dn.nest', { n: num(s.teams![n].data.eggs) })}</p></div>)}</div>
      : <ol className="nest-list">{s.players.slice(0, compact ? 4 : 6).map((p) => <li key={p.id} className="nest"><Avatar a={p.avatar} size={compact ? 36 : 54} scene={false} /><span className="nick">{p.rank}. {p.nick}</span><Eggs n={p.score} max={8} /><Unit mode="dino" n={p.score} /></li>)}</ol>}</div>;
}
function MyNest({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), d = s.me.data;
  return <div className="my-nest"><div className="nest"><Eggs n={d.eggs} max={20} /></div><p className="big-line">{t('dn.nest', { n: num(d.eggs) })}</p><Trex s={s} /></div>;
}

// ───────────── Cyber Vault: Heist ─────────────
export function Locks({ n, size = 30 }: { n: number; size?: number }) {
  const { t } = useI18n();
  return <span className="locks" role="img" aria-label={t('cy.locks', { n })}>{Array.from({ length: LOCKS }, (_, i) => <Icon key={i} id={i < n ? 'unlock' : 'lock'} size={size} />)}</span>;
}
function VaultDoor({ open, size = 200 }: { open: number; size?: number }) {
  return <svg viewBox="0 0 200 200" width={size} height={size} className="vault-door" aria-hidden><circle cx="100" cy="100" r="92" fill="#12323C" stroke="#5CF2D6" strokeWidth="6" /><circle cx="100" cy="100" r="64" fill="#0B222B" stroke="#1F6F78" strokeWidth="4" />
    {Array.from({ length: LOCKS }, (_, i) => { const a = (i / LOCKS) * Math.PI * 2 - Math.PI / 2, x = 100 + 78 * Math.cos(a), y = 100 + 78 * Math.sin(a); return <circle key={i} cx={x} cy={y} r="11" fill={i < open ? '#5CF2D6' : '#2F5560'} stroke={i < open ? '#fff' : '#1F6F78'} strokeWidth="3" className={i < open ? 'lit' : ''} />; })}
    <g className="dial" stroke="#FFC629" strokeWidth="8" strokeLinecap="round"><path d="M100 62v76M62 100h76" /></g><circle cx="100" cy="100" r="16" fill="#FFC629" /></svg>;
}
function Vault({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t, num } = useI18n(), b = s.board as { vault: number; jackpot: number; crackers: { id: string; locks: number }[] };
  const best = s.teams ? Math.max(s.teams[0].data.locks, s.teams[1].data.locks) : b.crackers[0]?.locks ?? 0;
  return <div className={`heist ${compact ? 'compact' : ''}`}><div className="vault-head"><VaultDoor open={best} size={compact ? 90 : 190} /><div><h3>{t('cy.vault', { n: b.vault })}</h3><p className="prize"><Icon id="coin" size={compact ? 24 : 34} />{t('cy.prize', { n: num(b.jackpot) })}</p></div></div>
    {s.teams ? <ul className="crackers">{([0, 1] as const).map((n) => <li key={n} className={`t${n}`}><b className="nick">{t(teamKey(s.mode, n))}</b><Locks n={s.teams![n].data.locks} size={compact ? 26 : 38} /></li>)}</ul>
      : b.crackers.length ? <><h4>{t('cy.closest')}</h4><ul className="crackers" aria-label={t('cy.closest')}>{b.crackers.slice(0, compact ? 2 : 4).map((c) => { const p = s.players.find((x) => x.id === c.id); return p && <li key={c.id}><Avatar a={p.avatar} size={compact ? 30 : 42} scene={false} /><span className="nick">{p.nick}</span><Locks n={c.locks} size={compact ? 20 : 28} /></li>; })}</ul></> : <p className="empty">{t('cy.nobody')}</p>}</div>;
}
function MyVault({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), d = s.me.data;
  return <div className="my-vault"><VaultDoor open={d.locks} size={150} /><Locks n={d.locks} size={36} /><p className="big-line">{t('cy.vault', { n: d.vault })}: {t('cy.prize', { n: num(d.jackpot) })}</p>{d.rival && <p>{t('cy.rival', { nick: d.rival.nick, n: d.rival.locks })}</p>}</div>;
}

// ───────────── Treasure Frontier: Island Grab ─────────────
const TILE = ['', 'beach', 'gold', 'treasure'];
function Island({ value, mark, label, small }: { value: number[]; mark: (i: number) => ReactNode; label: (i: number) => string; small?: boolean }) {
  const cols = Math.ceil(Math.sqrt(value.length * (small ? 1.3 : 1.9)));
  return <div className={`isle ${small ? 'small' : ''}`}><ul style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>{value.map((v, i) => <li key={i} className={`tile ${TILE[v]}`} aria-label={label(i)}>{mark(i)}</li>)}</ul></div>;
}
function IslandBoard({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t, num } = useI18n(), b = s.board as { owner: (string | null)[]; value: number[] }, byId = new Map(s.players.map((p) => [p.id, p]));
  const top = s.players.slice(0, 5), rank = new Map(top.map((p, i) => [p.id, i])), free = b.owner.filter((o) => !o).length;
  const color = (id: string) => { const p = byId.get(id); return s.teams ? (p?.team ? '#12608f' : '#b5401a') : RANK_COLORS[rank.get(id) ?? -1] ?? '#8C7FA3'; };
  return <div className={`island-board ${compact ? 'compact' : ''}`}><Island value={b.value} small={compact} label={(i) => { const o = b.owner[i], x = t(`tr.tile.${b.value[i]}` as Key); return o ? t('tr.owner', { x, nick: byId.get(o)?.nick ?? '' }) : t('tr.empty', { x }); }} mark={(i) => b.owner[i] && <i className="claim" style={{ background: color(b.owner[i]!) }} />} />
    <div className="isle-side"><p className="num-pill">{free ? t('tr.free', { n: num(free) }) : t('tr.isFull')}</p>{!compact && !s.teams && <><h4>{t('tr.owners')}</h4><ol className="owners">{top.map((p, i) => <li key={p.id}><i className="claim" style={{ background: RANK_COLORS[i] }} /><Avatar a={p.avatar} size={32} scene={false} /><span className="nick">{p.nick}</span><Unit mode="treasure" n={p.score} size={18} /></li>)}</ol></>}</div></div>;
}
function MyIsland({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), d = s.me.data, MARK = ['', 'mine', 'mate', 'other'];
  return <div className="my-island"><Island value={d.value} small label={(i) => t(`tr.tile.${d.value[i]}` as Key)} mark={(i) => d.map[i] > 0 && <i className={`claim ${MARK[d.map[i]]}`} />} /><p className="big-line">{t('tr.mine', { n: num(d.tiles) })}{d.chests > 0 && `, ${t('tr.chests', { n: num(d.chests) })}`}</p><p>{d.free ? t('tr.free', { n: num(d.free) }) : t('tr.isFull')}</p></div>;
}

// ───────────── Wild Kingdom: Pack Hunt ─────────────
function Pack({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t } = useI18n(), alpha = s.players.find((p) => p.id === (s.board as { alpha: string | null }).alpha);
  return <div className={`pack ${compact ? 'compact' : ''}`}>{s.question?.special && <p className="moon" role="status"><span className="moon-disc" aria-hidden />{t('special.wild')}</p>}
    <div className="alpha">{alpha ? <><span className="crowned"><Avatar a={alpha.avatar} size={compact ? 56 : 110} scene={false} className="bob" /><Icon id="crown" size={compact ? 30 : 48} /></span><p>{t('wd.alphaIs', { nick: alpha.nick })}</p></> : <p>{t('wd.noAlpha')}</p>}</div>
    {s.teams ? <div className="two">{([0, 1] as const).map((n) => <div key={n} className={`pack-team t${n}`}><Animal id={PACK_ANIMAL[n]} size={compact ? 60 : 110} /><b>{t(teamKey(s.mode, n))}</b><Unit mode="wild" n={s.teams![n].data.paws} /></div>)}</div>
      : !compact && <Leaders players={s.players} mode="wild" n={5} />}</div>;
}
function MyPack({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), d = s.me.data;
  return <div className="my-pack">{d.alpha ? <span className="crowned"><Avatar a={s.me.avatar} size={110} scene={false} /><Icon id="crown" size={44} /></span> : <Icon id="paw" size={70} />}<p className="big-line">{d.alpha ? t('wd.youAlpha') : t('unit.wild')}: <Unit mode="wild" n={d.paws} size={26} /></p>{d.alphaCount > 0 && <p>{t('wd.alphaCount', { n: d.alphaCount })}</p>}</div>;
}

// ───────────── Floor is Lava ─────────────
type Tower = { id: string; nick: string; avatar: PublicPlayer['avatar']; team: 0 | 1 | null; tower: number; alive: boolean; fell: number; pts: number; blocks: number; helped: number };
type LavaB = { lava: number; rose: number; next: number; towers: Tower[] };
function LavaHead({ b }: { b: LavaB }) {
  const { t, num } = useI18n(), left = b.towers.filter((x) => x.alive).length;
  return <p className="lv-head"><span className="num-pill lv-pill"><Icon id="flame" size={22} />{t('lv.lava', { n: num(b.lava) })}</span><span className="num-pill">{b.next ? t('lv.next', { n: b.next }) : t('lv.rests')}</span><span className="num-pill">{t('lv.left', { n: num(left) })}</span></p>;
}
/** Towers in rows, the lava drawn over them: a fallen tower sinks under it, a living one sticks out. */
function LavaField({ b, compact }: { b: LavaB; compact?: boolean }) {
  const { t, num } = useI18n(), per = compact ? 30 : 20, rows: Tower[][] = [];
  for (let i = 0; i < b.towers.length; i += per) rows.push(b.towers.slice(i, i + per));
  const h = compact ? 110 : rows.length > 2 ? 140 : rows.length > 1 ? 180 : 230, av = compact ? 22 : b.towers.length > 14 ? 30 : 42;
  // the tallest tower still leaves room for the avatar standing on it
  const u = (h - av - (compact || b.towers.length > 14 ? 6 : 22)) / Math.max(b.lava + 3, ...b.towers.map((x) => x.tower), 1);
  return <div className="lv-field" role="img" aria-label={`${t('lv.lava', { n: num(b.lava) })}. ${b.towers.map((x) => `${x.nick} ${x.tower}${x.alive ? '' : ' †'}`).join(', ')}`}>
    {rows.map((row, i) => <div key={i} className="lv-row" style={{ height: h, ['--u' as string]: `${u}px` }}>
      {row.map((x) => <div key={x.id} className={`lv-col ${x.alive ? '' : 'out'} ${x.team === null ? '' : `t${x.team}`}`}>
        <div className="lv-tower" style={{ height: x.tower * u }} />
        <div className="lv-who" style={{ bottom: x.alive ? x.tower * u : b.lava * u + 6 }}><Avatar a={x.avatar} size={av} scene={false} className={x.alive ? 'bob' : ''} />{!compact && b.towers.length <= 14 && <small>{x.nick}</small>}</div>
      </div>)}
      <div className="lv-lava" style={{ height: b.lava * u }} />
    </div>)}</div>;
}
function LavaBoard({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  const { t, num } = useI18n(), b = s.board as LavaB;
  const round = s.phase === 'reveal' && !compact ? [...b.towers].filter((x) => x.pts > 0 || x.alive).sort((a, c) => c.pts - a.pts) : [];
  return <div className={`lava-board ${compact ? 'compact' : ''}`}><LavaHead b={b} />{s.question?.special && <p className="lv-calm" role="status">{t('special.lava')}</p>}
    <div className="lv-main"><LavaField b={b} compact={compact} />
      {round.length > 0 && <div className="lv-round"><h4>{t('lv.round')}</h4><ol>{round.slice(0, 12).map((x) => <li key={x.id}><Avatar a={x.avatar} size={30} scene={false} /><span className="nick">{x.nick}</span><b>{num(x.pts)}</b><span className="lv-plus">+{x.blocks}<Icon id="block" size={18} /></span></li>)}</ol>{round.length > 12 && <p className="small-info">+{num(round.length - 12)}</p>}</div>}</div></div>;
}
function MyLava({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), d = s.me.data as Tower & { lava: number; next: number; left: number }, u = (160 - 52) / Math.max(d.lava + 3, d.tower, 1), gap = d.tower - d.lava;
  return <div className="my-lava"><div className="lv-row mine" style={{ height: 160, ['--u' as string]: `${u}px` }}><div className={`lv-col ${d.alive ? '' : 'out'}`}><div className="lv-tower" style={{ height: d.tower * u }} /><div className="lv-who" style={{ bottom: d.alive ? d.tower * u : d.lava * u + 6 }}><Avatar a={s.me.avatar} size={44} scene={false} /></div></div><div className="lv-lava" style={{ height: d.lava * u }} /></div>
    <div>{d.alive ? <><p className="big-line">{t('lv.tower', { n: num(d.tower) })}</p><p className={gap <= 2 ? 'lv-warn' : ''}>{gap <= 2 ? t('lv.danger') : t('lv.safe', { n: num(gap) })}</p></> : <p className="big-line">{t('lv.ghost')}</p>}
      <p>{t('lv.lava', { n: num(d.lava) })} · {d.next ? t('lv.next', { n: d.next }) : t('lv.rests')}</p><p className="small-info">{t('lv.left', { n: num(d.left) })}{d.helped > 0 ? ` · ${t('lv.helpedN', { n: num(d.helped) })}` : ''}</p></div></div>;
}

/** The game on the big screen. Compact under a running question, large with the result. */
export function ModeBoard({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  if (!s.board && s.mode !== 'homiquiz') return null;
  return <section className={`mode-board b-${s.mode} ${compact ? 'compact' : ''}`}>{s.teams && <TeamScore s={s} />}
    {s.mode === 'homiquiz' && <Leaders players={s.players} mode="homiquiz" n={compact ? 3 : s.teams ? 4 : 5} />}
    {s.mode === 'starforge' && <Race s={s} compact={compact} />}{s.mode === 'dino' && <Nests s={s} compact={compact} />}{s.mode === 'cyber' && <Vault s={s} compact={compact} />}
    {s.mode === 'treasure' && <IslandBoard s={s} compact={compact} />}{s.mode === 'wild' && <Pack s={s} compact={compact} />}{s.mode === 'lava' && <LavaBoard s={s} compact={compact} />}</section>;
}
/** The game on one phone, shown while waiting. */
export function MyStatus({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n();
  if (!s.me.data) return null;
  return <section className={`my-status b-${s.mode}`}>{s.teams && <TeamScore s={s} mine={s.me.team} />}
    {s.mode === 'homiquiz' && <div className="my-quiz"><p className="big-line"><Unit mode="homiquiz" n={s.me.score} size={30} /></p><p>{t('pg.rank', { n: s.me.rank })} <Moved n={s.me.moved} /></p>{s.me.streak > 1 && <p>{t('hq.streak', { n: s.me.streak })}</p>}</div>}
    {s.mode === 'starforge' && <MyRace s={s} />}{s.mode === 'dino' && <MyNest s={s} />}{s.mode === 'cyber' && <MyVault s={s} />}{s.mode === 'treasure' && <MyIsland s={s} />}{s.mode === 'wild' && <MyPack s={s} />}{s.mode === 'lava' && <MyLava s={s} />}</section>;
}

// ───────────── backdrops and cards ─────────────
export function Backdrop({ mode }: { mode: ModeId }) {
  return <div className={`backdrop b-${mode}`} aria-hidden>
    {mode === 'sums' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="#070B24" />{Array.from({ length: 90 }, (_, i) => <circle key={i} cx={(i * 397) % 1600} cy={(i * 211) % 900} r={0.8 + (i % 3)} fill="#fff" opacity={0.4 + (i % 4) * 0.15} className={i % 6 ? '' : 'twinkle'} style={{ animationDelay: `${i % 7}s` }} />)}<ellipse cx="300" cy="760" rx="520" ry="240" fill="#4B2A9E" opacity=".35" /><ellipse cx="1350" cy="160" rx="420" ry="180" fill="#E84FA8" opacity=".18" /><g className="drift" opacity=".9"><path d="M980 470q120-80 330-60 120 12 170 60-50 48-170 60-210 20-330-60z" fill="#2E3D86" stroke="#8FA6FF" strokeWidth="6" /><circle cx="1290" cy="470" r="34" fill="#5CF2D6" opacity=".8" /><path d="M980 470l-70-40v80z" fill="#FF8A3C" className="flame" /><g fill="#FFD84D">{[1060, 1110, 1160, 1210].map((x) => <circle key={x} cx={x} cy="470" r="9" />)}</g></g></svg>}
    {mode === 'fight' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><rect width="1600" height="900" fill="#0B0828" />{Array.from({ length: 60 }, (_, i) => <circle key={i} cx={(i * 397) % 1600} cy={(i * 211) % 560} r={1 + (i % 3)} fill="#fff" opacity={0.5} className={i % 6 ? '' : 'twinkle'} style={{ animationDelay: `${i % 7}s` }} />)}<g fill="#1D0B3E">{Array.from({ length: 16 }, (_, i) => <rect key={i} x={i * 110} y={520 - ((i * 53) % 200)} width={60 + ((i * 37) % 50)} height="500" />)}</g><rect y="700" width="1600" height="200" fill="#241B4D" /><path d="M0 700H1600" stroke="#FF4FD8" strokeWidth="8" /><path d="M200 520H1400" stroke="#FF3B5C" strokeWidth="14" opacity=".7" className="twinkle" /></svg>}
    {mode === 'homiquiz' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><g className="float">{[[140, 160, 0], [1420, 140, 1], [1300, 720, 2], [240, 760, 3], [760, 90, 1], [900, 820, 0]].map(([x, y, k], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${i * 23})`} style={{ animationDelay: `${-i * 1.7}s` }} className="bob-shape"><path d={['M0-60L60 50H-60z', 'M-50-50h100v100h-100z', 'M0-58a58 58 0 110 116a58 58 0 010-116z', 'M0-64L64 0 0 64-64 0z'][k]} fill={['#3346E8', '#D13A2C', '#0A7D64', '#8A2BB5'][k]} opacity=".55" /></g>)}</g></svg>}
    {mode === 'starforge' && <><svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">{Array.from({ length: 70 }, (_, i) => <circle key={i} cx={(i * 397) % 1600} cy={(i * 211) % 900} r={1 + (i % 3)} fill="#fff" className={i % 5 ? '' : 'twinkle'} style={{ animationDelay: `${i % 7}s` }} />)}<g className="drift"><circle cx="1380" cy="170" r="90" fill="#FF8A5C" /><path d="M1296 140q84 30 168-8M1292 190q88 30 176-8" stroke="#E0673A" strokeWidth="12" fill="none" /><ellipse cx="1380" cy="180" rx="160" ry="28" fill="none" stroke="#FFD9A8" strokeWidth="12" transform="rotate(-14 1380 180)" /><path d="M1291 155a90 90 0 01175-12q-90 30-175 12z" fill="#FF8A5C" /></g><circle cx="140" cy="760" r="130" fill="#3F8FE0" /><path d="M30 700q60-30 100 0t80-20M50 800q80 30 190-20" stroke="#8FE3D0" strokeWidth="24" fill="none" strokeLinecap="round" /></svg><svg viewBox="0 0 120 60" className="ship"><path d="M10 30Q40 8 84 16Q110 22 114 30Q110 38 84 44Q40 52 10 30z" fill="#fff" /><circle cx="84" cy="28" r="8" fill="#3B6BFF" /><path d="M28 20L14 4h24zM28 40L14 56h24z" fill="#E5402F" /><path d="M10 24L-6 30l16 6z" fill="#FFC629" /></svg></>}
    {mode === 'dino' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><circle cx="1250" cy="190" r="90" fill="#FFE27A" /><path d="M0 640Q300 480 640 620T1200 560T1600 600V900H0z" fill="#8CC56A" /><path d="M0 760Q400 640 800 740T1600 720V900H0z" fill="#5E9E48" /><g stroke="#2F6B3A" strokeWidth="16" fill="none" strokeLinecap="round"><path d="M90 820q-8-120 14-210M104 615q-70-30-90 20M104 615q70-40 96 16M104 615q-30-60-70-58M104 615q26-60 66-56M1500 820q8-130-14-230M1486 594q-70-30-90 20M1486 594q70-40 96 16M1486 594q-30-60-70-58M1486 594q26-60 66-56" /></g></svg>}
    {mode === 'cyber' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><g stroke="#1C5A66" strokeWidth="2">{Array.from({ length: 17 }, (_, i) => <path key={i} d={`M${i * 100} 0v900`} />)}{Array.from({ length: 10 }, (_, i) => <path key={i} d={`M0 ${i * 100}h1600`} />)}</g><g stroke="#5CF2D6" strokeWidth="5" fill="none" className="circuit"><path d="M0 200h300l60 60v240l80 80h260" /><path d="M1600 700h-260l-80-80V380l-60-60h-300" /></g><g fill="#5CF2D6"><circle cx="700" cy="580" r="9" /><circle cx="900" cy="320" r="9" /></g></svg>}
    {mode === 'treasure' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><circle cx="300" cy="170" r="80" fill="#FFF3C9" />{[0, 1, 2, 3].map((i) => <path key={i} className={`wave w${i}`} d={`M-200 ${560 + i * 85}q100-40 200 0t200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0V900H-200z`} fill={['#5CC4DD', '#3DA9C9', '#248FB3', '#15769A'][i]} />)}<path d="M1180 560q110-70 260 0z" fill="#F3DDB0" /><path d="M1300 530q6-90-10-140M1292 392q-60-20-76 20M1292 392q60-30 84 14M1292 392q-20-46-58-40M1292 392q20-46 58-40" stroke="#2F8A45" strokeWidth="13" fill="none" strokeLinecap="round" /></svg>}
    {mode === 'wild' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><path d="M0 600Q260 420 520 580T1040 540T1600 560V900H0z" fill="#7FCB8B" /><path d="M0 730Q400 620 800 720T1600 700V900H0z" fill="#4FA868" /><g fill="#2F7F4C"><path d="M120 780l60-190 60 190zM220 800l46-150 46 150zM1380 780l60-210 60 210zM1300 800l46-140 46 140z" /></g><g fill="#fff" opacity=".85" className="cloud"><ellipse cx="380" cy="180" rx="100" ry="34" /><ellipse cx="430" cy="154" rx="64" ry="36" /><ellipse cx="1160" cy="120" rx="90" ry="30" /><ellipse cx="1110" cy="98" rx="54" ry="30" /></g></svg>}
    {mode === 'lava' && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="lv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1A0B1F" /><stop offset="1" stopColor="#5A1A12" /></linearGradient></defs><rect width="1600" height="900" fill="url(#lv-sky)" /><path d="M0 640L180 420 300 520 470 300 640 560 820 380 1000 600 1180 340 1340 520 1600 400V900H0z" fill="#2B1218" /><path d="M462 300l8-30 10 30zM1172 340l9-34 10 34z" fill="#FF7A2E" />{Array.from({ length: 24 }, (_, i) => <circle key={i} cx={(i * 263) % 1600} cy={180 + ((i * 149) % 420)} r={2 + (i % 3)} fill="#FFB347" opacity=".6" className={i % 3 ? '' : 'twinkle'} style={{ animationDelay: `${i % 5}s` }} />)}<path className="wave w0" d="M-200 800q100-30 200 0t200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0V900H-200z" fill="#FF5A1F" /><path className="wave w1" d="M-200 840q100-26 200 0t200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0 200 0V900H-200z" fill="#FFC629" opacity=".7" /></svg>}
  </div>;
}
const HERO_A = { char: 'astronaut', color: 0, hair: 'none', hat: 'none', glasses: 'none', outfit: 'spacesuit', item: 'calculator', scene: 'space', ride: 'hoverboard', pet: 'none', trail: 'none' };
const HERO_B = { char: 'fox', color: 0, hair: 'none', hat: 'none', glasses: 'visor', outfit: 'labcoat', item: 'ruler', scene: 'space', ride: 'saucer', pet: 'none', trail: 'none' };
export function ModeArt({ mode }: { mode: ModeId }) {
  return <div className={`mode-art m-${mode}`} aria-hidden><Backdrop mode={mode} /><div className="mode-hero">
    {mode === 'sums' && <div className="sums-hero"><Rider a={HERO_A} size={92} /><span className="vs">?</span><Rider a={HERO_B} size={92} /></div>}
    {mode === 'fight' && <div className="fight-hero"><Rider a={HERO_A} size={80} /><Admin face="angry" pose="point" glow size={92} /></div>}
    {mode === 'homiquiz' && <div className="hq-hero">{['#3346E8', '#D13A2C', '#0A7D64', '#8A2BB5'].map((c, i) => <span key={c} style={{ background: c }}>{['A', 'B', 'C', 'D'][i]}</span>)}<Icon id="star" size={70} /></div>}
    {mode === 'starforge' && <div className="sf-hero"><span className="orb pl-saturn"><i /></span><Icon id="rocket" size={96} /></div>}
    {mode === 'dino' && <><Dino id="thunderking" size={130} /><span className="eggs"><Icon id="egg" size={40} /><Icon id="egg" size={48} /><Icon id="egg" size={40} /></span></>}
    {mode === 'cyber' && <><VaultDoor open={3} size={150} /><span className="locks"><Icon id="unlock" size={40} /><Icon id="lock" size={40} /></span></>}
    {mode === 'treasure' && <><Icon id="flag" size={80} /><Icon id="chest" size={86} /><Icon id="flag" size={60} /></>}
    {mode === 'wild' && <><span className="crowned"><Animal id="lynx" size={140} /><Icon id="crown" size={44} /></span><Icon id="paw" size={50} /></>}
    {mode === 'lava' && <div className="lv-hero"><span className="stack"><Icon id="block" size={54} /><Icon id="block" size={54} /><Icon id="block" size={54} /></span><Rider a={HERO_A} size={84} /><Icon id="flame" size={64} /></div>}
  </div></div>;
}
