/**
 * Floor is Lava on the big screen.
 * While a question runs: everybody on a square grid of stone tiles, each with their tower's height.
 * After the question: the whole screen turns into the towers of everybody still standing. Each tower gets its
 * new blocks one by one, then a wave of lava rises. The camera keeps the lava's surface at one sixth of the
 * screen's height and the leader's head on the middle line, so the race always fills the screen.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { HostSnapshot } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { Icon } from '../components/Creatures.tsx';
import { useI18n } from '../i18n/index.tsx';
import { lavaMusic } from './lavaAudio.ts';

type A = Parameters<typeof Avatar>[0]['a'];
export type Tower = { id: string; nick: string; avatar: A; team: 0 | 1 | null; tower: number; alive: boolean; fell: number; pts: number; blocks: number; helped: number; got: number };
export type LavaB = { lava: number; rose: number; next: number; round: number; towers: Tower[] };

// the reveal's timeline, in milliseconds after the result appears
const DROP0 = 700, STEP = 300, FALL = 340, LAVA_GAP = 350, LAVA_DUR = 1700;
const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const calm = () => document.documentElement.classList.contains('calm');

function LavaHead({ b }: { b: LavaB }) {
  const { t, num } = useI18n(), left = b.towers.filter((x) => x.alive).length;
  return <p className="lv-head"><span className="num-pill lv-pill"><Icon id="flame" size={22} />{t('lv.lava', { n: num(b.lava) })}</span><span className="num-pill">{b.next ? t('lv.next', { n: b.next }) : t('lv.rests')}</span><span className="num-pill">{t('lv.left', { n: num(left) })}</span>{left === 2 && b.towers.length > 2 && <span className="num-pill lv-duel">{t('lv.finalDuel')}</span>}</p>;
}

/** Everybody on a square grid: the number on each tile is that tower's height, the colour how close the lava is. */
export function LavaGrid({ s }: { s: HostSnapshot }) {
  const { t, num } = useI18n(), b = s.board as LavaB, n = b.towers.length, cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 4)))), tile = n > 30 ? 50 : 68;
  const ranked = [...b.towers].sort((a, c) => Number(c.alive) - Number(a.alive) || c.tower - a.tower);
  const top = new Map(ranked.filter((x) => x.alive).slice(0, 3).map((x, i) => [x.id, i + 1]));
  return <div className="lava-grid-wrap"><LavaHead b={b} />
    <ul className="lava-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: cols * tile }} aria-label={t('lv.lava', { n: num(b.lava) })}>
      {b.towers.map((x) => {
        const gap = x.tower - b.lava, heat = !x.alive ? 'ghost' : gap <= 2 ? 'hot' : gap <= 5 ? 'warm' : 'cool';
        return <li key={x.id} className={`lv-tile ${heat} ${x.team === null ? '' : `t${x.team}`}`} title={`${x.nick}: ${x.tower}`}>
          {top.has(x.id) && <span className="lv-medal">{top.get(x.id)}</span>}
          <Avatar a={x.avatar} size={n > 30 ? 20 : 32} scene={false} />
          <b>{x.alive ? num(x.tower) : '✝'}</b>{n <= 30 && <small>{x.nick}</small>}
        </li>;
      })}
    </ul></div>;
}

/** the window, less the host's control bar at the bottom, which stays visible and usable */
function useSize() {
  const get = () => ({ w: innerWidth, h: innerHeight - (document.querySelector<HTMLElement>('.stage-bar')?.offsetHeight ?? 0) });
  const [z, setZ] = useState(get);
  useEffect(() => { const f = () => setZ(get()); f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return z;
}

/** The full-screen reveal: towers grow block by block, then the lava wave rises and takes whoever it reaches. */
export function LavaStage({ s }: { s: HostSnapshot }) {
  const { t, num } = useI18n(), b = s.board as LavaB, { w: W, h: H } = useSize();
  // everybody who was still standing when this question began; ghosts from earlier rounds stay out of the picture
  const field = b.towers.filter((x) => x.alive || x.fell === b.round);
  const oldLava = b.lava - b.rose, maxGot = Math.max(0, ...field.map((x) => x.got));
  const lava0 = DROP0 + maxGot * STEP + FALL + LAVA_GAP, END = lava0 + LAVA_DUR + 400;
  const [ms, setMs] = useState(calm() ? END : 0), u = useRef(0), played = useRef(new Set<string>());
  useEffect(() => {
    if (calm()) return;
    let raf = 0; const t0 = performance.now();
    // after the action the waves and embers keep moving until the next question
    const f = () => { const x = performance.now() - t0; setMs(x); if (x < END + 8000) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf);
  }, [b.round]);
  // sounds that go with the picture: a thud per layer of blocks, a surge when the lava starts to move
  useEffect(() => {
    for (let k = 0; k < maxGot; k++) { const key = `${b.round}:b${k}`; if (ms >= DROP0 + k * STEP + FALL && !played.current.has(key)) { played.current.add(key); lavaMusic.thud(k); } }
    const key = `${b.round}:lava`; if (b.rose && ms >= lava0 && !played.current.has(key)) { played.current.add(key); lavaMusic.surge(); }
  }, [ms]);

  // left to right the field is a pyramid: the tallest tower (before this question) in the middle, the others alternating outwards
  const byOld = [...field].sort((a, c) => (c.tower - c.got) - (a.tower - a.got));
  const order: Tower[] = []; byOld.forEach((x, i) => (i % 2 ? order.unshift(x) : order.push(x)));
  const landed = (x: Tower) => Math.max(0, Math.min(x.got, Math.floor((ms - DROP0 - FALL) / STEP) + 1));
  const height = (x: Tower) => x.tower - x.got + landed(x);
  const lavaNow = oldLava + (b.lava - oldLava) * ease((ms - lava0) / LAVA_DUR);

  // camera: lava's surface at H/6 and the leader's head at H/2, a block never taller than H/10
  const lead = Math.max(...field.map(height), oldLava + 1), target = Math.min(H / 10, (H / 3) / Math.max(3, lead - oldLava));
  u.current = u.current ? u.current + (target - u.current) * 0.12 : target;
  const k = u.current, sy = (h: number) => H - (H / 6 + (h - oldLava) * k);

  const n = order.length, colW = Math.min(150, W / Math.max(n, 1)), towerW = Math.min(76, colW * 0.72), av = Math.max(18, Math.min(70, colW * 0.78)), x0 = (W - colW * n) / 2;
  const finalRank = [...field].filter((x) => x.alive).sort((a, c) => c.tower - a.tower), medal = new Map(finalRank.slice(0, 3).map((x, i) => [x.id, i + 1]));
  const sunkNow = field.filter((x) => !x.alive && lavaNow >= height(x) - 0.001);
  const Y = sy(lavaNow), waveA = Math.max(5, Math.min(16, k * 0.35));
  const surface = (ph: number, amp: number, dy: number) => { const pts: string[] = []; for (let x = 0; x <= W + 20; x += 20) pts.push(`${x} ${(Y + dy + amp * Math.sin(x / 95 + ms / 420 + ph) + amp * 0.6 * Math.sin(x / 41 - ms / 270 + ph * 2)).toFixed(1)}`); return pts; };
  const wave = (ph: number, amp: number, dy: number) => `M0 ${H} L${surface(ph, amp, dy).join(' L')} L${W + 20} ${H} Z`;
  const left = finalRank.length, rising = b.rose > 0 && ms >= lava0 && ms < lava0 + LAVA_DUR;
  const label = `${t('lv.lava', { n: num(b.lava) })}. ${finalRank.map((x) => `${x.nick} ${x.tower}`).join(', ')}`;

  return createPortal(<div className="lava-stage" role="img" aria-label={label} style={{ height: H }}>
    <svg className="lv-sky" width={W} height={H} aria-hidden>
      <defs>
        <linearGradient id="lvs-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#12060f" /><stop offset=".7" stopColor="#3a0f12" /><stop offset="1" stopColor="#6b1a0c" /></linearGradient>
        <linearGradient id="lvs-lava" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd23a" /><stop offset=".08" stopColor="#ff7a1a" /><stop offset=".4" stopColor="#e2380c" /><stop offset="1" stopColor="#7a1206" /></linearGradient>
        <radialGradient id="lvs-glow"><stop offset="0" stopColor="#ff9a3a" stopOpacity=".8" /><stop offset="1" stopColor="#ff5a1f" stopOpacity="0" /></radialGradient>
        <linearGradient id="lvs-heat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ff5a1f" stopOpacity="0" /><stop offset="1" stopColor="#ff5a1f" stopOpacity=".35" /></linearGradient>
        {[['n', '#b8977c', '#5e4636'], ['t0', '#6e86ff', '#2c3fa8'], ['t1', '#ffb46e', '#a8572c']].map(([id, c, line]) =>
          <pattern key={id} id={`lvs-b-${id}`} width={towerW} height={k} patternUnits="userSpaceOnUse" patternTransform={`translate(0 ${sy(0) % k})`}>
            <rect width={towerW} height={k} fill={c} /><rect y={k - Math.max(1.5, k * 0.08)} width={towerW} height={Math.max(1.5, k * 0.08)} fill={line} /><rect width={Math.max(3, towerW * 0.14)} height={k} x={towerW - Math.max(3, towerW * 0.14)} fill="#000" opacity=".18" />
          </pattern>)}
      </defs>
      <rect width={W} height={H} fill="url(#lvs-sky)" />
      <path d={`M0 ${H * 0.62} L${W * 0.12} ${H * 0.44} L${W * 0.2} ${H * 0.52} L${W * 0.33} ${H * 0.3} L${W * 0.36} ${H * 0.3} L${W * 0.5} ${H * 0.55} L${W * 0.64} ${H * 0.4} L${W * 0.78} ${H * 0.26} L${W * 0.81} ${H * 0.26} L${W * 0.92} ${H * 0.47} L${W} ${H * 0.42} V${H} H0 Z`} fill="#3a1218" />
      {[[0.345, 0.3], [0.795, 0.26]].map(([px, py], i) => <g key={i}><ellipse cx={W * px} cy={H * py} rx={W * 0.05} ry={H * 0.05} fill="url(#lvs-glow)" /><path d={`M${W * (px - 0.015)} ${H * py} q${W * 0.006} ${H * 0.05} ${-W * 0.01} ${H * 0.12} M${W * (px + 0.01)} ${H * py} q${W * 0.004} ${H * 0.04} ${W * 0.016} ${H * 0.09}`} stroke="#ff7a2e" strokeWidth="3" fill="none" opacity=".75" /></g>)}
      {Array.from({ length: 34 }, (_, i) => { const x = ((i * 397) % 1000) / 1000 * W, sp = 0.03 + (i % 7) * 0.012, y = H - ((ms * sp + i * 173) % (H * 1.1)); return <circle key={i} cx={x + Math.sin(ms / 700 + i) * 14} cy={y} r={1.5 + (i % 3)} fill={i % 4 ? '#ffb347' : '#ffd23a'} opacity={0.25 + (i % 5) * 0.12} />; })}
      {order.map((x, i) => {
        const cx = x0 + colW * (i + 0.5), top = sy(height(x)), base = sy(0), pid = x.team === null ? 'n' : `t${x.team}`, falling = [];
        for (let j = landed(x); j < x.got; j++) {
          const start = DROP0 + j * STEP; if (ms < start) break;
          const p = Math.min(1, (ms - start) / FALL), h = x.tower - x.got + j + 1, yEnd = sy(h), yStart = yEnd - H * 0.5;
          falling.push(<rect key={j} x={cx - towerW / 2} y={yStart + (yEnd - yStart) * p * p} width={towerW} height={k} fill={`url(#lvs-b-${pid})`} stroke="#ffd23a" strokeWidth={2} />);
        }
        return <g key={x.id}><rect x={cx - towerW / 2} y={top} width={towerW} height={Math.max(0, base - top)} fill={`url(#lvs-b-${pid})`} />{falling}</g>;
      })}
      <rect x="0" y={Y - 90} width={W} height="90" fill="url(#lvs-heat)" />
      <path d={wave(1.7, waveA * 0.8, 10)} fill="#a8200a" opacity=".9" />
      <path d={wave(0, waveA, 0)} fill="url(#lvs-lava)" />
      <path d={`M${surface(0, waveA, 0).join(' L')}`} fill="none" stroke="#ffe27a" strokeWidth="3" opacity=".8" />
    </svg>
    {order.map((x, i) => {
      const cx = x0 + colW * (i + 0.5), sunk = sunkNow.includes(x), m = medal.get(x.id), y = sy(height(x)) - av;
      return <div key={x.id} className={`lv-pawn ${sunk ? 'sunk' : ''} ${m ? `m${m}` : ''}`} style={{ left: cx - av / 2, top: y, width: av }}>
        {m && <span className="lv-medal">{m}</span>}
        <Avatar a={x.avatar} size={av} scene={false} />
        {n <= 16 && <small style={{ maxWidth: Math.max(colW, 90) }}>{x.nick}</small>}
      </div>;
    })}
    <div className="lv-hud">
      <p className="lv-big">{rising ? t('lv.rising', { n: b.rose }) : !b.rose && ms > lava0 ? t('special.lava') : t('lv.lava', { n: num(Math.round(lavaNow)) })}</p>
      {n > 16 && <ol className="lv-podium">{finalRank.slice(0, 3).map((x, i) => <li key={x.id} className={`m${i + 1}`}><span className="lv-medal">{i + 1}</span><Avatar a={x.avatar} size={30} scene={false} /><b>{x.nick}</b><small>{num(x.tower)}</small></li>)}</ol>}
      {ms > lava0 + LAVA_DUR && sunkNow.length > 0 && <p className="lv-sunk" role="status">{sunkNow.length === 1 ? t('log.lv.fellLog', { nick: sunkNow[0].nick }) : t('log.lv.fellMany', { n: sunkNow.length })}</p>}
      {ms > lava0 + LAVA_DUR && left === 2 && field.length > 2 && <p className="lv-duel-banner" role="status">{t('lv.finalDuel')}</p>}
    </div>
  </div>, document.body);
}

/** The big screen's board: the grid while a question runs, the full-screen stage with the result. */
export function LavaBoard({ s, compact }: { s: HostSnapshot; compact?: boolean }) {
  return s.phase === 'reveal' && !compact ? <LavaStage s={s} /> : <LavaGrid s={s} />;
}

/** Music on the host's screen: the climb, heavier as rounds go by, and the duel once two towers are left. */
export function useLavaMusic(s: HostSnapshot | null) {
  const on = !!s && s.mode === 'lava' && ['countdown', 'question', 'reveal'].includes(s.phase);
  const b = on ? (s!.board as LavaB | undefined) : undefined, left = b ? b.towers.filter((x) => x.alive).length : 0, duel = !!b && left === 2 && b.towers.length > 2;
  const heat = s ? Math.min(3, Math.floor(s.round / 3)) : 0;
  useEffect(() => { if (on) void lavaMusic.set(duel ? 'final' : 'rise', heat); else lavaMusic.stop(); }, [on, duel, heat]);
  useEffect(() => () => lavaMusic.stop(), []);
}
