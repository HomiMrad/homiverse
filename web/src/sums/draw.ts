/**
 * Canvas drawing of the Secret Physicist ship. Everything is vector and drawn every frame, so it stays sharp on any phone.
 * Units are tiles; the camera turns them into pixels.
 */
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Avatar } from '../../../shared/types.ts';
import { ROOMS as SMALL_ROOMS, type RoomId, type Ship, type TaskId } from '../../../shared/sums.ts';
import { Rider } from '../components/Rides.tsx';

// ───────────── sprites ─────────────
const sprites = new Map<string, HTMLImageElement>();
const key = (a: Avatar) => `${a.char}|${a.color}|${a.hair}|${a.hat}|${a.glasses}|${a.outfit}|${a.item}|${a.ride}|${a.pet}`;
/** The avatar on its ride as a picture. Returns null until the picture is ready. */
export function sprite(a: Avatar): HTMLImageElement | null {
  const k = key(a), have = sprites.get(k);
  if (have) return have.complete && have.naturalWidth ? have : null;
  const div = document.createElement('div'), root = createRoot(div);
  flushSync(() => root.render(createElement(Rider, { a, size: 240 })));
  const svg = div.innerHTML.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  root.unmount();
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  sprites.set(k, img);
  return null;
}
/** sprite size in tiles: the picture is 120 × 162 */
export const SPRITE_W = 1.55, SPRITE_H = (SPRITE_W * 162) / 120;

// ───────────── the ship ─────────────
export const ROOM_COLOR: Record<RoomId, string> = {
  dome: '#2E3D86', library: '#5B3B86', lab: '#1E6475', observatory: '#2B2D74', engine: '#743C2F',
  electrical: '#6B5F1D', storage: '#4C4E66', medbay: '#256E5B', greenhouse: '#2C6E3A', navigation: '#21528A',
};
const HALL = '#272C52', HULL = '#151938', EDGE = '#8FA6FF';

/** Floor tiles grouped by colour and every border between floor and wall, worked out once per ship size. */
const ART = new Map<string, { edges: [number, number, number, number][]; floor: Map<string, Path2D> }>();
function art(sh: Ship) {
  const have = ART.get(sh.size); if (have) return have;
  const { W, H, GRID, tile } = sh, edges: [number, number, number, number][] = [], floor = new Map<string, Path2D>();
  const solid = (x: number, y: number) => tile(x, y) === 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (solid(x, y)) continue;
    if (solid(x, y - 1)) edges.push([x, y, x + 1, y]);
    if (solid(x, y + 1)) edges.push([x, y + 1, x + 1, y + 1]);
    if (solid(x - 1, y)) edges.push([x, y, x, y + 1]);
    if (solid(x + 1, y)) edges.push([x + 1, y, x + 1, y + 1]);
    if (GRID[y * W + x] === 0) continue;
    const r = sh.roomAt(x, y), c = r ? ROOM_COLOR[r] : HALL;
    if (!floor.has(c)) floor.set(c, new Path2D());
    floor.get(c)!.rect(x, y, 1, 1);
  }
  const a = { edges, floor }; ART.set(sh.size, a); return a;
}
const STARS = Array.from({ length: 700 }, (_, i) => ({ x: ((i * 7919) % 1000) / 1000 * 160 - 20, y: ((i * 104729) % 1000) / 1000 * 110 - 15, r: 0.02 + ((i * 31) % 7) / 100, tw: i % 5 }));

export interface Cam { x: number; y: number; s: number; w: number; h: number }
const toScreen = (c: Cam, x: number, y: number) => [(x - c.x) * c.s + c.w / 2, (y - c.y) * c.s + c.h / 2];
const apply = (ctx: CanvasRenderingContext2D, c: Cam) => ctx.setTransform(c.s * dpr(), 0, 0, c.s * dpr(), (c.w / 2 - c.x * c.s) * dpr(), (c.h / 2 - c.y * c.s) * dpr());
export const dpr = () => Math.min(2, window.devicePixelRatio || 1);

export interface ShipState {
  sh: Ship; t: number; myTasks: { id: TaskId; done: boolean }[]; lights: boolean; reactor: boolean; panels: [boolean, boolean]; vents: boolean; labels: Record<RoomId, string>;
}
export function drawShip(ctx: CanvasRenderingContext2D, c: Cam, st: ShipState) {
  const d = dpr(), sh = st.sh, { W, H, ROOMS, FURNITURE, BUTTON, VENTS, TASKS, LIGHTS_PANEL, REACTOR_PANELS } = sh, { floor: FLOOR, edges: EDGES } = art(sh);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.fillStyle = '#060A22'; ctx.fillRect(0, 0, c.w, c.h);
  // stars drift slower than the ship: a little depth for free
  ctx.fillStyle = '#fff';
  for (const s of STARS) {
    const [sx, sy] = toScreen({ ...c, x: c.x * 0.6, y: c.y * 0.6 }, s.x, s.y);
    if (sx < -4 || sy < -4 || sx > c.w + 4 || sy > c.h + 4) continue;
    ctx.globalAlpha = 0.35 + 0.35 * Math.sin(st.t * 1.5 + s.tw);
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.8, s.r * c.s), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  apply(ctx, c);
  // the hull: a thick plate around every floor
  ctx.fillStyle = HULL; ctx.strokeStyle = HULL; ctx.lineWidth = 1.1; ctx.lineJoin = 'round';
  for (const p of FLOOR.values()) { ctx.stroke(p); }
  for (const [color, p] of FLOOR) { ctx.fillStyle = color; ctx.fill(p); }
  // floor plates
  const x0 = Math.max(0, Math.floor(c.x - c.w / c.s / 2)), x1 = Math.min(W, Math.ceil(c.x + c.w / c.s / 2)), y0 = Math.max(0, Math.floor(c.y - c.h / c.s / 2)), y1 = Math.min(H, Math.ceil(c.y + c.h / c.s / 2));
  ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 0.04; ctx.beginPath();
  for (let x = x0; x <= x1; x++) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  for (let y = y0; y <= y1; y++) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();
  // room labels painted on the floor
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,.13)'; ctx.font = `800 ${(1.1 * sh.k).toFixed(2)}px Unbounded Variable, system-ui`;
  for (const [id, [rx0, ry0, rx1, ry1]] of Object.entries(ROOMS)) ctx.fillText(st.labels[id as RoomId].toUpperCase(), (rx0 + rx1) / 2, (ry0 + ry1) / 2 + (id === 'dome' ? -3.6 * sh.k : 0));
  // neon edge where floor meets wall
  ctx.strokeStyle = EDGE; ctx.lineWidth = 0.09; ctx.shadowColor = EDGE; ctx.shadowBlur = 8 * d; ctx.lineCap = 'round';
  ctx.beginPath(); for (const [a, b, e, f] of EDGES) { if (e < x0 - 1 || a > x1 + 1 || f < y0 - 1 || b > y1 + 1) continue; ctx.moveTo(a, b); ctx.lineTo(e, f); } ctx.stroke();
  ctx.shadowBlur = 0;
  for (const f of FURNITURE) furniture(ctx, f.r, f.kind, st.t);
  // the emergency button on the dome table
  const pulse = 0.5 + 0.5 * Math.sin(st.t * 3);
  ctx.fillStyle = '#7A1020'; ctx.beginPath(); ctx.arc(BUTTON.x, BUTTON.y, 0.62, 0, 7); ctx.fill();
  ctx.fillStyle = `rgb(${230 + 25 * pulse},40,60)`; ctx.beginPath(); ctx.arc(BUTTON.x, BUTTON.y - 0.06, 0.46, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(BUTTON.x - 0.14, BUTTON.y - 0.2, 0.12, 0, 7); ctx.fill();
  // vents: physicists see them glow
  for (const v of VENTS) {
    ctx.fillStyle = '#1B1F3D'; roundRect(ctx, v.x - 0.45, v.y - 0.3, 0.9, 0.6, 0.12); ctx.fill();
    ctx.strokeStyle = st.vents ? '#FF6B7A' : '#55608F'; ctx.lineWidth = 0.06; ctx.beginPath();
    for (let i = -2; i <= 2; i++) { ctx.moveTo(v.x - 0.35, v.y + i * 0.11); ctx.lineTo(v.x + 0.35, v.y + i * 0.11); } ctx.stroke();
  }
  // consoles of every task; mine glow until they are done
  const mine = new Map(st.myTasks.map((t) => [t.id, t.done]));
  for (const [id, p] of Object.entries(TASKS)) {
    const has = mine.has(id as TaskId), done = mine.get(id as TaskId);
    console_(ctx, p.x, p.y, has && !done ? '#FFD84D' : '#5B6AA8', has && !done ? 0.6 + 0.4 * pulse : 0);
  }
  console_(ctx, LIGHTS_PANEL.x, LIGHTS_PANEL.y, st.lights ? '#FFB020' : '#5B6AA8', st.lights ? 1 : 0);
  REACTOR_PANELS.forEach((p, i) => console_(ctx, p.x, p.y, st.reactor ? (st.panels[i] ? '#5CF2A6' : '#FF3B5C') : '#5B6AA8', st.reactor && !st.panels[i] ? 1 : 0));
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function console_(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, glow: number) {
  ctx.fillStyle = '#12162E'; roundRect(ctx, x - 0.42, y - 0.36, 0.84, 0.62, 0.12); ctx.fill();
  if (glow) { ctx.shadowColor = color; ctx.shadowBlur = 14 * dpr() * glow; }
  ctx.fillStyle = color; roundRect(ctx, x - 0.32, y - 0.28, 0.64, 0.34, 0.08); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(x - 0.24, y + 0.1, 0.12, 0.08); ctx.fillRect(x - 0.06, y + 0.1, 0.12, 0.08); ctx.fillRect(x + 0.12, y + 0.1, 0.12, 0.08);
}
function furniture(ctx: CanvasRenderingContext2D, [x0, y0, x1, y1]: readonly number[], kind: string, t: number) {
  const w = x1 - x0, h = y1 - y0;
  if (kind === 'table') { ctx.fillStyle = '#0F1330'; ctx.beginPath(); ctx.ellipse(x0 + w / 2, y0 + h / 2 + 0.12, w / 2 + 0.25, h / 2 + 0.2, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#5465B8'; ctx.beginPath(); ctx.ellipse(x0 + w / 2, y0 + h / 2, w / 2 + 0.2, h / 2 + 0.12, 0, 0, 7); ctx.fill(); return; }
  if (kind === 'reactor') {
    const p = 0.5 + 0.5 * Math.sin(t * 2);
    ctx.fillStyle = '#2A1630'; roundRect(ctx, x0 - 0.1, y0 - 0.1, w + 0.2, h + 0.2, 0.3); ctx.fill();
    ctx.shadowColor = '#FF8A3C'; ctx.shadowBlur = 18 * dpr(); ctx.fillStyle = `rgb(255,${120 + 60 * p},60)`;
    ctx.beginPath(); ctx.arc(x0 + w / 2, y0 + h / 2, 0.75, 0, 7); ctx.fill(); ctx.shadowBlur = 0; return;
  }
  const look: Record<string, [string, string]> = { shelf: ['#6B4426', '#A9733F'], planter: ['#4A3426', '#4DBB6A'], bed: ['#C8D3DF', '#5CC2F2'], crate: ['#7A5A2F', '#B88A4A'], console: ['#12162E', '#5CF2D6'] };
  const [a, b] = look[kind] ?? ['#333', '#666'];
  ctx.fillStyle = a; roundRect(ctx, x0 + 0.05, y0 + 0.05, w - 0.1, h - 0.1, 0.12); ctx.fill();
  ctx.fillStyle = b;
  if (kind === 'planter') for (let i = 0; i < w * 2; i++) { ctx.beginPath(); ctx.arc(x0 + 0.35 + i * 0.45, y0 + 0.4 + (i % 2) * 0.5, 0.3, 0, 7); ctx.fill(); }
  else if (kind === 'shelf') for (let i = 0; i < 6; i++) { ctx.fillStyle = ['#E5402F', '#3B4EFF', '#FFC629', '#0A8F72', '#F277A8', '#9B6BE8'][i]; ctx.fillRect(x0 + 0.15 + i * 0.29, y0 + 0.2, 0.2, h - 0.4); }
  else roundRect(ctx, x0 + 0.2, y0 + 0.2, w - 0.4, h - 0.4, 0.1), ctx.fill();
}

// ───────────── people ─────────────
export interface Body { x: number; y: number; avatar: Avatar }
export function drawBody(ctx: CanvasRenderingContext2D, b: Body, t: number) {
  const img = sprite(b.avatar);
  ctx.save(); ctx.translate(b.x, b.y);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 0.25, 0.8, 0.22, 0, 0, 7); ctx.fill();
  // knocked out: lying down, a ruler next to it, stars circling
  ctx.save(); ctx.rotate(-Math.PI / 2); ctx.globalAlpha = 0.9; if (img) ctx.drawImage(img, -SPRITE_H / 2 + 0.2, -SPRITE_W / 2, SPRITE_H * 0.86, SPRITE_W * 0.86); ctx.restore();
  ctx.save(); ctx.rotate(0.5); ctx.fillStyle = '#FFD84D'; ctx.fillRect(0.3, 0.1, 0.9, 0.2); ctx.fillStyle = '#7A5A00'; for (let i = 0; i < 6; i++) ctx.fillRect(0.36 + i * 0.14, 0.1, 0.02, 0.08); ctx.restore();
  for (let i = 0; i < 3; i++) { const a = t * 3 + (i * Math.PI * 2) / 3; star(ctx, Math.cos(a) * 0.45 - 0.2, -0.75 + Math.sin(a) * 0.15, 0.13, '#FFE36B'); }
  ctx.restore();
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  ctx.fill();
}
export interface Who { id: string; x: number; y: number; left: boolean; moving: boolean; ghost: boolean; avatar: Avatar; nick: string; red: boolean }
export function drawPlayer(ctx: CanvasRenderingContext2D, p: Who, t: number, seed: number) {
  const img = sprite(p.avatar), bob = Math.sin(t * 3.2 + seed) * 0.06, tilt = p.moving ? (p.left ? -0.07 : 0.07) : 0;
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.globalAlpha = p.ghost ? 0.45 : 1;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 0.34, 0.55 - bob, 0.15, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(0, bob - 0.1); ctx.rotate(tilt); if (p.left) ctx.scale(-1, 1);
  if (img) ctx.drawImage(img, -SPRITE_W / 2, -SPRITE_H + 0.42, SPRITE_W, SPRITE_H);
  else { ctx.fillStyle = '#8FA6FF'; ctx.beginPath(); ctx.arc(0, -0.6, 0.45, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.font = '700 0.36px Onest Variable, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 0.1; ctx.strokeStyle = 'rgba(6,10,34,.9)'; ctx.lineJoin = 'round';
  ctx.strokeText(p.nick, 0, -SPRITE_H + 0.3); ctx.fillStyle = p.red ? '#FF6B7A' : '#fff'; ctx.fillText(p.nick, 0, -SPRITE_H + 0.3);
  ctx.restore();
}

// ───────────── trails ─────────────
interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: string; hue: number; ch: string }
const bits: Bit[] = [];
export function trail(kind: string, x: number, y: number, t: number) {
  if (kind === 'none' || bits.length > 260) return;
  const max = 0.7 + Math.random() * 0.5;
  bits.push({ x: x + (Math.random() - 0.5) * 0.5, y: y + 0.25 + (Math.random() - 0.5) * 0.2, vx: (Math.random() - 0.5) * 0.4, vy: kind === 'bubbles' || kind === 'flames' ? -0.6 : (Math.random() - 0.5) * 0.3, life: max, max, kind, hue: (t * 120) % 360, ch: String(Math.floor(Math.random() * 10)) });
}
export function drawTrails(ctx: CanvasRenderingContext2D, dt: number) {
  for (let i = bits.length - 1; i >= 0; i--) {
    const b = bits[i]; b.life -= dt; if (b.life <= 0) { bits.splice(i, 1); continue; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const k = b.life / b.max; ctx.globalAlpha = k;
    switch (b.kind) {
      case 'sparkles': star(ctx, b.x, b.y, 0.12 * k + 0.04, '#FFF3B0'); break;
      case 'stars': star(ctx, b.x, b.y, 0.16, '#FFD84D'); break;
      case 'bubbles': ctx.strokeStyle = '#9FE7FF'; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.arc(b.x, b.y, 0.12 + (1 - k) * 0.1, 0, 7); ctx.stroke(); break;
      case 'flames': ctx.fillStyle = k > 0.5 ? '#FFB020' : '#FF5A1F'; ctx.beginPath(); ctx.arc(b.x, b.y, 0.16 * k + 0.03, 0, 7); ctx.fill(); break;
      case 'hearts': ctx.fillStyle = '#FF5C8A'; ctx.font = '0.38px system-ui'; ctx.textAlign = 'center'; ctx.fillText('♥', b.x, b.y); break;
      case 'numbers': ctx.fillStyle = '#5CF2D6'; ctx.font = '800 0.36px Unbounded Variable, system-ui'; ctx.textAlign = 'center'; ctx.fillText(b.ch, b.x, b.y); break;
      case 'rainbow': ctx.fillStyle = `hsl(${b.hue},95%,62%)`; ctx.beginPath(); ctx.arc(b.x, b.y, 0.13, 0, 7); ctx.fill(); break;
    }
  }
  ctx.globalAlpha = 1;
}

// ───────────── what you can see ─────────────
const RAYS = 180;
/** The part of the ship you can see: rays stop at walls, not at furniture. */
export function sight(sh: Ship, x: number, y: number, r: number): [number, number][] {
  const { tile } = sh;
  const pts: [number, number][] = [];
  for (let i = 0; i < RAYS; i++) {
    const a = (i / RAYS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let d = 0;
    while (d < r) { d += 0.12; if (tile(x + dx * d, y + dy * d) === 0) { d += 0.25; break; } }
    d = Math.min(d, r);
    pts.push([x + dx * d, y + dy * d]);
  }
  return pts;
}
let fogCanvas: HTMLCanvasElement | null = null;
export function drawFog(ctx: CanvasRenderingContext2D, sh: Ship, c: Cam, x: number, y: number, r: number, darkness: number) {
  const d = dpr(), cw = ctx.canvas.width, ch = ctx.canvas.height;
  fogCanvas ??= document.createElement('canvas');
  if (fogCanvas.width !== cw || fogCanvas.height !== ch) { fogCanvas.width = cw; fogCanvas.height = ch; }
  const f = fogCanvas.getContext('2d')!;
  f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, cw, ch);
  f.fillStyle = `rgba(4,6,22,${darkness})`; f.fillRect(0, 0, cw, ch);
  apply(f, c);
  f.globalCompositeOperation = 'destination-out';
  const g = f.createRadialGradient(x, y, r * 0.55, x, y, r);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  f.fillStyle = g; f.beginPath();
  for (const [px, py] of sight(sh, x, y, r)) f.lineTo(px, py);
  f.closePath(); f.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fogCanvas, 0, 0);
  void d;
}
/** A small arrow at the edge of the screen pointing at something far away. */
export function pointer(ctx: CanvasRenderingContext2D, c: Cam, tx: number, ty: number, color: string) {
  const [sx, sy] = toScreen(c, tx, ty), m = 34;
  if (sx > m && sy > m && sx < c.w - m && sy < c.h - m) return;
  const cx = c.w / 2, cy = c.h / 2, a = Math.atan2(sy - cy, sx - cx), k = Math.min((c.w / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (c.h / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
  const d = dpr();
  ctx.setTransform(d, 0, 0, d, 0, 0); ctx.save(); ctx.translate(cx + Math.cos(a) * k, cy + Math.sin(a) * k); ctx.rotate(a);
  ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  ctx.restore();
}
export const useCam = apply;
void SMALL_ROOMS;
