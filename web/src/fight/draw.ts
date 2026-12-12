/**
 * Canvas drawing of Homi Fight: the course, the arena, the Admin, his small admins, lasers, players and the other dimension.
 * Units are tiles; the camera turns them into pixels. Pictures (players, the Admin) are SVG drawn once and reused.
 */
import { createElement, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ARENA, BODY_H, BOSS_X, GROUND, H, PLATFORMS, T, WALL_GAP, WALL_X, zapOn, type Course, type Face, type Level } from '../../../shared/fight.ts';
import type { Avatar } from '../../../shared/types.ts';
import { sprite } from '../sums/draw.ts';
import { Admin, Minion, type Pose } from './Admin.tsx';

export const dpr = () => Math.min(2, window.devicePixelRatio || 1);
export interface Cam { x: number; y: number; s: number; w: number; h: number }
export const world = (ctx: CanvasRenderingContext2D, c: Cam) => { const d = dpr(); ctx.setTransform(c.s * d, 0, 0, c.s * d, (c.w / 2 - c.x * c.s) * d, (c.h / 2 - c.y * c.s) * d); };
export const screen = (ctx: CanvasRenderingContext2D) => { const d = dpr(); ctx.setTransform(d, 0, 0, d, 0, 0); };
export const toScreen = (c: Cam, x: number, y: number): [number, number] => [(x - c.x) * c.s + c.w / 2, (y - c.y) * c.s + c.h / 2];

// ───────────── pictures ─────────────
const pics = new Map<string, HTMLImageElement>();
function pic(key: string, el: () => ReactElement, w: number, h: number): HTMLImageElement | null {
  const have = pics.get(key);
  if (have) return have.complete && have.naturalWidth ? have : null;
  const div = document.createElement('div'), root = createRoot(div);
  flushSync(() => root.render(el()));
  const html = div.innerHTML;
  root.unmount();
  // inside a React effect nothing is rendered synchronously: try again from the next frame instead of caching an empty picture
  if (!html.startsWith('<svg')) return null;
  const svg = html.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"').replace(/width="[^"]*" height="[^"]*"/, `width="${w}" height="${h}"`);
  const img = new Image(); img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  pics.set(key, img);
  return null;
}
const adminPic = (face: Face, pose: Pose, glow: boolean) => pic(`a|${face}|${pose}|${glow}`, () => createElement(Admin, { face, pose, glow, size: 400 }), 400, 600);
const minionPic = (left: boolean) => pic(`m|${left}`, () => createElement(Minion, { left }), 120, 160);
/** warm the picture cache so the first laser does not flicker */
export function preload() { requestAnimationFrame(() => { for (const f of ['smug', 'angry', 'hurt'] as Face[]) for (const p of ['idle', 'point', 'up', 'spread'] as Pose[]) { adminPic(f, p, false); adminPic(f, p, true); } minionPic(true); minionPic(false); }); }

// ───────────── the level ─────────────
interface Art { solid: Path2D; edges: Path2D; oneway: [number, number, number][]; spikes: [number, number][]; pads: [number, number][] }
const ARTS = new WeakMap<Level, Art>();
function art(lv: Level): Art {
  const have = ARTS.get(lv); if (have) return have;
  const solid = new Path2D(), edges = new Path2D(), oneway: Art['oneway'] = [], spikes: Art['spikes'] = [], pads: Art['pads'] = [];
  const k = (x: number, y: number) => (x < 0 || x >= lv.W || y < 0 || y >= H ? 0 : lv.grid[y * lv.W + x]);
  const isSolid = (x: number, y: number) => { const v = k(x, y); return v === T.SOLID || v === T.PAD; };
  for (let x = 0; x < lv.W; x++) {
    let run = -1;
    for (let y = 0; y <= H; y++) {
      const s = y < H && isSolid(x, y);
      if (s && run < 0) run = y;
      if (!s && run >= 0) { solid.rect(x, run, 1, y - run); run = -1; }
      if (y < H) {
        const v = k(x, y);
        if (s && !isSolid(x, y - 1)) { edges.moveTo(x, y); edges.lineTo(x + 1, y); }
        if (s && !isSolid(x - 1, y) && x > 0) { edges.moveTo(x, y); edges.lineTo(x, Math.min(H, y + 1)); }
        if (s && !isSolid(x + 1, y) && x < lv.W - 1) { edges.moveTo(x + 1, y); edges.lineTo(x + 1, Math.min(H, y + 1)); }
        if (v === T.ONEWAY) oneway.push([x, x + 1, y]);
        if (v === T.SPIKE) spikes.push([x, y]);
        if (v === T.PAD) pads.push([x, y]);
      }
    }
  }
  const a = { solid, edges, oneway, spikes, pads }; ARTS.set(lv, a); return a;
}
const STARS = Array.from({ length: 160 }, (_, i) => ({ x: ((i * 7919) % 1000) / 1000, y: ((i * 104729) % 1000) / 1000 * 0.7, r: 0.6 + ((i * 31) % 7) / 4, tw: i % 5 }));
/** the Admin's world behind everything: a violet sky with data towers, or his red throne room */
export function background(ctx: CanvasRenderingContext2D, c: Cam, arena: boolean, t: number, calm = false) {
  screen(ctx);
  const g = ctx.createLinearGradient(0, 0, 0, c.h);
  if (arena) { g.addColorStop(0, '#12061C'); g.addColorStop(1, '#3A0E2E'); } else { g.addColorStop(0, '#0B0828'); g.addColorStop(0.7, '#2B0F52'); g.addColorStop(1, '#4A1660'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, c.w, c.h);
  ctx.fillStyle = '#fff';
  for (const s of STARS) {
    const sx = ((s.x * c.w * 1.6 - c.x * c.s * 0.05) % (c.w * 1.6) + c.w * 1.6) % (c.w * 1.6) - c.w * 0.3;
    ctx.globalAlpha = 0.25 + 0.3 * (calm ? 0.5 : Math.sin(t * 1.3 + s.tw) * 0.5 + 0.5);
    ctx.beginPath(); ctx.arc(sx, s.y * c.h, s.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // far towers drift slowly: depth for free
  const base = toScreen(c, 0, GROUND)[1], par = 0.25;
  ctx.fillStyle = arena ? '#24081F' : '#1D0B3E';
  for (let i = -2; i < 26; i++) {
    const w = 60 + ((i * 37) % 50), hgt = 120 + ((i * 53) % 200), x = i * 110 - ((c.x * c.s * par) % 110);
    ctx.fillRect(x, base - hgt, w, hgt + 400);
    ctx.fillStyle = arena ? '#FF3B5C' : '#7C5CFF'; ctx.globalAlpha = 0.35;
    for (let j = 0; j < hgt / 26; j++) if ((i * 7 + j * 3) % 4) ctx.fillRect(x + 10 + ((j * 13) % (w - 22)), base - hgt + 12 + j * 24, 8, 4);
    ctx.globalAlpha = 1; ctx.fillStyle = arena ? '#24081F' : '#1D0B3E';
  }
}
export interface LevelState { lv: Level; gates: number; t: number; ms: number; arena: boolean }
export function level(ctx: CanvasRenderingContext2D, c: Cam, st: LevelState) {
  const { lv } = st, a = art(lv), d = dpr();
  world(ctx, c);
  const x0 = Math.max(0, Math.floor(c.x - c.w / c.s / 2) - 1), x1 = Math.min(lv.W, Math.ceil(c.x + c.w / c.s / 2) + 1);
  ctx.fillStyle = st.arena ? '#2A1030' : '#241B4D'; ctx.fill(a.solid);
  // plates on the ground blocks
  ctx.strokeStyle = 'rgba(255,255,255,.05)'; ctx.lineWidth = 0.05; ctx.beginPath();
  for (let x = x0; x <= x1; x++) { ctx.moveTo(x, GROUND); ctx.lineTo(x, H); }
  ctx.moveTo(x0, GROUND + 1); ctx.lineTo(x1, GROUND + 1); ctx.stroke();
  const edge = st.arena ? '#FF4F7A' : '#FF4FD8';
  ctx.strokeStyle = edge; ctx.lineWidth = 0.1; ctx.lineCap = 'round'; ctx.shadowColor = edge; ctx.shadowBlur = 10 * d; ctx.stroke(a.edges); ctx.shadowBlur = 0;
  for (const [ox0, ox1, y] of a.oneway) { if (ox1 < x0 || ox0 > x1) continue; ctx.fillStyle = '#3B2E78'; ctx.fillRect(ox0, y, ox1 - ox0, 0.32); ctx.fillStyle = '#5CF2D6'; ctx.fillRect(ox0, y, ox1 - ox0, 0.09); }
  for (const [sx, sy] of a.spikes) {
    if (sx < x0 || sx > x1) continue;
    ctx.fillStyle = '#C7CCE6'; ctx.beginPath();
    for (let i = 0; i < 3; i++) { ctx.moveTo(sx + i / 3, sy + 1); ctx.lineTo(sx + i / 3 + 1 / 6, sy + 0.45); ctx.lineTo(sx + (i + 1) / 3, sy + 1); }
    ctx.fill(); ctx.fillStyle = '#FF3B5C'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(sx + i / 3 + 1 / 6, sy + 0.5, 0.05, 0, 7); ctx.fill(); }
  }
  for (const [px, py] of a.pads) { if (px < x0 || px > x1) continue; const k = 0.5 + 0.5 * Math.sin(st.t * 6); ctx.fillStyle = '#FFC629'; ctx.fillRect(px + 0.08, py - 0.18 - 0.06 * k, 0.84, 0.22); ctx.fillStyle = '#8A5A00'; ctx.fillRect(px + 0.2, py - 0.04, 0.6, 0.08); }
  // checkpoint gates: a wall of light until the class arrives
  lv.gates.forEach((gx, i) => {
    if (gx < x0 - 1 || gx > x1 + 1) return;
    const open = !!(st.gates & (1 << i));
    ctx.fillStyle = '#3B2E78'; ctx.fillRect(gx - 0.1, GROUND - 6.4, 0.3, 6.4); ctx.fillRect(gx + 0.8, GROUND - 6.4, 0.3, 6.4); ctx.fillRect(gx - 0.1, GROUND - 6.6, 1.2, 0.3);
    if (!open) {
      ctx.fillStyle = `rgba(92,242,214,${0.25 + 0.15 * Math.sin(st.t * 5)})`; ctx.fillRect(gx + 0.15, 0, 0.7, GROUND);
      ctx.strokeStyle = '#5CF2D6'; ctx.lineWidth = 0.05; ctx.beginPath(); for (let y = 0; y < GROUND; y += 0.6) { ctx.moveTo(gx + 0.15, y + ((st.t * 2) % 0.6)); ctx.lineTo(gx + 0.85, y + ((st.t * 2) % 0.6)); } ctx.stroke();
    }
    ctx.fillStyle = open ? '#5CF2A6' : '#FF3B5C'; ctx.beginPath(); ctx.arc(gx + 0.5, GROUND - 7.1, 0.28, 0, 7); ctx.fill();
  });
  // laser gates on the course switch on and off on a beat
  const zaps = (lv as Course).zaps ?? [];
  for (const z of zaps) {
    if (z.x < x0 - 1 || z.x > x1 + 1) continue;
    const on = zapOn(z, st.ms), soon = !on && zapOn(z, st.ms + 400);
    ctx.fillStyle = '#3A3A4C'; ctx.fillRect(z.x + 0.2, z.y0 - 0.4, 0.6, 0.4); ctx.fillRect(z.x + 0.2, z.y1 - 0.25, 0.6, 0.25);
    if (on) { ctx.shadowColor = '#FF3B5C'; ctx.shadowBlur = 16 * d; ctx.fillStyle = '#FF3B5C'; ctx.fillRect(z.x + 0.3, z.y0, 0.4, z.y1 - z.y0); ctx.fillStyle = '#FFE0E6'; ctx.fillRect(z.x + 0.44, z.y0, 0.12, z.y1 - z.y0); ctx.shadowBlur = 0; }
    else { ctx.strokeStyle = soon ? '#FF8A9A' : 'rgba(255,59,92,.3)'; ctx.setLineDash([0.15, 0.2]); ctx.lineWidth = 0.06; ctx.beginPath(); ctx.moveTo(z.x + 0.5, z.y0); ctx.lineTo(z.x + 0.5, z.y1); ctx.stroke(); ctx.setLineDash([]); }
  }
  if (st.arena) {
    // the Admin's stage behind his wall
    ctx.fillStyle = '#1A0716'; ctx.fillRect(WALL_X, 0, ARENA.W - WALL_X, GROUND);
    ctx.fillStyle = '#330D2A'; ctx.fillRect(WALL_X + 0.6, 1, ARENA.W - WALL_X - 1.2, 7);
    ctx.strokeStyle = '#FF4F7A'; ctx.lineWidth = 0.08; ctx.strokeRect(WALL_X + 0.6, 1, ARENA.W - WALL_X - 1.2, 7);
    ctx.fillStyle = 'rgba(255,79,122,.18)'; ctx.font = '900 1.5px Unbounded Variable, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ADMIN', BOSS_X, 2.1);
    ctx.fillStyle = 'rgba(255,79,122,.25)'; ctx.fillRect(WALL_X - 0.05, 0, 0.1, GROUND);
    for (const [px0, px1, py] of PLATFORMS) { ctx.fillStyle = 'rgba(92,242,214,.1)'; ctx.fillRect(px0, py + 0.32, px1 - px0, 0.25); }
  }
}

// ───────────── the Admin ─────────────
const POSE: Record<string, Pose> = { none: 'idle', sweep: 'point', laser: 'point', slam: 'up', wall: 'spread', summon: 'spread', shield: 'idle' };
export interface BossLook { face: Face; act: string; actT: number; shield: number | null; jitter: number; alpha?: number }
/** The Admin standing at (x, feet) and `tall` tiles high. */
export function boss(ctx: CanvasRenderingContext2D, x: number, feet: number, tall: number, b: BossLook, t: number) {
  const pose = POSE[b.act] ?? 'idle', glow = b.act === 'sweep' || b.act === 'laser' || b.act === 'wall';
  const img = adminPic(b.face, pose, glow), w = (tall * 2) / 3;
  const crouch = b.act === 'slam' ? (b.actT < 800 ? 1 - 0.1 * Math.min(1, b.actT / 500) : 1) : 1, breathe = 1 + Math.sin(t * 2) * 0.008;
  ctx.save(); ctx.globalAlpha = b.alpha ?? 1;
  ctx.translate(x + (b.jitter ? (Math.random() - 0.5) * b.jitter : 0), feet);
  ctx.scale(1, crouch * breathe);
  if (img) ctx.drawImage(img, -w / 2, -tall, w, tall);
  else { ctx.fillStyle = '#1C1C26'; ctx.fillRect(-w / 3, -tall * 0.62, w * 0.66, tall * 0.62); ctx.fillStyle = '#F0C8A0'; ctx.beginPath(); ctx.arc(0, -tall * 0.76, w * 0.18, 0, 7); ctx.fill(); }
  ctx.restore();
  if (b.shield !== null) {
    // a hexagon bubble that cracks with every right answer
    const cy = feet - tall * 0.5, r = tall * 0.56, d = dpr();
    ctx.save(); ctx.globalAlpha = (b.alpha ?? 1) * (0.55 + 0.15 * Math.sin(t * 4));
    ctx.fillStyle = 'rgba(92,200,255,.18)'; ctx.strokeStyle = '#7CE0FF'; ctx.lineWidth = 0.14; ctx.shadowColor = '#7CE0FF'; ctx.shadowBlur = 18 * d;
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; ctx.lineTo(x + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.06;
    const cracks = Math.round((1 - b.shield) * 9);
    for (let i = 0; i < cracks; i++) { const a = i * 2.39; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.2, cy + Math.sin(a) * r * 0.25); ctx.lineTo(x + Math.cos(a + 0.2) * r * 0.5, cy + Math.sin(a - 0.15) * r * 0.55); ctx.lineTo(x + Math.cos(a) * r * 0.74, cy + Math.sin(a) * r * 0.9); ctx.stroke(); }
    ctx.restore();
  }
}
export function minion(ctx: CanvasRenderingContext2D, x: number, feet: number, left: boolean, hp: number, t: number) {
  const img = minionPic(left), w = 1.25, h = 1.66, bob = Math.abs(Math.sin(t * 9 + x)) * 0.06;
  if (img) ctx.drawImage(img, x - w / 2, feet - h - bob, w, h);
  if (hp < 1) { ctx.fillStyle = '#1A0716'; ctx.fillRect(x - 0.45, feet - h - 0.28, 0.9, 0.12); ctx.fillStyle = '#FF3B5C'; ctx.fillRect(x - 0.45, feet - h - 0.28, 0.9 * hp, 0.12); }
}

// ───────────── danger ─────────────
export function laser(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, live: boolean, part: number, t: number) {
  const cy = (y0 + y1) / 2, d = dpr();
  if (!live) {
    ctx.fillStyle = `rgba(255,59,92,${0.08 + 0.18 * part})`; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = Math.floor(t * 10) % 2 ? '#FF3B5C' : '#FF8A9A'; ctx.lineWidth = 0.05; ctx.setLineDash([0.3, 0.2]);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); ctx.stroke(); ctx.setLineDash([]);
    // the band fills up: when it is full, the beam fires
    ctx.fillStyle = 'rgba(255,59,92,.55)'; ctx.fillRect(x0, cy - 0.03, (x1 - x0) * part, 0.06);
    return;
  }
  ctx.shadowColor = '#FF3B5C'; ctx.shadowBlur = 22 * d;
  ctx.fillStyle = '#FF3B5C'; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.fillStyle = '#FFE0E6'; ctx.fillRect(x0, cy - (y1 - y0) * 0.16, x1 - x0, (y1 - y0) * 0.32);
  ctx.shadowBlur = 0;
}
export function wave(ctx: CanvasRenderingContext2D, x: number, t: number) {
  const d = dpr();
  ctx.save(); ctx.shadowColor = '#FFB020'; ctx.shadowBlur = 18 * d;
  for (let i = 0; i < 3; i++) { ctx.strokeStyle = ['#FFE36B', '#FFB020', '#FF5A1F'][i]; ctx.lineWidth = 0.14 - i * 0.03; ctx.beginPath(); ctx.ellipse(x + i * 0.35, GROUND, 0.5 + i * 0.2, 1.1 - i * 0.25 + Math.sin(t * 30) * 0.05, 0, Math.PI, 0); ctx.stroke(); }
  ctx.restore();
}
export function wall(ctx: CanvasRenderingContext2D, x: number, gap: 0 | 1, warn: boolean, t: number) {
  const [g0, g1] = WALL_GAP[gap ? 'high' : 'low'], d = dpr();
  if (warn) {
    ctx.strokeStyle = Math.floor(t * 8) % 2 ? '#FF3B5C' : '#FFB020'; ctx.lineWidth = 0.08; ctx.setLineDash([0.3, 0.25]);
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, g0); ctx.moveTo(x, g1); ctx.lineTo(x, GROUND); ctx.stroke(); ctx.setLineDash([]);
  } else {
    ctx.shadowColor = '#FF3B5C'; ctx.shadowBlur = 22 * d; ctx.fillStyle = '#FF3B5C';
    ctx.fillRect(x - 0.22, 0, 0.44, g0); ctx.fillRect(x - 0.22, g1, 0.44, GROUND - g1);
    ctx.fillStyle = '#FFE0E6'; ctx.fillRect(x - 0.07, 0, 0.14, g0); ctx.fillRect(x - 0.07, g1, 0.14, GROUND - g1); ctx.shadowBlur = 0;
  }
  // the safe opening, outlined in green
  ctx.strokeStyle = '#5CF2A6'; ctx.lineWidth = 0.06; ctx.strokeRect(x - 0.6, g0, 1.2, g1 - g0);
}
export function pellet(ctx: CanvasRenderingContext2D, x: number, y: number) { ctx.fillStyle = '#FF3B5C'; ctx.shadowColor = '#FF3B5C'; ctx.shadowBlur = 10 * dpr(); ctx.beginPath(); ctx.arc(x, y, 0.16, 0, 7); ctx.fill(); ctx.shadowBlur = 0; ctx.fillStyle = '#FFE0E6'; ctx.beginPath(); ctx.arc(x, y, 0.06, 0, 7); ctx.fill(); }
export function bolt(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, k: number, power: boolean) {
  ctx.globalAlpha = k; ctx.strokeStyle = power ? '#FFE36B' : '#5CF2D6'; ctx.lineWidth = power ? 0.12 : 0.08; ctx.lineCap = 'round';
  const fx = x0 + (x1 - x0) * Math.max(0, 1 - k * 1.3), fy = y0 + (y1 - y0) * Math.max(0, 1 - k * 1.3);
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(x0 + (x1 - x0) * Math.min(1, (1 - k) * 2 + 0.3), y0 + (y1 - y0) * Math.min(1, (1 - k) * 2 + 0.3)); ctx.stroke();
  ctx.globalAlpha = 1;
}
export function pickup(ctx: CanvasRenderingContext2D, x: number, y: number, kind: number, t: number) {
  const b = Math.sin(t * 4 + x) * 0.12;
  ctx.save(); ctx.translate(x, y + b);
  ctx.shadowColor = kind ? '#FFE36B' : '#FF5C8A'; ctx.shadowBlur = 12 * dpr();
  if (kind === 0) { ctx.fillStyle = '#FF5C8A'; ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.bezierCurveTo(-0.5, -0.05, -0.3, -0.45, 0, -0.2); ctx.bezierCurveTo(0.3, -0.45, 0.5, -0.05, 0, 0.3); ctx.fill(); }
  else { ctx.fillStyle = '#FFE36B'; ctx.beginPath(); ctx.moveTo(0.08, -0.4); ctx.lineTo(-0.22, 0.05); ctx.lineTo(0, 0.05); ctx.lineTo(-0.08, 0.4); ctx.lineTo(0.22, -0.06); ctx.lineTo(0, -0.06); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}

// ───────────── people ─────────────
const PW = 1.35, PH = (PW * 162) / 120, FOOT = 0.42 * (PW / 1.55);
export interface Fighter { x: number; y: number; left: boolean; moving: boolean; air: boolean; inv: boolean; power: boolean; avatar: Avatar; nick: string; me: boolean }
export function fighter(ctx: CanvasRenderingContext2D, p: Fighter, t: number, gun: boolean, seed: number, k = 1) {
  if (p.inv && Math.floor(t * 12) % 2) return;
  const img = sprite(p.avatar), bob = p.air ? 0 : Math.sin(t * 6 + seed) * 0.04, tilt = p.moving ? (p.left ? -0.08 : 0.08) : 0;
  ctx.save(); ctx.translate(p.x, p.y); if (k !== 1) ctx.scale(k, k);
  if (!p.air) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 0.02, 0.5, 0.1, 0, 0, 7); ctx.fill(); }
  if (p.power) { ctx.fillStyle = 'rgba(255,227,107,.25)'; ctx.beginPath(); ctx.ellipse(0, -BODY_H / 2, 0.85, 1.05, 0, 0, 7); ctx.fill(); }
  ctx.save(); ctx.translate(0, bob); ctx.rotate(tilt); if (p.left) ctx.scale(-1, 1);
  if (img) ctx.drawImage(img, -PW / 2, -PH + FOOT, PW, PH);
  else { ctx.fillStyle = '#8FA6FF'; ctx.beginPath(); ctx.arc(0, -0.8, 0.4, 0, 7); ctx.fill(); }
  if (gun) { ctx.fillStyle = '#3A3A4C'; ctx.fillRect(0.25, -0.95, 0.5, 0.16); ctx.fillStyle = p.power ? '#FFE36B' : '#5CF2D6'; ctx.fillRect(0.7, -0.93, 0.1, 0.12); }
  ctx.restore();
  ctx.font = '700 0.34px Onest Variable, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 0.1; ctx.strokeStyle = 'rgba(6,10,34,.9)'; ctx.lineJoin = 'round';
  if (p.nick) { ctx.strokeText(p.nick, 0, -PH + FOOT - 0.06); ctx.fillStyle = p.me ? '#FFE36B' : '#fff'; ctx.fillText(p.nick, 0, -PH + FOOT - 0.06); }
  ctx.restore();
}
export const muzzle = (p: { x: number; y: number; left: boolean }) => [p.x + (p.left ? -0.8 : 0.8), p.y - 0.87] as const;
/** a downed player lies where they fell, with a ring that fills while a friend stands next to them */
export function downed(ctx: CanvasRenderingContext2D, x: number, y: number, a: Avatar, nick: string, progress: number, t: number) {
  const img = sprite(a);
  ctx.save(); ctx.translate(x, y);
  ctx.globalAlpha = 0.6; ctx.save(); ctx.rotate(-Math.PI / 2); if (img) ctx.drawImage(img, -0.2, -PW / 2, PH * 0.75, PW * 0.75); ctx.restore(); ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(0, -1.6, 0.42, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#5CF2A6'; ctx.beginPath(); ctx.arc(0, -1.6, 0.42, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2); ctx.stroke();
  ctx.fillStyle = Math.floor(t * 3) % 2 ? '#FF5C8A' : '#fff'; ctx.font = '900 0.34px Unbounded Variable, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('SOS', 0, -1.6);
  ctx.font = '700 0.3px Onest Variable, system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(nick, 0, -2.25);
  ctx.restore();
}
/** a pulsing mark at the right edge: the Admin is about to do something you cannot see yet */
export function edgeWarn(ctx: CanvasRenderingContext2D, c: Cam, y: number, t: number, color = '#FF3B5C', mark = '!') {
  screen(ctx);
  const sy = Math.max(60, Math.min(c.h - 60, toScreen(c, 0, y)[1])), k = 0.6 + 0.4 * Math.sin(t * 14);
  ctx.save(); ctx.translate(c.w - 26, sy); ctx.globalAlpha = k;
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-10, -16); ctx.lineTo(-10, 16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = color === '#5CF2A6' ? '#063' : '#fff'; ctx.font = '900 16px Unbounded Variable, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(mark, -3, 1);
  ctx.restore();
}

// ───────────── the portal and the other dimension ─────────────
export function portal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  ctx.save(); ctx.translate(x, y);
  for (let i = 12; i > 0; i--) {
    ctx.rotate(t * 0.6 + i * 0.2);
    ctx.fillStyle = `hsl(${(t * 90 + i * 30) % 360},95%,${45 + i * 3}%)`;
    ctx.beginPath(); ctx.ellipse(0, 0, (r * i) / 12, (r * i) / 12 * 0.92, 0, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(0, 0, r * 0.08, 0, 7); ctx.fill();
  ctx.restore();
}
/** Upside-down islands, a melting chessboard and everybody floating. Drawn in screen pixels. */
export function dimension(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, people: Avatar[]) {
  screen(ctx);
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, `hsl(${(t * 20) % 360},80%,62%)`); g.addColorStop(0.5, `hsl(${(t * 20 + 120) % 360},70%,55%)`); g.addColorStop(1, `hsl(${(t * 20 + 240) % 360},85%,60%)`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  // a chessboard that waves like water, on the ceiling
  const n = 14, cw = w / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 5; j++) {
    const yy = j * 28 + Math.sin(t * 2 + i * 0.6 + j) * 10;
    ctx.fillStyle = (i + j) % 2 ? 'rgba(20,10,40,.55)' : 'rgba(255,255,255,.55)';
    ctx.fillRect(i * cw, yy, cw + 1, 30);
  }
  // floating islands, grass hanging down
  for (let k = 0; k < 5; k++) {
    const ix = ((k * 0.23 + t * 0.02 * (k % 2 ? 1 : -1)) % 1 + 1) % 1 * w, iy = h * (0.3 + 0.12 * (k % 3)) + Math.sin(t + k) * 18, s = 60 + k * 14;
    ctx.fillStyle = '#5C3A21'; ctx.beginPath(); ctx.moveTo(ix - s, iy); ctx.lineTo(ix + s, iy); ctx.lineTo(ix, iy - s * 0.9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4DBB6A'; ctx.fillRect(ix - s, iy, s * 2, 12);
    ctx.strokeStyle = '#2C6E3A'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(ix - s * 0.3, iy + 12); ctx.lineTo(ix - s * 0.3, iy + 46); ctx.stroke();
    ctx.fillStyle = '#2C9E5A'; ctx.beginPath(); ctx.arc(ix - s * 0.3, iy + 58, 22, 0, 7); ctx.fill();
  }
  // floating cubes and eyes
  for (let k = 0; k < 9; k++) {
    const cx = ((k * 0.13 + t * 0.03) % 1) * w, cy = h * 0.15 + ((k * 97) % 70) / 100 * h + Math.sin(t * 1.4 + k) * 20;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(t + k);
    if (k % 3 === 0) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 22, 14, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#1A1440'; ctx.beginPath(); ctx.arc(Math.sin(t * 2) * 6, 0, 7, 0, 7); ctx.fill(); }
    else { ctx.fillStyle = `hsl(${(k * 60 + t * 40) % 360},90%,60%)`; ctx.fillRect(-14, -14, 28, 28); }
    ctx.restore();
  }
  // everybody floats and turns slowly
  people.forEach((a, i) => {
    const img = sprite(a), r = Math.min(w, h) * 0.32, ang = t * 0.4 + (i / Math.max(1, people.length)) * Math.PI * 2;
    const px = w / 2 + Math.cos(ang) * r * 1.3, py = h * 0.58 + Math.sin(ang) * r * 0.55, s = Math.min(110, Math.max(46, h / 9));
    if (!img) return;
    ctx.save(); ctx.translate(px, py); ctx.rotate(Math.sin(t + i) * 0.5); ctx.drawImage(img, -s / 2, -s * 0.675, s, s * 1.35); ctx.restore();
  });
}
export { GROUND, BOSS_X, WALL_X };
