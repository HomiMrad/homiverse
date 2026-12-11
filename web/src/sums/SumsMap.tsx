import { useMemo } from 'react';
import { BUTTON, FURNITURE, GRID, H, LIGHTS_PANEL, REACTOR_PANELS, ROOMS, TASKS, W, type RoomId, type SumsTaskView } from '../../../shared/sums.ts';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { ROOM_COLOR } from './draw.ts';

/** The ship from above as one SVG path per colour: the phone's map and the big screen's blueprint. */
export function SumsMap({ me, tasks = [], lights, reactor, panels = [false, false], big = false, dark = false }: { me?: { x: number; y: number } | null; tasks?: SumsTaskView[]; lights?: boolean; reactor?: boolean; panels?: [boolean, boolean]; big?: boolean; dark?: boolean }) {
  const { t } = useI18n();
  const floor = useMemo(() => {
    let d = '';
    for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (GRID[y * W + x] === 0) { x++; continue; } let e = x; while (e < W && GRID[y * W + e] !== 0) e++; d += `M${x} ${y}h${e - x}v1h${x - e}z`; x = e; } }
    return d;
  }, []);
  return <svg viewBox={`-1 -1 ${W + 2} ${H + 2}`} className={`sums-map ${big ? 'big' : ''} ${dark ? 'dark' : ''}`} role="img" aria-label={t('sums.map')}>
    <path d={floor} fill="#2A2F5A" stroke="#151938" strokeWidth="1.2" strokeLinejoin="round" paintOrder="stroke" />
    <path d={floor} fill="#272C52" />
    {Object.entries(ROOMS).map(([id, [x0, y0, x1, y1]]) => <rect key={id} x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={ROOM_COLOR[id as RoomId]} className={`m-room r-${id}`} />)}
    {FURNITURE.map((f, i) => <rect key={i} x={f.r[0] + 0.1} y={f.r[1] + 0.1} width={f.r[2] - f.r[0] - 0.2} height={f.r[3] - f.r[1] - 0.2} rx="0.3" fill={f.kind === 'reactor' ? '#FF8A3C' : '#11152F'} opacity=".8" />)}
    <path d={floor} fill="none" stroke="#8FA6FF" strokeWidth="0.15" opacity=".55" />
    <circle cx={BUTTON.x} cy={BUTTON.y} r="0.7" fill="#FF3B5C" />
    {Object.entries(ROOMS).map(([id, [x0, y0, x1, y1]]) => <text key={id} x={(x0 + x1) / 2} y={(y0 + y1) / 2 + (id === 'dome' ? -2.6 : 0)} textAnchor="middle" dominantBaseline="middle" className="m-label">{t(`room.${id}` as Key)}</text>)}
    {tasks.map((x) => <g key={x.id} className={`m-task ${x.done ? 'done' : ''}`}><circle cx={TASKS[x.id].x} cy={TASKS[x.id].y} r="0.9" />{!x.done && <circle cx={TASKS[x.id].x} cy={TASKS[x.id].y} r="1.6" className="ring" />}</g>)}
    {lights && <g className="m-alert warn"><circle cx={LIGHTS_PANEL.x} cy={LIGHTS_PANEL.y} r="1.1" /><circle cx={LIGHTS_PANEL.x} cy={LIGHTS_PANEL.y} r="2" className="ring" /></g>}
    {reactor && REACTOR_PANELS.map((p, i) => <g key={i} className={`m-alert ${panels[i] ? 'ok' : 'danger'}`}><circle cx={p.x} cy={p.y} r="1.1" />{!panels[i] && <circle cx={p.x} cy={p.y} r="2" className="ring" />}</g>)}
    {me && <g className="m-me"><circle cx={me.x} cy={me.y} r="1.3" /><circle cx={me.x} cy={me.y} r="0.6" fill="#fff" /></g>}
  </svg>;
}
