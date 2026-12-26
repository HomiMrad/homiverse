import { useId } from 'react';
import type { CityD, RobotD } from '../../../shared/crew.ts';
import { MAX_LIGHTS, PLACES, type Part, type Place } from '../../../shared/crew.ts';

const stars = (n: number, h: number) => Array.from({ length: n }, (_, i) => <circle key={i} cx={(i * 397) % 1600} cy={(i * 211) % h} r={1 + (i % 3) * 0.8} fill="#fff" opacity={0.35 + (i % 4) * 0.15} />);

// ───────────── Homi Robot ─────────────
export const PART_COLOR: Record<Part, string> = { left: '#FF8A3C', right: '#FFD23F', shield: '#5CE1FF', legs: '#7BE495' };
/** small pictures of the four parts */
export function PartIcon({ part, size = 40 }: { part: Part; size?: number }) {
  const c = PART_COLOR[part];
  return <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden>{part === 'left' || part === 'right'
    ? <g transform={part === 'right' ? 'translate(48 0) scale(-1 1)' : undefined}><rect x="3" y="18" width="16" height="14" rx="4" fill="#5B6B8C" /><rect x="16" y="9" width="28" height="30" rx="9" fill={c} stroke="#1B2440" strokeWidth="2.5" /><path d="M35 11v26M27 21h16M27 29h16" stroke="#1B2440" strokeWidth="2.5" /></g>
    : part === 'shield' ? <><path d="M24 3l18 7v13q0 15-18 22Q6 38 6 23V10z" fill={c} stroke="#1B2440" strokeWidth="2.5" /><path d="M24 11v26M13 21h22" stroke="#1B2440" strokeWidth="3" strokeLinecap="round" /></>
      : <><path d="M12 4h9v26h8q5 0 5 6v7H12z" fill={c} stroke="#1B2440" strokeWidth="2.5" strokeLinejoin="round" /><path d="M39 28V8M33 14l6-7 6 7" stroke={c} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>}</svg>;
}
/** Homi Robot, seen from the side a little: 420 wide, 560 high, feet at y = 0 */
export function Homi({ d, fx, n }: { d?: RobotD; fx?: string; n?: number }) {
  const lit = (p: Part) => (!d || d.charge[p] >= 100 ? PART_COLOR[p] : '#8A97B5'), hurt = d && d.robot <= 34, swing = d?.punch?.arm, both = fx === 'punch' || fx === 'perfect', guard = d?.attack?.guarded;
  return <g className={`homi ${fx === 'hit' ? 'shake' : ''} ${fx === 'dodge' ? 'leap' : ''}`} key={fx === 'hit' || fx === 'dodge' ? n : 'homi'}>
    <g className={`arm ${swing === 'right' ? 'up' : ''} ${both ? 'hit' : ''}`} key={both ? `r${n}` : 'r'}><rect x="60" y="-400" width="130" height="46" rx="20" fill="#5B6B8C" /><rect x="160" y="-424" width="104" height="96" rx="28" fill={lit('right')} stroke="#1B2440" strokeWidth="7" /><path d="M232-420v88M196-392h64M196-362h64" stroke="#1B2440" strokeWidth="6" /></g>
    <g fill="#5B6B8C" stroke="#1B2440" strokeWidth="7"><rect x="-92" y="-190" width="62" height="130" rx="14" /><rect x="22" y="-190" width="62" height="130" rx="14" /></g>
    <g fill={lit('legs')} stroke="#1B2440" strokeWidth="7" strokeLinejoin="round"><path d="M-104-70h84q34 6 34 40v30h-118z" /><path d="M10-70h84q34 6 34 40v30H10z" /></g>
    <rect x="-132" y="-440" width="250" height="262" rx="46" fill="#F2F5FC" stroke="#1B2440" strokeWidth="8" /><path d="M-132-270h250v46q0 46-46 46H-86q-46 0-46-46z" fill="#C9D3EA" />
    <rect x="-92" y="-404" width="170" height="104" rx="22" fill="#3346E8" stroke="#1B2440" strokeWidth="6" /><text x="-7" y="-330" textAnchor="middle" fontSize="66" fontWeight="900" fill="#FFCB2E" fontFamily="var(--display)">H</text>
    {[-60, -20, 20].map((x, i) => <circle key={x} cx={x + 12} cy="-246" r="12" fill={['#FF6B5B', '#FFCB2E', '#7BE495'][i]} stroke="#1B2440" strokeWidth="4" />)}
    <path d="M-10-560v-40" stroke="#1B2440" strokeWidth="8" /><circle cx="-10" cy="-608" r="15" fill="#FF6B5B" stroke="#1B2440" strokeWidth="6" className="twinkle" />
    <rect x="-92" y="-566" width="176" height="122" rx="40" fill="#F2F5FC" stroke="#1B2440" strokeWidth="8" /><rect x="-60" y="-540" width="136" height="70" rx="26" fill="#1B2440" />
    {hurt ? <path d="M-34-518l22 22m0-22l-22 22M24-518l22 22m0-22l-22 22" stroke="#FF8A7A" strokeWidth="8" strokeLinecap="round" /> : <g fill="#7CF5E0"><rect x="-34" y="-522" width="20" height="32" rx="9" /><rect x="28" y="-522" width="20" height="32" rx="9" /></g>}
    {hurt && <g stroke="#1B2440" strokeWidth="5" fill="none"><path d="M-120-360l34 26-20 24 30 22M100-240l-26 16 14 22" /></g>}
    <g className={`arm ${swing === 'left' ? 'up' : ''} ${both ? 'hit' : ''}`} key={both ? `l${n}` : 'l'}><rect x="-40" y="-338" width="180" height="50" rx="22" fill="#6D7EA3" stroke="#1B2440" strokeWidth="6" /><rect x="116" y="-366" width="112" height="104" rx="30" fill={lit('left')} stroke="#1B2440" strokeWidth="7" /><path d="M194-362v96M156-332h68M156-298h68" stroke="#1B2440" strokeWidth="6" /></g>
    {(guard && d?.attack?.kind === 'fire') || fx === 'block' ? <g className="pop"><path d="M250-640Q420-330 250 0" fill="none" stroke="#5CE1FF" strokeWidth="26" opacity=".9" /><path d="M262-640Q470-330 262 0Q360-330 262-640z" fill="#5CE1FF" opacity=".35" /></g> : null}
    {guard && d?.attack?.kind === 'stomp' && <g className="twinkle" fill="#7BE495"><path d="M-80 26l24 34h-48zM60 26l24 34H36z" /></g>}
  </g>;
}
/** the Mistakesaur, made of wrong answers: looks left, feet at y = 0 */
export function Monster({ d, fx, n }: { d?: RobotD; fx?: string; n?: number }) {
  const k = d?.attack?.kind, stun = !!d && d.stun > 0, hit = fx === 'punch' || fx === 'perfect', dead = fx === 'won', mad = !!d && d.monster <= 40;
  return <g className={`monster ${hit ? 'shake' : ''} ${dead ? 'fall' : ''} ${stun ? 'dizzy' : ''}`} key={hit || dead ? n : 'm'}>
    <path d="M120-120Q300-150 380-20Q400 20 330 0Q240-60 120-40z" fill="#7A3FC4" stroke="#24103F" strokeWidth="8" strokeLinejoin="round" />
    <path d="M60 0v-110h100V0z" fill="#6A33B0" stroke="#24103F" strokeWidth="8" /><path d="M48 0q0-26 30-26h74q18 0 18 26z" fill="#F5B8FF" stroke="#24103F" strokeWidth="7" />
    <path d="M-40-430Q150-470 190-280Q220-60 60-60Q-130-60-120-230Q-110-400-40-430z" fill="#9B5BEA" stroke="#24103F" strokeWidth="9" />
    <path d="M-92-250Q-90-90 40-86Q90-90 80-180Q40-300-60-300z" fill="#E9D2FF" />
    {[[20, -424], [92, -400], [148, -346], [182, -270], [190, -190]].map(([x, y], i) => <path key={i} d="M-26 12L6-46 34 16z" transform={`translate(${x} ${y}) rotate(${i * 24})`} fill="#FF5C8A" stroke="#24103F" strokeWidth="7" strokeLinejoin="round" />)}
    <g transform={k === 'stomp' && !dead ? 'translate(-20 -86) rotate(-14)' : undefined} style={{ transition: 'transform .5s' }}><path d="M-90 0v-120h100V0z" fill="#7A3FC4" stroke="#24103F" strokeWidth="8" /><path d="M-116 0q0-30 34-30h82q20 0 20 30z" fill="#F5B8FF" stroke="#24103F" strokeWidth="7" /></g>
    <path d="M-104-260q-60 10-70 62" stroke="#24103F" strokeWidth="44" fill="none" strokeLinecap="round" /><path d="M-104-260q-60 10-70 62" stroke="#9B5BEA" strokeWidth="28" fill="none" strokeLinecap="round" />
    <g><path d="M-250-520Q-250-610-140-620Q20-630 40-520Q50-400-70-396L-190-400Q-262-410-262-450z" fill="#9B5BEA" stroke="#24103F" strokeWidth="9" />
      <path d={k === 'fire' ? 'M-258-456L-70-470-90-380-200-384z' : 'M-256-448Q-160-420-80-456'} fill={k === 'fire' ? '#FF7A2E' : 'none'} stroke="#24103F" strokeWidth="8" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M-230-450l12 24 14-22M-190-442l12 24 14-24M-148-440l12 24 14-28" fill="#fff" stroke="#24103F" strokeWidth="5" strokeLinejoin="round" />
      {stun || dead ? <path d="M-172-556l44 40m0-40l-44 40" stroke="#24103F" strokeWidth="13" strokeLinecap="round" /> : <><circle cx="-150" cy="-536" r="32" fill="#fff" stroke="#24103F" strokeWidth="7" /><circle cx="-160" cy="-532" r="13" fill={mad ? '#E5202F' : '#24103F'} /><path d="M-196-590l74 22" stroke="#24103F" strokeWidth="13" strokeLinecap="round" /></>}
      <path d="M-40-616l16-60 30 54M20-590l44-44-4 66" fill="#FFCB2E" stroke="#24103F" strokeWidth="7" strokeLinejoin="round" /></g>
    <g fill="#24103F" fontFamily="var(--display)" fontWeight="900" opacity=".5"><text x="-20" y="-330" fontSize="40" transform="rotate(-12 -20 -330)">2+2=5</text><text x="70" y="-230" fontSize="50" transform="rotate(16 70 -230)">✗</text><text x="-66" y="-160" fontSize="34" transform="rotate(8 -66 -160)">7×8=54</text></g>
    {stun && <g className="spin-stars" fill="#FFE36B">{[0, 1, 2].map((i) => <text key={i} x={-190 + i * 80} y={-650 - (i % 2) * 20} fontSize="54">★</text>)}</g>}
  </g>;
}
export function RobotScene({ d, fx, n }: { d?: RobotD; fx?: string; n?: number }) {
  const id = useId(); // the same scene can be on the page twice
  const hot = d?.attack?.kind === 'fire' && d.attack.left < 1200;
  return <><svg viewBox="0 0 1600 760" preserveAspectRatio="xMidYMax slice" className="robot-scene" aria-hidden>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1C3F95" /><stop offset=".6" stopColor="#F08A6B" /><stop offset="1" stopColor="#FFD28A" /></linearGradient></defs>
    <rect width="1600" height="760" fill={`url(#${id})`} /><circle cx="800" cy="520" r="150" fill="#FFE9A8" opacity=".85" />
    <g fill="#46307A" opacity=".55">{Array.from({ length: 22 }, (_, i) => <rect key={i} x={i * 76} y={470 - ((i * 83) % 170)} width="64" height="400" />)}</g>
    <g fill="#2B1F57">{Array.from({ length: 15 }, (_, i) => <rect key={i} x={i * 116 - 20} y={560 - ((i * 61) % 150)} width="92" height="300" />)}</g>
    <g fill="#FFD98A" opacity=".8">{Array.from({ length: 46 }, (_, i) => <rect key={i} x={((i * 157) % 1580) + 6} y={580 + ((i * 47) % 70)} width="11" height="15" />)}</g>
    <path d="M0 668h1600v92H0z" fill="#3A3F63" /><path d="M0 668h1600" stroke="#6C76AD" strokeWidth="8" /><path d="M40 716h120M280 716h120M520 716h120M760 716h120M1000 716h120M1240 716h120M1480 716h120" stroke="#FFE27A" strokeWidth="8" />
  </svg><svg viewBox="0 -170 1600 930" preserveAspectRatio="xMidYMax meet" className="robot-actors" aria-hidden><g transform="translate(0 -70)">
    <g transform="translate(400 700)"><g className="idle"><Homi d={d} fx={fx} n={n} /></g></g>
    <g transform="translate(1230 700)"><g className="idle two"><Monster d={d} fx={fx} n={n} /></g></g>
    {(fx === 'block' || (fx === 'hit' && n)) && <path key={`f${n}`} className="flash-out" d="M960 258Q800 250 700 200V430Q820 370 962 316z" fill="#FF7A2E" stroke="#FFD23F" strokeWidth="14" strokeLinejoin="round" />}
    {hot && <circle cx="960" cy="288" r="46" fill="#FFD23F" className="twinkle" />}
    {(fx === 'punch' || fx === 'perfect') && <g key={`p${n}`} className="flash-out"><path d="M0-130l34 74 82-26-42 74 84 44-90 18 12 88-66-56-66 56 12-88-90-18 84-44-42-74 82 26z" transform={`translate(990 380) scale(${fx === 'perfect' ? 1.7 : 1.1})`} fill="#FFE36B" stroke="#fff" strokeWidth="8" /></g>}
  </g></svg></>;
}

// ───────────── Smyčka ─────────────
const mix = (a: string, b: string, t: number) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t)).join(' ')})`;
const SKY: [number, string, string][] = [[0, '#F7A072', '#FFE0A3'], [0.25, '#6CC4F0', '#D9F3FF'], [0.6, '#5BB3E6', '#CDEBFA'], [0.85, '#E8705A', '#FFC38A'], [1, '#2A1E5C', '#8A4B8F']];
const sky = (p: number, k: 1 | 2) => { const i = Math.max(1, SKY.findIndex((s) => s[0] >= p)), a = SKY[i - 1], b = SKY[i]; return mix(a[k], b[k], (p - a[0]) / (b[0] - a[0])); };
/**
 * The town square as a pure function of the time of day (0 to 1): the same tram, the same cat and the same balloon
 * at the same second of every loop, and all of it backwards when time goes back.
 */
export function LoopScene({ p, back }: { p: number; back?: boolean }) {
  const id = useId(); // the same scene can be on the page twice
  const span = (a: number, b: number) => Math.max(0, Math.min(1, (p - a) / (b - a))), sun = Math.PI * (0.06 + p * 0.94), tram = span(0.08, 0.34), cat = span(0.45, 0.6), ball = span(0.62, 0.98), man = span(0.3, 0.8);
  return <svg viewBox="-250 0 2100 760" preserveAspectRatio="xMidYMax slice" aria-hidden><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={sky(p, 1)} /><stop offset="1" stopColor={sky(p, 2)} /></linearGradient></defs>
    <rect x="-250" width="2100" height="760" fill={`url(#${id})`} />{p > 0.88 && <g opacity={(p - 0.88) * 8}>{stars(50, 330)}</g>}
    <circle cx={800 - Math.cos(sun) * 760} cy={620 - Math.sin(sun) * 540} r="62" fill="#FFE36B" stroke="#FFC629" strokeWidth="10" />
    <path d="M-250 540Q200 400 640 500T1200 470T1850 520V760H-250z" fill="#4E9A6B" />
    {/* houses */}
    {([[-170, 380, 180, '#D6E6A8', '#6E8F3C'], [40, 330, 190, '#F2B8A0', '#B5503C'], [240, 380, 170, '#F7DC9A', '#C97B2E'], [430, 350, 180, '#A9D3E6', '#4B6FA8'], [990, 360, 180, '#F5C2D0', '#A8476B'], [1190, 390, 170, '#D6E6A8', '#6E8F3C'], [1380, 340, 200, '#F7DC9A', '#B5503C'], [1610, 370, 180, '#A9D3E6', '#4B6FA8']] as const).map(([x, y, w, c, r], i) => <g key={i}><path d={`M${x} ${y}h${w}v300h-${w}z`} fill={c} /><path d={`M${x - 14} ${y}L${x + w / 2} ${y - 90}L${x + w + 14} ${y}z`} fill={r} />{[0, 1, 2, 3].map((k) => <rect key={k} x={x + 30 + (k % 2) * (w - 104)} y={y + 40 + Math.floor(k / 2) * 92} width="44" height="58" rx="6" fill={p > 0.82 ? '#FFE27A' : '#5D7FA8'} stroke="#fff" strokeWidth="6" />)}</g>)}
    {/* the clock tower: one turn of the hand is one day */}
    <path d="M690 180h220v480H690z" fill="#E9DDF7" /><path d="M690 180h40v480h-40z" fill="#CFBDE6" /><path d="M668 184L800 40 932 184z" fill="#5A3A9E" /><path d="M800 40V8" stroke="#5A3A9E" strokeWidth="8" /><circle cx="800" cy="300" r="92" fill="#fff" stroke="#5A3A9E" strokeWidth="14" />
    {Array.from({ length: 12 }, (_, i) => <path key={i} d="M800 222v14" stroke="#5A3A9E" strokeWidth={i % 3 ? 5 : 10} transform={`rotate(${i * 30} 800 300)`} />)}
    <path d="M800 306v-46" stroke="#2A1248" strokeWidth="13" strokeLinecap="round" transform={`rotate(${p * 60 - 40} 800 300)`} /><path d="M800 310v-76" stroke="#D13A2C" strokeWidth="8" strokeLinecap="round" transform={`rotate(${p * 360} 800 300)`} /><circle cx="800" cy="300" r="11" fill="#2A1248" />
    <path d="M758 660V560a42 42 0 0184 0v100z" fill="#5A3A9E" />
    <path d="M-250 650h2100v110H-250z" fill="#6B6480" /><path d="M-250 650h2100" stroke="#8D86A5" strokeWidth="10" /><path d="M-250 716h2100" stroke="#4A4460" strokeWidth="6" />
    {/* what happens every single day */}
    {tram > 0 && tram < 1 && <g transform={`translate(${-640 + tram * 2600} 590)`}><rect width="340" height="116" rx="22" fill="#D13A2C" stroke="#7A1C14" strokeWidth="7" /><path d="M0 62h340" stroke="#fff" strokeWidth="12" />{[18, 98, 178, 258].map((x) => <rect key={x} x={x} y="16" width="64" height="36" rx="7" fill="#DDF3FF" />)}<text x="170" y="100" textAnchor="middle" fontSize="28" fontWeight="900" fill="#fff" fontFamily="var(--display)">∞</text><circle cx="70" cy="118" r="17" fill="#2A1248" /><circle cx="270" cy="118" r="17" fill="#2A1248" /></g>}
    <g transform={`translate(${1090 + cat * 90} ${268 + Math.max(0, cat - 0.35) * 580 - Math.sin(Math.min(1, cat * 2.6) * Math.PI) * 60}) rotate(${cat > 0.2 && cat < 0.95 ? cat * 360 : 0})`} fill="#2A1248"><ellipse cx="0" cy="0" rx="28" ry="17" /><circle cx="26" cy="-14" r="13" /><path d="M16-22l3-15 9 9zM28-28l10-11 1 14zM-26-2q-26-6-18-34" stroke="#2A1248" strokeWidth="6" /></g>
    <g transform={`translate(${520 + ball * 160} ${640 - ball * 760})`}><path d="M0 0q-8 30 2 56" stroke="#2A1248" strokeWidth="3" fill="none" /><ellipse cx="0" cy="-34" rx="28" ry="36" fill="#FF5C8A" /><ellipse cx="-9" cy="-46" rx="7" ry="11" fill="#fff" opacity=".6" /></g>
    <g transform={`translate(${1500 - man * 560} 640)`}><circle cy="-64" r="17" fill="#F7C9A0" /><path d="M-22-78h44M-13-80v-20h26v20z" stroke="#2A1248" strokeWidth="7" fill="#2A1248" /><rect x="-17" y="-48" width="34" height="54" rx="12" fill="#3346E8" /><path d={`M-7 4l${Math.sin(p * 260) * 12} 30M7 4l${-Math.sin(p * 260) * 12} 30`} stroke="#2A1248" strokeWidth="9" strokeLinecap="round" /></g>
    {back && <g className="rewind-lines" stroke="#fff" strokeWidth="5" opacity=".5">{Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${(i * 233) % 1500} ${60 + i * 74}h${160 + (i % 3) * 90}`} />)}</g>}
  </svg>;
}

// ───────────── Blackout ─────────────
export const PLACE_COLOR: Record<Place, string> = { hospital: '#FF6B7A', school: '#FFC94D', stadium: '#6EE7A0', water: '#5CC8FF' };
/** a place in the city, 300 wide, on the ground at y = 0; its windows follow the lights (0 to 3) */
export function Building({ place, lights }: { place: Place; lights: number }) {
  const on = lights > 0, w = (i: number) => (i % MAX_LIGHTS < lights ? '#FFE88A' : '#1A2140'), wall = on ? { hospital: '#E9EEF8', school: '#F0C083', stadium: '#8FA6C9', water: '#7FB6D6' }[place] : '#3A4468', edge = '#0A1024', c = on ? PLACE_COLOR[place] : '#59638A';
  return <g stroke={edge} strokeWidth="6" strokeLinejoin="round">{on && <ellipse cx="150" cy="-110" rx="190" ry="160" fill={PLACE_COLOR[place]} opacity={0.07 * lights} stroke="none" />}
    {place === 'hospital' && <><path d="M30 0v-250h240V0z" fill={wall} /><path d="M100-250v-62h100v62z" fill={wall} /><path d="M140-306h20v18h18v20h-18v18h-20v-18h-18v-20h18z" fill={c} strokeWidth="3" />{Array.from({ length: 9 }, (_, i) => <rect key={i} x={54 + (i % 3) * 72} y={-222 + Math.floor(i / 3) * 58} width="48" height="36" rx="4" fill={w(i)} strokeWidth="4" />)}<path d="M122 0v-46h56V0z" fill={c} /></>}
    {place === 'school' && <><path d="M10 0v-160h280V0z" fill={wall} /><path d="M0-160L150-260 300-160z" fill={c} /><circle cx="150" cy="-198" r="24" fill={w(0)} strokeWidth="5" /><path d="M150-212v14h11" fill="none" strokeWidth="5" />{Array.from({ length: 8 }, (_, i) => i % 4 !== 9 && <rect key={i} x={30 + (i % 4) * 63} y={-138 + Math.floor(i / 4) * 66} width="46" height="42" rx="4" fill={w(i)} strokeWidth="4" />)}<path d="M150-260v-56l46 15-46 16" fill={c} strokeWidth="4" /></>}
    {place === 'stadium' && <><path d="M44-120V-300M256-120V-300" stroke={wall} strokeWidth="14" />{[0, 1].map((k) => <g key={k} transform={`translate(${k ? 216 : 4} -330)`}><rect width="80" height="44" rx="6" fill="#26304F" />{[0, 1, 2].map((i) => <circle key={i} cx={16 + i * 24} cy="22" r="9" fill={w(i)} strokeWidth="3" />)}</g>)}<path d="M-6 0q6-150 156-150T306 0z" fill={wall} /><path d="M30-24q20-88 120-88t120 88z" fill={on ? '#3E9E5C' : '#2A3355'} /><path d="M150-110v86M40-24h220" stroke={on ? '#fff' : '#59638A'} strokeWidth="5" /><path d="M-6 0h312v-18H-6z" fill={c} /></>}
    {place === 'water' && <><path d="M78 0l28-150M222 0l-28-150M150 0v-150M92-60h116" stroke={wall} strokeWidth="13" fill="none" /><path d="M46-160h208v-92q0-56-104-56T46-252z" fill={wall} /><path d="M150-280q30 38 30 58a30 30 0 01-60 0q0-20 30-58z" fill={c} strokeWidth="5" />{[0, 1, 2].map((i) => <circle key={i} cx={[72, 228, 150][i]} cy={[-190, -190, -166][i]} r="11" fill={w(i)} strokeWidth="4" />)}</>}</g>;
}
export function CityScene({ d, stage, n = 0 }: { d?: CityD; stage?: string; n?: number }) {
  const id = useId(); // the same scene can be on the page twice
  const L = d?.lights ?? [3, 2, 1, 3], storm = stage === 'storm';
  return <svg viewBox="0 0 1600 560" preserveAspectRatio="xMidYMax slice" className={`city-scene ${storm ? 'stormy' : ''}`} aria-hidden>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060A1C" /><stop offset="1" stopColor="#23305E" /></linearGradient></defs><rect width="1600" height="560" fill={`url(#${id})`} />{stars(60, 300)}<circle cx="1420" cy="90" r="46" fill="#F4F0D8" opacity={storm ? 0.2 : 0.9} />
    <g fill="#141C3D">{Array.from({ length: 20 }, (_, i) => <rect key={i} x={i * 84 - 8} y={330 - ((i * 71) % 130)} width="74" height="260" />)}</g>
    <g className="clouds" fill={storm ? '#39426B' : '#1E2749'}>{[[180, 70, 1], [620, 46, 1.3], [1080, 74, 1.1], [1430, 60, 0.9]].map(([x, y, s], i) => <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><ellipse rx="130" ry="36" /><ellipse cx="-44" cy="-24" rx="56" ry="38" /><ellipse cx="40" cy="-30" rx="66" ry="44" /></g>)}</g>
    <path d="M0 520h1600v40H0z" fill="#0B1024" />
    <path d="M0 470Q200 500 400 470T800 470T1200 470T1600 470" stroke="#4B5A91" strokeWidth="5" fill="none" />
    {PLACES.map((p, i) => <g key={p} transform={`translate(${50 + i * 400} 524)`}><Building place={p} lights={L[i]} /></g>)}
    {storm && <g key={n} className="bolts">{PLACES.map((p, i) => <path key={p} d="M20-20L-50 130h50L-20 270 80 90H26L70-20z" transform={`translate(${190 + i * 400} 10)`} fill="#FFE36B" stroke="#fff" strokeWidth="5" style={{ animationDelay: `${i * 0.35}s` }} />)}<g stroke="#9DB7FF" strokeWidth="3" opacity=".5" className="rain">{Array.from({ length: 70 }, (_, i) => <path key={i} d={`M${(i * 233) % 1650} ${(i * 97) % 560}l-14 44`} />)}</g><rect width="1600" height="560" fill="#fff" className="lightning" /></g>}
  </svg>;
}
export const Bolt = ({ size = 18, on = true }: { size?: number; on?: boolean }) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden><path d="M14 1L3 14h7l-3 9L21 9h-8z" fill={on ? '#FFE36B' : '#ffffff30'} stroke={on ? '#B98500' : 'none'} strokeWidth="1.2" strokeLinejoin="round" /></svg>;
export const Bulb = ({ on, size = 22 }: { on: boolean; size?: number }) => <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden><path d="M12 2a7 7 0 00-4 12.700V18h8v-3.300A7 7 0 0012 2z" fill={on ? '#FFE36B' : '#3B4570'} stroke={on ? '#fff' : '#6673A8'} strokeWidth="1.500" /><path d="M9 20h6M10 22.500h4" stroke={on ? '#fff' : '#6673A8'} strokeWidth="1.800" strokeLinecap="round" /></svg>;
