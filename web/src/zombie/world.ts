/**
 * The 3D world of Zombie Outbreak, shared by the big screen and the phones.
 * Everything is built here from shapes and painted textures, so it needs no downloads.
 * Metres: x to the right of the door, y up, z out of the door (towards the yard); the battlefield is at −z.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Avatar } from '../../../shared/types.ts';
import type { Station, Twist, ZEvent, ZHorde, ZPlayerPub } from '../../../shared/zombie.ts';
import { palette3d } from './look.ts';

export type Quality = 'high' | 'low';
const UP = -4.6, LOW = -9.2; // floors of the underground base
const PIT = { x0: 11, x1: 19.5, z0: -13, z1: 7 };
export const ROOMS: Partial<Record<Station, { y: number; z0: number; z1: number }>> = {
  lounge: { y: UP, z0: 0.3, z1: 6 }, intel: { y: UP, z0: -5.7, z1: -0.3 }, logistics: { y: UP, z0: -11.7, z1: -6.3 },
  archive: { y: LOW, z0: 0.3, z1: 6 }, cameras: { y: LOW, z0: -5.7, z1: -0.3 }, armory: { y: LOW, z0: -11.7, z1: -6.3 },
};
export const CORE_POS = new THREE.Vector3(-16, 0, -150);
export const DROP_POS = new THREE.Vector3(-18.5, 0, 3); // the landing pad in the yard, where the big screen sees it
// the barricade stands well behind the base, so the big screen sees the defenders clear of the roof
const BARRIER_Z = -31, TANK_SPOTS = [[-10, -20], [10, -20], [-17, -17], [17, -17]], CANNON_SPOTS = [[-4, -25.5], [0, -26.5], [4, -25.5], [-13, -26], [13, -26], [0, -19.5]];

/** where somebody stands at a station, and which way they look */
export function spot(st: Station, slot: number): { p: THREE.Vector3; look: THREE.Vector3 } {
  const r = ROOMS[st];
  if (r) {
    const cols = 6, x = 9.6 - (slot % cols) * 2.2, row = Math.floor(slot / cols), depth = r.z1 - r.z0 - 1.6, rows = Math.max(1, Math.ceil(30 / cols));
    const z = r.z0 + 0.8 + ((row % rows) * depth) / rows + (row >= rows ? 0.5 : 0);
    return { p: new THREE.Vector3(x - (row % 2) * 0.6, r.y, z), look: new THREE.Vector3(x - 4, r.y + 1.2, z) };
  }
  switch (st) {
    case 'barrier': { const x = -20 + (slot % 19) * 2.2, z = BARRIER_Z + 1.4 + Math.floor(slot / 19) * 1.3; return { p: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(x, 1.4, -80) }; }
    case 'guns': {
      const g = [...TANK_SPOTS, ...CANNON_SPOTS], s = g[slot % g.length], k = Math.floor(slot / g.length);
      const x = s[0] + 2.2 + k * 1.1, z = s[1] + 1.5; return { p: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(x, 1.4, -80) };
    }
    case 'drop': { const a = slot * 0.9, rr = 5.2 + Math.floor(slot / 7) * 1.3; return { p: new THREE.Vector3(DROP_POS.x + Math.cos(a) * rr, 0, DROP_POS.z + Math.sin(a) * rr), look: DROP_POS.clone().setY(1) }; }
    case 'field': { const x = -26 + (slot % 18) * 3, z = -42 - Math.floor(slot / 18) * 2.6; return { p: new THREE.Vector3(x, 0, z), look: CORE_POS.clone().setY(8) }; }
    default: { const x = -12 + (slot % 14) * 1.85, z = 8.6 + Math.floor(slot / 14) * 1.55; return { p: new THREE.Vector3(x, 0, z), look: new THREE.Vector3(x * 0.3, 1.6, 4) }; } // yard: 100 people in 8 rows inside the fence
  }
}
const DOOR = new THREE.Vector3(0, 0, 5.2), DOOR_IN = new THREE.Vector3(0, 0, 2.5), SHAFT = new THREE.Vector3(-4.5, 0, 3);
/** the way somebody walks from one place to another: through the door and down the lift when going under */
export function route(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
  const under = (v: THREE.Vector3) => v.y < -1;
  if (under(a) === under(b)) return [a, b];
  return under(a) ? [a, SHAFT.clone().setY(a.y), SHAFT.clone().setY(0), DOOR_IN, DOOR, b] : [a, DOOR, DOOR_IN, SHAFT.clone(), SHAFT.clone().setY(b.y), b];
}

// ───────────── painted textures ─────────────
function noiseTex(size: number, base: string, spots: [string, number, number][], lines = 0, rep = 1): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  let s = 1234; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [col, n, rad] of spots) { g.fillStyle = col; for (let i = 0; i < n; i++) { g.globalAlpha = 0.05 + r() * 0.25; g.beginPath(); g.arc(r() * size, r() * size, r() * rad + 0.5, 0, 7); g.fill(); } }
  g.globalAlpha = 0.18; g.strokeStyle = '#000';
  for (let i = 0; i < lines; i++) { g.lineWidth = 1 + r() * 2; g.beginPath(); const y = Math.round((i + 1) * size / (lines + 1)); g.moveTo(0, y); g.lineTo(size, y); g.stroke(); }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function glowTex(color: string) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function smokeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** the hallway you see through the open door: a lit corridor running to the lift */
function hallTex() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#3a332b'); gr.addColorStop(0.55, '#6e5e49'); gr.addColorStop(1, '#2a2622'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1d1a17'; g.beginPath(); g.moveTo(0, 0); g.lineTo(40, 34); g.lineTo(40, 100); g.lineTo(0, 128); g.fill(); g.beginPath(); g.moveTo(128, 0); g.lineTo(88, 34); g.lineTo(88, 100); g.lineTo(128, 128); g.fill();
  g.fillStyle = '#ffe2a8'; g.fillRect(52, 36, 24, 4); g.fillStyle = '#8a7a63'; g.fillRect(44, 40, 40, 58);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function signTex(text: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d')!;
  g.fillStyle = '#1c1f22'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#f2c230'; g.lineWidth = 10; g.strokeRect(8, 8, 496, 112);
  g.fillStyle = '#f2c230'; g.font = 'bold 74px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ───────────── shapes with colours baked in ─────────────
type Part = THREE.BufferGeometry;
function paint(g: Part, color: string | THREE.Color, m?: THREE.Matrix4): Part {
  const geo = g.index ? g.toNonIndexed() : g; if (m) geo.applyMatrix4(m);
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}
const M = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const sph = (r: number, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const cyl = (a: number, b: number, h: number, n = 12) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r: number, h: number, n = 10) => new THREE.ConeGeometry(r, h, n);
const merge = (parts: Part[]) => mergeGeometries(parts, false)!;

// ───────────── people: the 2D avatars, in 3D ─────────────
const ANIMALS = new Set(['polarbear', 'cat', 'dog', 'fox', 'hedgehog', 'penguin', 'rabbit', 'dinosaur', 'owl']);
const INK = '#221a2e';
export interface Figure { root: THREE.Group; body: THREE.Mesh; legL: THREE.Mesh; legR: THREE.Mesh; arms: THREE.Mesh; mat: THREE.MeshStandardMaterial }
const figureCache = new Map<string, { body: Part; leg: Part; arms: Part }>();
/** a figure about 1.5 m tall with a big friendly head, like the drawings */
export function figureGeo(a: Avatar | 'boss' | 'zombie'): { body: Part; leg: Part; arms: Part } {
  const key = typeof a === 'string' ? a : JSON.stringify([a.char, a.color, a.hair, a.hat, a.glasses, a.outfit]);
  const hit = figureCache.get(key); if (hit) return hit;
  const P: Part[] = [];
  const boss = a === 'boss', zed = a === 'zombie';
  const av: Avatar = typeof a === 'string' ? { char: 'kid', color: boss ? 1 : 4, hair: 'short', hat: 'none', glasses: boss ? 'shades' : 'none', outfit: boss ? 'tux' : 'tee', item: 'none', scene: 'city', ride: 'hoverboard', pet: 'none', trail: 'none' } : a;
  const [fur, light, dark] = zed ? ['#8fae7a', '#b9cfa4', '#5e7a4e'] : palette3d(av);
  const animal = ANIMALS.has(av.char), human = av.char === 'kid' || av.char === 'teen';
  const outfitCol = boss ? '#111317' : zed ? '#4d5a49' : ({ tee: '#3b4eff', hoodie: '#e5402f', stripes: '#0a8f72', cape: '#8a2bb5', spacesuit: '#eef2f6', knight: '#9aa3ad', overalls: '#2f5cc0', scarf: '#ff8a1f', labcoat: '#f4f6f8', tux: '#15171c', jersey: '#ffc629', none: fur } as Record<string, string>)[av.outfit] ?? '#3b4eff';
  const headY = 1.12, hr = 0.36;
  // body and outfit
  P.push(paint(cyl(0.27, 0.32, 0.62, 14), outfitCol, M(0, 0.66, 0)));
  P.push(paint(sph(0.27, 14, 8), outfitCol, M(0, 0.95, 0, 0, 0, 0, 1, 0.45, 1)));
  if (av.outfit === 'stripes') for (const y of [0.5, 0.66, 0.82]) P.push(paint(cyl(0.305 - (y - 0.5) * 0.06, 0.305 - (y - 0.5) * 0.06, 0.06, 14), '#ffffff', M(0, y, 0)));
  if (av.outfit === 'cape') P.push(paint(box(0.62, 0.7, 0.03), '#8a2bb5', M(0, 0.68, -0.29, 0.12)));
  if (av.outfit === 'scarf') P.push(paint(new THREE.TorusGeometry(0.2, 0.06, 6, 14), '#ff8a1f', M(0, 0.98, 0, Math.PI / 2)));
  if (av.outfit === 'labcoat' || av.outfit === 'tux' || boss) { P.push(paint(box(0.12, 0.42, 0.02), boss ? '#ffffff' : '#e8e8e8', M(0, 0.78, 0.29))); if (boss || av.outfit === 'tux') P.push(paint(box(0.05, 0.3, 0.03), boss ? '#a3122a' : '#111', M(0, 0.8, 0.305))); }
  if (zed) { P.push(paint(box(0.2, 0.15, 0.03), '#2e3a2b', M(0.1, 0.6, 0.31, 0, 0, 0.3))); P.push(paint(box(0.14, 0.1, 0.03), '#7a2020', M(-0.12, 0.82, 0.31))); }
  // head
  const headCol = human || boss || zed ? (zed ? '#9cb88a' : light === '#FFFFFF' ? fur : fur) : fur;
  if (av.char === 'robot') { P.push(paint(box(0.62, 0.56, 0.56), fur, M(0, headY, 0))); P.push(paint(box(0.46, 0.14, 0.04), '#33e1ff', M(0, headY + 0.03, 0.29))); P.push(paint(cyl(0.02, 0.02, 0.2), dark, M(0, headY + 0.38, 0))); P.push(paint(sph(0.05), '#ff4d4d', M(0, headY + 0.5, 0))); }
  else if (av.char === 'astronaut') { P.push(paint(sph(hr * 1.12, 18, 12), '#f3f6fa', M(0, headY, 0))); P.push(paint(sph(hr * 0.86, 18, 12), '#203250', M(0, headY + 0.02, 0.11, 0, 0, 0, 1, 0.8, 0.75))); }
  else { P.push(paint(sph(hr, 20, 14), headCol, M(0, headY, 0, 0, 0, 0, 1.05, 0.95, 1))); }
  const eye = (x: number, y = headY + 0.04, z = hr * 0.88) => { P.push(paint(sph(0.05, 8, 6), INK, M(x, y, z))); P.push(paint(sph(0.017, 6, 4), '#ffffff', M(x + 0.015, y + 0.02, z + 0.04))); };
  if (av.char !== 'robot' && av.char !== 'astronaut') {
    if (av.char === 'owl') { for (const x of [-0.13, 0.13]) { P.push(paint(sph(0.12, 12, 8), '#fff4dc', M(x, headY + 0.05, hr * 0.72, 0, 0, 0, 1, 1, 0.5))); } eye(-0.13, headY + 0.05, hr * 0.8); eye(0.13, headY + 0.05, hr * 0.8); P.push(paint(cone(0.05, 0.12, 6), '#f2a33a', M(0, headY - 0.07, hr * 0.92, Math.PI / 2))); }
    else if (av.char === 'alien') { for (const x of [-0.14, 0.14]) P.push(paint(sph(0.1, 10, 8), '#111', M(x, headY + 0.04, hr * 0.85, 0, 0, x > 0 ? -0.5 : 0.5, 1.3, 0.8, 0.5))); }
    else { eye(-0.13); eye(0.13); }
    if (animal && av.char !== 'owl' && av.char !== 'penguin') { P.push(paint(sph(0.15, 12, 8), light, M(0, headY - 0.1, hr * 0.8, 0, 0, 0, 1.15, 0.8, 0.8))); P.push(paint(sph(0.05, 8, 6), INK, M(0, headY - 0.05, hr * 0.98))); }
    if (av.char === 'penguin') P.push(paint(cone(0.06, 0.16, 8), '#f2a33a', M(0, headY - 0.06, hr * 0.98, Math.PI / 2)));
    if (av.char === 'dragon' || av.char === 'dinosaur') P.push(paint(sph(0.17, 12, 8), light, M(0, headY - 0.1, hr * 0.85, 0, 0, 0, 1.2, 0.75, 1)));
  }
  // ears and the like
  const ears = (geo: () => Part, col: string, inner: string | null, y: number, x: number, rz: number, s = 1) => { for (const sx of [-1, 1]) { P.push(paint(geo(), col, M(sx * x, y, 0, 0, 0, -sx * rz, s))); if (inner) P.push(paint(geo(), inner, M(sx * x, y - 0.01, 0.03, 0, 0, -sx * rz, s * 0.6))); } };
  if (av.char === 'fox' || av.char === 'cat') ears(() => cone(0.13, 0.28, 4), fur, light, headY + 0.36, 0.2, 0.35);
  if (av.char === 'dog') for (const sx of [-1, 1]) P.push(paint(sph(0.12, 10, 8), dark, M(sx * 0.34, headY + 0.02, 0, 0, 0, sx * 0.4, 0.7, 1.4, 0.6)));
  if (av.char === 'polarbear' || av.char === 'yeti') ears(() => sph(0.1, 10, 8), fur, light, headY + 0.3, 0.25, 0, 1);
  if (av.char === 'rabbit') for (const sx of [-1, 1]) P.push(paint(sph(0.09, 10, 8), fur, M(sx * 0.13, headY + 0.5, 0, 0, 0, -sx * 0.1, 1, 3, 0.7)));
  if (av.char === 'owl') ears(() => cone(0.08, 0.18, 4), dark, null, headY + 0.34, 0.2, 0.3);
  if (av.char === 'hedgehog') for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3; P.push(paint(cone(0.08, 0.3, 5), dark, M(Math.sin(a) * 0.32, headY + 0.1 + Math.cos(a) * 0.18, -0.22, -0.9, 0, a))); }
  if (av.char === 'dinosaur' || av.char === 'dragon') for (let i = 0; i < 4; i++) P.push(paint(cone(0.07, 0.18, 4), av.char === 'dragon' ? '#ffd9a8' : dark, M(0, headY + 0.36 - i * 0.12, -0.12 - i * 0.1, -0.5 - i * 0.3)));
  if (av.char === 'dragon') for (const sx of [-1, 1]) P.push(paint(cone(0.05, 0.25, 6), '#ffd9a8', M(sx * 0.2, headY + 0.36, 0, -0.3, 0, -sx * 0.3)));
  if (av.char === 'unicorn') { P.push(paint(cone(0.05, 0.34, 8), '#ffc629', M(0, headY + 0.44, 0.14, 0.4))); for (let i = 0; i < 5; i++) P.push(paint(sph(0.08, 8, 6), ['#ff8fc7', '#9b6be8', '#5b8def', '#3fbf9f', '#ffc629'][i], M(0, headY + 0.3 - i * 0.1, -0.24 - i * 0.03))); }
  if (av.char === 'alien') for (const sx of [-1, 1]) { P.push(paint(cyl(0.015, 0.015, 0.25), dark, M(sx * 0.12, headY + 0.42, 0, 0, 0, -sx * 0.3))); P.push(paint(sph(0.05), '#d6ffc0', M(sx * 0.17, headY + 0.55, 0))); }
  if (av.char === 'penguin') P.push(paint(sph(0.24, 12, 8), '#ffffff', M(0, 0.68, 0.12, 0, 0, 0, 1, 1.3, 0.8)));
  // hair
  const hairCol = boss ? '#0d0d10' : ['#3a2418', '#c2571a', '#1d1b2e', '#e6b445', '#7a3fc4', '#22a699'][av.color % 6];
  if (human || boss) {
    const h = av.hair;
    if (h !== 'none') P.push(paint(new THREE.SphereGeometry(hr * 1.04, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), hairCol, M(0, headY + 0.02, -0.02)));
    if (h === 'long' || h === 'braids') P.push(paint(box(0.6, 0.5, 0.15), hairCol, M(0, headY - 0.2, -0.24)));
    if (h === 'bun') P.push(paint(sph(0.13), hairCol, M(0, headY + 0.4, -0.12)));
    if (h === 'curly' || h === 'afro') for (let i = 0; i < (h === 'afro' ? 14 : 8); i++) { const a = i * 2.4, rr = h === 'afro' ? 0.4 : 0.34; P.push(paint(sph(h === 'afro' ? 0.17 : 0.11, 8, 6), hairCol, M(Math.cos(a) * rr * 0.8, headY + 0.24 + (i % 3) * 0.06, Math.sin(a) * rr * 0.6 - 0.05))); }
    if (h === 'mohawk') for (let i = 0; i < 5; i++) P.push(paint(cone(0.06, 0.2, 5), hairCol, M(0, headY + 0.38, 0.15 - i * 0.1)));
    if (h === 'braids') for (const sx of [-1, 1]) P.push(paint(cyl(0.05, 0.04, 0.5), hairCol, M(sx * 0.3, headY - 0.3, -0.05)));
  }
  // glasses
  const g = av.glasses;
  if (g !== 'none' && av.char !== 'astronaut') {
    if (g === 'shades' || boss || g === 'visor') P.push(paint(box(0.44, 0.1, 0.04), '#050506', M(0, headY + 0.04, hr * 0.97)));
    else if (g === 'goggles') { for (const sx of [-1, 1]) P.push(paint(cyl(0.08, 0.08, 0.06, 12), '#ffc629', M(sx * 0.13, headY + 0.05, hr * 0.97, Math.PI / 2))); P.push(paint(box(0.74, 0.05, 0.3), '#3a2418', M(0, headY + 0.05, 0.05))); }
    else for (const sx of [-1, 1]) P.push(paint(new THREE.TorusGeometry(0.075, 0.014, 6, 14), g === 'heart' ? '#f277a8' : g === 'star' ? '#ffc629' : '#1d1b2e', M(sx * 0.13, headY + 0.04, hr * 0.98)));
  }
  // hats
  const hy = headY + hr * 0.82, t = av.hat;
  if (t === 'cap') { P.push(paint(new THREE.SphereGeometry(hr * 1.05, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e5402f', M(0, headY + 0.05, 0))); P.push(paint(box(0.36, 0.03, 0.26), '#e5402f', M(0, headY + 0.07, 0.4))); }
  if (t === 'beanie') { P.push(paint(new THREE.SphereGeometry(hr * 1.07, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#3fbf9f', M(0, headY + 0.04, 0))); P.push(paint(sph(0.08), '#ffffff', M(0, hy + 0.2, 0))); }
  if (t === 'crown') { P.push(paint(cyl(0.22, 0.22, 0.14, 10), '#ffc629', M(0, hy + 0.05, 0))); for (let i = 0; i < 5; i++) P.push(paint(cone(0.05, 0.12, 4), '#ffc629', M(Math.cos(i * 1.256) * 0.2, hy + 0.17, Math.sin(i * 1.256) * 0.2))); }
  if (t === 'wizard' || t === 'party') P.push(paint(cone(0.24, 0.6, 12), t === 'wizard' ? '#3a3f78' : '#f277a8', M(0, hy + 0.25, 0, -0.1)));
  if (t === 'tophat') { P.push(paint(cyl(0.2, 0.2, 0.36, 14), '#111', M(0, hy + 0.16, 0))); P.push(paint(cyl(0.32, 0.32, 0.03, 14), '#111', M(0, hy, 0))); }
  if (t === 'explorer' || t === 'chef') P.push(paint(t === 'chef' ? sph(0.3, 12, 8) : cyl(0.3, 0.42, 0.18, 14), t === 'chef' ? '#ffffff' : '#c9a36a', M(0, hy + (t === 'chef' ? 0.2 : 0.02), 0, 0, 0, 0, 1, t === 'chef' ? 0.9 : 1, 1)));
  if (t === 'viking') { P.push(paint(new THREE.SphereGeometry(hr * 1.06, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#9aa3ad', M(0, headY + 0.05, 0))); for (const sx of [-1, 1]) P.push(paint(cone(0.06, 0.3, 8), '#f4ead2', M(sx * 0.4, hy + 0.05, 0, 0, 0, -sx * 1.1))); }
  if (t === 'headphones') { P.push(paint(new THREE.TorusGeometry(hr * 1.02, 0.03, 6, 18, Math.PI), '#222', M(0, headY + 0.02, 0))); for (const sx of [-1, 1]) P.push(paint(cyl(0.1, 0.1, 0.08, 12), '#e5402f', M(sx * hr, headY, 0, 0, 0, Math.PI / 2))); }
  if (t === 'grad') { P.push(paint(box(0.56, 0.04, 0.56), '#111', M(0, hy + 0.1, 0, 0, 0.78))); P.push(paint(cyl(0.2, 0.2, 0.12, 10), '#111', M(0, hy + 0.04, 0))); }
  if (t === 'pirate') P.push(paint(cyl(0.34, 0.4, 0.16, 3), '#1d1b2e', M(0, hy + 0.05, 0, 0, Math.PI / 6)));
  if (t === 'halo') P.push(paint(new THREE.TorusGeometry(0.22, 0.03, 6, 18), '#ffe27a', M(0, hy + 0.25, 0, Math.PI / 2)));
  if (t === 'flower') P.push(paint(sph(0.09, 8, 6), '#f277a8', M(0.22, hy + 0.05, 0.1)));
  if (t === 'antenna') { P.push(paint(cyl(0.015, 0.015, 0.3), '#555', M(0, hy + 0.15, 0))); P.push(paint(sph(0.06), '#ff4d4d', M(0, hy + 0.32, 0))); }
  const body = merge(P);
  const leg = paint(cyl(0.1, 0.09, 0.42, 10), boss ? '#111317' : zed ? '#3f4a3c' : animal ? dark : '#2a2f45', M(0, -0.21, 0));
  const hand = zed ? '#9cb88a' : animal ? fur : human || boss ? fur : fur;
  const arms = merge([paint(cyl(0.075, 0.07, 0.5, 8), outfitCol, M(-0.36, -0.22, 0, 0, 0, 0.12)), paint(sph(0.08, 8, 6), hand, M(-0.39, -0.48, 0)), paint(cyl(0.075, 0.07, 0.5, 8), outfitCol, M(0.36, -0.22, 0, 0, 0, -0.12)), paint(sph(0.08, 8, 6), hand, M(0.39, -0.48, 0))]);
  const out = { body, leg, arms }; figureCache.set(key, out); return out;
}
const figMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
export function makeFigure(a: Avatar | 'boss' | 'zombie'): Figure {
  const g = figureGeo(a), mat = figMat.clone(), root = new THREE.Group();
  const body = new THREE.Mesh(g.body, mat), legL = new THREE.Mesh(g.leg, mat), legR = new THREE.Mesh(g.leg, mat), arms = new THREE.Mesh(g.arms, mat);
  legL.position.set(-0.13, 0.42, 0); legR.position.set(0.13, 0.42, 0); arms.position.set(0, 1.02, 0);
  for (const m of [body, legL, legR, arms]) { m.castShadow = true; root.add(m); }
  return { root, body, legL, legR, arms, mat };
}

// ───────────── machines ─────────────
function tankMesh(): THREE.Group {
  const g = new THREE.Group(), olive = '#4b5536', dark = '#2c3122', steel = '#3a3d3f';
  const hull = merge([paint(box(3.4, 0.9, 5.6), olive, M(0, 1.0, 0)), paint(box(3.0, 0.5, 4.6), olive, M(0, 1.6, -0.2)), paint(box(3.6, 0.15, 5.8), dark, M(0, 1.5, 0))]);
  const tracks = merge([-1, 1].flatMap((s) => [paint(box(0.7, 1.0, 6.0), '#1c1d1e', M(s * 1.75, 0.55, 0)), ...[-2.2, -1.1, 0, 1.1, 2.2].map((z) => paint(cyl(0.42, 0.42, 0.74, 12), steel, M(s * 1.75, 0.5, z, 0, 0, Math.PI / 2)))]));
  const turret = merge([paint(cyl(1.25, 1.45, 0.75, 10), olive, M(0, 2.25, 0)), paint(box(0.5, 0.3, 0.7), dark, M(0.6, 2.75, 0.3)), paint(cyl(0.16, 0.18, 4.2, 10), steel, M(0, 2.3, -2.6, Math.PI / 2)), paint(cyl(0.24, 0.24, 0.5, 10), dark, M(0, 2.3, -4.6, Math.PI / 2))]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.25 });
  for (const geo of [hull, tracks]) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  const t = new THREE.Mesh(turret, mat); t.castShadow = true; t.name = 'turret'; g.add(t);
  return g;
}
function cannonMesh(): THREE.Group {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.35 });
  const base = merge([paint(cyl(0.9, 1.1, 0.35, 12), '#5b6150', M(0, 0.2, 0)), paint(box(1.8, 0.8, 0.25), '#4b5536', M(0, 0.75, 0.4)), ...[-1, 1].map((s) => paint(cyl(0.55, 0.55, 0.18, 14), '#2a2c2e', M(s * 1.0, 0.55, 0.2, 0, 0, Math.PI / 2)))]);
  const barrel = merge([paint(cyl(0.18, 0.24, 3.2, 12), '#3a3d3f', M(0, 0, -1.4, Math.PI / 2)), paint(cyl(0.3, 0.3, 0.6, 12), '#2c3122', M(0, 0, 0.1, Math.PI / 2))]);
  const b = new THREE.Mesh(base, mat), br = new THREE.Mesh(barrel, mat); br.position.set(0, 1.05, 0); br.rotation.x = 0.28; br.name = 'barrel';
  for (const m of [b, br]) { m.castShadow = true; g.add(m); }
  return g;
}

// ───────────── the world ─────────────
export interface WorldOpts { quality: Quality; seed: number }
interface Body { arrived: boolean; fig: Figure; pos: THREE.Vector3; path: THREE.Vector3[]; seg: number; segT: number; segLen: number; look: THREE.Vector3; shown: string; walk: number; label?: HTMLElement; id: string; bot: boolean; key: string; target: THREE.Vector3; under: boolean }
interface Fx { obj: THREE.Object3D; life: number; max: number; kind: 'flash' | 'tracer' | 'boom' | 'puff' | 'crate'; v?: THREE.Vector3 }

export class World {
  scene = new THREE.Scene(); camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; sky: THREE.Mesh; skyTop = new THREE.Color(); skyBottom = new THREE.Color();
  bodies = new Map<string, Body>(); roster = new Map<string, { nick: string; avatar: Avatar; bot: boolean }>();
  tanks: THREE.Group[] = []; cannons: THREE.Group[] = []; crates: THREE.Mesh[] = []; barrierParts: THREE.Mesh[] = []; fires: { s: THREE.Sprite; l: THREE.PointLight | null; base: THREE.Vector3 }[] = [];
  floods: THREE.SpotLight[] = []; windows: THREE.MeshStandardMaterial; underLights: THREE.PointLight[] = [];
  horde: { torso: THREE.InstancedMesh; head: THREE.InstancedMesh; limbs: THREE.InstancedMesh }; hordeState = new Map<number, { x: number; d: number; hp: number; kind: number; ph: number; dying: number }>();
  rain: THREE.LineSegments | null = null; rainPos!: Float32Array; rainN = 0; wind = 0.2; fogDensity = 0.004;
  core: THREE.Group; radar!: THREE.Object3D; doorL!: THREE.Mesh; doorR!: THREE.Mesh; flag!: THREE.Mesh;
  fx: Fx[] = []; flashTex = glowTex('#ffd27a'); boomTex = glowTex('#ff7a2a'); greenTex = glowTex('#7dff6a'); smokeTex = smokeTexture();
  t = 0; damage = 0; twist: Twist | null = null; night = false; storm = false; barrierHp = 1; lightning = 0; shake = 0;
  private rand: () => number; private q: Quality;
  labels: HTMLElement | null = null; me: string | null = null; hideMe = false; alone = false; // alone: only you and the Boss, for his talk on the phone
  /** the Boss, in front of the door; he gestures while he talks */
  boss: Figure; bossTalking = false;

  constructor(canvas: HTMLCanvasElement, opts: WorldOpts) {
    this.q = opts.quality; let s = opts.seed || 1; this.rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.q === 'high', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.q === 'high' ? 1.5 : 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = this.q === 'high'; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 900);
    this.hemi = new THREE.HemisphereLight('#bcd3e8', '#4a3a2a', 0.9); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff1dc', 2.2); this.sun.position.set(40, 60, 30); this.sun.castShadow = this.q === 'high';
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 10, far: 160 }); this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);
    this.scene.fog = new THREE.FogExp2('#9aa6b0', this.fogDensity);
    this.sky = this.buildSky(); this.windows = new THREE.MeshStandardMaterial({ color: '#2a3138', emissive: '#ffcf7a', emissiveIntensity: 0.15 });
    this.buildGround(); this.buildBase(); this.buildUnder(); this.buildYard(); this.buildBarrier(); this.buildGuns(); this.buildDrop(); this.buildField();
    this.core = this.buildCore();
    this.horde = this.buildHorde();
    this.boss = makeFigure('boss'); this.boss.root.position.set(0, 0, 7.4); this.scene.add(this.boss.root);
    this.setWeather(null, 0);
  }

  // ── the sky and the land ──
  private buildSky() {
    const geo = new THREE.SphereGeometry(600, 24, 12), mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: this.skyTop }, bottom: { value: this.skyBottom }, flash: { value: 0 } },
      vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform float flash; varying vec3 vp; void main(){ float h = clamp(vp.y*1.6+0.15,0.0,1.0); vec3 c = mix(bottom, top, h); gl_FragColor = vec4(c + flash, 1.0); }',
    });
    const m = new THREE.Mesh(geo, mat); this.scene.add(m);
    // far mountains, darker the further
    for (let i = 0; i < 3; i++) {
      const pts: number[] = [], n = 60, R = 330 + i * 70;
      for (let k = 0; k <= n; k++) { const a = (k / n) * Math.PI * 2, h = 20 + Math.abs(Math.sin(a * (3 + i) + i)) * (40 - i * 8) + this.rand() * 10; pts.push(Math.cos(a) * R, -5, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const idx: number[] = []; for (let k = 0; k < n; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } g.setIndex(idx);
      const mm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: ['#55606a', '#46505a', '#3a434c'][i], side: THREE.DoubleSide, fog: true })); this.scene.add(mm);
    }
    return m;
  }
  private buildGround() {
    const dirt = noiseTex(256, '#5f5a43', [['#3d3a2b', 900, 6], ['#7a7458', 600, 4], ['#2f4a26', 500, 8]], 0, 40);
    const mat = new THREE.MeshStandardMaterial({ map: dirt, roughness: 0.95 });
    // the ground in pieces around the open pit beside the base
    const pieces: [number, number, number, number][] = [[-300, 300, -400, PIT.z0], [-300, 300, PIT.z1, 300], [-300, PIT.x0, PIT.z0, PIT.z1], [PIT.x1, 300, PIT.z0, PIT.z1]];
    for (const [x0, x1, z0, z1] of pieces) {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (g.attributes.position.getX(i)) / 15, (g.attributes.position.getZ(i)) / 15);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.scene.add(m);
    }
    // the pit: earth walls and a floor far down, a railing around it
    const earth = new THREE.MeshStandardMaterial({ map: noiseTex(128, '#4a3a2a', [['#2e2418', 400, 5], ['#6b5640', 300, 3]], 6, 2), roughness: 1 });
    const depth = 10.5, wx = PIT.x1 - PIT.x0, wz = PIT.z1 - PIT.z0;
    const wall = (w: number, x: number, z: number, ry: number) => { const g = new THREE.PlaneGeometry(w, depth); const m = new THREE.Mesh(g, earth); m.position.set(x, -depth / 2, z); m.rotation.y = ry; m.receiveShadow = true; this.scene.add(m); };
    wall(wz, PIT.x1, (PIT.z0 + PIT.z1) / 2, -Math.PI / 2); wall(wx, (PIT.x0 + PIT.x1) / 2, PIT.z0, 0); wall(wx, (PIT.x0 + PIT.x1) / 2, PIT.z1, Math.PI);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(wx, wz), earth); floor.rotation.x = -Math.PI / 2; floor.position.set((PIT.x0 + PIT.x1) / 2, -depth, (PIT.z0 + PIT.z1) / 2); this.scene.add(floor);
    const rail = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.5, metalness: 0.4 }), posts: Part[] = [];
    for (let z = PIT.z0; z <= PIT.z1; z += 2) posts.push(paint(cyl(0.05, 0.05, 1.1, 6), '#f2c230', M(PIT.x1, 0.55, z)));
    for (let x = PIT.x0; x <= PIT.x1; x += 2) { posts.push(paint(cyl(0.05, 0.05, 1.1, 6), '#f2c230', M(x, 0.55, PIT.z0))); posts.push(paint(cyl(0.05, 0.05, 1.1, 6), '#f2c230', M(x, 0.55, PIT.z1))); }
    posts.push(paint(box(0.06, 0.06, wz), '#f2c230', M(PIT.x1, 1.05, (PIT.z0 + PIT.z1) / 2)), paint(box(wx, 0.06, 0.06), '#f2c230', M((PIT.x0 + PIT.x1) / 2, 1.05, PIT.z0)), paint(box(wx, 0.06, 0.06), '#f2c230', M((PIT.x0 + PIT.x1) / 2, 1.05, PIT.z1)));
    rail.vertexColors = true; this.scene.add(new THREE.Mesh(merge(posts), rail));
  }
  private concrete = new THREE.MeshStandardMaterial({ map: noiseTex(256, '#8d8f8a', [['#6c6e69', 700, 5], ['#a3a59f', 500, 3], ['#585a55', 150, 10]], 5, 1), roughness: 0.92 });
  private buildBase() {
    const c = this.concrete, add = (g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = c) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; this.scene.add(o); return o; };
    // a low, heavy bunker: thick walls leaning back, a roof slab, a steel door in a deep frame
    const body = new THREE.BoxGeometry(18, 6.5, 14); add(body, 0, 3.25, -3);
    add(new THREE.BoxGeometry(19.2, 0.8, 15.2), 0, 6.9, -3);
    add(new THREE.BoxGeometry(6.4, 5.2, 1.6), 0, 2.6, 4.6);
    const steel = new THREE.MeshStandardMaterial({ color: '#4d555c', roughness: 0.45, metalness: 0.8 }), doorM = new THREE.MeshStandardMaterial({ color: '#8d969d', roughness: 0.5, metalness: 0.45 });
    this.doorL = add(new THREE.BoxGeometry(2, 4, 0.25), -1, 2, 5.45, doorM); this.doorR = add(new THREE.BoxGeometry(2, 4, 0.25), 1, 2, 5.45, doorM);
    const stripe = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.6 });
    for (let i = 0; i < 6; i++) { const s = add(new THREE.BoxGeometry(0.5, 0.18, 0.05), -2.6 + i * 1.04, 4.35, 5.42, stripe); s.rotation.z = 0.6; }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({ map: signTex('BASTION 9'), toneMapped: false })); sign.position.set(0, 5.75, 5.41); this.scene.add(sign);
    for (const x of [-7, -4, 4, 7]) add(new THREE.BoxGeometry(1.6, 0.5, 0.1), x, 4.6, 4.02, this.windows);
    add(new THREE.BoxGeometry(0.9, 0.25, 0.5), 0, 4.75, 5.7, new THREE.MeshBasicMaterial({ color: '#ffe6b0' }));
    const lamp = new THREE.SpotLight('#ffd9a0', 60, 14, 0.9, 0.6, 1.5); lamp.position.set(0, 4.6, 6); lamp.target.position.set(0, 0, 7.5); this.scene.add(lamp, lamp.target);
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 4), new THREE.MeshBasicMaterial({ map: hallTex(), toneMapped: false })); hall.position.set(0, 2, 5.41); this.scene.add(hall); // the lit hallway behind the doors
    // roof: vents, an antenna, a radar dish that turns, a watchtower with a floodlight
    for (const [x, z] of [[-6, -6], [-3, -8], [5, -7]]) add(new THREE.BoxGeometry(1.4, 0.9, 1.4), x, 7.7, z, steel);
    add(new THREE.CylinderGeometry(0.08, 0.12, 9, 6), -7.5, 11.5, -8, steel);
    this.radar = new THREE.Group(); this.radar.position.set(5.5, 7.3, -1.5);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), new THREE.MeshStandardMaterial({ color: '#d9dde0', roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide }));
    dish.rotation.x = -Math.PI / 2.4; dish.position.y = 1.6; dish.castShadow = true;
    this.radar.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.6, 8), steel), dish); this.radar.children[0].position.y = 0.8; this.scene.add(this.radar);
    const tower = new THREE.Group(); tower.position.set(-12.5, 0, -14);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), steel); l.position.set(x, 4.5, z); l.castShadow = true; tower.add(l); }
    const hut = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), c); hut.position.y = 9.6; hut.castShadow = true; tower.add(hut);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.2, 4), steel); roof.position.y = 11.2; roof.rotation.y = Math.PI / 4; tower.add(roof);
    this.scene.add(tower);
    // floodlights on the roof and the tower, for the night
    for (const [x, y, z, tx, tz] of [[-8, 7.5, -9, -10, -40], [8, 7.5, -9, 12, -40], [-12.5, 10.5, -15.5, -4, -45]]) {
      const l = new THREE.SpotLight('#fff4d6', 0, 120, 0.45, 0.5, 1.2); l.position.set(x, y, z); l.target.position.set(tx, 0, tz); this.scene.add(l, l.target); this.floods.push(l);
      add(new THREE.BoxGeometry(0.8, 0.6, 0.6), x, y, z, steel);
    }
    // a flag on the roof that the wind moves
    const fg = new THREE.PlaneGeometry(2.4, 1.4, 12, 4); fg.translate(1.2, 0, 0);
    this.flag = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ color: '#2f5cc0', side: THREE.DoubleSide, roughness: 0.8 })); this.flag.position.set(-7.5, 15, -8); this.scene.add(this.flag);
  }
  private buildUnder() {
    const c = this.concrete, wallM = new THREE.MeshStandardMaterial({ map: noiseTex(128, '#cfd2cc', [['#b3b6af', 400, 4]], 0, 1), roughness: 0.9 });
    const floorM = new THREE.MeshStandardMaterial({ map: noiseTex(128, '#3e4447', [['#2e3336', 300, 4], ['#4e5558', 200, 3]], 8, 3), roughness: 0.7, metalness: 0.2 });
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.receiveShadow = true; this.scene.add(o); return o; };
    // two floors, three rooms each, cut open on the side that faces the pit
    for (const y of [UP, LOW]) {
      add(new THREE.BoxGeometry(17.5, 0.3, 18.6), 2.25, y - 0.15, -2.85, floorM);
      add(new THREE.BoxGeometry(17.5, 0.4, 18.6), 2.25, y + 4.2, -2.85, c);
      add(new THREE.BoxGeometry(0.3, 4, 18.6), -6.5, y + 2, -2.85, wallM);
      for (const z of [-12.15, -6, 0, 6.45]) add(new THREE.BoxGeometry(17.5, 4, 0.3), 2.25, y + 2, z, wallM);
    }
    const steel = new THREE.MeshStandardMaterial({ color: '#59626a', roughness: 0.5, metalness: 0.7 });
    const screen = (on: string) => new THREE.MeshStandardMaterial({ color: '#0b0f14', emissive: on, emissiveIntensity: 1.4 });
    const deskM = new THREE.MeshStandardMaterial({ color: '#7a6a55', roughness: 0.7 });
    const furniture: [Station, () => void][] = [
      ['intel', () => { for (let i = 0; i < 4; i++) { add(new THREE.BoxGeometry(2, 0.8, 0.9), -3.5 + i * 3.6, UP + 0.4, -4.8, deskM); add(new THREE.BoxGeometry(1.2, 0.7, 0.06), -3.5 + i * 3.6, UP + 1.25, -5.15, screen(i % 2 ? '#3fd0ff' : '#7dff9a')); } add(new THREE.BoxGeometry(6, 2.2, 0.08), 2, UP + 2.4, -5.8, screen('#1f6dff')); }],
      ['logistics', () => { add(new THREE.BoxGeometry(5, 0.9, 2.6), 1, UP + 0.45, -9, deskM); add(new THREE.BoxGeometry(4.6, 0.05, 2.2), 1, UP + 0.93, -9, screen('#ffb347')); for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(1, 1, 1), -4.5 + (i % 2) * 1.1, UP + 0.5 + Math.floor(i / 2) * 1, -11, deskM); }],
      ['lounge', () => { const sofa = new THREE.MeshStandardMaterial({ color: '#8a3b3b', roughness: 0.9 }); add(new THREE.BoxGeometry(4, 0.8, 1.2), -1, UP + 0.4, 5.4, sofa); add(new THREE.BoxGeometry(1.6, 0.5, 1), 2.5, UP + 0.25, 3.4, deskM); add(new THREE.BoxGeometry(2.4, 1.4, 0.08), 6, UP + 2, 6.2, screen('#ff6b4a')); }],
      ['armory', () => { for (let i = 0; i < 6; i++) { add(new THREE.BoxGeometry(0.2, 2.6, 1.4), -5 + i * 2.6, LOW + 1.3, -11.6, steel); for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.08, 1.4, 0.12), -5.3 + i * 2.6 + k * 0.2, LOW + 1.4, -11.3, new THREE.MeshStandardMaterial({ color: '#202326', metalness: 0.8, roughness: 0.4 })); } for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(1.2, 0.8, 0.8), -2 + i * 2, LOW + 0.4, -8, new THREE.MeshStandardMaterial({ color: '#4b5536' })); }],
      ['cameras', () => { for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(1.6, 1, 0.06), -4.5 + (i % 3) * 2, LOW + 1.6 + Math.floor(i / 3) * 1.1, -5.8, screen(i % 3 ? '#9fe0ff' : '#c6ffd0')); add(new THREE.BoxGeometry(6, 0.8, 1), -2.5, LOW + 0.4, -4.6, deskM); }],
      ['archive', () => { const vault = new THREE.MeshStandardMaterial({ color: '#8a8f96', metalness: 0.9, roughness: 0.35 }); const v = add(new THREE.CylinderGeometry(1.6, 1.6, 0.4, 24), -6.2, LOW + 2, 3, vault); v.rotation.z = Math.PI / 2; for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.6, 2.4, 1.4), -1 + i * 2, LOW + 1.2, 5.8, steel); }],
    ];
    for (const [, f] of furniture) f();
    // light in every room; the lift shaft up to the door
    for (const y of [UP, LOW]) for (const z of [-9, -3, 3]) { const l = new THREE.PointLight('#ffe2b0', this.q === 'high' ? 6 : 4, 12, 1.6); l.position.set(3, y + 3.6, z); this.scene.add(l); this.underLights.push(l); add(new THREE.BoxGeometry(2.2, 0.08, 0.3), 3, y + 3.95, z, new THREE.MeshBasicMaterial({ color: '#fff3d0' })); }
    add(new THREE.BoxGeometry(2.4, 10, 2.4), SHAFT.x, -4.5, SHAFT.z, new THREE.MeshStandardMaterial({ color: '#3a3f43', transparent: true, opacity: 0.35 }));
  }
  private buildYard() {
    const sand = new THREE.MeshStandardMaterial({ color: '#a8946a', roughness: 1 }), parts: Part[] = [];
    for (let i = 0; i < 18; i++) parts.push(paint(sph(0.5, 8, 6), i % 2 ? '#a8946a' : '#9a875f', M(-22 + (i % 9) * 0.95, 0.3 + Math.floor(i / 9) * 0.45, 17, 0, 0, 0, 1, 0.5, 0.7)));
    for (let i = 0; i < 8; i++) parts.push(paint(box(1.1, 1.1, 1.1), '#6b5a3e', M(16 + (i % 3) * 1.2, 0.55 + Math.floor(i / 3) * 1.1, 12 + (i % 2) * 1.2, 0, i * 0.3)));
    sand.vertexColors = true; const m = new THREE.Mesh(merge(parts), sand); m.castShadow = m.receiveShadow = true; this.scene.add(m);
    // a fence round the yard and the base
    const post: Part[] = [];
    for (let x = -24; x <= 24; x += 3) post.push(paint(cyl(0.07, 0.07, 2.4, 6), '#7d8288', M(x, 1.2, 20)));
    for (let z = -28; z <= 20; z += 3) { post.push(paint(cyl(0.07, 0.07, 2.4, 6), '#7d8288', M(-24, 1.2, z))); if (z > 8 || z < -14) post.push(paint(cyl(0.07, 0.07, 2.4, 6), '#7d8288', M(24, 1.2, z))); }
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.5 }); this.scene.add(new THREE.Mesh(merge(post), fm));
    const wire = new THREE.MeshStandardMaterial({ color: '#9aa0a6', transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const fz = new THREE.Mesh(new THREE.PlaneGeometry(48, 2.2), wire); fz.position.set(0, 1.2, 20); this.scene.add(fz);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(48, 2.2), wire); fl.rotation.y = Math.PI / 2; fl.position.set(-24, 1.2, -4); this.scene.add(fl);
  }
  private buildBarrier() {
    const jersey = new THREE.BufferGeometry().copy(new THREE.BoxGeometry(2.1, 1.3, 0.9));
    for (let i = 0; i < 21; i++) {
      const m = new THREE.Mesh(jersey, this.concrete); m.position.set(-21 + i * 2.1, 0.65, BARRIER_Z); m.castShadow = m.receiveShadow = true; this.scene.add(m); this.barrierParts.push(m);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 5), new THREE.MeshStandardMaterial({ color: '#6b6f73', metalness: 0.7 })); top.rotation.z = Math.PI / 2; top.position.set(-21 + i * 2.1, 1.55, BARRIER_Z); this.scene.add(top);
    }
    // concertina wire in front
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.02, 4, 60), new THREE.MeshStandardMaterial({ color: '#8d9399', metalness: 0.8 }));
    for (let i = 0; i < 40; i++) { const k = coil.clone(); k.position.set(-21 + i * 1.08, 0.5, BARRIER_Z - 2.2); k.rotation.y = Math.PI / 2; this.scene.add(k); }
  }
  private buildGuns() {
    TANK_SPOTS.forEach(([x, z], i) => { const t = tankMesh(); t.position.set(x, 0, z); t.rotation.y = (x < 0 ? 0.12 : -0.12); t.visible = i < 1; this.scene.add(t); this.tanks.push(t); });
    CANNON_SPOTS.forEach(([x, z], i) => { const c = cannonMesh(); c.position.set(x, 0, z); c.visible = i < 3; this.scene.add(c); this.cannons.push(c); });
  }
  private buildDrop() {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.12, 32), new THREE.MeshStandardMaterial({ color: '#3d4245', roughness: 0.8 })); pad.position.copy(DROP_POS).setY(0.06); pad.receiveShadow = true; this.scene.add(pad);
    const h = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.strokeStyle = '#f2c230'; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 110, 0, 7); g.stroke(); g.fillStyle = '#f2f2f2'; g.font = 'bold 150px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', 128, 136); return new THREE.CanvasTexture(c); })(), transparent: true }));
    h.rotation.x = -Math.PI / 2; h.position.copy(DROP_POS).setY(0.13); this.scene.add(h);
    const crateM = new THREE.MeshStandardMaterial({ map: noiseTex(64, '#6b5a3e', [['#4a3c28', 100, 3]], 4, 1), roughness: 0.9 });
    for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), crateM); c.position.set(DROP_POS.x - 1.8 + (i % 4) * 1.25, 0.6 + Math.floor(i / 4) * 1.2, DROP_POS.z - 0.6); c.castShadow = true; c.visible = false; this.scene.add(c); this.crates.push(c); }
  }
  private buildField() {
    // craters, rocks and dead trees on the way to the Hive Core
    const parts: Part[] = [];
    for (let i = 0; i < 70; i++) { const x = (this.rand() - 0.5) * 160, z = -32 - this.rand() * 150; if (Math.abs(x) < 4 && z > -60) continue; parts.push(paint(new THREE.DodecahedronGeometry(0.4 + this.rand() * 1.4, 0), this.rand() < 0.5 ? '#5a5648' : '#47443a', M(x, 0.2, z, this.rand(), this.rand(), this.rand(), 1, 0.6 + this.rand() * 0.5, 1))); }
    for (let i = 0; i < 26; i++) { const x = (this.rand() - 0.5) * 180, z = -40 - this.rand() * 140; const h = 3 + this.rand() * 4; parts.push(paint(cyl(0.12, 0.22, h, 5), '#2e2720', M(x, h / 2, z, (this.rand() - 0.5) * 0.3, 0, (this.rand() - 0.5) * 0.3))); parts.push(paint(cyl(0.05, 0.08, 1.8, 4), '#2e2720', M(x + 0.5, h * 0.7, z, 0, 0, -0.9))); }
    for (let i = 0; i < 14; i++) { const x = (this.rand() - 0.5) * 120, z = -36 - this.rand() * 110; parts.push(paint(new THREE.TorusGeometry(2 + this.rand() * 2, 0.6, 5, 14), '#3a3628', M(x, 0, z, Math.PI / 2, 0, 0, 1, 1, 0.4))); }
    const m = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }
  private buildCore() {
    const g = new THREE.Group(); g.position.copy(CORE_POS);
    const mat = new THREE.MeshStandardMaterial({ color: '#2b4a1e', emissive: '#6dff4a', emissiveIntensity: 0.9, roughness: 0.4 });
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 3), mat); ball.position.y = 10; ball.name = 'ball'; g.add(ball);
    for (let i = 0; i < 9; i++) { const a = i * 0.7; const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2, 18, 6), new THREE.MeshStandardMaterial({ color: '#1f2e17', emissive: '#3dbb2a', emissiveIntensity: 0.3 })); t.position.set(Math.cos(a) * 8, 6, Math.sin(a) * 8); t.rotation.set(Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6); g.add(t); }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.greenTex, color: '#7dff6a', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); glow.scale.set(60, 60, 1); glow.position.y = 10; g.add(glow);
    const l = new THREE.PointLight('#7dff6a', 30, 120, 1.5); l.position.y = 12; g.add(l);
    this.scene.add(g); return g;
  }
  private buildHorde() {
    const n = 220, mk = (geo: Part, color: string) => { const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 }); const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = this.q === 'high'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m); return m; };
    const torso = mk(merge([paint(cyl(0.26, 0.3, 0.7, 8), '#ffffff', M(0, 0.8, 0)), paint(cyl(0.1, 0.09, 0.45, 6), '#ffffff', M(-0.13, 0.22, 0)), paint(cyl(0.1, 0.09, 0.45, 6), '#ffffff', M(0.13, 0.22, 0))]), '#55604f');
    const head = mk(merge([paint(sph(0.27, 10, 8), '#ffffff', M(0, 1.38, 0.04)), paint(sph(0.05, 6, 4), '#ffffff', M(-0.1, 1.42, 0.26)), paint(sph(0.05, 6, 4), '#ffffff', M(0.1, 1.42, 0.26))]), '#8fae7a');
    const limbs = mk(merge([paint(cyl(0.07, 0.06, 0.6, 6), '#ffffff', M(-0.32, 1.05, 0.28, Math.PI / 2.3)), paint(cyl(0.07, 0.06, 0.6, 6), '#ffffff', M(0.32, 1.05, 0.28, Math.PI / 2.3))]), '#7f9a6c');
    torso.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    return { torso, head, limbs };
  }

  // ── people ──
  setRoster(r: readonly (readonly [string, string, Avatar, number])[]) { for (const [id, nick, avatar, bot] of r) this.roster.set(id, { nick, avatar, bot: !!bot }); }
  setPlayers(list: ZPlayerPub[]) {
    const seen = new Set<string>();
    for (const p of list) {
      seen.add(p.id);
      const dest = p.to ?? p.at, sp = spot(dest, p.slot), key = `${dest}:${p.slot}:${p.shown}`;
      let b = this.bodies.get(p.id);
      if (!b) {
        const fig = makeFigure(p.avatar); this.scene.add(fig.root);
        const start = spot(p.at, p.slot).p;
        b = { arrived: !p.to, fig, pos: start.clone(), path: [start.clone()], seg: 0, segT: 0, segLen: 0, look: sp.look.clone(), shown: 'human', walk: 0, id: p.id, bot: p.bot, key: '', target: start.clone(), under: start.y < -1 };
        fig.root.position.copy(start); this.bodies.set(p.id, b);
        if (!p.bot && this.labels) { const el = document.createElement('div'); el.className = 'z-label'; el.textContent = p.nick; this.labels.appendChild(el); b.label = el; }
      }
      b.arrived = !p.to;
      if (b.key !== key) {
        b.key = key;
        if (!b.target.equals(sp.p)) { b.path = route(b.pos.clone(), sp.p); b.seg = 0; b.segT = 0; b.target = sp.p.clone(); }
        b.look = sp.look.clone();
      }
      if (b.shown !== p.shown) {
        b.shown = p.shown;
        b.fig.mat.color.set(p.shown === 'zombie' ? '#8fe07a' : p.shown === 'dead' ? '#5a5f66' : '#ffffff');
        b.fig.mat.emissive.set(p.shown === 'zombie' ? '#1f6a12' : '#000000');
        if (p.shown !== 'human') this.puff(b.pos.clone().setY(b.pos.y + 1.2), p.shown === 'zombie' ? this.greenTex : this.smokeTex);
      }
      if (b.label) b.label.classList.toggle('z', p.shown === 'zombie');
    }
    for (const [id, b] of this.bodies) if (!seen.has(id)) { this.scene.remove(b.fig.root); b.label?.remove(); this.bodies.delete(id); }
  }
  private moveBodies(dt: number) {
    for (const b of this.bodies.values()) {
      const r = b.fig.root;
      if (b.seg < b.path.length - 1) {
        // walk the distance of this frame, over as many legs of the way as it takes
        const left = b.path.slice(b.seg).reduce((s, v, i, a) => s + (i ? v.distanceTo(a[i - 1]) : 0), 0) - b.segT * b.path[b.seg].distanceTo(b.path[b.seg + 1]);
        const legV = Math.abs(b.path[b.seg].y - b.path[b.seg + 1].y) > 0.5;
        let d = dt * (b.arrived ? Math.max(6, left / 0.8) : legV ? 3 : 4.2);
        while (d > 0 && b.seg < b.path.length - 1) {
          const len = Math.max(0.01, b.path[b.seg].distanceTo(b.path[b.seg + 1])), rest = (1 - b.segT) * len;
          if (d >= rest) { d -= rest; b.seg++; b.segT = 0; } else { b.segT += d / len; d = 0; }
        }
        const from = b.path[b.seg], to = b.path[Math.min(b.seg + 1, b.path.length - 1)];
        const vertical = Math.abs(from.y - to.y) > 0.5 && Math.hypot(from.x - to.x, from.z - to.z) < 0.5;
        b.pos.lerpVectors(from, to, b.seg >= b.path.length - 1 ? 1 : b.segT);
        if (!vertical) { const dx = to.x - from.x, dz = to.z - from.z; if (Math.hypot(dx, dz) > 0.01) r.rotation.y = Math.atan2(dx, dz); }
        b.walk += dt * (vertical ? 0 : 9);
      } else {
        b.walk = 0; const dx = b.look.x - b.pos.x, dz = b.look.z - b.pos.z;
        const want = Math.atan2(dx, dz); let d = want - r.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); r.rotation.y += d * Math.min(1, dt * 4);
      }
      r.position.copy(b.pos);
      const dead = b.shown === 'dead', zed = b.shown === 'zombie', sw = Math.sin(b.walk);
      b.fig.legL.rotation.x = sw * 0.6; b.fig.legR.rotation.x = -sw * 0.6;
      b.fig.arms.rotation.x = zed ? -1.3 : sw * 0.3;
      b.fig.body.position.y = Math.abs(Math.cos(b.walk)) * 0.05 + (b.walk ? 0 : Math.sin(this.t * 1.6 + b.pos.x) * 0.012);
      r.rotation.z = dead ? Math.PI / 2 : zed ? Math.sin(this.t * 2 + b.pos.x) * 0.08 : 0;
      if (dead) r.position.y = b.pos.y + 0.35;
      // on a phone, somebody standing right in your eyes would fill the screen: they step out of the picture
      const cam = this.camera.position, near = this.hideMe && b.id !== this.me && Math.abs(b.pos.y - (cam.y - 1.5)) < 1 && Math.hypot(b.pos.x - cam.x, b.pos.z - cam.z) < 1.1;
      r.visible = !(this.hideMe && b.id === this.me) && !near && !this.alone;
    }
  }
  /** names above the real players, drawn as HTML on top of the picture */
  private placeLabels() {
    if (!this.labels) return;
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight, v = new THREE.Vector3();
    for (const b of this.bodies.values()) {
      if (!b.label) continue;
      v.copy(b.fig.root.position); v.y += 1.85; v.project(this.camera);
      const hidden = !this.hideMe && b.pos.y < -1 && b.pos.x < 8.5; // under the ground and behind the earth
      const on = !hidden && !this.alone && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && b.shown !== 'dead' && !(this.hideMe && b.id === this.me);
      b.label.style.display = on ? '' : 'none';
      if (on) b.label.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  // ── the horde ──
  setHorde(list: ZHorde[]) {
    const seen = new Set<number>();
    for (const h of list) {
      seen.add(h.id); const s = this.hordeState.get(h.id);
      if (s) { s.d = h.d; s.hp = h.hp; } else this.hordeState.set(h.id, { x: (((h.id * 7919) % 1000) / 1000 - 0.5) * 40, d: h.d, hp: h.hp, kind: h.kind, ph: h.id * 1.7, dying: 0 });
    }
    for (const [id, s] of this.hordeState) if (!seen.has(id) && !s.dying) s.dying = 0.001;
  }
  private drawHorde(dt: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    let i = 0;
    for (const [id, s] of this.hordeState) {
      if (s.dying) { s.dying += dt; if (s.dying > 1.2) { this.hordeState.delete(id); continue; } }
      if (i >= 220) break;
      const z = BARRIER_Z - 1.2 - s.d, x = s.x + Math.sin(this.t * 0.7 + s.ph) * 0.6;
      const k = s.kind === 1 ? 1.45 : s.kind === 2 ? 0.95 : 1, fall = s.dying ? Math.min(1, s.dying * 2) : 0;
      p.set(x, Math.abs(Math.sin(this.t * (s.kind === 2 ? 9 : 5) + s.ph)) * 0.06 - fall * 0.2, z);
      e.set(-0.25 - (s.kind === 2 ? 0.35 : 0) - fall * 1.3, Math.sin(this.t + s.ph) * 0.3, Math.sin(this.t * 2.5 + s.ph) * 0.12); q.setFromEuler(e); sc.set(k, k, k);
      m.compose(p, q, sc);
      this.horde.torso.setMatrixAt(i, m); this.horde.head.setMatrixAt(i, m); this.horde.limbs.setMatrixAt(i, m);
      col.set(['#55604f', '#4a3b33', '#3e4a5a', '#5a4f3e', '#3f5242'][Math.floor(s.ph) % 5]); this.horde.torso.setColorAt(i, col);
      i++;
    }
    for (const h of [this.horde.torso, this.horde.head, this.horde.limbs]) { h.count = i; h.instanceMatrix.needsUpdate = true; }
    if (this.horde.torso.instanceColor) this.horde.torso.instanceColor.needsUpdate = true;
  }

  // ── the base's state ──
  setBase(o: { tanks: number; cannons: number; barrier: number; barrierMax: number; crates: number; power: boolean; wave: number; core: number; coreMax: number; stage: string }) {
    this.tanks.forEach((t, i) => (t.visible = i < o.tanks)); this.cannons.forEach((c, i) => (c.visible = i < o.cannons));
    this.crates.forEach((c, i) => (c.visible = i < o.crates));
    this.barrierHp = o.barrier / o.barrierMax;
    // the barrier loses blocks as it is hit: tilted, then knocked over
    this.barrierParts.forEach((b, i) => { const k = ((i * 37) % 21) / 21; b.rotation.x = this.barrierHp < k ? -0.9 : this.barrierHp < k + 0.25 ? -0.25 : 0; b.position.y = this.barrierHp < k ? 0.4 : 0.65; });
    for (const l of this.underLights) l.intensity = o.power ? (this.q === 'high' ? 6 : 4) : 0.4;
    const dmg = Math.min(3, o.wave - (o.stage === 'work' ? 1 : 0) + (this.barrierHp < 0.4 ? 1 : 0));
    if (dmg > this.damage) { for (let k = this.damage; k < dmg; k++) this.addFire(k); this.damage = dmg; }
    const ball = this.core.getObjectByName('ball') as THREE.Mesh | undefined;
    if (ball && o.coreMax) { const s = 0.4 + 0.6 * (o.core / o.coreMax); ball.scale.setScalar(s); }
  }
  private addFire(k: number) {
    const places = [[-6, 7.4, -1], [7, 3, 4.2], [-15, 1.6, BARRIER_Z + 0.5], [12, 1.6, BARRIER_Z + 0.5], [3, 7.4, -9], [-9, 2.5, -9.6]];
    for (const [x, y, z] of places.slice(k * 2, k * 2 + 2)) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.boomTex, color: '#ff8a2a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.position.set(x, y, z); s.scale.set(2.2, 3, 1); this.scene.add(s);
      const l = this.q === 'high' ? new THREE.PointLight('#ff7a2a', 8, 14, 1.8) : null; if (l) { l.position.set(x, y + 1, z); this.scene.add(l); }
      this.fires.push({ s, l, base: new THREE.Vector3(x, y, z) });
    }
  }
  /** rain, wind, fog, night, lightning: every game draws its own weather, every twist adds its own */
  setWeather(twist: Twist | null, seed: number) {
    this.twist = twist;
    const day = seed % 3; // 0 overcast afternoon, 1 dusk, 2 grey morning
    this.night = twist === 'night'; this.storm = twist === 'storm';
    const fog = twist === 'fog' ? 0.016 : this.storm ? 0.012 : this.night ? 0.01 : [0.0045, 0.006, 0.008][day];
    this.fogDensity = fog;
    const top = this.night ? '#05070d' : this.storm ? '#2b3138' : ['#7f93a8', '#5d4a6b', '#9aa4ad'][day], bottom = this.night ? '#141a24' : this.storm ? '#59626b' : ['#c9cfd2', '#e39a6a', '#c3c7c8'][day];
    this.skyTop.set(top); this.skyBottom.set(bottom);
    (this.scene.fog as THREE.FogExp2).color.set(this.night ? '#0e131b' : twist === 'fog' ? '#b9c0c4' : bottom); (this.scene.fog as THREE.FogExp2).density = fog;
    this.sun.intensity = this.night ? 0.15 : this.storm ? 0.8 : [1.7, 1.4, 1.2][day]; this.sun.color.set(day === 1 && !this.night ? '#ffb27a' : '#fff1dc');
    this.hemi.intensity = this.night ? 0.25 : this.storm ? 0.6 : 0.85;
    for (const f of this.floods) f.intensity = this.night || twist === 'fog' ? 900 : 0;
    this.windows.emissiveIntensity = this.night ? 1.6 : 0.2;
    this.wind = this.storm ? 1 : twist === 'rush' ? 0.5 : 0.25;
    const wantRain = this.storm || (day === 2 && twist !== 'fog');
    if (wantRain && !this.rain) this.makeRain(); if (this.rain) this.rain.visible = wantRain;
  }
  private makeRain() {
    const n = this.q === 'high' ? 7000 : 1800; this.rainN = n; this.rainPos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (this.rand() - 0.5) * 120, y = this.rand() * 40, z = (this.rand() - 0.5) * 120 - 10; this.rainPos.set([x, y, z, x, y - 0.7, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#c8d4e0', transparent: true, opacity: 0.45 })); this.rain.frustumCulled = false; this.scene.add(this.rain);
  }

  // ── effects ──
  private sprite(tex: THREE.Texture, at: THREE.Vector3, size: number, color = '#ffffff', add = true) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); s.position.copy(at); s.scale.set(size, size, 1); this.scene.add(s);
    if (this.hideMe && at.distanceTo(this.camera.position) < 3.5) s.visible = false; // on a phone, a flash or puff in your own face would cover the screen
    return s;
  }
  private puff(at: THREE.Vector3, tex: THREE.Texture, size = 2.5, color?: string) { const s = color ? this.sprite(tex, at, size, color, false) : this.sprite(tex, at, size); (s.material as THREE.SpriteMaterial).opacity = color ? 0.5 : 0.7; this.fx.push({ obj: s, life: 0, max: 1.1, kind: 'puff' }); }
  private nearestZombie(from: THREE.Vector3) {
    let best: THREE.Vector3 | null = null, bd = 1e9;
    for (const s of this.hordeState.values()) { if (s.dying) continue; const v = new THREE.Vector3(s.x, 1.1, BARRIER_Z - 1.2 - s.d), d = v.distanceToSquared(from); if (d < bd) { bd = d; best = v; } }
    return best ?? new THREE.Vector3(from.x, 1, BARRIER_Z - 30);
  }
  private tracer(a: THREE.Vector3, b: THREE.Vector3, color: string) {
    const g = new THREE.BufferGeometry().setFromPoints([a, b]);
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }));
    this.scene.add(l); this.fx.push({ obj: l, life: 0, max: 0.14, kind: 'tracer' });
  }
  private booms = 0; // explosions started in this batch of events: a flood of them would turn the sky white
  private boom(at: THREE.Vector3, size: number) {
    if (++this.booms > 6) return;
    const hot = this.sprite(this.boomTex, at, size * 0.5, '#ff9a4a'); (hot.material as THREE.SpriteMaterial).opacity = 0.8;
    this.fx.push({ obj: hot, life: 0, max: 0.35, kind: 'boom' });
    const smoke = this.sprite(this.smokeTex, at.clone().setY(at.y + size * 0.15), size * 0.7, '#6b635b', false); (smoke.material as THREE.SpriteMaterial).opacity = 0.45;
    this.fx.push({ obj: smoke, life: 0, max: 1.6, kind: 'puff' });
    this.shake = Math.min(1, this.shake + size / 20);
  }
  /** what happened since the last moment, drawn as shots, explosions and puffs */
  events(list: ZEvent[]) {
    this.booms = 0;
    for (const e of list) {
      const who = e.a ? this.bodies.get(e.a) : undefined;
      if (e.k === 'shot' && who) {
        const from = who.pos.clone().setY(who.pos.y + 1.25), to = who.pos.y < -1 ? this.nearestZombie(new THREE.Vector3(who.pos.x, 0, BARRIER_Z)) : this.nearestZombie(from);
        if (who.pos.y < -1) from.set(who.pos.x * 0.5, 7.6, -9.5); // the camera room fires the roof turret
        this.tracer(from, to, '#ffe08a'); this.fx.push({ obj: this.sprite(this.flashTex, from, 0.5, '#ffb347'), life: 0, max: 0.07, kind: 'flash' });
        if (e.n) this.puff(to, this.greenTex, 1.2);
      }
      if (e.k === 'heavy') {
        const tank = e.b === 'tank' || e.b === 'core' && this.rand() < 0.5, list2 = (tank ? this.tanks : this.cannons).filter((x) => x.visible), gun = list2[Math.floor(this.rand() * list2.length)];
        if (gun) {
          const muzzle = gun.position.clone().add(new THREE.Vector3(0, tank ? 2.3 : 1.6, tank ? -4.8 : -2.6));
          const to = e.b === 'core' ? CORE_POS.clone().setY(10) : this.nearestZombie(muzzle);
          this.fx.push({ obj: this.sprite(this.flashTex, muzzle, tank ? 1.6 : 1.2, '#ffb347'), life: 0, max: 0.1, kind: 'flash' });
          this.tracer(muzzle, to, '#ffb347'); this.boom(to, tank ? 6 : 4.5);
          const tur = gun.getObjectByName(tank ? 'turret' : 'barrel'); if (tur) tur.position.z = 0.4;
        }
      }
      if (e.k === 'breach') this.boom(new THREE.Vector3(0, 1, BARRIER_Z), 8);
      if (e.k === 'crate' && !e.a && e.n) for (let i = 0; i < Math.min(4, e.n); i++) { const c = this.crates[i]; if (!c) continue; const drop = c.clone(); drop.position.y += 25 + i * 3; drop.visible = true; this.scene.add(drop); this.fx.push({ obj: drop, life: 0, max: 2.2, kind: 'crate', v: c.position.clone() }); }
      if (e.k === 'crate' && who) this.puff(who.pos.clone().setY(1), this.smokeTex, 1.2, '#cfc6b8');
      if (e.k === 'repair' && who) this.puff(who.pos.clone().setY(1.2), this.smokeTex, 0.8, '#cfc6b8');
      if (e.k === 'hitz' || e.k === 'ff') { const t = e.b ? this.bodies.get(String(e.b)) : undefined; if (who && t) { this.tracer(who.pos.clone().setY(who.pos.y + 1.25), t.pos.clone().setY(t.pos.y + 1.1), e.k === 'ff' ? '#ff6b6b' : '#a6ff8a'); this.puff(t.pos.clone().setY(t.pos.y + 1.2), e.k === 'ff' ? this.boomTex : this.greenTex); } }
      if (e.k === 'core') { const p = CORE_POS.clone().add(new THREE.Vector3((this.rand() - 0.5) * 14, 6 + this.rand() * 8, 8)); this.boom(p, 5); }
    }
  }

  // ── every frame ──
  frame(raw: number) {
    // walking follows real time even when frames are slow; the effects step in small pieces
    const walk = Math.min(1, raw), dt = Math.min(0.12, raw);
    this.t += dt;
    this.radar.rotation.y += dt * 0.8;
    // the flag in the wind
    const fp = this.flag.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); fp.setZ(i, Math.sin(x * 2.2 - this.t * (3 + this.wind * 5)) * 0.15 * x * (0.4 + this.wind)); } fp.needsUpdate = true;
    // the door opens when somebody passes
    const near = [...this.bodies.values()].some((b) => b.pos.distanceTo(DOOR) < 3.2 && b.seg < b.path.length - 1);
    const open = this.doorL.position.x > -1.9 ? (near ? -0.05 : 0.04) : near ? 0 : 0.04; this.doorL.position.x = Math.min(-1, Math.max(-2.9, this.doorL.position.x + open * dt * 30 * (near ? 1 : 1))); this.doorR.position.x = -this.doorL.position.x;
    this.moveBodies(walk); this.drawHorde(dt);
    const bt = this.bossTalking ? this.t : 0; this.boss.arms.rotation.x = this.bossTalking ? -0.35 + Math.sin(bt * 3.1) * 0.25 : 0; this.boss.body.rotation.y = this.bossTalking ? Math.sin(bt * 1.3) * 0.08 : 0; this.boss.body.position.y = Math.sin(this.t * 1.5) * 0.01;
    for (const t of this.tanks) { const tu = t.getObjectByName('turret'); if (tu) { tu.position.z *= 0.85; tu.rotation.y = Math.sin(this.t * 0.3 + t.position.x) * 0.2; } }
    for (const c of this.cannons) { const b = c.getObjectByName('barrel'); if (b) b.position.z *= 0.85; }
    for (const f of this.fires) { const k = 0.85 + Math.sin(this.t * 13 + f.base.x) * 0.1 + Math.sin(this.t * 7.3) * 0.08; f.s.scale.set(1.6 * k, 2.3 * k, 1); f.s.position.y = f.base.y + 0.9 + Math.sin(this.t * 5) * 0.05; if (f.l) f.l.intensity = 3 + k * 2; }
    const ball = this.core.getObjectByName('ball') as THREE.Mesh | undefined; if (ball) { ball.rotation.y += dt * 0.2; (ball.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.7 + Math.sin(this.t * 2.2) * 0.3; }
    if (this.rain && this.rain.visible) {
      const fall = dt * 26, side = dt * this.wind * 9;
      for (let i = 0; i < this.rainN; i++) { const o = i * 6; let y = this.rainPos[o + 1] - fall, x = this.rainPos[o] + side; if (y < 0) { y += 40; x = this.camera.position.x + (Math.random() - 0.5) * 120; } this.rainPos[o] = x; this.rainPos[o + 1] = y; this.rainPos[o + 3] = x - this.wind * 0.3; this.rainPos[o + 4] = y - 0.7; }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.storm) { this.lightning = Math.max(0, this.lightning - dt * 3); if (Math.random() < dt * 0.12) this.lightning = 1; (this.sky.material as THREE.ShaderMaterial).uniforms.flash.value = this.lightning * 0.6; this.hemi.intensity = 0.6 + this.lightning * 2.5; }
    for (const f of this.fx) {
      f.life += dt; const k = f.life / f.max;
      if (f.kind === 'puff') { f.obj.position.y += dt * 1.2; f.obj.scale.multiplyScalar(1 + dt * 0.8); const m = (f.obj as THREE.Sprite).material as THREE.SpriteMaterial; m.userData.o ??= m.opacity; m.opacity = Math.max(0, m.userData.o * (1 - k)); }
      if (f.kind === 'boom') { f.obj.scale.multiplyScalar(1 + dt * 2.4); ((f.obj as THREE.Sprite).material as THREE.SpriteMaterial).opacity = Math.max(0, 0.8 * (1 - k)); }
      if (f.kind === 'tracer') ((f.obj as THREE.Line).material as THREE.LineBasicMaterial).opacity = Math.max(0, 1 - k);
      if (f.kind === 'crate' && f.v) { f.obj.position.y = Math.max(f.v.y, f.obj.position.y - dt * 16); }
    }
    for (const f of this.fx.filter((x) => x.life >= x.max)) { this.scene.remove(f.obj); if ((f.obj as THREE.Mesh).geometry && f.kind === 'tracer') (f.obj as THREE.Line).geometry.dispose(); }
    this.fx = this.fx.filter((x) => x.life < x.max);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }
  render() { this.renderer.render(this.scene, this.camera); this.placeLabels(); }
  resize(w: number, h: number) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  dispose() { this.renderer.dispose(); for (const b of this.bodies.values()) b.label?.remove(); }
}
