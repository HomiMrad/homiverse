/**
 * The big screen of Zombie Outbreak: Bastion 9 from one fixed camera, 45° from the right of the door and
 * above it, so the whole base, the open underground and the battlefield are in view. The camera only moves
 * for the story: a flight over the base at the briefing, a close-up of the Boss when he speaks, the march on
 * the Hive Core. Nothing secret is ever drawn here.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { HostSnapshot } from '../../../shared/types.ts';
import type { Twist } from '../../../shared/zombie.ts';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { bossSay, fmt, stopBoss, useZombieFeed, type Feed, type WorldMsg } from './feed.ts';
import { CORE_POS, World } from './world.ts';

export const country = (code: string, lang: string) => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code.toUpperCase()) ?? code; } catch { return code.toUpperCase(); } };
const FIXED = { p: new THREE.Vector3(44, 34, 30), l: new THREE.Vector3(-3, -5, -17) };

/** the camera for this moment of the story; `k` runs from 0 to 1 through the stage */
function shot(w: WorldMsg | null, k: number, t: number) {
  if (!w) return FIXED;
  if (w.stage === 'brief') {
    // a slow flight round the base that ends where the game is watched from
    const a = -0.6 + k * 1.9, r = 70 - k * 18;
    const fly = { p: new THREE.Vector3(Math.sin(a) * r, 34 - k * 6, Math.cos(a) * r - 6), l: new THREE.Vector3(0, -2, -6) };
    if (k < 0.82) return fly;
    const m = (k - 0.82) / 0.18; return { p: fly.p.lerp(FIXED.p, m), l: fly.l.lerp(FIXED.l, m) };
  }
  if (w.stage === 'scene' || (w.stage === 'over' && k < 0.85)) return { p: new THREE.Vector3(4.6 + Math.sin(t * 0.2) * 0.4, 2.1, 14), l: new THREE.Vector3(-0.9, 1.25, 7.2) }; // the Boss in the upper middle, his words below him
  if (w.stage === 'core') return { p: new THREE.Vector3(34, 34, 2), l: new THREE.Vector3(-8, 0, -70).lerp(CORE_POS, 0.25) };
  return FIXED;
}

export function ZombieHost({ s }: { s: HostSnapshot }) {
  const { t } = useI18n(), canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null), world = useRef<World | null>(null);
  const twist = useRef<Twist | null | undefined>(undefined), spoke = useRef('');
  const apply = (f: Feed, kind: 'w' | 'p' | 'r') => {
    const w = world.current; if (!w) return;
    if (kind === 'r') w.setRoster(f.roster);
    if (kind === 'p') w.setPlayers(f.players);
    if (kind === 'w' && f.world) {
      const x = f.world;
      w.setHorde(x.horde); w.events(x.events);
      w.setBase({ tanks: x.tanks, cannons: x.cannons, barrier: x.barrier, barrierMax: x.barrierMax, crates: x.drops.reduce((a, d) => a + Math.max(0, d.crates), 0), power: x.power, wave: x.wave, core: x.core, coreMax: x.coreMax, stage: x.stage });
      const tw = x.stage === 'wave' || (x.stage === 'scene' && x.scene?.startsWith('tw.')) ? x.twist : null;
      if (tw !== twist.current) { twist.current = tw; w.setWeather(tw, x.seed); }
    }
  };
  const { feed } = useZombieFeed(apply), x = feed.current.world;
  useEffect(() => {
    if (!canvas.current) return;
    const w = new World(canvas.current, { quality: 'high', seed: 7 }); w.labels = labels.current; world.current = w; (window as unknown as { __zw?: World }).__zw = w;
    const f = feed.current; if (f.roster.length) apply(f, 'r'); if (f.players.length) apply(f, 'p'); if (f.world) apply(f, 'w');
    const cam = { p: FIXED.p.clone(), l: FIXED.l.clone() };
    let raf = 0, last = performance.now(), stageAt = performance.now(), stage = '';
    const fit = () => { const c = canvas.current!; w.resize(c.clientWidth, c.clientHeight); };
    fit(); addEventListener('resize', fit);
    const loop = () => {
      const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now;
      const wm = feed.current.world; if (wm && wm.stage !== stage) { stage = wm.stage; stageAt = now - (wm.total - wm.left); }
      const k = wm ? Math.min(1, (now - stageAt) / Math.max(1, wm.total)) : 0, want = shot(wm, k, w.t);
      const fast = wm?.stage === 'brief' ? 1 : 1 - Math.pow(1 - 0.035, dt * 60); // the same glide at any frame rate
      cam.p.lerp(want.p, fast); cam.l.lerp(want.l, fast);
      w.camera.position.copy(cam.p); if (w.shake) w.camera.position.add(new THREE.Vector3((Math.random() - 0.5) * w.shake, (Math.random() - 0.5) * w.shake, 0));
      w.camera.lookAt(cam.l); w.bossTalking = wm?.stage === 'scene' || wm?.stage === 'over';
      w.frame(dt); w.render(); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', fit); w.dispose(); world.current = null; stopBoss(); };
  }, []);
  // the Boss speaks on the big screen at the briefing, between the parts of the game and at the end
  useEffect(() => {
    if (!x || !x.scene || !['brief', 'scene', 'over'].includes(x.stage)) return;
    const key = `${x.stage}:${x.scene}:${x.wave}`; if (spoke.current === key) return; spoke.current = key;
    void bossSay([x.scene]);
  }, [x?.stage, x?.scene, x?.wave]);
  const events = s.events?.slice(-4) ?? [];
  return <div className="z-host">
    <canvas ref={canvas} className="z-canvas" aria-label={t('mode.zombie')} />
    <div ref={labels} className="z-labels" aria-hidden />
    {x && <Hud x={x} />}
    {x?.scene && ['brief', 'scene', 'over'].includes(x.stage) && <div className="z-sub" role="status"><b>{t('zb.boss')}</b><p>{t(`zb.line.${x.scene}` as Key)}</p></div>}
    {x?.stage === 'over' && <p className="z-big-win" role="status">{t(x.winner === 'humans' ? 'zb.humansWin' : 'zb.zombiesWin')}</p>}
    <ul className="z-feed" aria-live="polite">{events.map((e) => <li key={e.id}>{t(`log.${e.key}` as Key, e.params)}</li>)}</ul>
  </div>;
}

function Hud({ x }: { x: WorldMsg }) {
  const { t, num, lang } = useI18n();
  const title = x.stage === 'work' ? t('zb.stage.work', { n: x.wave }) : x.stage === 'wave' ? t('zb.stage.wave', { n: x.wave }) : t(`zb.stage.${x.stage}` as Key);
  const nextDrop = x.stage === 'work' ? x.drops.find((d) => d.crates < 0) : undefined, waiting = x.drops.reduce((a, d) => a + Math.max(0, d.crates), 0);
  const top = Object.entries(x.votes).sort((a, b) => b[1] - a[1]).slice(0, 5), nick = (id: string) => x.players?.find((p) => p.id === id)?.nick ?? '';
  return <>
    <header className="z-top"><span className="z-stage">{title}{x.twist && x.stage === 'wave' && <em> · {t(`zb.tw.${x.twist}`)}</em>}</span>{x.stage !== 'over' && <span className="z-clock">{fmt(x.left)}</span>}</header>
    <section className="z-panel z-base" aria-label="Bastion 9">
      <h3>Bastion 9</h3>
      <Bar label={t('zb.barrier')} v={x.barrier} max={x.barrierMax} warn />
      <p><span>{t('zb.ammo')}</span><b>{num(x.ammo)}</b></p>
      <p><span>{t('zb.tanks')}</span><b>{num(x.tanks)}</b></p>
      <p><span>{t('zb.cannons')}</span><b>{num(x.cannons)}</b></p>
      {!x.power && <p className="z-alarm">{t('zb.powerOff')}</p>}
    </section>
    <section className="z-panel z-people">
      <p><span>{t('zb.humans')}</span><b>{num(x.humans)}</b></p>
      <p><span>{t('zb.zombies')}</span><b className="z-green">{num(x.zombiesShown)}</b></p>
      {x.stage === 'wave' && <p><span>{t('zb.horde')}</span><b>{num(x.hordeLeft)}</b></p>}
      {x.stage === 'core' && <Bar label={t('zb.core')} v={x.core} max={x.coreMax} green />}
    </section>
    {(x.stage === 'work' || x.stage === 'wave') && <section className="z-panel z-supply">
      {x.country ? <p className="z-found">{t('zb.supplier', { s: t(`zb.sup.${x.supply}`), c: country(x.country, lang) })}</p> : <p>{t('zb.supplierLook', { s: t(`zb.sup.${x.supply}`), n: Math.min(99, Math.round((x.intel / Math.max(1, x.intelNeed)) * 100)) })}</p>}
      <ul className="z-countries">{x.countries.map((c) => <li key={c} className={x.country === c ? 'on' : ''}>{country(c, lang)}</li>)}</ul>
      {nextDrop && <p>{t('zb.dropIn', { t: fmt(nextDrop.at - (x.total - x.left)) })}</p>}
      {waiting > 0 && <p className="z-found">{t('zb.dropHere', { n: waiting })}</p>}
    </section>}
    <section className="z-panel z-clues"><h3>{t('zb.clues')}</h3>{x.clues.length ? <ol>{x.clues.slice(-6).map((c, i) => <li key={i}>{clueText(t, c)}</li>)}</ol> : <p className="small-info">{t('zb.noClues')}</p>}</section>
    {x.stage === 'traitor' && top.length > 0 && <section className="z-panel z-votes"><h3>{t('zb.voteWho')}</h3><ol>{top.map(([id, n]) => <li key={id}><span>{nick(id)}</span><b>{num(n)}</b></li>)}</ol></section>}
  </>;
}
function Bar({ label, v, max, warn, green }: { label: string; v: number; max: number; warn?: boolean; green?: boolean }) {
  const k = Math.max(0, Math.min(1, v / Math.max(1, max)));
  return <div className="z-bar"><span>{label}</span><div className={`z-meter ${warn && k < 0.35 ? 'low' : ''} ${green ? 'green' : ''}`} role="meter" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={max}><i style={{ width: `${k * 100}%` }} /></div></div>;
}
export function clueText(t: (k: Key, p?: Record<string, string | number>) => string, c: { key: string; params: Record<string, string | number> }) {
  const p = { ...c.params };
  if (c.key === 'role' || c.key === 'secret') { if (p.x && c.key === 'role') p.x = t(`zb.role.${p.x}` as Key); if (p.r) p.r = t(`zb.role.${p.r}` as Key); }
  if (c.key === 'char') p.x = t(`zb.type.${p.x}` as Key);
  if (c.key === 'where') p.x = t(`zb.st.${p.x}` as Key);
  return (p.rumor ? t('zb.rumor') : '') + t(`zb.clue.${c.key}` as Key, p);
}

/** after the game: who won, who was infected from the start, the best of each job */
export function ZombieResults({ final, winner }: { final: NonNullable<WorldMsg['final']>; winner: WorldMsg['winner'] }) {
  const { t, num } = useI18n();
  const best = (k: 'hits' | 'crates' | 'clues' | 'bites') => final.filter((p) => p.nick && p.stats[k] > 0).sort((a, b) => b.stats[k] - a.stats[k])[0];
  const mvps = [['zb.mvp.shots', best('hits')], ['zb.mvp.crates', best('crates')], ['zb.mvp.clues', best('clues')], ['zb.mvp.bites', best('bites')]] as const;
  return <section className="z-results">
    <h1>{t(winner === 'humans' ? 'zb.humansWin' : 'zb.zombiesWin')}</h1>
    <p className="z-first">{t('zb.firstZombies')}: <b>{final.filter((p) => p.first).map((p) => p.nick || t('zb.aBot')).join(', ') || '—'}</b></p>
    <ul className="z-mvps">{mvps.filter(([, p]) => p).map(([k, p]) => <li key={k}><span>{t(k)}</span><b>{p!.nick}</b><small>{t('zb.stats', { r: num(p!.stats.right), h: num(p!.stats.hits), c: num(p!.stats.crates), k: num(p!.stats.clues) })}</small></li>)}</ul>
  </section>;
}
