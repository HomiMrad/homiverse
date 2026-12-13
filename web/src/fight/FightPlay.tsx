import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ACTS, ARENA, BOSS_X, body, course, DIFF_N, F, FACES, GROUND, H, LINES, MAX_HEARTS, MINION_SPEED, RUN, SLAM_SPEED, step, WALL_X,
  type Body, type FightProblem, type FightStats, type FightTick, type FightView, type Line,
} from '../../../shared/fight.ts';
import type { Avatar as A, PlayerSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { ErrorNote, MathText } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { live, play, seat, send } from '../lib.ts';
import { Keypad } from '../pages/PlayerRoom.tsx';
import { Admin } from './Admin.tsx';
import * as D from './draw.ts';
import { Pict } from './Rules.tsx';

export const ARENA_STAGES = ['rest', 'fight', 'portal', 'lost', 'over'];
const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** how long the floor laser warns, as the server has it */
export const warnMs = (boss: FightView['boss'], half: boolean) => [1400, 1200, 1050][DIFF_N[boss]] * (half ? 0.9 : 1);
interface Other { x: number; y: number; tx: number; ty: number; f: number; hearts: number }
interface Hud { st: FightTick['st']; hearts: number; hp: number; max: number; shield: number; shieldMax: number; shieldSecs: number; sec: number; left: number | null; cue: boolean; wait: boolean }

/** Everything that arrives from the server, kept outside React so the frame loop can read it at 60 frames a second. */
export function useFightFeed(myId: string | null) {
  const tick = useRef<FightTick | null>(null), clock = useRef({ gt: 0, at: 0 }), others = useRef(new Map<string, Other>());
  const bolts = useRef<{ from: string; tx: number; ty: number; t0: number }[]>([]), [say, setSay] = useState<{ line: Line; n: number } | null>(null), sayN = useRef(-1);
  useEffect(() => {
    const sock = live();
    const on = (x: FightTick) => {
      tick.current = x; clock.current = { gt: x.gt, at: performance.now() };
      const o = others.current, seen = new Set<string>();
      for (const [id, px, py, f, hearts] of x.ps) {
        if (id === myId) continue;
        seen.add(id); const p = o.get(id);
        if (p && Math.abs(p.tx - px) < 6) Object.assign(p, { tx: px, ty: py, f, hearts }); else o.set(id, { x: px, y: py, tx: px, ty: py, f, hearts });
      }
      for (const id of o.keys()) if (!seen.has(id)) o.delete(id);
      const now = performance.now();
      for (const [from, tx, ty] of x.sh) bolts.current.push({ from, tx, ty, t0: now });
      if (bolts.current.length > 120) bolts.current.splice(0, bolts.current.length - 120);
      if (x.sayN !== sayN.current) { const first = sayN.current < 0; sayN.current = x.sayN; if (x.say >= 0 && (!first || x.gt < 4000)) setSay({ line: LINES[x.say], n: x.sayN }); }
    };
    sock.on('fight', on);
    return () => { sock.off('fight', on); };
  }, [myId]);
  useEffect(() => { if (!say) return; const i = setTimeout(() => setSay(null), 3800); return () => clearTimeout(i); }, [say]);
  return { tick, clock, others, bolts, say };
}
/** where things that walk along the floor are now: a tick is up to a tenth of a second old */
export const waveX = (x: number, ago: number) => x - SLAM_SPEED * (ago / 1000);
export const minionX = (x: number, ago: number, boss: FightView['boss']) => (x > WALL_X - 0.6 ? x : x - MINION_SPEED[DIFF_N[boss]] * (ago / 1000));
/** something is about to reach my hero, or is reaching it: time to jump */
export function jumpCue(tk: FightTick, v: { boss: FightView['boss'] }, x: number, ago: number, running: boolean) {
  const half = !!tk.b[7], warn = warnMs(v.boss, half);
  for (const [, x0, x1, , , on, part] of tk.lz) {
    const until = on ? 0 : (1 - part) * warn - ago, at = x + (running ? RUN * Math.max(0, until) / 1000 : 0);
    if (until < 320 && until > -250 && at + 0.35 > x0 && at - 0.35 < x1) return true;
  }
  for (const w of tk.wv) { const d = waveX(w, ago) - x; if (d > -0.4 && d < SLAM_SPEED * 0.32) return true; }
  for (const [, mx] of tk.mn) { const d = minionX(mx, ago, v.boss) - x; if (mx < WALL_X - 0.6 && d > -0.4 && d < MINION_SPEED[DIFF_N[v.boss]] * 0.4 + 0.5) return true; }
  return false;
}
/** draws one frame of the world: shared by the phones and the big screen */
export function drawWorld(ctx: CanvasRenderingContext2D, c: D.Cam, o: {
  tk: FightTick; v: { seed: number; boss: FightView['boss'] }; ms: number; t: number; byId: Map<string, { avatar: A; nick: string }>; others: Map<string, Other>; ago: number;
  me: { id: string; b: Body; moving: boolean; inv: boolean; label: string } | null; bolts: { from: string; tx: number; ty: number; t0: number }[]; now: number; jitter: number; people?: number;
}) {
  const { tk, t } = o, arena = ARENA_STAGES.includes(tk.st), lv = arena ? ARENA : course(o.v.seed, o.v.boss);
  const [, , shieldLeft, shieldMax, face, act, actT] = tk.b;
  D.background(ctx, c, arena, t);
  const look = { face: FACES[face], act: ACTS[act], actT, shield: shieldLeft >= 0 ? shieldLeft / Math.max(1, shieldMax) : null, jitter: o.jitter };
  if (!arena) {
    // the Admin towers over the course from behind; on a narrow phone he is smaller and fainter
    const d = D.dpr(), narrow = c.w < c.h, u = Math.min((c.h * 0.8) / 10, (c.w * (narrow ? 0.5 : 0.36)) / 6.67), feet = D.toScreen(c, 0, GROUND)[1] + u * 0.2;
    ctx.setTransform(u * d, 0, 0, u * d, Math.max(u * 2.2, c.w * 0.12) * d, feet * d);
    D.boss(ctx, 0, 0, 10, { ...look, alpha: tk.st === 'intro' ? 1 : narrow ? 0.6 : 0.82 }, t);
  }
  D.level(ctx, c, { lv, gates: tk.gates, t, ms: o.ms, arena });
  D.world(ctx, c);
  const x0 = c.x - c.w / c.s / 2 - 2, x1 = c.x + c.w / c.s / 2 + 2;
  ctx.fillStyle = '#0A0618'; ctx.fillRect(x0, H, x1 - x0, 40);
  if (arena && tk.st !== 'portal') D.boss(ctx, BOSS_X, GROUND, 10, look, t);
  else if (tk.st === 'portal') {
    const k = Math.min(1, tk.gt / 5500);
    if (tk.gt < 3200) D.boss(ctx, BOSS_X, GROUND, 10, { ...look, jitter: 0.25 }, t);
    D.portal(ctx, BOSS_X, GROUND - 5, Math.max(0.3, k * k * 26), t);
  }
  // arrows over the obstacles just ahead of me: jump here
  if (!arena && o.me && tk.st === 'run') {
    const cx = (lv as ReturnType<typeof course>).obstacles;
    for (const [ox, w] of cx) { const mid = ox + w / 2, d = mid - o.me.b.x; if (d > 0.5 && d < 9) D.chevron(ctx, mid, t, Math.min(1, (9 - d) / 3)); }
  }
  for (const [id, dx, dy] of tk.dn) { const p = o.byId.get(id); if (p) D.downed(ctx, dx, dy, p.avatar, p.nick, t); }
  for (const [, mx, mhp] of tk.mn) { const x = minionX(mx, o.ago, o.v.boss); if (x < WALL_X - 0.3) D.minion(ctx, x, GROUND, true, mhp, t); }
  for (const [, lx0, lx1, ly0, ly1, on, part] of tk.lz) D.laser(ctx, lx0, lx1, ly0, ly1, !!on, part, t);
  for (const w of tk.wv) D.wave(ctx, Math.max(0.5, waveX(w, o.ago)), t);
  // people: the portal pulls everybody in
  const pull = tk.st === 'portal' ? Math.min(1, Math.max(0, (tk.gt - 3000) / 2500)) : 0;
  const pos = new Map<string, { x: number; y: number; left: boolean }>();
  const gun = tk.st === 'fight', labels: [number, number][] = [];
  const free = (x: number, y: number) => { if (labels.some(([lx, ly]) => Math.abs(lx - x) < 1.3 && Math.abs(ly - y) < 0.5)) return false; labels.push([x, y]); return true; };
  if (o.me) labels.push([o.me.b.x, o.me.b.y]);
  let i = 0;
  for (const [id, p] of o.others) {
    const who = o.byId.get(id); if (!who) continue;
    const x = p.x + (BOSS_X - p.x) * pull * pull, y = p.y + (GROUND - 5 - p.y) * pull * pull;
    pos.set(id, { x, y, left: false });
    if (pull < 0.95) D.fighter(ctx, { x, y, left: false, moving: !!(p.f & F.MOVING), air: !!(p.f & F.AIR), inv: !!(p.f & F.INV), avatar: who.avatar, nick: free(x, y) ? who.nick : '', me: false }, t, gun, i++, o.people);
  }
  if (o.me) {
    const who = o.byId.get(o.me.id), b = o.me.b;
    const x = b.x + (BOSS_X - b.x) * pull * pull, y = b.y + (GROUND - 5 - b.y) * pull * pull;
    pos.set(o.me.id, { x, y, left: false });
    if (who && pull < 0.95) { D.fighter(ctx, { x, y, left: false, moving: o.me.moving, air: !b.ground, inv: o.me.inv, avatar: who.avatar, nick: who.nick, me: true }, t, gun, 99); if (o.me.label) D.marker(ctx, x, y, o.me.label, t); }
  }
  // shots fly for a moment
  const keep: typeof o.bolts = [];
  for (const s of o.bolts) {
    const k = 1 - (o.now - s.t0) / 160; if (k <= 0) continue; keep.push(s);
    const p = pos.get(s.from); if (!p) continue;
    const g = o.people ?? 1, [mx, my] = D.muzzle(p); D.bolt(ctx, p.x + (mx - p.x) * g, p.y + (my - p.y) * g, s.tx, s.ty, k, false);
  }
  o.bolts.splice(0, o.bolts.length, ...keep);
}

/** The phone during Homi Fight: the world, one button (the whole screen), hearts and the questions. */
export function FightPlay({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), v = s.me.data as FightView | null;
  const wrap = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const live_ = useRef({ s, v, you: t('fight.you') }); live_.current = { s, v, you: t('fight.you') };
  const feed = useFightFeed(s.me.id);
  const me = useRef<Body | null>(null), jumpEdge = useRef(false);
  const [hud, setHud] = useState<Hud | null>(null), hudKey = useRef('');
  const [toast, setToast] = useState<string | null>(null), [portrait, setPortrait] = useState(() => innerHeight > innerWidth * 1.15);
  const [tapHint, setTapHint] = useState(true), hintGone = useRef(false);
  const byIdRef = useRef(new Map<string, { avatar: A; nick: string }>()); byIdRef.current = new Map(s.players.map((p) => [p.id, { avatar: p.avatar, nick: p.nick }]));
  useEffect(() => { D.preload(); const i = setTimeout(() => setPortrait(false), 6000); return () => clearTimeout(i); }, []);

  // ───────────── corrections and hits from the server ─────────────
  useEffect(() => {
    const sock = live();
    const on = (x: { fix?: [number, number]; hit?: number }) => {
      if (x.fix) me.current = body(x.fix[0], x.fix[1]);
      if (x.hit) { play('hurt'); navigator.vibrate?.(120); }
    };
    sock.on('fme', on);
    return () => { sock.off('fme', on); };
  }, []);

  // ───────────── the one button: the space bar, the arrow up, W or Enter on a laptop ─────────────
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input,textarea,dialog,.fight-panel,button,a')) return;
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'w', 'enter'].includes(k)) { if (!e.repeat) jumpEdge.current = true; e.preventDefault(); }
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);

  // ───────────── the frame loop ─────────────
  useEffect(() => {
    let raf = 0, last = performance.now(), sentAt = 0, sent = { x: -1, y: -1 }, cx = -1, cy = 0, lastShot = 0, lastHearts = MAX_HEARTS, lastSt = '', runAt = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const el = canvas.current, box = wrap.current, tk = feed.tick.current, { s: snap, v: view, you } = live_.current;
      if (!el || !box || !tk || !view) return;
      const w = box.clientWidth, h = box.clientHeight, d = D.dpr();
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      const arena = ARENA_STAGES.includes(tk.st), lv = arena ? ARENA : course(view.seed, view.boss);
      const mine = tk.ps.find((x) => x[0] === snap.me.id);
      if (!me.current && mine) me.current = body(mine[1], mine[2]);
      if (tk.st !== lastSt) { if (lastSt && tk.st === 'portal') play('portal'); if (tk.st === 'run') runAt = now; lastSt = tk.st; }
      const m = me.current, ago = snap.paused ? 0 : Math.min(400, now - feed.clock.current.at);
      const ms = feed.clock.current.gt + ago;
      // the hero runs by itself on the course and stands on its spot in the arena; the button only jumps
      const jump = jumpEdge.current; jumpEdge.current = false;
      const canMove = ['run', 'rest', 'fight'].includes(tk.st) && !snap.paused && !view.down && !view.problem && !!m && m.y < H + 1;
      let moving = false;
      if (canMove && m) {
        const wasGround = m.ground, jumps = m.jumps, x0 = m.x;
        step(lv, m, tk.st === 'run' ? 1 : 0, jump, dt, tk.gates);
        if ((wasGround && !m.ground && m.vy < 0) || m.jumps > jumps) play('jump');
        moving = Math.abs(m.x - x0) > 0.001;
        if (now - sentAt > 90 && (Math.abs(m.x - sent.x) > 0.005 || Math.abs(m.y - sent.y) > 0.005)) {
          live().volatile.emit('f:move', { x: Math.round(m.x * 1000) / 1000, y: Math.round(m.y * 1000) / 1000, vx: Math.round(m.vx * 10) / 10, vy: Math.round(m.vy * 10) / 10 }); sentAt = now; sent = { x: m.x, y: m.y };
        }
      }
      const f = 1 - Math.exp(-dt * 14);
      for (const o of feed.others.current.values()) { o.x += (o.tx - o.x) * f; o.y += (o.ty - o.y) * f; }
      // camera: a little ahead of the hero, the floor low on the screen; in the arena as much of the floor as fits
      const portraitNow = h > w;
      const sc = arena ? Math.max(16, Math.min(56, Math.min(h / 12, w / (portraitNow ? 15 : 24)))) : Math.max(18, Math.min(64, Math.min(h / 13, w / 10))), vw = w / sc, vh = h / sc;
      const down = tk.dn.find((x) => x[0] === snap.me.id), fx = down ? down[1] : m?.x ?? 3, fy = down ? down[2] : m?.y ?? GROUND;
      let tx = fx + (arena ? vw * 0.3 : 2.2);
      if (arena && vw >= ARENA.W - 1) tx = ARENA.W / 2;
      tx = Math.max(vw / 2, Math.min(lv.W - vw / 2, tx));
      const ty = Math.min(GROUND - 0.2 * vh, fy + 0.2 * vh, (arena ? H + 0.3 : H + 1.5) - vh / 2);
      if (cx < 0) { cx = tx; cy = ty; } else { const g = 1 - Math.exp(-dt * 8); cx += (tx - cx) * g; cy += (ty - cy) * g; }
      const cam: D.Cam = { x: cx, y: cy, s: sc, w, h }, ctx = el.getContext('2d')!, tsec = now / 1000;
      if (tk.st === 'portal' && tk.gt > 5500 || tk.st === 'over' && view.winner === 'class') D.dimension(ctx, w, h, tsec, s.players.map((p) => p.avatar));
      else drawWorld(ctx, cam, { tk, v: view, ms, t: tsec, ago, byId: byIdRef.current, others: feed.others.current, me: m && !down ? { id: snap.me.id, b: m, moving, inv: !!(mine && mine[3] & F.INV), label: arena && tk.ps.length > 1 ? you : '' } : null, bolts: feed.bolts.current, now, jitter: tk.sh.length ? 0.04 : 0 });
      // the Admin stomps out of sight: a mark at the right edge
      const act = ACTS[tk.b[5]], edge = cx + vw / 2;
      if (arena && tk.st === 'fight' && ((tk.wv.some((x) => waveX(x, ago) > edge)) || (act === 'slam' && !tk.wv.length && edge < BOSS_X - 2))) D.edgeWarn(ctx, cam, GROUND - 0.5, tsec, '#FFB020');
      // sounds of my own game
      for (const sh of tk.sh) if (sh[0] === snap.me.id && now - lastShot > 320) { play('pew'); lastShot = now; }
      const hearts = mine?.[4] ?? view.hearts;
      if (hearts > lastHearts && !down) play('pickup');
      lastHearts = hearts;
      const cue = !!m && !down && !view.problem && (tk.st === 'run' || tk.st === 'fight') && jumpCue(tk, view, m.x, ago, tk.st === 'run');
      const sec = tk.st === 'run' ? (lv as ReturnType<typeof course>).sections[tk.sec] : null, wait = !!(sec && m && !(tk.gates & (1 << tk.sec)) && m.x > sec.gateX - 1.6);
      if (!hintGone.current && tk.st === 'run' && runAt && now - runAt > 15000) { hintGone.current = true; setTapHint(false); }
      const h2: Hud = { st: tk.st, hearts: down ? 0 : hearts, hp: tk.b[0], max: tk.b[1], shield: tk.b[2], shieldMax: tk.b[3], shieldSecs: tk.b[8], sec: tk.sec, left: tk.left === null ? null : Math.ceil(tk.left / 1000), cue, wait };
      const hk = JSON.stringify(h2); if (hk !== hudKey.current) { hudKey.current = hk; setHud(h2); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  // a comeback deserves a moment
  const wasDown = useRef(v?.down ?? false);
  useEffect(() => { if (wasDown.current && v && !v.down) { play('achieve'); setToast(t('fight.back')); const i = setTimeout(() => setToast(null), 1600); wasDown.current = false; return () => clearTimeout(i); } wasDown.current = v?.down ?? false; }, [v?.down]);

  /** the whole screen is the jump button */
  const tap = (e: RPointerEvent) => {
    if ((e.target as Element).closest('button,a,.fight-panel,input')) return;
    e.preventDefault(); jumpEdge.current = true;
  };
  if (!v) return null;
  const h = hud, st = h?.st ?? v.stage, bossPart = h && h.max ? h.hp / h.max : 1, playing = !v.problem && !v.down && ['run', 'rest', 'fight'].includes(st);
  return <div className={`fight st-${st} ${v.down ? 'is-down' : ''}`} ref={wrap} onPointerDown={tap} style={{ touchAction: 'none' }}>
    <canvas ref={canvas} className="fight-canvas" aria-label={t('fight.view')} role="img" />
    <div className="fight-top">
      <p className="hearts" role="img" aria-label={t('fight.hearts', { n: h?.hearts ?? v.hearts })}>{Array.from({ length: MAX_HEARTS }, (_, i) => <i key={i} className={i < (h?.hearts ?? v.hearts) ? 'on' : ''} />)}</p>
      {st === 'run' && <p className="stage-pill">{t('fight.section', { n: (h?.sec ?? 0) + 1 })}{h?.left ? <small> · {t('fight.gateIn', { n: h.left })}</small> : null}</p>}
      {(st === 'fight' || st === 'rest') && h && <div className="boss-bar"><span className="bar-label">{t('fight.bossHp')}</span><i><u style={{ width: `${Math.round(bossPart * 100)}%` }} />{h.shield >= 0 && <s style={{ width: `${Math.round((h.shield / Math.max(1, h.shieldMax)) * 100)}%` }} />}</i></div>}
    </div>
    {feed.say && <p className="boss-say" role="status"><b>{t('fight.boss')}:</b> {t(`line.${feed.say.line}` as Key)}</p>}
    {toast && <p className="fight-toast" role="status">{toast}</p>}
    {portrait && st === 'run' && <p className="fight-tip">{t('fight.turn')}</p>}
    {h?.wait && playing && <p className="fight-wait" role="status">{t('fight.wait')}</p>}
    {h?.cue && playing && <p className="jump-cue" aria-hidden><span>⬆</span>{t('fight.jumpNow')}</p>}
    {st === 'intro' && <div className="fight-card intro"><Pict id="tap" size={70} /><h1>{t('fight.rule.tap')}</h1><p>{t('fight.rule.floor')}</p></div>}
    {st === 'rest' && <div className="fight-card rest"><h1>{t('fight.rest')}</h1><p>{t('fight.restSub', { n: h?.left ?? 12 })}</p><p className="small">{t('fight.restRule')}</p></div>}
    {st === 'portal' && <div className="fight-card portal"><h1>{t('fight.portal')}</h1></div>}
    {st === 'lost' && <div className="fight-card lost"><Admin face="smug" size={110} /><h1>{t('fight.lost')}</h1></div>}
    {playing && (st === 'rest' || (st === 'run' && tapHint)) && <p className="tap-hint" aria-hidden>{t('fight.tapHint')}</p>}
    {playing && <button type="button" className="jump-btn" aria-label={t('fight.jump')} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); jumpEdge.current = true; }} onClick={(e) => { if (e.detail === 0) jumpEdge.current = true; }}>⬆<span>{t('fight.jump')}</span></button>}
    {v.problem && <FightPanel p={v.problem} shield={h && h.shield >= 0 ? { left: h.shield, max: h.shieldMax, secs: h.shieldSecs } : null} />}
  </div>;
}

/** The question card: coming back after a knockout, or breaking the Admin's shield together. */
function FightPanel({ p, shield }: { p: FightProblem; shield: { left: number; max: number; secs: number } | null }) {
  const { t, l, num } = useI18n(), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [fb, setFb] = useState<{ ok: boolean; right: unknown; type: string; options?: { cs: string; en: string }[]; until: number } | null>(null), [, rerender] = useState(0);
  useEffect(() => { if (!fb) return; const i = setInterval(() => { if (Date.now() > fb.until) setFb(null); rerender((x) => x + 1); }, 200); return () => clearInterval(i); }, [fb]);
  const go = async (answer: number | boolean) => {
    if (busy || fb) return; setBusy(true);
    const r = await send<{ correct: boolean; done: boolean; right: unknown; explanation: { cs: string; en: string }; got: number }>('f:answer', { key: p.key, answer });
    setBusy(false);
    if (!r.ok) { if (r.error !== 'too_late') setError(r.error); return; }
    setError(null); play(r.correct ? 'correct' : 'wrong'); navigator.vibrate?.(r.correct ? 30 : [30, 60, 30]);
    setFb({ ok: r.correct, right: r.right, type: p.type, options: p.options, until: Date.now() + (r.correct ? 500 : 1600) });
  };
  const rightText = fb && (fb.type === 'choice' ? l(fb.options![fb.right as number]) : fb.type === 'truefalse' ? t(fb.right ? 'q.true' : 'q.false') : num(fb.right as number));
  const revive = p.kind === 'revive';
  return <div className={`fight-panel k-${p.kind}`} role="dialog" aria-label={revive ? t('fight.down') : t('fight.shield')}>
    <header><Pict id={revive ? 'back' : 'shield'} size={40} />
      {revive ? <><b>{t('fight.down')}</b><em role="img" aria-label={t('fight.got', { n: p.got, m: p.need })}>{Array.from({ length: p.need }, (_, i) => <i key={i} className={i < p.got ? 'on' : ''} />)}</em></>
        : <b>{t('fight.shield')}</b>}</header>
    {revive ? <p className="hint">{t('fight.downHint', { n: p.need })}</p>
      : shield && <div className="shield-meter"><i><s style={{ width: `${Math.round((shield.left / Math.max(1, shield.max)) * 100)}%` }} /></i><p>{t('fight.shieldLeft', { n: shield.left })} · <span className={shield.secs <= 10 ? 'soon' : ''}>{t('fight.shieldTime', { n: shield.secs })}</span></p></div>}
    {fb ? <div className={`fb ${fb.ok ? 'ok' : 'nok'}`} role="status"><h2>{t(fb.ok ? 'pg.correct' : 'pg.wrong')}</h2>{!fb.ok && <><p className="right-is"><small>{t('q.correctIs')}</small><b><MathText>{rightText!}</MathText></b></p><p className="lock">{t('fight.locked', { n: Math.max(1, Math.ceil((fb.until - Date.now()) / 1000)) })}</p></>}</div>
      : <><h2 className="q-text"><MathText>{l(p.text)}</MathText></h2>
        {p.type === 'number' ? <Keypad key={p.key} send={go} busy={busy} /> : <div className={`opts n${p.type === 'choice' ? 4 : 2}`}>{p.type === 'choice' ? p.options!.map((o, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy} onClick={() => go(i)}><i aria-hidden>{'ABCD'[i]}</i><MathText>{l(o)}</MathText></button>) : [true, false].map((x, i) => <button key={i} type="button" className={`opt o${i}`} disabled={busy} onClick={() => go(x)}>{t(x ? 'q.true' : 'q.false')}</button>)}</div>}</>}
    {!revive && <p className="hint">{t('fight.shieldHint')}</p>}
    <ErrorNote code={error} />
  </div>;
}

/** The phone during the few seconds before the run. */
export function FightIntro({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n();
  useEffect(() => { play('start'); navigator.vibrate?.(60); }, []);
  return <div className="fight-intro" role="status"><Admin face="smug" pose="idle" size={150} /><h1>{t('fight.intro')}</h1><p className="tap-line"><Pict id="tap" size={44} />{t('fight.rule.tap')}</p><Avatar a={s.me.avatar} size={110} className="bob" /></div>;
}
/** the other dimension as a moving background */
export function DimensionBg({ people }: { people: A[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const el = ref.current; if (!el) return;
      const w = el.clientWidth, h = el.clientHeight, d = D.dpr();
      if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) { el.width = Math.round(w * d); el.height = Math.round(h * d); }
      D.dimension(el.getContext('2d')!, w, h, now / 1000, people);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [people]);
  return <canvas ref={ref} className="dimension-bg" aria-hidden />;
}
export const STAT_KEYS: (keyof FightStats)[] = ['damage', 'minions', 'shield', 'dodges', 'answers'];
export const statLabel = (k: keyof FightStats): Key => (k === 'shield' ? 'fight.shieldHits' : `fight.${k}`) as Key;
/** one award for the best in each part of the fight, never a ranking */
export function awards(stats: Record<string, FightStats>) {
  const out: { key: keyof FightStats; id: string; n: number }[] = [];
  for (const k of STAT_KEYS) { let best: string | null = null, n = 0; for (const [id, s] of Object.entries(stats)) if (s[k] > n) { n = s[k]; best = id; } if (best) out.push({ key: k, id: best, n: Math.round(n) }); }
  return out;
}
export function FightResults({ s }: { s: PlayerSnapshot }) {
  const { t, num } = useI18n(), v = s.me.data as FightView | null;
  useEffect(() => { play(v?.winner === 'class' ? 'achieve' : 'wrong'); }, []);
  if (!v) return null;
  const won = v.winner === 'class', mine = v.mine, my = v.stats ? awards(v.stats).filter((a) => a.id === s.me.id) : [];
  return <div className={`presults fight-res ${won ? 'won' : 'lost'}`}>{won && <DimensionBg people={s.players.map((p) => p.avatar)} />}
    <h1 className="win">{t(won ? 'fight.win' : 'fight.lost')}</h1><p className="why">{t(won ? 'fight.winSub' : 'fight.lostSub')}</p>
    <section className="me-card"><Avatar a={s.me.avatar} size={120} className={won ? 'jump' : ''} /><h2>{t('fight.yourPart')}</h2>
      <ul className="fstats">{STAT_KEYS.map((k) => <li key={k}><span>{t(statLabel(k))}</span><b>{num(Math.round(mine[k]))}</b></li>)}</ul>
      {my.map((a) => <p key={a.key} className="award">★ {t(`fight.award.${a.key}` as Key)}</p>)}</section>
    <Link className="btn primary" to="/join" onClick={() => { void send('player:leave'); seat.set('player', null); }}>{t('res.newGame')}</Link></div>;
}
export { fmt };
