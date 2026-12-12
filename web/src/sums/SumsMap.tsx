import { useMemo } from 'react';
import { ship, type RoomId, type ShipSize, type SumsTaskView } from '../../../shared/sums.ts';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { ROOM_COLOR } from './draw.ts';

/** The ship from above as one SVG path per colour: the phone's map and the big screen's blueprint. */
export function SumsMap({ size = 'small', me, tasks = [], lights, reactor, panels = [false, false], big = false, dark = false }: { size?: ShipSize; me?: { x: number; y: number } | null; tasks?: SumsTaskView[]; lights?: boolean; reactor?: boolean; panels?: [boolean, boolean]; big?: boolean; dark?: boolean }) {
  const { t } = useI18n(), sh = ship(size), { W, H, GRID, ROOMS, FURNITURE, BUTTON, TASKS, LIGHTS_PANEL, REACTOR_PANELS } = sh, k = sh.k;
  const floor = useMemo(() => {
    let d = '';
    for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (GRID[y * W + x] === 0) { x++; continue; } let e = x; while (e < W && GRID[y * W + e] !== 0) e++; d += `M${x} ${y}h${e - x}v1h${x - e}z`; x = e; } }
    return d;
  }, [size]);
  // the outline follows the walls only, not every row of floor
  const edge = useMemo(() => {
    let d = ''; const solid = (x: number, y: number) => sh.tile(x, y) === 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (solid(x, y)) continue;
      if (solid(x, y - 1)) d += `M${x} ${y}h1`; if (solid(x, y + 1)) d += `M${x} ${y + 1}h1`;
      if (solid(x - 1, y)) d += `M${x} ${y}v1`; if (solid(x + 1, y)) d += `M${x + 1} ${y}v1`;
    }
    return d;
  }, [size]);
  return <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className={`sums-map ${big ? 'big' : ''} ${dark ? 'dark' : ''}`} role="img" aria-label={t('sums.map')}>
    <path d={floor} fill="#2A2F5A" stroke="#151938" strokeWidth="1.2" strokeLinejoin="round" paintOrder="stroke" />
    <path d={floor} fill="#272C52" shapeRendering="crispEdges" />
    {Object.entries(ROOMS).map(([id, [x0, y0, x1, y1]]) => <rect key={id} x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={ROOM_COLOR[id as RoomId]} className={`m-room r-${id}`} />)}
    {FURNITURE.map((f, i) => <rect key={i} x={f.r[0] + 0.1} y={f.r[1] + 0.1} width={f.r[2] - f.r[0] - 0.2} height={f.r[3] - f.r[1] - 0.2} rx="0.3" fill={f.kind === 'reactor' ? '#FF8A3C' : '#11152F'} opacity=".8" />)}
    <path d={edge} fill="none" stroke="#8FA6FF" strokeWidth="0.18" strokeLinecap="round" opacity=".7" />
    <circle cx={BUTTON.x} cy={BUTTON.y} r={0.7 * k} fill="#FF3B5C" />
    {Object.entries(ROOMS).map(([id, [x0, y0, x1, y1]]) => <text key={id} x={(x0 + x1) / 2} y={(y0 + y1) / 2 + (id === 'dome' ? -2.6 * k : 0)} style={{ fontSize: `${(big ? 1.5 : 1.25) * k}px` }} textAnchor="middle" dominantBaseline="middle" className="m-label">{t(`room.${id}` as Key)}</text>)}
    {tasks.map((x) => <g key={x.id} className={`m-task ${x.done ? 'done' : ''}`}><circle cx={TASKS[x.id].x} cy={TASKS[x.id].y} r={0.9 * k} />{!x.done && <circle cx={TASKS[x.id].x} cy={TASKS[x.id].y} r={1.6 * k} className="ring" />}</g>)}
    {lights && <g className="m-alert warn"><circle cx={LIGHTS_PANEL.x} cy={LIGHTS_PANEL.y} r={1.1 * k} /><circle cx={LIGHTS_PANEL.x} cy={LIGHTS_PANEL.y} r={2 * k} className="ring" /></g>}
    {reactor && REACTOR_PANELS.map((p, i) => <g key={i} className={`m-alert ${panels[i] ? 'ok' : 'danger'}`}><circle cx={p.x} cy={p.y} r={1.1 * k} />{!panels[i] && <circle cx={p.x} cy={p.y} r={2 * k} className="ring" />}</g>)}
    {me && <g className="m-me"><circle cx={me.x} cy={me.y} r={1.3 * k} /><circle cx={me.x} cy={me.y} r={0.6 * k} fill="#fff" /></g>}
  </svg>;
}
