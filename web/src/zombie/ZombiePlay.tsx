/**
 * A phone in Zombie Outbreak: first person, held sideways, full screen.
 * Left: your eyes in Bastion 9. Right: what you are doing — the problem to solve, the walk to your place,
 * the vote. Below: your pocket of four, messages, aiming, and for the infected, the bite.
 * The briefing cannot be skipped: the Boss talks to you face to face; only the short help beside him can.
 */
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import * as THREE from 'three';
import type { PlayerSnapshot } from '../../../shared/types.ts';
import { MSG, STATIONS, ZONE, type Item, type MsgKind, type Station, type ZView } from '../../../shared/zombie.ts';
import { Avatar } from '../components/Avatar.tsx';
import { ErrorNote, MathText } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { play, send } from '../lib.ts';
import { Keypad } from '../pages/PlayerRoom.tsx';
import { bossSay, fmt, stopBoss, useZombieFeed, type Feed } from './feed.ts';
import { clueText } from './ZombieHost.tsx';
import { World } from './world.ts';

const ITEM_ICON: Record<Item['kind'], string> = { clue: '🔎', msg: '✉️', key: '🗝️', flare: '🧨', cell: '🔋' };
const isPortrait = () => innerHeight > innerWidth;

export function ZombiePlay({ s }: { s: PlayerSnapshot }) {
  const { t, l } = useI18n(), me = s.me, v = me.data as ZView | null;
  const canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null), world = useRef<World | null>(null);
  const [entered, setEntered] = useState(() => sessionStorage.getItem(`z.in.${s.pin}`) === '1'), [portrait, setPortrait] = useState(isPortrait());
  const [fx, setFx] = useState<{ text: string; good: boolean; n: number } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [sheet, setSheet] = useState<null | 'go' | 'aim' | 'bite' | 'msg' | { item: Item }>(null), [tut, setTut] = useState(true), [talk, setTalk] = useState(true), [fade, setFade] = useState(false);
  const look = useRef({ yaw: 0, pitch: 0, drag: null as null | { x: number; y: number; moved: boolean } }), twist = useRef<string | null | undefined>(undefined);
  const apply = (f: Feed, kind: 'w' | 'p' | 'r') => {
    const w = world.current; if (!w) return;
    if (kind === 'r') w.setRoster(f.roster);
    if (kind === 'p') w.setPlayers(f.players);
    if (kind === 'w' && f.world) { const x = f.world; w.setHorde(x.horde); w.events(x.events); w.setBase({ tanks: x.tanks, cannons: x.cannons, barrier: x.barrier, barrierMax: x.barrierMax, crates: x.drops.reduce((a, d) => a + Math.max(0, d.crates), 0), power: x.power, wave: x.wave, core: x.core, coreMax: x.coreMax, stage: x.stage }); const tw = x.stage === 'wave' ? x.twist : null; if (tw !== twist.current) { twist.current = tw; w.setWeather(tw, x.seed); } }
  };
  const { feed, note } = useZombieFeed(apply), x = feed.current.world, players = feed.current.players;
  useEffect(() => { const f = () => setPortrait(isPortrait()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  // the 3D view: built once, drawn about 30 times a second, from your own eyes
  useEffect(() => {
    if (!canvas.current) return;
    const w = new World(canvas.current, { quality: 'low', seed: 7 }); w.labels = labels.current; w.me = me.id; w.hideMe = true; w.camera.fov = 62; world.current = w;
    // your gun, held at the bottom right of the view
    const gun = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#2a2d31', metalness: 0.7, roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.5), steel), barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 8), steel);
    barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.38; gun.add(body, barrel); gun.position.set(0.22, -0.2, -0.5); gun.name = 'gun'; gun.visible = false;
    w.camera.add(gun); w.scene.add(w.camera);
    const f = feed.current; if (f.roster.length) apply(f, 'r'); if (f.players.length) apply(f, 'p'); if (f.world) apply(f, 'w');
    let raf = 0, last = performance.now(), acc = 0;
    const fit = () => { const c = canvas.current!; w.resize(c.clientWidth, c.clientHeight); };
    fit(); addEventListener('resize', fit);
    const eye = new THREE.Vector3(), dir = new THREE.Vector3();
    const loop = () => {
      const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now; acc += dt;
      raf = requestAnimationFrame(loop); if (acc < 1 / 32) return; const step = acc; acc = 0;
      w.frame(step);
      const b = w.bodies.get(me.id), stage = feed.current.world?.stage;
      if (stage === 'brief') {
        // face to face with the Boss
        eye.set(0.35, 1.5, 9.5); w.camera.position.copy(eye); w.camera.lookAt(1.25, 1.4, 7.4); w.bossTalking = true; w.alone = true;
      } else if (b) {
        w.bossTalking = false; w.alone = false;
        eye.copy(b.pos).setY(b.pos.y + 1.72); w.camera.position.lerp(eye, 0.35);
        const walking = b.seg < b.path.length - 1;
        if (walking) { const to = b.path[b.seg + 1]; dir.set(to.x - b.pos.x, 0, to.z - b.pos.z); if (dir.lengthSq() < 0.01) dir.set(0, 0, -1); }
        else dir.set(b.look.x - b.pos.x, b.look.y - eye.y, b.look.z - b.pos.z);
        const base = Math.atan2(dir.x, dir.z), yaw = base + (walking ? 0 : look.current.yaw), pitch = walking ? -0.05 : Math.max(-0.9, Math.min(0.8, look.current.pitch + Math.atan2(dir.y, Math.hypot(dir.x, dir.z))));
        w.camera.lookAt(eye.x + Math.sin(yaw) * Math.cos(pitch), eye.y + Math.sin(pitch), eye.z + Math.cos(yaw) * Math.cos(pitch));
      }
      gun.visible = stage === 'wave' && (b?.shown === 'human') && ['warrior', 'courier'].includes((me.data as ZView | null)?.role ?? '');
      gun.position.z += (-0.5 - gun.position.z) * 0.3;
      w.render();
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); w.dispose(); world.current = null; stopBoss(); };
  }, []);
  // the Boss's briefing, on your own phone: your role, then "Good luck. Serve humanity."
  const told = useRef(false);
  useEffect(() => {
    if (!entered || !v || x?.stage !== 'brief' || told.current) return; told.current = true;
    // about ten seconds of the Boss, then the short tutorial takes his place on the right
    // (at least ten seconds even with the sound off, so the words can be read; at most sixteen)
    const t0 = Date.now(), done = setTimeout(() => setTalk(false), 16000);
    void bossSay([v.side === 'zombie' ? 'role.zombie' : `role.${v.role}` as never, 'goodluck'], 0.8).then(() => setTimeout(() => { clearTimeout(done); setTalk(false); }, Math.max(1200, 10000 - (Date.now() - t0))));
  }, [entered, x?.stage, v?.role]);
  useEffect(() => { if (!note) return; play(note.key === 'biteFail' ? 'wrong' : 'tick' as never); setFx({ text: t(`zb.${note.key}` as Key, { at: note.at ? t(`zb.st.${note.at}` as Key) : '' }), good: note.key === 'biteFail', n: Date.now() }); }, [note?.n]);
  useEffect(() => { if (!fx) return; const id = setTimeout(() => setFx(null), 2600); return () => clearTimeout(id); }, [fx?.n]);
  // through the door: the screen goes slowly black and opens again below (or above)
  const prevTo = useRef<string | null>(null);
  useEffect(() => { if (!v) return; const to = v.to; if (to && to !== prevTo.current && ZONE[to] !== ZONE[v.at] && (ZONE[to] === 'under' || ZONE[v.at] === 'under')) { setFade(true); setTimeout(() => setFade(false), 1600); } prevTo.current = to; }, [v?.to]);

  const enter = async () => {
    sessionStorage.setItem(`z.in.${s.pin}`, '1'); setEntered(true);
    try { await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* not allowed here */ }
    try { await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* iPhones cannot */ }
  };
  const go = async (to: Station) => { setSheet(null); const a = await send('z:go', { to }); if (!a.ok) setErr(a.error); };
  const answer = async (a: number | boolean) => {
    if (!v?.q || busy) return; setBusy(true);
    const r = await send<{ correct: boolean; effect: string | null }>('z:answer', { key: v.q.key, answer: a }); setBusy(false);
    if (!r.ok) { if (r.error !== 'too_late') setErr(r.error); return; }
    play(r.correct ? 'right' : 'wrong'); setFx({ text: r.correct ? (r.effect ? t(`zb.fx.${r.effect}` as Key) : '✓') : t('zb.wrong'), good: r.correct, n: Date.now() });
    if (r.correct && (r.effect === 'kill' || r.effect === 'hit' || r.effect === 'unmasked' || r.effect === 'killed')) { const gun = world.current?.camera.getObjectByName('gun'); if (gun) gun.position.z = -0.38; }
  };
  // a tap on somebody in the 3D view aims at them, when you hold a gun in a wave
  const canAim = !!v && x?.stage === 'wave' && (v.role === 'warrior' || v.role === 'courier') && !v.benched && v.side === 'human';
  const down = (e: RPE) => { look.current.drag = { x: e.clientX, y: e.clientY, moved: false }; (e.target as Element).setPointerCapture?.(e.pointerId); };
  const move = (e: RPE) => { const d = look.current.drag; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true; look.current.yaw -= dx * 0.005; look.current.pitch -= dy * 0.004; d.x = e.clientX; d.y = e.clientY; };
  const up = (e: RPE) => {
    const d = look.current.drag; look.current.drag = null; const w = world.current;
    if (!d || d.moved || !w || !canAim) return;
    const r = (e.target as HTMLElement).getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, p = new THREE.Vector3();
    let best: string | null = null, bd = 60;
    for (const b of w.bodies.values()) { if (b.id === me.id || b.shown === 'dead') continue; p.copy(b.fig.root.position).setY(b.pos.y + 1.1).project(w.camera); if (p.z > 1) continue; const sx = (p.x + 1) / 2 * r.width, sy = (1 - p.y) / 2 * r.height, dd = Math.hypot(sx - px, sy - py); if (dd < bd) { bd = dd; best = b.id; } }
    if (best) void send('z:target', { id: best }).then((a) => { if (!a.ok) setErr(a.error); });
  };
  useEffect(() => {
    // E opens the door on a keyboard: the way to your place, if it is on the other side
    const k = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'e' && v && !v.to && v.actAt[0] && ZONE[v.actAt[0]] !== ZONE[v.at]) void go(v.actAt[0]); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [v?.at, v?.to, v?.actAt.join()]);

  if (!v) return <p className="z-wait">{t('zb.wait')}</p>;
  const stage = x?.stage ?? 'brief', nick = (id: string | null) => players.find((p) => p.id === id)?.nick ?? '';
  const here = players.filter((p) => p.id !== me.id && !p.to && p.shown !== 'dead' && p.at === v.at);
  const sameZone = players.filter((p) => p.id !== me.id && !p.to && p.shown !== 'dead' && (ZONE[p.at] === ZONE[v.at] || (v.at === 'cameras' && ZONE[p.at] === 'surface')));
  const door = (st: Station) => (ZONE[st] === 'under') !== (ZONE[v.at] === 'under');
  const goLabel = (st: Station) => door(st) ? `${t('zb.door')} · ${t(`zb.st.${st}` as Key)}` : t('zb.goJob', { st: t(`zb.st.${st}` as Key) });
  const zombie = v.side === 'zombie';

  return <div className={`z-phone ${zombie ? 'infected' : ''}`}>
    <canvas ref={canvas} className="z-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} aria-label={t('mode.zombie')} />
    <div ref={labels} className="z-labels" aria-hidden />
    {fade && <div className="z-fade" aria-hidden />}
    <header className="z-ptop">
      <span className="z-chip">{t(`zb.role.${v.role}` as Key)}</span>
      {zombie && <span className="z-chip green">{t('zb.youZombie')} · {t('zb.lives', { n: v.lives })}</span>}
      <span className="z-chip">{stage === 'work' ? t('zb.stage.work', { n: x!.wave }) : stage === 'wave' ? t('zb.stage.wave', { n: x!.wave }) : t(`zb.stage.${stage}` as Key)}{x && stage !== 'over' ? ` · ${fmt(x.left)}` : ''}</span>
      {stage === 'work' && <span className={`z-chip ${v.shiftDone ? 'ok' : ''}`}>{v.shiftDone ? t('zb.shiftDone') : t('zb.shiftTodo', { n: v.shiftRight })}</span>}
      <span role="img" className={`z-dot ${v.alert ? 'on' : ''}`} title={v.alert ? t('zb.alert') : t('zb.notAlert')} aria-label={v.alert ? t('zb.alert') : t('zb.notAlert')} />
    </header>
    <aside className="z-side">
      {stage === 'brief' ? talk ? <div className="z-boss-talk"><b>{t('zb.boss')}</b><p>{t(`zb.line.${zombie ? 'role.zombie' : `role.${v.role}`}` as Key)}</p><p className="z-gl">{t('zb.line.goodluck')}</p></div>
        : tut ? <section className="z-tut"><h2>{t('zb.tutTitle')}</h2><ol><li>{t('zb.tut1')}</li><li>{t('zb.tut2')}</li><li>{t('zb.tut3')}</li><li>{t('zb.tut4')}</li></ol><button type="button" className="btn small" onClick={() => setTut(false)}>{t('zb.skip')}</button></section>
        : <div className="z-watch"><p className="big-line">{t('zb.watch')}</p></div>
        : stage === 'scene' || stage === 'over' ? <div className="z-watch"><p className="big-line">{t('zb.watch')}</p>{x?.scene && <p>{t(`zb.line.${x.scene}` as Key)}</p>}{stage === 'over' && <p className="big-line">{t(x?.winner === 'humans' ? 'zb.humansWin' : 'zb.zombiesWin')}</p>}</div>
        : stage === 'traitor' ? <div className="z-vote"><h2>{t('zb.voteWho')}</h2>{v.voted && <p className="z-ok">{t('zb.voted', { nick: nick(v.voted) })}</p>}<ul>{players.filter((p) => !p.bot && p.shown !== 'dead' && p.id !== me.id).map((p) => <li key={p.id}><button type="button" className={`z-person ${v.voted === p.id ? 'on' : ''} ${p.shown === 'zombie' ? 'z' : ''}`} onClick={() => void send('z:vote', { id: p.id })}><Avatar a={p.avatar} size={30} scene={false} /><span>{p.nick}</span></button></li>)}</ul></div>
        : v.q ? <div className="z-q">
          <p className="z-act">{v.act === 'punish' ? t('zb.act.punish', { n: v.punish }) : t(`zb.act.${v.act}` as Key)}{v.target && <span> · {t('zb.aiming', { nick: nick(v.target) })}</span>}</p>
          <p className="z-qtext"><MathText>{l(v.q.text)}</MathText></p>
          {v.lock > 0 ? <p className="z-lock">{v.stunned ? t('zb.stunned', { s: Math.ceil(v.stunned / 1000) }) : t('zb.wait')}</p>
            : v.q.type === 'choice' ? <div className="z-opts">{v.q.options!.map((o, i) => <button key={i} type="button" className={`btn opt o${i}`} disabled={busy} onClick={() => void answer(i)}><MathText>{l(o)}</MathText></button>)}</div>
            : v.q.type === 'truefalse' ? <div className="z-opts">{[true, false].map((b) => <button key={String(b)} type="button" className="btn" disabled={busy} onClick={() => void answer(b)}>{t(b ? 'q.true' : 'q.false')}</button>)}</div>
            : <Keypad send={(n) => void answer(n)} busy={busy} />}
        </div>
        : v.to ? <p className="z-walk">{t('zb.walking', { st: t(`zb.st.${v.to}` as Key) })}</p>
        : <div className="z-idle">{stage === 'core' ? <button type="button" className="btn primary big" onClick={() => void go('field')}>{t('zb.toField')}</button> : v.actAt[0] && v.actAt[0] !== v.at ? <><p>{t('zb.job', { st: t(`zb.st.${v.actAt[0]}` as Key) })}</p><button type="button" className="btn primary big" onClick={() => void go(v.actAt[0])}>{goLabel(v.actAt[0])}</button></> : <p>{t('zb.inCover')}</p>}</div>}
      {fx && <p className={`z-fx ${fx.good ? 'good' : 'bad'}`} role="status">{fx.text}</p>}
      <ErrorNote code={err} />
    </aside>
    {stage !== 'brief' && <footer className="z-bottom">
      <ul className="z-pocket" aria-label={t('zb.pocket')}>{Array.from({ length: 4 }, (_, i) => { const it = v.items[i]; return <li key={i}>{it ? <button type="button" className="z-slot" onClick={() => setSheet({ item: it })} aria-label={it.kind}>{ITEM_ICON[it.kind]}</button> : <span role="img" className="z-slot empty" aria-label={t('zb.empty')} />}</li>; })}</ul>
      <button type="button" className="btn small" onClick={() => setSheet('go')}>{t('zb.go')}</button>
      <button type="button" className="btn small" onClick={() => setSheet('msg')}>{t('zb.send')}</button>
      {canAim && <button type="button" className="btn small" onClick={() => setSheet('aim')}>{v.target ? t('zb.aiming', { nick: nick(v.target) }) : t('zb.aim')}</button>}
      {zombie && <button type="button" className="btn small z-bite" disabled={v.charges < 1 || v.biteCd > 0} onClick={() => setSheet('bite')}>{t('zb.bite')} · {v.charges}</button>}
      {v.benched && <span className="z-chip bad">{t('zb.benched')}</span>}
    </footer>}
    {sheet && <div className="z-sheet" role="dialog" aria-modal onClick={(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
      <div className="z-sheet-in">
        {sheet === 'go' && <><h2>{t('zb.go')}</h2><div className="z-grid">{STATIONS.filter((st) => st !== 'field' || stage === 'core').map((st) => <button key={st} type="button" className={`btn ${v.actAt.includes(st) ? 'primary' : ''}`} disabled={st === v.at} onClick={() => void go(st)}>{door(st) ? '🚪 ' : ''}{t(`zb.st.${st}` as Key)}</button>)}</div></>}
        {sheet === 'aim' && <><h2>{t('zb.aim')}</h2><div className="z-people-list">{v.target && <button type="button" className="btn" onClick={() => { void send('z:target', { id: null }); setSheet(null); }}>{t('zb.aimClear')}</button>}{sameZone.filter((p) => p.shown !== 'dead').map((p) => <button key={p.id} type="button" className={`z-person ${p.shown === 'zombie' ? 'z' : ''}`} onClick={() => { void send('z:target', { id: p.id }); setSheet(null); }}><Avatar a={p.avatar} size={30} scene={false} /><span>{p.nick || '·'}</span></button>)}</div></>}
        {sheet === 'bite' && <><h2>{t('zb.biteWho')}</h2><div className="z-people-list">{here.filter((p) => p.shown === 'human').map((p) => <button key={p.id} type="button" className="z-person" onClick={() => { void send<{ hit: boolean }>('z:bite', { id: p.id }).then((a) => setFx({ text: a.ok ? (a.hit ? '🧟' : t('zb.fx.miss')) : t(`err.${a.error}` as Key), good: a.ok && a.hit, n: Date.now() })); setSheet(null); }}><Avatar a={p.avatar} size={30} scene={false} /><span>{p.nick || '·'}</span></button>)}</div></>}
        {sheet === 'msg' && <Compose players={players.filter((p) => !p.bot && p.id !== me.id && p.shown !== 'dead')} at={v.at} close={() => setSheet(null)} />}
        {typeof sheet === 'object' && 'item' in sheet && <ItemSheet it={sheet.item} close={() => setSheet(null)} />}
      </div>
    </div>}
    {!entered && <div className="z-gate"><p className="z-rot">📱↻</p><p>{t('zb.rotate')}</p><button type="button" className="btn primary big" onClick={() => void enter()}>{t('zb.enter')}</button><p className="small-info">{t('zb.iosHint')}</p></div>}
    {entered && portrait && <div className="z-gate"><p className="z-rot">📱↻</p><p>{t('zb.rotate')}</p></div>}
  </div>;
}

function Compose({ players, at, close }: { players: { id: string; nick: string; avatar: Parameters<typeof Avatar>[0]['a'] }[]; at: Station; close(): void }) {
  const { t } = useI18n(), [to, setTo] = useState(''), [kind, setKind] = useState<MsgKind>('suspect'), [ref, setRef] = useState<string>(''), [err, setErr] = useState('');
  const needsPerson = kind === 'suspect' || kind === 'safe', needsPlace = kind === 'meet' || kind === 'ammo' || kind === 'help';
  const go = async () => { const a = await send('z:msg', { to, kind, ref: needsPerson ? ref : needsPlace ? ref || at : null }); if (a.ok) close(); else setErr(a.error); };
  return <><h2>{t('zb.send')}</h2>
    <label>{t('zb.sendTo')}<select value={to} onChange={(e) => setTo(e.target.value)}><option value="" />{players.map((p) => <option key={p.id} value={p.id}>{p.nick}</option>)}</select></label>
    <label>{t('zb.what')}<select value={kind} onChange={(e) => { setKind(e.target.value as MsgKind); setRef(''); }}>{MSG.map((m) => <option key={m} value={m}>{t(`zb.msg.${m}` as Key, { nick: '…', at: '…' })}</option>)}</select></label>
    {needsPerson && <select value={ref} onChange={(e) => setRef(e.target.value)} aria-label={t('zb.what')}><option value="" />{players.map((p) => <option key={p.id} value={p.id}>{p.nick}</option>)}</select>}
    {needsPlace && <select value={ref} onChange={(e) => setRef(e.target.value)} aria-label={t('zb.what')}>{STATIONS.map((st) => <option key={st} value={st}>{t(`zb.st.${st}` as Key)}</option>)}</select>}
    <button type="button" className="btn primary" disabled={!to || (needsPerson && !ref)} onClick={() => void go()}>{t('zb.send')}</button><ErrorNote code={err} />
  </>;
}
function ItemSheet({ it, close }: { it: Item; close(): void }) {
  const { t } = useI18n(), [err, setErr] = useState('');
  const text = it.kind === 'clue' ? clueText(t, { key: it.key!, params: it.params ?? {} }) : it.kind === 'msg' ? `${t(`zb.msg.${it.key}` as Key, { nick: String(it.params?.nick ?? ''), at: it.params?.at ? t(`zb.st.${it.params.at}` as Key) : '' })} — ${t('zb.from', { nick: it.from ?? '' })}` : t(`zb.item.${it.kind}` as Key);
  const use = async () => { const a = await send('z:use', { id: it.id }); if (a.ok) close(); else setErr(a.error); };
  return <><h2>{ITEM_ICON[it.kind]}</h2><p className="big-line">{text}</p>
    <div className="row">{(it.kind === 'flare' || it.kind === 'cell') && <button type="button" className="btn primary" onClick={() => void use()}>{t('zb.use')}</button>}<button type="button" className="btn" onClick={() => void use()}>{t('zb.toss')}</button></div><ErrorNote code={err} /></>;
}
