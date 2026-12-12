import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  BUTTON_RANGE, KILL_RANGE, PHRASE_NEEDS, PHRASES, REPORT_RANGE, ROOM_IDS, ship, TASKS, TASK_STEPS, USE_RANGE, VENT_RANGE,
  VISION, PHYS_VISION, DARK_VISION, type Phrase, type RoomId, type SumsProblem, type SumsTick, type SumsView, type TaskId,
} from '../../../shared/sums.ts';
import type { Avatar as A, PlayerSnapshot, PublicPlayer } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { ErrorNote, MathText } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { live, play, seat, send } from '../lib.ts';
import { Keypad } from '../pages/PlayerRoom.tsx';
import { drawBody, drawFog, drawPlayer, drawShip, drawTrails, dpr, pointer, trail, type Cam } from './draw.ts';
import { SumsMap } from './SumsMap.tsx';

type Use = TaskId | 'lights' | 'reactor0' | 'reactor1' | 'button';
interface Hud {
  stage: SumsTick['stage']; progress: number; left: number; lights: boolean; reactor: number | null; panels: [boolean, boolean];
  use: Use | null; report: boolean; kill: string | null; killCd: number; vent: boolean; inVent: boolean; sabCd: number; buttonCd: number; ghost: boolean;
}
const fmt = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The phone during the mission: the ship, a joystick and a few big buttons. */
export function SumsPlay({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), v = s.me.data as SumsView | null;
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const live_ = useRef({ s, v }); live_.current = { s, v };
  const tick = useRef<SumsTick | null>(null), me = useRef<{ x: number; y: number; left: boolean } | null>(null);
  const others = useRef(new Map<string, { x: number; y: number; tx: number; ty: number; left: boolean; moving: boolean; ghost: boolean }>());
  const stick = useRef<{ id: number; ox: number; oy: number; dx: number; dy: number } | null>(null), keys = useRef(new Set<string>());
  const [hud, setHud] = useState<Hud | null>(null), hudKey = useRef(''), [joy, setJoy] = useState<{ ox: number; oy: number; dx: number; dy: number } | null>(null);
  // on a phone the list starts folded, so the ship stays visible
  const [wide] = useState(() => innerWidth > 720);
  const [map, setMap] = useState(false), [sab, setSab] = useState(false), [error, setError] = useState<string | null>(null), [toast, setToast] = useState<string | null>(null);
  const labels = useMemo(() => Object.fromEntries(ROOM_IDS.map((r) => [r, t(`room.${r}` as Key)])) as Record<RoomId, string>, [t]);
  const byId = useMemo(() => new Map(s.players.map((p) => [p.id, p])), [s.players]);
  const byIdRef = useRef(byId); byIdRef.current = byId;

  // ───────────── the server's ticks ─────────────
  useEffect(() => {
    const sock = live();
    const on = (x: SumsTick) => {
      const prev = tick.current; tick.current = x;
      if (!me.current || x.fix) me.current = { x: x.fix?.[0] ?? x.me.x, y: x.fix?.[1] ?? x.me.y, left: me.current?.left ?? false };
      const o = others.current, seen = new Set<string>();
      for (const [id, px, py, left, moving, ghost] of x.seen) {
        seen.add(id); const p = o.get(id);
        if (p) Object.assign(p, { tx: px, ty: py, left: !!left, moving: !!moving, ghost: !!ghost });
        else o.set(id, { x: px, y: py, tx: px, ty: py, left: !!left, moving: !!moving, ghost: !!ghost });
      }
      for (const id of o.keys()) if (!seen.has(id)) o.delete(id);
      if (prev && !prev.lights && x.lights) { play('alarm'); navigator.vibrate?.([80, 60, 80]); }
      if (prev && prev.reactor === null && x.reactor !== null) { play('alarm'); navigator.vibrate?.([200, 100, 200]); }
      if (prev && !prev.me.ghost && x.me.ghost) { play('knock'); navigator.vibrate?.(300); }
    };
    sock.on('sums', on);
    return () => { sock.off('sums', on); };
  }, []);

  // ───────────── keyboard for laptops ─────────────
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input,textarea,dialog,.task-panel,.meeting')) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys.current.add(k); e.preventDefault(); }
      if (k === 'e' || k === ' ') { e.preventDefault(); actions.current.use(); }
      if (k === 'q') actions.current.kill(); if (k === 'r') actions.current.report(); if (k === 'v') actions.current.vent(); if (k === 'm') setMap((x) => !x);
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key.toLowerCase());
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);

  // ───────────── the frame loop ─────────────
  useEffect(() => {
    let raf = 0, last = performance.now(), sentAt = 0, sent = { x: 0, y: 0, left: false }, trailAt = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const el = canvas.current, box = wrap.current, tk = tick.current, m = me.current, { s: snap, v: view } = live_.current;
      if (!el || !box || !tk || !m || !view) return;
      const sh = ship(view.ship), { BUTTON, LIGHTS_PANEL, REACTOR_PANELS, TASKS: SPOTS, VENTS } = sh;
      const w = box.clientWidth, h = box.clientHeight, d = dpr();
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      const ghost = tk.me.ghost, frozen = tk.stage !== 'play' || snap.paused || tk.me.inVent || !!view.problem;
      // input
      let dx = 0, dy = 0;
      const k = keys.current;
      if (k.has('arrowleft') || k.has('a')) dx -= 1; if (k.has('arrowright') || k.has('d')) dx += 1; if (k.has('arrowup') || k.has('w')) dy -= 1; if (k.has('arrowdown') || k.has('s')) dy += 1;
      if (stick.current) { dx = stick.current.dx; dy = stick.current.dy; }
      const len = Math.hypot(dx, dy); if (len > 1) { dx /= len; dy /= len; }
      let moving = false;
      if (!frozen && len > 0.08) {
        const sp = (ghost ? sh.ghostSpeed : sh.speed) * dt;
        const [nx, ny] = sh.step(m.x, m.y, dx * sp, dy * sp, ghost);
        moving = Math.hypot(nx - m.x, ny - m.y) > 0.001; m.x = nx; m.y = ny; if (Math.abs(dx) > 0.15) m.left = dx < 0;
      }
      if (now - sentAt > 100 && (Math.abs(m.x - sent.x) > 0.01 || Math.abs(m.y - sent.y) > 0.01 || m.left !== sent.left)) {
        live().volatile.emit('s:move', { x: Math.round(m.x * 1000) / 1000, y: Math.round(m.y * 1000) / 1000, l: m.left }); sentAt = now; sent = { ...m };
      }
      // others glide to where the server saw them
      const f = 1 - Math.exp(-dt * 14);
      for (const o of others.current.values()) { o.x += (o.tx - o.x) * f; o.y += (o.ty - o.y) * f; }
      // camera and drawing
      const tsec = now / 1000, ctx = el.getContext('2d')!, scale = Math.max(34, Math.min(72, Math.min(w, h) / 8.6));
      const cam: Cam = { x: m.x, y: m.y - 0.6, s: scale, w, h };
      drawShip(ctx, cam, { sh, t: tsec, myTasks: view.tasks, lights: tk.lights, reactor: tk.reactor !== null, panels: tk.panels, vents: view.role === 'phys' && !ghost, labels });
      const d2 = dpr(); ctx.setTransform(scale * d2, 0, 0, scale * d2, (w / 2 - cam.x * scale) * d2, (h / 2 - cam.y * scale) * d2);
      for (const b of tk.bodies) { const p = byIdRef.current.get(b.id); if (p) drawBody(ctx, { x: b.x, y: b.y, avatar: p.avatar }, tsec); }
      drawTrails(ctx, dt);
      const list = [...others.current.entries()].map(([id, o]) => ({ id, ...o })).concat(tk.me.inVent ? [] : [{ id: snap.me.id, x: m.x, y: m.y, tx: m.x, ty: m.y, left: m.left, moving, ghost }]).sort((a, b) => a.y - b.y);
      for (const o of list) {
        const p = byIdRef.current.get(o.id); if (!p) continue;
        if (o.moving && now - trailAt > 40) trail(p.avatar.trail, o.x, o.y, tsec);
        drawPlayer(ctx, { ...o, avatar: p.avatar, nick: p.nick, red: view.role === 'phys' && (view.mates.includes(o.id) || o.id === snap.me.id) }, tsec, o.id.charCodeAt(0));
      }
      if (now - trailAt > 40) trailAt = now;
      // vision: physicists see further, darkness hits only mathematicians
      if (!ghost) {
        const r = tk.lights && view.role === 'math' ? DARK_VISION : view.role === 'phys' ? PHYS_VISION : VISION;
        drawFog(ctx, sh, cam, m.x, m.y, r, 0.9);
      }
      if (tk.reactor !== null) REACTOR_PANELS.forEach((p, i) => !tk.panels[i] && pointer(ctx, cam, p.x, p.y, '#FF3B5C'));
      if (tk.lights && !ghost) pointer(ctx, cam, LIGHTS_PANEL.x, LIGHTS_PANEL.y, '#FFB020');
      // what can be done right here
      const near = (x: number, y: number, r: number) => Math.hypot(m.x - x, m.y - y) <= r;
      let use: Use | null = null;
      if (!tk.me.inVent && tk.stage === 'play') {
        const task = view.tasks.find((x) => !x.done && near(SPOTS[x.id].x, SPOTS[x.id].y, USE_RANGE));
        if (task) use = task.id;
        else if (!ghost && tk.lights && near(LIGHTS_PANEL.x, LIGHTS_PANEL.y, USE_RANGE)) use = 'lights';
        else if (!ghost && tk.reactor !== null && !tk.panels[0] && near(REACTOR_PANELS[0].x, REACTOR_PANELS[0].y, USE_RANGE)) use = 'reactor0';
        else if (!ghost && tk.reactor !== null && !tk.panels[1] && near(REACTOR_PANELS[1].x, REACTOR_PANELS[1].y, USE_RANGE)) use = 'reactor1';
        else if (!ghost && view.buttonsLeft > 0 && tk.reactor === null && near(BUTTON.x, BUTTON.y, BUTTON_RANGE)) use = 'button';
      }
      const report = !ghost && tk.stage === 'play' && !tk.me.inVent && tk.reactor === null && tk.bodies.some((b) => near(b.x, b.y, REPORT_RANGE));
      let kill: string | null = null;
      if (view.role === 'phys' && !ghost && !tk.me.inVent) {
        let best = KILL_RANGE + 0.01;
        for (const [id, o] of others.current) { if (o.ghost || view.mates.includes(id)) continue; const dd = Math.hypot(o.tx - m.x, o.ty - m.y); if (dd < best) { best = dd; kill = id; } }
      }
      const vent = view.role === 'phys' && !ghost && (tk.me.inVent || VENTS.some((x) => near(x.x, x.y, VENT_RANGE)));
      const h2: Hud = { stage: tk.stage, progress: tk.progress, left: Math.ceil(tk.left / 1000) * 1000, lights: tk.lights, reactor: tk.reactor === null ? null : Math.ceil(tk.reactor / 1000) * 1000, panels: tk.panels, use, report, kill, killCd: tk.me.kill, vent, inVent: tk.me.inVent, sabCd: tk.me.sab, buttonCd: tk.me.button, ghost };
      const hk = JSON.stringify(h2); if (hk !== hudKey.current) { hudKey.current = hk; setHud(h2); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [labels]);

  // ───────────── actions ─────────────
  const act = async (e: string, d: object = {}) => { const r = await send(e, d); if (!r.ok && !['not_now', 'too_far'].includes(r.error)) setError(r.error); else setError(null); return r; };
  const actions = useRef({ use: () => {}, kill: () => {}, report: () => {}, vent: () => {} });
  actions.current = {
    use: () => { const u = hud?.use; if (!u) return; if (u === 'button') void act('s:button').then((r) => r.ok && play('meeting')); else void act('s:use', { target: u }); },
    kill: () => { if (hud?.kill && !hud.killCd) void act('s:kill', { id: hud.kill }).then((r) => r.ok && play('knock')); },
    report: () => { if (hud?.report) void act('s:report').then((r) => r.ok && play('meeting')); },
    vent: () => { if (hud?.vent) { void act('s:vent', { action: hud.inVent ? 'exit' : 'enter' }); play('vent'); } },
  };
  // a finished task deserves a moment
  const doneCount = v?.tasks.filter((x) => x.done).length ?? 0, prevDone = useRef(doneCount);
  useEffect(() => { if (doneCount > prevDone.current) { play('achieve'); setToast(t('sums.taskDone')); const i = setTimeout(() => setToast(null), 1600); prevDone.current = doneCount; return () => clearTimeout(i); } prevDone.current = doneCount; }, [doneCount]);

  const down = (e: RPointerEvent) => {
    if ((e.target as Element).closest('button,.task-list,.sums-top')) return;
    const r = wrap.current!.getBoundingClientRect();
    if (e.clientX - r.left > r.width * 0.62 || stick.current) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    stick.current = { id: e.pointerId, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 }; setJoy({ ox: e.clientX - r.left, oy: e.clientY - r.top, dx: 0, dy: 0 });
  };
  const move = (e: RPointerEvent) => {
    const st = stick.current; if (!st || st.id !== e.pointerId) return;
    const R = 56, x = e.clientX - st.ox, y = e.clientY - st.oy, l = Math.hypot(x, y), k = l > R ? R / l : 1;
    st.dx = (x * k) / R; st.dy = (y * k) / R; setJoy((j) => (j ? { ...j, dx: x * k, dy: y * k } : j));
  };
  const up = (e: RPointerEvent) => { if (stick.current?.id === e.pointerId) { stick.current = null; setJoy(null); } };

  if (!v) return null;
  const phys = v.role === 'phys', h = hud, tasksDone = v.tasks.filter((x) => x.done).length;
  return <div className={`sums ${phys ? 'is-phys' : 'is-math'} ${h?.ghost ? 'is-ghost' : ''} ${h?.reactor !== null && h?.reactor !== undefined ? 'alarm' : ''}`} ref={wrap} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: 'none' }}>
    <canvas ref={canvas} className="sums-canvas" aria-label={t('sums.shipView')} role="img" />
    <div className="sums-top">
      <div className="bar"><span className="bar-label">{t('sums.repair')}</span><i><u style={{ width: `${Math.round((h?.progress ?? 0) * 100)}%` }} /></i><b>{Math.round((h?.progress ?? 0) * 100)} %</b></div>
      <p className="clock" aria-label={t('sums.timeLeft')}>{fmt(h?.left ?? 0)}</p>
      <button type="button" className="icon-btn map-btn" aria-label={t('sums.map')} onClick={() => setMap(true)}><svg viewBox="0 0 24 24" width="22" aria-hidden><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg></button>
    </div>
    <details className="task-list" open={wide}><summary>{phys ? t('sums.fakeTasks') : t('sums.myTasks')} <b>{tasksDone}/{v.tasks.length}</b></summary><ul>{v.tasks.map((x) => <li key={x.id} className={x.done ? 'done' : ''}><span>{t(`task.${x.id}` as Key)}</span><small>{t(`room.${TASKS[x.id].room}` as Key)}</small><em role="img" aria-label={`${x.step}/${TASK_STEPS}`}>{Array.from({ length: TASK_STEPS }, (_, i) => <i key={i} className={i < x.step ? 'on' : ''} />)}</em></li>)}</ul>{phys && <p className="hint">{t('sums.fakeHint')}</p>}</details>
    {h?.ghost && <p className="banner ghost">{t(phys ? 'sums.ghostPhys' : 'sums.ghost')}</p>}
    {h?.lights && !h.ghost && <p className="banner warn">{t(phys ? 'sums.lightsPhys' : 'sums.lights')}</p>}
    {h?.reactor != null && <p className="banner danger" role="alert">{t('sums.reactor', { t: fmt(h.reactor) })} <span className="panels">{h.panels.map((ok, i) => <i key={i} className={ok ? 'ok' : ''}>{ok ? '✓' : '!'}</i>)}</span></p>}
    {toast && <p className="sums-toast" role="status">{toast}</p>}
    {joy && <div className="joy" style={{ left: joy.ox, top: joy.oy }} aria-hidden><i style={{ transform: `translate(${joy.dx}px, ${joy.dy}px)` }} /></div>}
    {!joy && !v.problem && <p className="joy-hint" aria-hidden>{t('sums.joyHint')}</p>}
    {!v.problem && !v.meeting && <div className="sums-acts">
      {phys && !h?.ghost && <>
        <button type="button" className="act sab" disabled={!!h?.sabCd || !!h?.lights || h?.reactor != null} onClick={() => setSab(true)}><Glyph id="sab" /><span>{h?.sabCd ? h.sabCd : t('sums.sabotage')}</span></button>
        {h?.vent && <button type="button" className="act vent" onClick={actions.current.vent}><Glyph id="vent" /><span>{t(h.inVent ? 'sums.ventExit' : 'sums.vent')}</span></button>}
        {h?.inVent && <button type="button" className="act vent" onClick={() => { void act('s:vent', { action: 'next' }); play('vent'); }}><Glyph id="next" /><span>{t('sums.ventNext')}</span></button>}
        <button type="button" className="act kill" disabled={!h?.kill || !!h.killCd} onClick={actions.current.kill}><Glyph id="ruler" /><span>{h?.killCd ? h.killCd : t('sums.knock')}</span></button>
      </>}
      {!h?.ghost && <button type="button" className="act report" disabled={!h?.report} onClick={actions.current.report}><Glyph id="report" /><span>{t('sums.report')}</span></button>}
      <button type="button" className={`act use ${h?.use === 'button' ? 'emergency' : ''}`} disabled={!h?.use || (h.use === 'button' && !!h.buttonCd)} onClick={actions.current.use}><Glyph id={h?.use === 'button' ? 'button' : 'use'} /><span>{h?.use === 'button' ? (h.buttonCd ? h.buttonCd : t('sums.emergency')) : h?.use === 'lights' || h?.use?.startsWith('reactor') ? t('sums.fix') : t('sums.use')}</span></button>
    </div>}
    <ErrorNote code={error} />
    {v.problem && <TaskPanel p={v.problem} phys={phys} />}
    {map && <div className="sums-map-wrap" role="dialog" aria-label={t('sums.map')}><SumsMap size={v.ship} me={me.current} tasks={v.tasks} lights={!!h?.lights} reactor={h?.reactor != null} panels={h?.panels ?? [false, false]} /><button type="button" className="btn primary" onClick={() => setMap(false)}>{t('ui.close')}</button></div>}
    {sab && <div className="sab-menu" role="dialog" aria-label={t('sums.sabotage')}><button type="button" className="btn" onClick={() => { setSab(false); void act('s:sab', { kind: 'lights' }); }}><Glyph id="bulb" />{t('sums.sabLights')}</button><button type="button" className="btn danger" onClick={() => { setSab(false); void act('s:sab', { kind: 'reactor' }); }}><Glyph id="reactor" />{t('sums.sabReactor')}</button><button type="button" className="btn ghost" onClick={() => setSab(false)}>{t('ui.cancel')}</button></div>}
    {v.meeting && <Meeting s={s} v={v} />}
  </div>;
}

export function Glyph({ id }: { id: string }) {
  const p: Record<string, ReactNode> = {
    use: <path d="M12 3l2.5 5.500L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.500-.5z" />,
    report: <><path d="M12 3L2 20h20z" /><path d="M12 9v5M12 17v.5" stroke="#1A1440" strokeWidth="2.400" strokeLinecap="round" /></>,
    ruler: <><rect x="3" y="9" width="18" height="6" rx="1.500" transform="rotate(-35 12 12)" /><path d="M8 13.500l1 1.500M11 11.500l1 1.500M14 9.500l1 1.500" stroke="#1A1440" strokeWidth="1.600" transform="rotate(0)" /></>,
    vent: <><rect x="4" y="6" width="16" height="12" rx="2" /><path d="M7 9.500h10M7 12h10M7 14.500h10" stroke="#1A1440" strokeWidth="1.600" /></>,
    next: <path d="M5 5l8 7-8 7zM13 5l8 7-8 7z" />,
    sab: <path d="M13 2L4 14h6l-1 8 9-12h-6z" />,
    button: <><circle cx="12" cy="13" r="8" /><ellipse cx="12" cy="11" rx="6" ry="4" fill="#FF8A9A" /></>,
    bulb: <path d="M12 2a6 6 0 00-3.500 10.900V16h7v-3.100A6 6 0 0012 2zM9 18h6v2H9z" />,
    reactor: <><circle cx="12" cy="12" r="3" /><path d="M12 3a9 9 0 017.800 4.500L14.600 10.500A3 3 0 0012 9zM4.200 7.500A9 9 0 0112 3v6a3 3 0 00-2.600 1.500zM12 21a9 9 0 01-7.800-4.500l5.200-3a3 3 0 005.200 0l5.200 3A9 9 0 0112 21z" /></>,
  };
  return <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden>{p[id]}</svg>;
}

/** One console: a chain of problems. A wrong answer locks it for a moment and shows how it was meant. */
function TaskPanel({ p, phys }: { p: SumsProblem; phys: boolean }) {
  const { t, l, num } = useI18n(), [busy, setBusy] = useState(false), [fb, setFb] = useState<{ ok: boolean; right: unknown; why: string; type: string; options?: { cs: string; en: string }[]; until: number } | null>(null), [, rerender] = useState(0);
  useEffect(() => { if (!fb) return; const i = setInterval(() => { if (Date.now() > fb.until) setFb(null); rerender((x) => x + 1); }, 200); return () => clearInterval(i); }, [fb]);
  const go = async (answer: number | boolean) => {
    if (busy || fb) return; setBusy(true);
    const r = await send<{ correct: boolean; done: boolean; right: unknown; explanation: { cs: string; en: string } }>('s:answer', { key: p.key, answer });
    setBusy(false);
    if (!r.ok) return;
    play(r.correct ? 'correct' : 'wrong'); navigator.vibrate?.(r.correct ? 30 : [30, 60, 30]);
    setFb({ ok: r.correct, right: r.right, why: l(r.explanation), type: p.type, options: p.options, until: Date.now() + (r.correct ? 700 : 3000) });
  };
  const name = p.task === 'lights' ? t('sums.fixLights') : p.task.startsWith('reactor') ? t('sums.fixReactor') : t(`task.${p.task}` as Key);
  const steps = p.task in TASKS ? TASK_STEPS : 1, rightText = fb && (fb.type === 'choice' ? l(fb.options![fb.right as number]) : fb.type === 'truefalse' ? t(fb.right ? 'q.true' : 'q.false') : num(fb.right as number));
  return <div className="task-panel" role="dialog" aria-label={name}>
    <header><b>{name}</b><em role="img" aria-label={`${p.step + 1}/${steps}`}>{Array.from({ length: steps }, (_, i) => <i key={i} className={i < p.step ? 'on' : i === p.step ? 'now' : ''} />)}</em><button type="button" className="icon-btn" aria-label={t('ui.close')} disabled={!!fb && !fb.ok} onClick={() => void send('s:close')}>✕</button></header>
    {phys && <p className="hint">{t('sums.physTaskHint')}</p>}
    {fb ? <div className={`fb ${fb.ok ? 'ok' : 'nok'}`} role="status"><h2>{t(fb.ok ? 'pg.correct' : 'pg.wrong')}</h2>{!fb.ok && <><p className="right-is"><small>{t('q.correctIs')}</small><b><MathText>{rightText!}</MathText></b></p>{fb.why && <p className="explain"><MathText>{fb.why}</MathText></p>}<p className="lock">{t('sums.locked', { n: Math.max(1, Math.ceil((fb.until - Date.now()) / 1000)) })}</p></>}</div>
      : <><h2 className="q-text"><MathText>{l(p.text)}</MathText></h2>
        {p.type === 'number' ? <Keypad key={p.key} send={go} busy={busy} /> : <div className={`opts n${p.type === 'choice' ? 4 : 2}`}>{p.type === 'choice' ? p.options!.map((o, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy} onClick={() => go(i)}><i aria-hidden>{'ABCD'[i]}</i><MathText>{l(o)}</MathText></button>) : [true, false].map((x, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy} onClick={() => go(x)}>{t(x ? 'q.true' : 'q.false')}</button>)}</div>}</>}
  </div>;
}

// ───────────── the meeting ─────────────
export function phraseText(t: (k: Key, p?: Record<string, string | number>) => string, c: { phrase: Phrase; p?: string; r?: RoomId }, nick: (id: string) => string) {
  return t(`phrase.${c.phrase}` as Key, { p: c.p ? nick(c.p) : '', r: c.r ? t(`room.${c.r}` as Key) : '' });
}
function Meeting({ s, v }: { s: PlayerSnapshot; v: SumsView }) {
  const { t } = useI18n(), m = v.meeting!, [pick, setPick] = useState<string | null>(null), [compose, setCompose] = useState<{ phrase: Phrase; p?: string } | null>(null), [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(m.endsIn), at = useRef({ t: performance.now(), ms: m.endsIn, talk: m.talkLeft });
  useEffect(() => { at.current = { t: performance.now(), ms: m.endsIn, talk: m.talkLeft }; }, [m.endsIn, m.talkLeft]);
  useEffect(() => { const i = setInterval(() => setLeft(Math.max(0, at.current.ms - (performance.now() - at.current.t))), 250); return () => clearInterval(i); }, []);
  const talk = Math.max(0, at.current.talk - (performance.now() - at.current.t));
  const byId = new Map(s.players.map((p) => [p.id, p])), nick = (id: string) => byId.get(id)?.nick ?? '?';
  const alive = (id: string) => !v.dead.includes(id) && !v.ejected.includes(id) && m.votes.some((x) => x.id === id);
  const me = s.me.id, canVote = !v.ghost && m.votes.some((x) => x.id === me) && !m.result, voted = m.votes.find((x) => x.id === me)?.voted;
  const vote = async (id: string) => { const r = await send('s:vote', { id }); setError(r.ok ? null : r.error); if (r.ok) { setPick(null); play('click'); } };
  const say = async (c: { phrase: Phrase; p?: string; r?: RoomId }) => { const r = await send('s:say', c); setError(r.ok ? null : r.error); setCompose(null); };
  const choosePhrase = (phrase: Phrase) => { const n = PHRASE_NEEDS[phrase]; if (!n.length) void say({ phrase }); else setCompose({ phrase }); };
  const crew = s.players.filter((p) => byId.has(p.id));
  if (m.result) return <div className="meeting result" role="dialog" aria-label={t('sums.result')}><Ejection s={s} v={v} /></div>;
  return <div className="meeting" role="dialog" aria-label={t('sums.meeting')}>
    <header><h1>{m.body ? t('sums.bodyFound', { nick: nick(m.body) }) : t('sums.emergencyBy', { nick: nick(m.by) })}</h1><p className="clock">{talk > 0 ? t('sums.talk', { n: Math.ceil(talk / 1000) }) : t('sums.voteNow', { n: Math.ceil(left / 1000) })}</p></header>
    <ul className="crew">{crew.map((p) => { const a = alive(p.id), vt = m.votes.find((x) => x.id === p.id)?.voted; return <li key={p.id} className={`${a ? '' : 'out'} ${pick === p.id ? 'picked' : ''} ${p.id === m.by ? 'caller' : ''}`}><button type="button" disabled={!canVote || !!voted || !a || talk > 0} onClick={() => setPick(p.id)}><Avatar a={p.avatar} size="100%" /><b>{p.nick}</b>{vt && <i className="voted">{t('sums.voted')}</i>}{!a && <i className="x" aria-label={t('sums.out')}>✕</i>}</button></li>; })}</ul>
    {canVote && !voted && <div className="vote-row">{pick ? <><button type="button" className="btn danger big" onClick={() => vote(pick)}>{t('sums.voteFor', { nick: nick(pick) })}</button><button type="button" className="btn ghost" onClick={() => setPick(null)}>{t('ui.cancel')}</button></> : <button type="button" className="btn" disabled={talk > 0} onClick={() => vote('skip')}>{t('sums.skip')}</button>}</div>}
    {voted && <p className="note" role="status">{t('sums.youVoted')}</p>}
    {v.ghost && <p className="note">{t('sums.ghostMeeting')}</p>}
    <ErrorNote code={error} />
    <section className="m-chat"><ul aria-live="polite">{m.chat.slice(-8).map((c) => <li key={c.id}><Avatar a={byId.get(c.from)?.avatar ?? s.me.avatar} size={26} /><b>{nick(c.from)}:</b> {phraseText(t, c, nick)}</li>)}</ul>
      {!v.ghost && <div className="phrases">{compose ? <><p>{t(`phrase.${compose.phrase}` as Key, { p: compose.p ? nick(compose.p) : '…', r: '…' })}</p>
        {PHRASE_NEEDS[compose.phrase].includes('p') && !compose.p ? <div className="who">{crew.filter((p) => p.id !== me).map((p) => <button key={p.id} type="button" onClick={() => PHRASE_NEEDS[compose.phrase].includes('r') ? setCompose({ ...compose, p: p.id }) : void say({ ...compose, p: p.id })}><Avatar a={p.avatar} size={30} />{p.nick}</button>)}</div>
          : <div className="who">{ROOM_IDS.map((r) => <button key={r} type="button" onClick={() => void say({ ...compose, r })}>{t(`room.${r}` as Key)}</button>)}</div>}
        <button type="button" className="btn ghost small" onClick={() => setCompose(null)}>{t('ui.cancel')}</button></>
        : PHRASES.map((ph) => <button key={ph} type="button" onClick={() => choosePhrase(ph)}>{t(`phraseBtn.${ph}` as Key)}</button>)}</div>}
    </section>
  </div>;
}
export function Ejection({ s, v }: { s: { players: PublicPlayer[] }; v: { meeting: SumsView['meeting'] } }) {
  const { t } = useI18n(), r = v.meeting!.result!, byId = new Map(s.players.map((p) => [p.id, p])), out = r.out ? byId.get(r.out) : null;
  useEffect(() => { play(out ? 'eject' : 'click'); }, []);
  return <div className="eject"><div className="space-out">{out && <div className="floater"><Avatar a={out.avatar} size={120} scene={false} /></div>}</div>
    <h1>{out ? t('sums.ejected', { nick: out.nick }) : r.tie ? t('sums.tie') : t('sums.noEject')}</h1>
    {out && r.wasPhysicist !== null && <p className={`verdict ${r.wasPhysicist ? 'phys' : 'math'}`}>{t(r.wasPhysicist ? 'sums.wasPhys' : 'sums.wasMath', { nick: out.nick })}</p>}
    <ul className="tally">{r.tally.map((x) => <li key={x.id}><span>{x.id === 'skip' ? t('sums.skipped') : byId.get(x.id)?.nick}</span><b>{x.n}</b><span className="by">{x.by.map((id) => { const p = byId.get(id); return p ? <Avatar key={id} a={p.avatar} size={22} title={p.nick} /> : null; })}</span></li>)}</ul></div>;
}

/** The few seconds before the mission: who am I? */
export function SumsRole({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), v = s.me.data as SumsView | null, byId = new Map(s.players.map((p) => [p.id, p]));
  useEffect(() => { play(v?.role === 'phys' ? 'alarm' : 'start'); navigator.vibrate?.(v?.role === 'phys' ? [100, 50, 100] : 60); }, []);
  if (!v) return null;
  const phys = v.role === 'phys';
  return <div className={`role-card ${phys ? 'phys' : 'math'}`} role="status"><p>{t('sums.youAre')}</p><h1>{t(phys ? 'sums.physicist' : 'sums.mathematician')}</h1><Avatar a={s.me.avatar} size={140} className="bob" />
    <p className="goal">{t(phys ? 'sums.physGoal' : 'sums.mathGoal')}</p>
    {phys && v.mates.length > 0 && <p className="mates">{t('sums.mates')} {v.mates.map((id) => byId.get(id)?.nick).join(', ')}</p>}
    {!phys && <p className="mates">{t('sums.amongYou', { n: v.physCount })}</p>}</div>;
}
export function SumsResults({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), v = s.me.data as SumsView | null;
  if (!v) return null;
  const won = v.winner === v.role, roles = v.roles ?? {};
  return <div className="presults sums-res"><h1 className={`win ${v.winner ?? ''}`}>{v.winner ? t(v.winner === 'math' ? 'sums.mathWin' : 'sums.physWin') : t('res.title')}</h1>{v.why && <p className="why">{t(`sums.why.${v.why}` as Key)}</p>}
    <section className="me-card"><Avatar a={s.me.avatar} size={120} className={won ? 'jump' : ''} /><h2>{t(won ? 'sums.youWon' : 'sums.youLost')}</h2><p>{t(v.role === 'phys' ? 'sums.physicist' : 'sums.mathematician')}</p><p>{t('sums.points', { n: s.me.score })}</p><p>{t('res.correct2', { n: s.me.correct, m: s.me.correct + s.me.wrong })}</p></section>
    <RoleList players={s.players} roles={roles} />
    <Link className="btn primary" to="/join" onClick={() => { void send('player:leave'); seat.set('player', null); }}>{t('res.newGame')}</Link></div>;
}
export function RoleList({ players, roles }: { players: { id: string; nick: string; avatar: A; score: number }[]; roles: Record<string, 'math' | 'phys'> }) {
  const { t, num } = useI18n();
  return <ul className="role-list">{players.map((p) => <li key={p.id} className={roles[p.id] ?? ''}><Avatar a={p.avatar} size={44} /><b>{p.nick}</b><small>{roles[p.id] ? t(roles[p.id] === 'phys' ? 'sums.physicist' : 'sums.mathematician') : ''}</small><span>{num(p.score)}</span></li>)}</ul>;
}
