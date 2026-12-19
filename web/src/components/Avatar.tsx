import { memo, useId, type ReactNode } from 'react';
import type { Avatar as A } from '../../../shared/types.ts';

const INK = '#2A1248';
/** [fur, light part, darker part] */
const FUR: Record<string, [string, string, string][]> = {
  polarbear: [['#F4F7FB', '#FFFFFF', '#C9D6E6']], cat: [['#F2A33A', '#FFE3B8', '#C97716']], dog: [['#B9814F', '#F0D9BE', '#7C4F2A']], fox: [['#F0682C', '#FFF1E4', '#B84413']], hedgehog: [['#E8C39A', '#FFF0DC', '#6B4A35']],
  penguin: [['#35406B', '#FFFFFF', '#232B4D']], rabbit: [['#D9C7E8', '#FFF4FB', '#B197C9']], dinosaur: [['#4DBB6A', '#D8F5C4', '#2A8A49']], owl: [['#9A6B43', '#F4DDBF', '#6C4627']],
  robot: [['#9FB4C9', '#E5EEF6', '#6A8098']], alien: [['#7ED957', '#D6FFC0', '#4DA32B']], astronaut: [['#F3F6FA', '#FFFFFF', '#B9C7D6']], dragon: [['#D83A56', '#FFD9A8', '#9B1F3A']], yeti: [['#A9DDF2', '#F0FBFF', '#6FB5D4']], unicorn: [['#FFFFFF', '#FFE8F4', '#E3CFEA']],
};
const EXTRA: [string, string, string][] = [['#5B8DEF', '#DCE8FF', '#2F5CC0'], ['#F277A8', '#FFE1ED', '#C24679'], ['#3FBF9F', '#D5F7EC', '#1F8A70'], ['#9B6BE8', '#EADDFF', '#6C3FC0'], ['#FFC629', '#FFF3C9', '#CF9300'],
  ['#FF6B4A', '#FFE0D6', '#C9401F'], ['#2BD4E8', '#D7FAFF', '#0F96A8'], ['#8FD14F', '#E8FBD4', '#5A9A22'], ['#3A3F78', '#C9CDF2', '#1E2250']];
const SKIN: [string, string, string][] = [['#FBD9BD', '#FFE9D8', '#E8B48F'], ['#EDB98A', '#F9D5B3', '#CF9560'], ['#D08B5B', '#E5AB80', '#AC6A3D'], ['#AE5D29', '#C97F4C', '#86431A'], ['#7B4424', '#9A6240', '#5A2E15'], ['#4F2D1B', '#71452E', '#361D10'],
  // fantasy skins for the space crew
  ['#7FB2FF', '#CFE2FF', '#4A7FD6'], ['#7EDB8E', '#D2F7D8', '#46A657'], ['#B58CF2', '#E6D6FF', '#8556C9'], ['#F2C14E', '#FFEDBF', '#C2901F']];
const HAIR = ['#3A2418', '#C2571A', '#1D1B2E', '#E6B445', '#7A3FC4', '#22A699'];
const OUTFIT = ['#3B4EFF', '#E5402F', '#0A8F72', '#8A2BB5', '#FF8A1F', '#2A1248'];
export const isHuman = (c: string) => c === 'kid' || c === 'teen';
export const swatches = (char: string) => (isHuman(char) ? SKIN : [...(FUR[char] ?? FUR.fox), ...EXTRA]).slice(0, 10).map((c) => c[0]);
/** the three colours of an avatar's face or fur, also for the 3D figures */
export const palette = (a: A) => (isHuman(a.char) ? SKIN : [...(FUR[a.char] ?? FUR.fox), ...EXTRA])[a.color] ?? EXTRA[0];

const eyes = (y = 54, dx = 10, r = 3.6) => <g fill={INK} className="eyes"><circle cx={60 - dx} cy={y} r={r} /><circle cx={60 + dx} cy={y} r={r} /><g fill="#fff"><circle cx={61.3 - dx} cy={y - 1.3} r={r * 0.35} /><circle cx={61.3 + dx} cy={y - 1.3} r={r * 0.35} /></g></g>;
const smile = (y = 66, w = 6) => <path d={`M${60 - w} ${y}Q60 ${y + w * 0.9} ${60 + w} ${y}`} fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" />;
const nose = (y = 61, c = INK) => <path d={`M56 ${y}h8l-4 4.5z`} fill={c} stroke={c} strokeWidth="1.5" strokeLinejoin="round" />;
const snout = (c: string, y = 65) => <ellipse cx="60" cy={y} rx="13" ry="9.5" fill={c} />;
const round = (c: string, i: string, x: number, y: number, r: number) => <><circle cx={x} cy={y} r={r} fill={c} /><circle cx={120 - x} cy={y} r={r} fill={c} /><circle cx={x} cy={y} r={r * 0.55} fill={i} /><circle cx={120 - x} cy={y} r={r * 0.55} fill={i} /></>;
const pointed = (c: string, i: string, h = 14) => <><path d={`M36 44L34 ${h}L56 30Z`} fill={c} stroke={c} strokeWidth="4" strokeLinejoin="round" /><path d={`M84 44L86 ${h}L64 30Z`} fill={c} stroke={c} strokeWidth="4" strokeLinejoin="round" /><path d={`M40 38L39 ${h + 8}L50 31Z`} fill={i} /><path d={`M80 38L81 ${h + 8}L70 31Z`} fill={i} /></>;
const head = (c: string, rx = 27, ry = 26) => <ellipse cx="60" cy="55" rx={rx} ry={ry} fill={c} />;

/** [behind the head, head and face] */
function face(a: A, [m, l, d]: [string, string, string]): [ReactNode, ReactNode] {
  switch (a.char) {
    case 'polarbear': return [round(m, d, 38, 34, 9), <>{head(m)}{snout(l)}{eyes(53)}{nose(59)}{smile(67, 4)}</>];
    case 'cat': return [pointed(m, l), <>{head(m, 28, 25)}<path d="M54 30l2 9M60 29v10M66 30l-2 9" stroke={d} strokeWidth="3" strokeLinecap="round" />{snout(l, 66)}{eyes(54, 11, 4)}{nose(61, '#E86A7A')}{smile(67, 4)}<path d="M28 60l12 2M28 68l12-1M92 60l-12 2M92 68l-12-1" stroke={INK} strokeWidth="1.4" strokeLinecap="round" /></>];
    case 'dog': return [null, <>{head(m)}<path d="M36 36Q22 42 27 66Q36 70 41 50Z" fill={d} /><path d="M84 36Q98 42 93 66Q84 70 79 50Z" fill={d} /><ellipse cx="70" cy="52" rx="9" ry="10" fill={l} />{snout(l)}{eyes(52)}{nose(59)}{smile(67, 5)}<path d="M57 71q3 8 6 0z" fill="#F0717F" /></>];
    case 'fox': return [pointed(m, d, 10), <><path d="M32 48Q34 29 60 29Q86 29 88 48Q88 66 60 82Q32 66 32 48Z" fill={m} /><path d="M33 56Q46 54 60 72Q74 54 87 56Q82 72 60 82Q38 72 33 56Z" fill={l} />{eyes(52, 12)}<circle cx="60" cy="76" r="4" fill={INK} /></>];
    case 'hedgehog': return [<path d="M60 14l7 9 11-5 2 12 12 2-4 11 9 8-9 7 5 11-12 2-2 10H41l-2-10-12-2 5-11-9-7 9-8-4-11 12-2 2-12 11 5z" fill={d} stroke={d} strokeWidth="3" strokeLinejoin="round" />, <><ellipse cx="60" cy="60" rx="22" ry="20" fill={m} />{eyes(56, 9)}<circle cx="60" cy="64" r="4" fill={INK} />{smile(70, 5)}<circle cx="46" cy="65" r="3.5" fill="#F79A8B" opacity=".7" /><circle cx="74" cy="65" r="3.5" fill="#F79A8B" opacity=".7" /></>];
    case 'penguin': return [null, <>{head(m, 27, 28)}<path d="M60 44Q50 36 42 46Q36 60 48 73Q60 82 72 73Q84 60 78 46Q70 36 60 44Z" fill={l} />{eyes(55, 9)}<path d="M52 62Q60 58 68 62Q60 72 52 62Z" fill="#FF9F1C" /></>];
    case 'rabbit': return [<><path d="M46 36Q34 4 42 2Q52 2 55 32Z" fill={m} /><path d="M74 36Q86 4 78 2Q68 2 65 32Z" fill={m} /><path d="M47 32Q41 10 44 8Q49 10 52 31Z" fill="#F7A9C0" /><path d="M73 32Q79 10 76 8Q71 10 68 31Z" fill="#F7A9C0" /></>, <>{head(m, 26, 25)}{snout(l, 67)}{eyes(54)}{nose(61, '#E8708D')}<rect x="56.5" y="69" width="3.3" height="6" rx="1" fill="#fff" stroke={INK} strokeWidth=".8" /><rect x="60.2" y="69" width="3.3" height="6" rx="1" fill="#fff" stroke={INK} strokeWidth=".8" /></>];
    case 'dinosaur': return [<path d="M42 32l3-13 9 8 6-14 6 14 9-8 3 13z" fill={d} stroke={d} strokeWidth="3" strokeLinejoin="round" />, <>{head(m, 28, 25)}<ellipse cx="60" cy="68" rx="21" ry="12" fill={l} />{eyes(50, 13, 4)}<circle cx="55" cy="62" r="1.5" fill={d} /><circle cx="65" cy="62" r="1.5" fill={d} />{smile(69, 11)}<path d="M52 72.500l2 4 2-3zM64 73.500l2 3 2-4z" fill="#fff" /></>];
    case 'owl': return [<path d="M36 42L32 20L52 30ZM84 42L88 20L68 30Z" fill={d} stroke={d} strokeWidth="4" strokeLinejoin="round" />, <>{head(m, 28, 27)}<circle cx="48" cy="54" r="13" fill={l} /><circle cx="72" cy="54" r="13" fill={l} /><circle cx="48" cy="54" r="7" fill="#FFC629" /><circle cx="72" cy="54" r="7" fill="#FFC629" />{eyes(54, 12, 4.200)}<path d="M56 61h8l-4 9z" fill="#FF8A1F" /></>];
    case 'robot': return [<><path d="M60 30V17" stroke={d} strokeWidth="4" /><circle cx="60" cy="14" r="5" fill="#E5402F" /><rect x="25" y="46" width="10" height="18" rx="4" fill={d} /><rect x="85" y="46" width="10" height="18" rx="4" fill={d} /></>, <><rect x="33" y="29" width="54" height="50" rx="12" fill={m} /><rect x="39" y="40" width="42" height="22" rx="10" fill={INK} /><circle cx="50" cy="51" r="5" fill="#5CF2D6" /><circle cx="70" cy="51" r="5" fill="#5CF2D6" /><path d="M48 70h24M54 67v6M60 67v6M66 67v6" stroke={INK} strokeWidth="2" strokeLinecap="round" /></>];
    case 'alien': return [<><path d="M48 34Q42 18 36 16M72 34Q78 18 84 16" stroke={d} strokeWidth="3.500" fill="none" strokeLinecap="round" /><circle cx="35" cy="15" r="5" fill={l} stroke={d} strokeWidth="2" /><circle cx="85" cy="15" r="5" fill={l} stroke={d} strokeWidth="2" /></>, <><path d="M30 48Q30 28 60 28Q90 28 90 48Q88 72 60 83Q32 72 30 48Z" fill={m} /><ellipse cx="47" cy="54" rx="8" ry="11" transform="rotate(-18 47 54)" fill={INK} /><ellipse cx="73" cy="54" rx="8" ry="11" transform="rotate(18 73 54)" fill={INK} /><circle cx="49" cy="50" r="2.600" fill="#fff" /><circle cx="73" cy="50" r="2.600" fill="#fff" />{smile(72, 5)}</>];
    case 'astronaut': return [null, <><circle cx="60" cy="54" r="31" fill={m} /><rect x="25" y="46" width="9" height="18" rx="4" fill={d} /><rect x="86" y="46" width="9" height="18" rx="4" fill={d} /><rect x="37" y="36" width="46" height="36" rx="17" fill="#27316B" /><circle cx="60" cy="54" r="15" fill="#EDB98A" /><path d="M45 52Q46 38 60 38.500Q74 38 75 52Q66 44 45 52Z" fill="#3A2418" />{eyes(55, 6, 2.700)}{smile(61, 4)}<path d="M42 46q3-6 9-7" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".8" /></>];
    case 'dragon': return [<><path d="M42 36Q30 26 32 10Q42 18 51 31ZM78 36Q90 26 88 10Q78 18 69 31Z" fill={l} stroke={d} strokeWidth="2" /><path d="M30 60L16 50L20 62L12 68L30 70ZM90 60L104 50L100 62L108 68L90 70Z" fill={d} /></>, <>{head(m, 27, 25)}<path d="M54 30l6-10 6 10z" fill={d} /><ellipse cx="60" cy="68" rx="18" ry="11" fill={l} />{eyes(51, 12, 4)}<circle cx="54" cy="64" r="2" fill={d} /><circle cx="66" cy="64" r="2" fill={d} />{smile(70, 8)}</>];
    case 'yeti': return [<path d="M38 38Q22 36 24 20Q34 28 46 30ZM82 38Q98 36 96 20Q86 28 74 30Z" fill="#E9DCC3" stroke="#BCA989" strokeWidth="1.500" />, <><path d="M60 26l6 4 8-2 3 7 8 2-1 8 6 6-4 7 2 8-8 3-3 8-8-1-9 6-9-6-8 1-3-8-8-3 2-8-4-7 6-6-1-8 8-2 3-7 8 2z" fill={m} stroke={m} strokeWidth="4" strokeLinejoin="round" /><ellipse cx="60" cy="58" rx="19" ry="17" fill={l} />{eyes(54, 8)}{nose(59, d)}{smile(67, 6)}<path d="M54 68.500l1.500 4 2-3zM63 69.500l1.800 3 1.600-4z" fill="#fff" stroke={INK} strokeWidth=".6" /></>];
    case 'unicorn': return [<><path d="M38 40L36 22L50 32ZM82 40L84 22L70 32Z" fill={m} stroke={d} strokeWidth="2" strokeLinejoin="round" /><path d="M52 30L60 2L68 30Z" fill="#FFC629" stroke="#CF9300" strokeWidth="1.500" strokeLinejoin="round" /><path d="M55 20l9-4M54 26l12-5" stroke="#CF9300" strokeWidth="1.500" /></>, <>{head(m, 26, 26)}<path d="M34 50Q28 34 46 28Q60 22 68 32Q58 34 54 42Q42 40 34 50Z" fill="#F277A8" /><path d="M30 60Q24 46 34 40Q34 52 38 62Q36 70 30 76Q32 66 30 60Z" fill="#7A5CF0" />{snout(l, 69)}{eyes(54, 11, 4)}<circle cx="56" cy="67" r="1.500" fill="#C24679" /><circle cx="64" cy="67" r="1.500" fill="#C24679" />{smile(71, 5)}</>];
    default: {
      const teen = a.char === 'teen';
      return [<>{<circle cx="34" cy="57" r="5" fill={m} />}<circle cx="86" cy="57" r="5" fill={m} /></>, <><ellipse cx="60" cy="55" rx={teen ? 25 : 27} ry={teen ? 28 : 26} fill={m} />{eyes(56, teen ? 9 : 10, teen ? 3.200 : 4)}<path d={teen ? 'M46 48q5-3 9-1M65 47q4-2 9 1' : 'M46 48q4-2 7 0M67 48q4-2 7 0'} stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M58.500 63q1.500 1.500 3 0" stroke={d} strokeWidth="2" fill="none" strokeLinecap="round" />{smile(70, teen ? 7 : 6)}<circle cx="43" cy="65" r="4" fill="#F0717F" opacity=".35" /><circle cx="77" cy="65" r="4" fill="#F0717F" opacity=".35" /></>];
    }
  }
}
function hair(a: A): [ReactNode, ReactNode] {
  const c = HAIR[(a.color + (a.char === 'teen' ? 1 : 0)) % HAIR.length];
  const cap = <path d="M33 52Q30 26 60 25Q90 26 87 52Q82 40 70 38Q52 44 42 38Q35 42 33 52Z" fill={c} />;
  switch (a.hair) {
    case 'short': return [null, cap];
    case 'curly': return [null, <g fill={c}>{[[38, 42], [42, 32], [52, 27], [63, 26], [74, 30], [81, 39], [50, 36], [62, 35], [72, 38]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="8" />)}</g>];
    case 'long': return [<path d="M30 54Q26 24 60 23Q94 24 90 54L94 96H26Z" fill={c} />, cap];
    case 'bun': return [<circle cx="60" cy="19" r="11" fill={c} />, cap];
    case 'mohawk': return [null, <path d="M50 38Q46 8 60 6Q74 8 70 38Q60 32 50 38Z" fill={c} />];
    case 'braids': return [<g fill={c}>{[64, 75, 86, 96].map((y) => <g key={y}><circle cx="30" cy={y} r="6.500" /><circle cx="90" cy={y} r="6.500" /></g>)}</g>, cap];
    case 'afro': return [<circle cx="60" cy="42" r="36" fill={c} />, <path d="M35 48Q36 30 60 30Q84 30 85 48Q74 38 60 39Q46 38 35 48Z" fill={c} />];
    default: return [null, null];
  }
}
const HAT: Record<string, ReactNode> = {
  cap: <><path d="M34 38Q36 16 60 16Q84 16 86 38Z" fill="#E5402F" /><path d="M58 34Q84 30 100 39Q96 44 58 40Z" fill="#B82A1C" /><circle cx="60" cy="16" r="3" fill="#B82A1C" /></>,
  beanie: <><path d="M34 38Q34 12 60 12Q86 12 86 38Z" fill="#0A8F72" /><rect x="31" y="32" width="58" height="10" rx="5" fill="#FFC629" /><circle cx="60" cy="11" r="6.500" fill="#FFC629" /></>,
  crown: <><path d="M36 36L33 12L47 24L60 8L73 24L87 12L84 36Z" fill="#FFC629" stroke="#CF9300" strokeWidth="2" strokeLinejoin="round" /><circle cx="60" cy="27" r="3.500" fill="#E5402F" /><circle cx="46" cy="30" r="2.500" fill="#3B4EFF" /><circle cx="74" cy="30" r="2.500" fill="#3B4EFF" /></>,
  wizard: <><path d="M38 36Q52 24 56 0Q76 12 82 36Z" fill="#6C3FC0" /><ellipse cx="60" cy="37" rx="36" ry="6" fill="#4B2791" /><path d="M62 16l1.600 3.600 4 .4-3 2.600.9 3.900-3.500-2-3.500 2 .9-3.900-3-2.600 4-.4z" fill="#FFC629" /></>,
  party: <><path d="M42 36L60 2L78 36Q60 42 42 36Z" fill="#F277A8" /><path d="M50 22l18 8M45 31l14 7" stroke="#fff" strokeWidth="4" /><circle cx="60" cy="4" r="5" fill="#5CF2D6" /></>,
  explorer: <><path d="M40 34Q40 14 60 16Q80 14 80 34Z" fill="#C79A5B" /><ellipse cx="60" cy="36" rx="38" ry="7" fill="#A87C3F" /><path d="M40 29h40v6H40z" fill="#5A3B1C" /></>,
  viking: <><path d="M36 30Q14 26 18 4Q26 16 42 20ZM84 30Q106 26 102 4Q94 16 78 20Z" fill="#FFF1D6" stroke="#CDB58A" strokeWidth="1.500" /><path d="M33 38Q34 12 60 12Q86 12 87 38Z" fill="#8FA3B8" /><path d="M31 33h58v8H31zM56 12h8v24h-8z" fill="#C98B2E" /></>,
  flower: <g transform="translate(82 30)">{[0, 72, 144, 216, 288].map((r) => <ellipse key={r} cx="0" cy="-7.500" rx="5" ry="7" transform={`rotate(${r})`} fill="#F277A8" />)}<circle r="4.500" fill="#FFC629" /></g>,
  headphones: <><path d="M31 56Q28 18 60 18Q92 18 89 56" fill="none" stroke={INK} strokeWidth="5" /><rect x="23" y="46" width="13" height="22" rx="6" fill="#3B4EFF" /><rect x="84" y="46" width="13" height="22" rx="6" fill="#3B4EFF" /></>,
  grad: <><path d="M38 34Q38 24 60 24Q82 24 82 34Z" fill="#232046" /><path d="M24 24L60 10L96 24L60 37Z" fill="#2E2A5C" stroke="#16133A" strokeWidth="1.500" strokeLinejoin="round" /><path d="M60 23L90 26V42" fill="none" stroke="#FFC629" strokeWidth="2" /><circle cx="90" cy="44" r="3.500" fill="#FFC629" /></>,
  pirate: <><path d="M30 38Q32 12 60 10Q88 12 90 38Q60 28 30 38Z" fill="#1E1B30" /><path d="M30 38Q60 28 90 38" fill="none" stroke="#FFC629" strokeWidth="2.500" /><circle cx="60" cy="22" r="5" fill="#fff" /><path d="M56 29l8-3M56 26l8 3" stroke="#fff" strokeWidth="1.800" /></>,
  chef: <><rect x="40" y="26" width="40" height="12" rx="3" fill="#fff" stroke="#D7DEE8" strokeWidth="1.500" /><g fill="#fff" stroke="#D7DEE8" strokeWidth="1.500"><circle cx="46" cy="20" r="9" /><circle cx="60" cy="14" r="11" /><circle cx="74" cy="20" r="9" /></g><path d="M42 30h36" stroke="#D7DEE8" strokeWidth="1.500" /></>,
  halo: <ellipse cx="60" cy="14" rx="20" ry="5.500" fill="none" stroke="#FFD84D" strokeWidth="4.500" className="glow" />,
  tophat: <><rect x="42" y="4" width="36" height="28" rx="3" fill="#1C1A2E" /><rect x="42" y="22" width="36" height="5" fill="#E5402F" /><ellipse cx="60" cy="33" rx="30" ry="5" fill="#1C1A2E" /><path d="M46 8v12" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeLinecap="round" /></>,
  antenna: <><path d="M48 32Q44 14 40 8M72 32Q76 14 80 8" stroke={INK} strokeWidth="2.500" fill="none" strokeLinecap="round" /><circle cx="40" cy="7" r="5" fill="#5CF2D6" className="glow" /><circle cx="80" cy="7" r="5" fill="#FF6BD5" className="glow" /></>,
};
const frame = { fill: '#fff', fillOpacity: 0.35, stroke: INK, strokeWidth: 2.6 };
const star = 'M0-10L2.900-3.400 10-2.900 4.600 1.900 6.200 9 0 5.200-6.200 9-4.600 1.900-10-2.900-2.900-3.400Z';
const GLASSES: Record<string, ReactNode> = {
  round: <g {...frame}><circle cx="49" cy="54" r="9.500" /><circle cx="71" cy="54" r="9.500" /><path d="M58.500 53h3" /></g>, square: <g {...frame}><rect x="38" y="46" width="20" height="15" rx="3" /><rect x="62" y="46" width="20" height="15" rx="3" /><path d="M58 52h4" /></g>,
  star: <g fill="#FFC629" stroke="#CF6A00" strokeWidth="1.600" strokeLinejoin="round"><path d={star} transform="translate(48 54) scale(1.150)" /><path d={star} transform="translate(72 54) scale(1.150)" /></g>, shades: <path d="M36 47h48l-2 11q-2 5-9 5t-9-9h-8q-2 9-9 9t-9-5z" fill={INK} />,
  goggles: <><path d="M32 50h56v8H32z" fill="#7A4A22" /><g fill="#8EE6FF" stroke="#C98B2E" strokeWidth="4"><circle cx="48" cy="54" r="9.500" /><circle cx="72" cy="54" r="9.500" /></g></>, monocle: <g {...frame}><circle cx="71" cy="54" r="10" stroke="#C98B2E" /><path d="M80 59Q88 76 80 92" fill="none" stroke="#C98B2E" strokeWidth="1.600" /></g>,
  heart: <g fill="#FF5C8A" fillOpacity=".85" stroke="#C2185B" strokeWidth="1.800" strokeLinejoin="round"><path d="M49 63l-10-10a5.500 5.500 0 0110-6 5.500 5.500 0 0110 6z" /><path d="M71 63l-10-10a5.500 5.500 0 0110-6 5.500 5.500 0 0110 6z" /><path d="M59 52h2" stroke={INK} /></g>,
  visor: <><path d="M33 47Q60 40 87 47L85 60Q60 66 35 60Z" fill="#33E1FF" fillOpacity=".55" stroke="#1B8FB5" strokeWidth="2" /><path d="M40 50Q55 46 66 48" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" opacity=".8" /></>,
};
const BODY = 'M26 124C26 96 40 85 60 85C80 85 94 96 94 124Z';
function outfit(a: A, [m, l]: [string, string, string], clip: string): ReactNode {
  const c = OUTFIT[(a.color + a.char.length) % OUTFIT.length];
  const base = <><path d={BODY} fill={m} />{!isHuman(a.char) && <ellipse cx="60" cy="112" rx="17" ry="19" fill={l} />}</>;
  switch (a.outfit) {
    case 'tee': return <><path d={BODY} fill={c} /><path d="M49 86q11 11 22 0z" fill={m} /></>;
    case 'hoodie': return <><path d={BODY} fill={c} /><path d="M40 91q20 19 40 0-6-8-20-8t-20 8z" fill="#fff" opacity=".28" /><path d="M54 97v13M66 97v13" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /></>;
    case 'stripes': return <g clipPath={`url(#${clip})`}><path d={BODY} fill="#fff" />{[93, 104, 115].map((y) => <rect key={y} x="20" y={y} width="80" height="5.500" fill={c} />)}<path d="M49 86q11 9 22 0z" fill={m} /></g>;
    case 'cape': return <><path d="M34 90Q12 104 12 124H108Q108 104 86 90Z" fill="#E5402F" />{base}<path d="M40 89q20 12 40 0l-3 8q-17 8-34 0z" fill="#B82A1C" /><circle cx="60" cy="97" r="4.500" fill="#FFC629" /></>;
    case 'spacesuit': return <><path d={BODY} fill="#EEF3F9" /><path d="M38 90q22 13 44 0" stroke="#FF8A1F" strokeWidth="6" fill="none" /><rect x="47" y="102" width="26" height="15" rx="4" fill="#27316B" /><circle cx="54" cy="109" r="2.500" fill="#5CF2D6" /><circle cx="61" cy="109" r="2.500" fill="#FFC629" /><circle cx="68" cy="109" r="2.500" fill="#E5402F" /></>;
    case 'knight': return <><path d={BODY} fill="#93A5B8" /><path d="M60 86v38M32 104q28 11 56 0" stroke="#6A7C90" strokeWidth="3" fill="none" /><circle cx="36" cy="99" r="10" fill="#B7C5D3" /><circle cx="84" cy="99" r="10" fill="#B7C5D3" /></>;
    case 'overalls': return <><path d={BODY} fill="#FFC629" /><path d="M42 104h36v20H42z" fill="#2F5CC0" /><path d="M43 106L38 89M77 106L82 89" stroke="#2F5CC0" strokeWidth="6" /><circle cx="46" cy="107" r="2.500" fill="#FFF3C9" /><circle cx="74" cy="107" r="2.500" fill="#FFF3C9" /></>;
    case 'scarf': return <>{base}<path d="M36 86q24 16 48 0l3 9q-27 15-54 0z" fill={c} /><path d="M72 95l10 24-11 3-7-24z" fill={c} /></>;
    case 'labcoat': return <><path d={BODY} fill="#F7FAFD" /><path d="M60 88v36" stroke="#D3DCE6" strokeWidth="2" /><path d="M49 86L60 104L71 86" fill="none" stroke="#C8D3DF" strokeWidth="3" /><rect x="66" y="104" width="12" height="9" rx="2" fill="#E3EBF3" /><path d="M69 101v5M73 100v6" stroke="#3B4EFF" strokeWidth="1.800" strokeLinecap="round" /><circle cx="54" cy="112" r="1.800" fill="#C8D3DF" /></>;
    case 'tux': return <><path d={BODY} fill="#22203A" /><path d="M50 86L60 124L70 86Q60 90 50 86Z" fill="#fff" /><path d="M54 90l6 3 6-3-6 5z" fill="#E5402F" /><circle cx="60" cy="104" r="1.600" fill={INK} /><circle cx="60" cy="112" r="1.600" fill={INK} /></>;
    case 'jersey': return <><path d={BODY} fill={c} /><path d="M34 98h52v6H34z" fill="#fff" opacity=".85" /><text x="60" y="120" textAnchor="middle" fontSize="14" fontWeight="800" fill="#fff" fontFamily="system-ui">π</text><path d="M49 86q11 9 22 0z" fill={m} /></>;
    default: return isHuman(a.char) ? <><path d={BODY} fill="#fff" /><path d="M49 86q11 10 22 0z" fill={m} /></> : base;
  }
}
const ITEM: Record<string, ReactNode> = {
  balloon: <><path d="M100 100Q96 78 102 58" stroke={INK} strokeWidth="1.500" fill="none" /><ellipse cx="102" cy="42" rx="12" ry="15" fill="#E5402F" /><path d="M96 36q1-5 5-6" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" fill="none" /></>, book: <g transform="rotate(-8 98 102)"><rect x="84" y="90" width="26" height="22" rx="2" fill="#3B4EFF" /><path d="M97 92v18M88 96h6M88 100h6M100 96h6M100 100h6" stroke="#fff" strokeWidth="1.800" /></g>,
  wand: <g transform="rotate(22 98 90)"><rect x="96" y="76" width="4.500" height="36" rx="2" fill="#5A3B1C" /><path d={star} transform="translate(98 70) scale(1.100)" fill="#FFC629" /></g>, pencil: <g transform="rotate(18 98 92)"><path d="M93 74h10v34H93z" fill="#FFC629" /><path d="M93 74l5-11 5 11z" fill="#F6D7B0" /><path d="M96.300 66.800L98 63l1.700 3.800z" fill={INK} /><path d="M93 106h10v6H93z" fill="#F277A8" /></g>,
  flag: <><path d="M98 112V58" stroke="#5A3B1C" strokeWidth="3.500" strokeLinecap="round" /><path d="M98 59q8-5 16 0v17q-8-5-16 0z" fill="#0A8F72" /></>, icecream: <><path d="M91 86h18l-9 24z" fill="#D9963F" /><circle cx="96" cy="80" r="7.500" fill="#F7A9C0" /><circle cx="104" cy="80" r="7.500" fill="#BDF0DC" /><circle cx="100" cy="72" r="7.500" fill="#FFF3C9" /></>,
  star: <path d={star} transform="translate(100 90) scale(1.500)" fill="#FFC629" stroke="#CF9300" strokeLinejoin="round" />,
  ruler: <g transform="rotate(-24 100 92)"><rect x="94" y="62" width="11" height="54" rx="2" fill="#FFD84D" stroke="#C99A00" strokeWidth="1.200" /><path d="M94 68h5M94 74h3M94 80h5M94 86h3M94 92h5M94 98h3M94 104h5M94 110h3" stroke="#7A5A00" strokeWidth="1.200" /></g>,
  calculator: <g transform="rotate(-8 100 98)"><rect x="88" y="80" width="24" height="32" rx="4" fill="#3A3F78" /><rect x="91" y="83" width="18" height="8" rx="1.500" fill="#BDF5D9" /><g fill="#E3E6FF">{[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => <rect key={r * 3 + c} x={91 + c * 6.300} y={94 + r * 5.600} width="4.600" height="4" rx="1" />))}</g></g>,
  protractor: <g transform="translate(100 102)"><path d="M-15 0A15 15 0 0115 0Z" fill="#9FE7FF" fillOpacity=".75" stroke="#1B8FB5" strokeWidth="1.500" /><path d="M0 0V-13M0 0L-9-9M0 0L9-9" stroke="#1B8FB5" strokeWidth="1" /></g>,
  telescope: <g transform="rotate(-30 98 96)"><rect x="82" y="88" width="34" height="10" rx="3" fill="#6C3FC0" /><rect x="78" y="86" width="8" height="14" rx="2" fill="#FFC629" /><rect x="112" y="90" width="8" height="6" rx="1.500" fill="#3A2A6B" /></g>, compass: <><circle cx="99" cy="96" r="13" fill="#C98B2E" /><circle cx="99" cy="96" r="10" fill="#FFF8E8" /><path d="M99 87l3 9h-6z" fill="#E5402F" /><path d="M99 105l3-9h-6z" fill={INK} /></>,
};
export const SCENE: Record<string, ReactNode> = {
  antarctica: <><path d="M0 0h120v120H0z" fill="#BFE6FA" /><path d="M0 78L24 44L42 66L66 34L96 72L120 52V120H0Z" fill="#E9F7FF" /><path d="M66 34L54 50l10-3 7 7 8-4zM24 44l-9 13 8-2 8 4z" fill="#fff" /><path d="M0 94q30-9 60 0t60 0v26H0z" fill="#7CC4E8" /></>,
  forest: <><path d="M0 0h120v120H0z" fill="#CDEFC0" /><g fill="#3E9B5B"><path d="M14 26L34 84H-6ZM104 18L126 84H82ZM48 40l14 44H34Z" /></g><g fill="#2A7A45"><path d="M80 42l15 46H65ZM-2 48l14 40h-28z" /></g><path d="M0 84q60-12 120 0v36H0z" fill="#79C267" /></>,
  space: <><path d="M0 0h120v120H0z" fill="#241A5E" /><circle cx="22" cy="26" r="12" fill="#FF8A5C" /><ellipse cx="22" cy="26" rx="20" ry="4.500" fill="none" stroke="#FFD08A" strokeWidth="2.500" transform="rotate(-18 22 26)" /><circle cx="104" cy="60" r="7" fill="#5CF2D6" /><g fill="#fff"><circle cx="50" cy="12" r="1.500" /><circle cx="84" cy="22" r="2" /><circle cx="108" cy="16" r="1.200" /><circle cx="12" cy="62" r="1.500" /><circle cx="100" cy="92" r="1.500" /><circle cx="16" cy="96" r="2" /></g></>,
  prehistoric: <><path d="M0 0h120v120H0z" fill="#FFD9A0" /><path d="M60 90L86 34h14L128 90Z" fill="#A65A3A" /><path d="M86 34q7 7 14 0l4 11q-5 7-8-1-4 13-8 0-3 5-6-1z" fill="#F0522C" /><circle cx="26" cy="26" r="11" fill="#FF9A3C" /><path d="M0 86q60-14 120 0v34H0z" fill="#8DAE4A" /><path d="M14 92Q12 66 18 52M18 54q-14-6-18 4M18 54q13-8 19 3M18 54Q12 42 4 42M18 54q4-11 13-11" stroke="#3F7D3A" strokeWidth="4" fill="none" strokeLinecap="round" /></>,
  city: <><path d="M0 0h120v120H0z" fill="#FFC9B5" /><g fill="#8D7BE0"><path d="M4 46h22v74H4zM30 30h18v90H30zM74 38h20v82H74zM98 54h22v66H98z" /></g><g fill="#FFF0A8"><path d="M9 53h4v5H9zM17 53h4v5h-4zM9 64h4v5H9zM35 38h4v5h-4zM35 50h4v5h-4zM80 46h4v5h-4zM87 46h4v5h-4zM104 62h4v5h-4zM111 72h4v5h-4z" /></g><path d="M0 104h120v16H0z" fill="#5E4FB0" /></>,
  fantasy: <><path d="M0 0h120v120H0z" fill="#E3CCFF" /><path d="M8 84a52 52 0 01104 0" fill="none" stroke="#FF9CC0" strokeWidth="5" /><path d="M13 84a47 47 0 0194 0" fill="none" stroke="#FFE08A" strokeWidth="5" /><path d="M18 84a42 42 0 0184 0" fill="none" stroke="#8FE3D0" strokeWidth="5" /><path d="M86 88V58l6-11 6 11v8h8v-8l5-9 5 9v30z" fill="#9B6BE8" /><path d="M0 88q60-14 120 0v32H0z" fill="#B48CF2" /><g fill="#fff"><ellipse cx="20" cy="24" rx="13" ry="6" /><ellipse cx="30" cy="20" rx="9" ry="6" /></g></>,
  nebula: <><path d="M0 0h120v120H0z" fill="#140F3D" /><ellipse cx="30" cy="40" rx="46" ry="26" fill="#7A3FD1" opacity=".55" /><ellipse cx="92" cy="74" rx="44" ry="28" fill="#E84FA8" opacity=".45" /><ellipse cx="66" cy="30" rx="30" ry="14" fill="#36C9F2" opacity=".4" /><g fill="#fff"><circle cx="14" cy="16" r="1.400" /><circle cx="48" cy="10" r="1" /><circle cx="98" cy="20" r="1.700" /><circle cx="108" cy="46" r="1" /><circle cx="20" cy="88" r="1.300" /><circle cx="82" cy="106" r="1" /></g><path d="M102 12l1.500 3.500 3.500 1.500-3.500 1.500-1.500 3.500-1.500-3.500-3.500-1.500 3.500-1.500z" fill="#FFF3B0" /></>,
  ocean: <><path d="M0 0h120v120H0z" fill="#7FD3F7" /><circle cx="96" cy="22" r="11" fill="#FFF3B0" /><path d="M0 64q15-6 30 0t30 0 30 0 30 0v56H0z" fill="#2C8FD6" /><path d="M0 76q15-6 30 0t30 0 30 0 30 0v44H0z" fill="#1E6FB8" /><path d="M10 100q8-5 16 0M70 92q8-5 16 0" stroke="#BDEBFF" strokeWidth="2" fill="none" strokeLinecap="round" /><path d="M20 40q6-4 12 0M30 46q5-3 10 0" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" /></>,
  volcano: <><path d="M0 0h120v120H0z" fill="#FFB27A" /><path d="M10 120L46 44h28l36 76Z" fill="#5A3A32" /><path d="M46 44q14 10 28 0l-4 12q-6-4-10 2-4-8-10-2z" fill="#FF5A1F" /><path d="M52 40q-6-14 4-22 4 10 8 0 10 10 2 24z" fill="#FFB020" opacity=".9" /><circle cx="22" cy="22" r="8" fill="#8D6E63" opacity=".5" /><circle cx="96" cy="16" r="10" fill="#8D6E63" opacity=".45" /><path d="M0 108q60-10 120 0v12H0z" fill="#3E2723" /></>,
};

const PET: Record<string, ReactNode> = {
  robot: <g transform="translate(17 96)"><rect x="-9" y="-8" width="18" height="15" rx="4" fill="#B8C7D6" stroke="#6A8098" strokeWidth="1.500" /><rect x="-6" y="-5" width="12" height="6" rx="3" fill="#2A1248" /><circle cx="-3" cy="-2" r="1.500" fill="#5CF2D6" /><circle cx="3" cy="-2" r="1.500" fill="#5CF2D6" /><path d="M0-8v-5" stroke="#6A8098" strokeWidth="1.500" /><circle cy="-14" r="2.200" fill="#E5402F" /></g>,
  kitten: <g transform="translate(17 98)"><path d="M-9-4l-1-9 6 4zM9-4l1-9-6 4z" fill="#F2A33A" /><ellipse rx="10" ry="8.500" fill="#F2A33A" /><circle cx="-3.500" cy="-1" r="1.600" fill={INK} /><circle cx="3.500" cy="-1" r="1.600" fill={INK} /><path d="M-1.500 2.500h3l-1.500 1.500z" fill="#E86A7A" /></g>,
  owlet: <g transform="translate(17 98)"><ellipse rx="9.500" ry="10" fill="#9A6B43" /><circle cx="-4" cy="-2" r="4" fill="#F4DDBF" /><circle cx="4" cy="-2" r="4" fill="#F4DDBF" /><circle cx="-4" cy="-2" r="1.800" fill={INK} /><circle cx="4" cy="-2" r="1.800" fill={INK} /><path d="M-1.500 2l1.500 3 1.500-3z" fill="#FF8A1F" /></g>,
  slime: <g transform="translate(17 100)"><path d="M-11 6Q-12-10 0-10Q12-10 11 6Z" fill="#7CF29A" opacity=".9" /><circle cx="-3.500" cy="-2" r="1.700" fill={INK} /><circle cx="3.500" cy="-2" r="1.700" fill={INK} /><path d="M-6-6q2-2 4-1" stroke="#fff" strokeWidth="1.600" fill="none" strokeLinecap="round" /></g>,
  comet: <g transform="translate(18 96)"><path d="M-2 0L-20 10L-16 2L-22-2Z" fill="#FFD84D" opacity=".7" /><circle r="7.500" fill="#FFF3B0" stroke="#FFB020" strokeWidth="2" className="glow" /><circle cx="-2" cy="-1" r="1.300" fill={INK} /><circle cx="2.500" cy="-1" r="1.300" fill={INK} /></g>,
  duck: <g transform="translate(17 99)"><ellipse cy="2" rx="10" ry="7" fill="#FFD84D" /><circle cx="2" cy="-6" r="6" fill="#FFD84D" /><path d="M7-6l5 1.500-5 1.500z" fill="#FF8A1F" /><circle cx="3.500" cy="-7.500" r="1.300" fill={INK} /></g>,
  dragonling: <g transform="translate(17 98)"><path d="M-10-4q-8-8-4-12 3 6 7 6zM10-4q8-8 4-12-3 6-7 6z" fill="#FFD9A8" stroke="#9B1F3A" strokeWidth="1" /><ellipse rx="9" ry="8.500" fill="#D83A56" /><circle cx="-3" cy="-1" r="1.600" fill={INK} /><circle cx="3" cy="-1" r="1.600" fill={INK} /><path d="M-3 4q3 2 6 0" stroke="#FFD9A8" strokeWidth="1.500" fill="none" /></g>,
};

/** A pet on its own, big enough to tell apart in the editor. */
export const PetIcon = ({ id }: { id: string }) => <svg viewBox="-6 72 46 46" width="100%" aria-hidden><rect x="-6" y="72" width="46" height="46" rx="10" fill="#EFE8FA" />{PET[id] ?? <path d="M8 88l18 18M26 88L8 106" stroke="#B9A9D6" strokeWidth="4" strokeLinecap="round" />}</svg>;

/** The editor builds a fresh avatar object for every preview, so compare the parts, not the object. Without this every tap redraws the whole grid. */
const same = (x: { a: A; size?: number | string; scene?: boolean; className?: string; title?: string }, y: typeof x) =>
  x.size === y.size && x.scene === y.scene && x.className === y.className && x.title === y.title &&
  x.a.char === y.a.char && x.a.color === y.a.color && x.a.hair === y.a.hair && x.a.hat === y.a.hat &&
  x.a.glasses === y.a.glasses && x.a.outfit === y.a.outfit && x.a.item === y.a.item && x.a.scene === y.a.scene && x.a.pet === y.a.pet;

export const Avatar = memo(function Avatar({ a, size = 64, scene = true, className = '', title }: { a: A; size?: number | string; scene?: boolean; className?: string; title?: string }) {
  const id = useId(), p = palette(a), [behind, front] = face(a, p), [hb, hf] = hair(a), human = isHuman(a.char);
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={`avatar ${className}`} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <defs>
        <clipPath id={`${id}c`}><rect width="120" height="120" rx={scene ? 30 : 0} /></clipPath><clipPath id={`${id}b`}><path d={BODY} /></clipPath><clipPath id={`${id}h`}><ellipse cx="60" cy="55" rx="31" ry="30" /></clipPath>
        <radialGradient id={`${id}l`} cx="0.32" cy="0.28" r="0.85"><stop offset="0" stopColor="#fff" stopOpacity=".42" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset=".8" stopColor="#1A0B33" stopOpacity="0" /><stop offset="1" stopColor="#1A0B33" stopOpacity=".28" /></radialGradient>
        <linearGradient id={`${id}d`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".55" stopColor="#1A0B33" stopOpacity="0" /><stop offset="1" stopColor="#1A0B33" stopOpacity=".3" /></linearGradient>
      </defs>
      <g clipPath={`url(#${id}c)`}>{scene && SCENE[a.scene]}{scene && <ellipse cx="60" cy="122" rx="40" ry="9" fill="#1A0B33" opacity=".22" />}<g className="avatar-figure">{human && hb}<rect x="50" y="72" width="20" height="20" rx="6" fill={p[human ? 2 : 0]} />{outfit(a, p, `${id}b`)}<path d={BODY} fill={`url(#${id}d)`} />{behind}{front}<ellipse cx="60" cy="55" rx="31" ry="30" fill={`url(#${id}l)`} clipPath={`url(#${id}h)`} />{human && hf}{GLASSES[a.glasses]}{HAT[a.hat]}{ITEM[a.item]}</g>{PET[a.pet] && <g className="pet">{PET[a.pet]}</g>}</g>
    </svg>
  );
}, same);
