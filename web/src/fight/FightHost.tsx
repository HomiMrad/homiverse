import { useEffect, useRef, useState } from 'react';
import { ACTS, ARENA, course, GROUND, H, MAX_HEARTS, type FightBoard, type FightTick } from '../../../shared/fight.ts';
import type { Avatar as A, HostSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { play, send } from '../lib.ts';
import { Admin } from './Admin.tsx';
import { music, voice } from './audio.ts';
import * as D from './draw.ts';
import { ARENA_STAGES, awards, DimensionBg, drawWorld, fmt, STAT_KEYS, statLabel, useFightFeed, warnMs } from './FightPlay.tsx';
import { Rules } from './Rules.tsx';

interface Hud { st: FightTick['st']; hp: number; max: number; shield: number; shieldMax: number; shieldSecs: number; sec: number; left: number | null; crew: [string, number, boolean][]; dots: [string, number][]; W: number; gates: number; gx: number[]; cue: boolean; cd: [number, number, number] | null }

/** The big screen: the whole arena, or the front of the class on the run, with the Admin, his voice and the music. */
export function FightHost({ s }: { s: HostSnapshot }) {
  const { t, lang, event } = useI18n(), b = s.board as FightBoard | null;
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const feed = useFightFeed(null), live_ = useRef({ s, b }); live_.current = { s, b };
  const byIdRef = useRef(new Map<string, { avatar: A; nick: string }>()); byIdRef.current = new Map(s.players.map((p) => [p.id, { avatar: p.avatar, nick: p.nick }]));
  const [hud, setHud] = useState<Hud | null>(null), hudKey = useRef('');
  useEffect(() => { D.preload(); return () => music.stop(); }, []);
  // the Admin speaks on the big screen only: thirty phones talking at once would be chaos
  useEffect(() => { if (feed.say) void voice(feed.say.line, lang); }, [feed.say?.n]);

  useEffect(() => {
    let raf = 0, last = performance.now(), cx = -1, prev: FightTick | null = null;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const el = canvas.current, box = wrap.current, tk = feed.tick.current, { s: snap, b: board } = live_.current;
      if (!el || !box || !tk || !board) return;
      const w = box.clientWidth, h = box.clientHeight, d = D.dpr();
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      if (prev !== tk) { sounds(prev, tk); prev = tk; }
      const arena = ARENA_STAGES.includes(tk.st), lv = arena ? ARENA : course(board.seed, board.boss);
      const f = 1 - Math.exp(-dt * 14);
      for (const o of feed.others.current.values()) { o.x += (o.tx - o.x) * f; o.y += (o.ty - o.y) * f; }
      let cam: D.Cam;
      if (arena) { const sc = Math.min(w / 40.5, h / (H + 0.8)); cam = { x: ARENA.W / 2, y: H + 0.3 - h / sc / 2, s: sc, w, h }; }
      else {
        // follow the middle of the class, a little ahead
        const xs = [...feed.others.current.values()].map((o) => o.x).sort((a, z) => a - z), mid = xs.length ? xs[Math.floor(xs.length * 0.6)] : 4;
        const sc = Math.min(w / 30, h / 15), vw = w / sc, vh = h / sc, tx = Math.max(vw / 2, Math.min(lv.W - vw / 2, mid + 4));
        cx = cx < 0 ? tx : cx + (tx - cx) * (1 - Math.exp(-dt * 3));
        cam = { x: cx, y: Math.min(GROUND - 0.18 * vh, H + 1.5 - vh / 2), s: sc, w, h };
      }
      const ctx = el.getContext('2d')!, tsec = now / 1000, ago = snap.paused ? 0 : Math.min(400, now - feed.clock.current.at), ms = feed.clock.current.gt + ago;
      if (tk.st === 'portal' && tk.gt > 5500) D.dimension(ctx, w, h, tsec, snap.players.map((p) => p.avatar));
      else drawWorld(ctx, cam, { tk, v: board, ms, t: tsec, ago, byId: byIdRef.current, others: feed.others.current, me: null, bolts: feed.bolts.current, now, jitter: tk.sh.length ? 0.05 : 0, people: arena ? 1.3 : 1.15 });
      // in the arena the floor laser hits everybody at once: the big screen calls the jump
      const sweep = arena && tk.st === 'fight' && tk.lz.some(([, , , , , on, part]) => { const until = on ? 0 : (1 - part) * warnMs(board.boss, !!tk.b[7]) - ago; return until < 450 && until > -250; });
      const h2: Hud = {
        st: tk.st, hp: tk.b[0], max: tk.b[1], shield: tk.b[2], shieldMax: tk.b[3], shieldSecs: tk.b[8], sec: tk.sec, left: tk.left === null ? null : Math.ceil(tk.left / 1000),
        crew: [...tk.ps.map((p) => [p[0], p[4], false] as [string, number, boolean]), ...tk.dn.map((x) => [x[0], 0, true] as [string, number, boolean])],
        dots: arena ? [] : tk.ps.map((p) => [p[0], Math.round(p[1])]), W: lv.W, gates: tk.gates, gx: lv.gates, cue: sweep, cd: tk.cd ? (tk.cd.map((x) => (x < 0 ? -1 : Math.ceil(x / 500) / 2)) as [number, number, number]) : null,
      };
      const hk = JSON.stringify(h2); if (hk !== hudKey.current) { hudKey.current = hk; setHud(h2); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  // music follows the fight
  useEffect(() => {
    const st = hud?.st; if (!st) return;
    const hurt = hud!.max && hud!.hp / hud!.max <= 0.33;
    if (st === 'intro' || st === 'run') void music.set(1); else if (st === 'rest') void music.set(0); else if (st === 'fight') void music.set(hurt ? 3 : 2); else music.stop();
  }, [hud?.st, hud && hud.max && hud.hp / hud.max <= 0.33]);

  if (s.phase === 'countdown') return <div className="fight-host intro"><Admin face="smug" size={260} /><div><h1>{t('fight.intro')}</h1><Rules big only={['tap', 'floor']} /><ul className="crowd">{s.players.map((p) => <li key={p.id}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b></li>)}</ul></div></div>;
  const h = hud, st = h?.st ?? b?.stage ?? 'intro', byId = byIdRef.current, shieldUp = !!h && h.shield >= 0 && st === 'fight';
  return <div className={`fight-host st-${st}`}>
    <div className="fh-stage" ref={wrap}><canvas ref={canvas} className="fight-canvas" aria-label={t('fight.view')} role="img" />
      <div className="fh-top">
        {(st === 'fight' || st === 'rest') && h && <div className="boss-bar big"><span className="bar-label">{t('fight.bossHp')}</span><i><u style={{ width: `${Math.round((h.max ? h.hp / h.max : 1) * 100)}%` }} />{h.shield >= 0 && <s style={{ width: `${Math.round((h.shield / Math.max(1, h.shieldMax)) * 100)}%` }} />}</i></div>}
        {st === 'run' && h && <p className="stage-pill big">{t('fight.section', { n: h.sec + 1 })}{h.left ? ` · ${t('fight.gateIn', { n: h.left })}` : ''}</p>}
      </div>
      {feed.say && <p className="boss-say big" role="status"><b>{t('fight.boss')}:</b> {t(`line.${feed.say.line}` as Key)}</p>}
      {shieldUp && <div className="fh-shield" role="status"><b>{t('fight.shieldHost')}</b><span>{t('fight.shieldLeft', { n: h.shield })} · {t('fight.shieldTime', { n: h.shieldSecs })}</span></div>}
      {h?.cue && <p className="jump-cue big" aria-hidden><span>⬆</span>{t('fight.jumpAll')}</p>}
      {st === 'intro' && <div className="fight-card intro big low"><Rules big only={['tap', 'floor']} /></div>}
      {st === 'rest' && <div className="fight-card rest big"><h1>{t('fight.rest')}</h1><p>{t('fight.restSub', { n: h?.left ?? 12 })}</p><Rules only={['floor', 'shield', 'back']} /></div>}
      {st === 'portal' && <div className="fight-card portal big"><h1>{t('fight.portal')}</h1></div>}
      {st === 'lost' && <div className="fight-card lost big"><h1>{t('fight.lost')}</h1></div>}
      {st === 'run' && h && <div className="minimap" aria-hidden>{h.gx.map((x, i) => <i key={i} className={`gate ${h.gates & (1 << i) ? 'open' : ''}`} style={{ left: `${(x / h.W) * 100}%` }} />)}{h.dots.map(([id, x]) => { const p = byId.get(id); return p ? <span key={id} style={{ left: `${(x / h.W) * 100}%` }}><Avatar a={p.avatar} size={24} scene={false} /></span> : null; })}</div>}
    </div>
    <aside className="fh-crew">{s.mode === 'teacher' && <BossPad cd={h?.cd ?? null} st={st} paused={s.paused} />}<h2>{t('fight.players')}</h2>{h && <p className="small">{t('fight.alive', { n: h.crew.filter((c) => !c[2]).length, m: h.crew.length })}</p>}
      <ul>{(h?.crew ?? []).map(([id, hearts, down]) => { const p = byId.get(id); return p ? <li key={id} className={down ? 'down' : ''}><Avatar a={p.avatar} size={36} /><b>{p.nick}</b><span className="mini-hearts" role="img" aria-label={t('fight.hearts', { n: hearts })}>{Array.from({ length: MAX_HEARTS }, (_, i) => <i key={i} className={i < hearts ? 'on' : ''} />)}</span></li> : null; })}</ul>
      <ul className="feed">{s.events.filter((e) => e.key.startsWith('fight.')).slice(-4).map((e) => <li key={e.id}>{event('log', e, s.mode)}</li>)}</ul></aside>
  </div>;
}
/** The teacher plays the Admin: four buttons, also on the keys 1 to 4. */
function BossPad({ cd, st, paused }: { cd: Hud['cd']; st: FightTick['st']; paused: boolean }) {
  const { t } = useI18n(), [sent, setSent] = useState<string | null>(null), acts = ['laser', 'stomp', 'minions', 'laugh'] as const;
  const ready = (i: number) => !paused && (st === 'run' || st === 'fight') && (i === 3 || (!!cd && cd[i] === 0));
  const go = async (i: number) => { if (!ready(i)) return; setSent(acts[i]); setTimeout(() => setSent(null), 500); await send('host:boss', { act: acts[i] }); };
  const last = useRef(go); last.current = go;
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.repeat || (e.target as Element).closest?.('input,select,dialog')) return; const i = ['1', '2', '3', '4'].indexOf(e.key); if (i >= 0) void last.current(i); }; document.addEventListener('keydown', f); return () => document.removeEventListener('keydown', f); }, []);
  return <section className="boss-pad" aria-label={t('boss.you')}><h2>{t('boss.you')}</h2><div>{acts.map((a, i) => <button key={a} type="button" className={`bp-${a} ${sent === a ? 'sent' : ''}`} disabled={!ready(i)} onClick={() => void go(i)}><kbd>{i + 1}</kbd><b>{t(`boss.${a}`)}</b><small>{i < 3 && cd && cd[i] > 0 && cd[i] < 9 ? `${Math.ceil(cd[i])} s` : ''}</small></button>)}</div><p className="small">{t('boss.hint')}</p></section>;
}
/** sound effects on the big screen, from what changed between two ticks */
function sounds(a: FightTick | null, b: FightTick) {
  if (!a) return;
  if (b.lz.some((l) => l[5] && !a.lz.find((x) => x[0] === l[0] && x[5]))) play('laser');
  const act = (x: FightTick) => ACTS[x.b[5]];
  if (b.wv.length > a.wv.length) play('slam');
  if (act(b) === 'shield' && act(a) !== 'shield') play('alarm');
  if (act(a) === 'shield' && act(b) !== 'shield' && b.st === 'fight') play('achieve');
  if (b.mn.length > a.mn.length) play('meeting');
  if (b.st !== a.st && b.st === 'portal') play('portal');
  if (b.st !== a.st && (b.st === 'rest' || b.st === 'run')) play('start');
  if (b.gates !== a.gates) play('achieve');
}
export function FightHostResults({ s }: { s: HostSnapshot }) {
  const { t, num } = useI18n(), b = s.board as FightBoard | null;
  useEffect(() => { music.stop(); }, []);
  if (!b) return null;
  const won = b.winner === 'class', stats = b.stats ?? {}, byId = new Map(s.players.map((p) => [p.id, p])), list = [...s.players].sort((x, y) => x.nick.localeCompare(y.nick));
  return <div className={`fight-host-res ${won ? 'won' : 'lost'}`}>{won && <DimensionBg people={s.players.map((p) => p.avatar)} />}
    <div className="fhr-inner"><h1 className="win">{t(won ? 'fight.win' : 'fight.lost')}</h1><p className="why">{t(won ? 'fight.winSub' : 'fight.lostSub')} {t('fight.time', { t: fmt(b.seconds * 1000) })}</p>
      <ul className="awards">{awards(stats).map((a) => { const p = byId.get(a.id); return p ? <li key={a.key}><Avatar a={p.avatar} size={70} className="bob" /><b>{t(`fight.award.${a.key}` as Key)}</b><span>{p.nick}</span><small>{t(statLabel(a.key))}: {num(a.n)}</small></li> : null; })}</ul>
      <h2>{t('fight.classPart')}</h2>
      <table className="fight-table"><thead><tr><th scope="col">{t('side.player')}</th>{STAT_KEYS.map((k) => <th key={k} scope="col">{t(statLabel(k))}</th>)}</tr></thead>
        <tbody>{list.map((p) => { const x = stats[p.id]; return <tr key={p.id}><td><span className="who"><Avatar a={p.avatar} size={30} /><b>{p.nick}</b></span></td>{STAT_KEYS.map((k) => <td key={k}>{x ? num(Math.round(x[k])) : '–'}</td>)}</tr>; })}</tbody></table></div>
  </div>;
}
