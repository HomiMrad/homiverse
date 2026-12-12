/**
 * The Admin: a very tall man in a long black coat, short black hair, glasses and very expressive eyebrows.
 * One drawing for the cards, the intro and the canvas (as a picture). 200 × 300 units, feet at the bottom.
 */
import type { Face } from '../../../shared/fight.ts';

export type Pose = 'idle' | 'point' | 'up' | 'spread';
const SKIN = '#F0C8A0', SKIN2 = '#E2B78E', INK = '#0D0D12', COAT = '#1C1C26', COAT2 = '#15151E', COAT3 = '#262634';

function Arms({ pose, glow }: { pose: Pose; glow: boolean }) {
  const hand = (x: number, y: number, k = 0) => <g key={k}>{glow && <circle cx={x} cy={y} r="17" fill="#FF3B5C" opacity=".35" />}<circle cx={x} cy={y} r="9.500" fill={SKIN} /></g>;
  switch (pose) {
    case 'point': return <><path d="M60 122L46 128 38 226 56 230 62 170z" fill={COAT} />{hand(47, 236)}<path d="M140 120L150 124 112 150 24 150 22 132 110 126z" fill={COAT3} />{hand(16, 141)}{glow && <circle cx="10" cy="141" r="6" fill="#FFD0D8" />}</>;
    case 'up': return <><path d="M60 122L46 116 34 34 52 30 70 110z" fill={COAT} /><path d="M140 122L154 116 166 34 148 30 130 110z" fill={COAT} />{hand(42, 26)}{hand(158, 26, 1)}</>;
    case 'spread': return <><path d="M60 122L48 122 10 172 24 184 66 146z" fill={COAT} /><path d="M140 122L152 122 190 172 176 184 134 146z" fill={COAT} />{hand(14, 182)}{hand(186, 182, 1)}</>;
    default: return <><path d="M60 122L46 128 38 226 56 230 62 170z" fill={COAT} /><path d="M140 122L154 128 162 226 144 230 138 170z" fill={COAT3} />{hand(47, 236)}{hand(153, 236, 1)}</>;
  }
}
function FaceParts({ face, glow }: { face: Face; glow: boolean }) {
  const pupil = glow ? '#FF3B5C' : INK;
  const brows = face === 'smug' ? <><path d="M66 50l26 4" /><path d="M108 47l26-8" /></>
    : face === 'angry' ? <><path d="M64 42l28 14" /><path d="M108 56l28-14" /></>
      : <><path d="M66 54l26-9" /><path d="M108 45l26 9" /></>;
  const eyes = face === 'smug' ? <><circle cx="81" cy="73" r="3.800" fill={pupil} /><circle cx="119" cy="73" r="3.800" fill={pupil} /><path d="M70 69h22M108 69h22" stroke={INK} strokeWidth="3" /></>
    : face === 'angry' ? <><circle cx="83" cy="72" r="4.200" fill={pupil} /><circle cx="117" cy="72" r="4.200" fill={pupil} /></>
      : <><circle cx="81" cy="71" r="3" fill={pupil} /><circle cx="119" cy="71" r="3" fill={pupil} /></>;
  const mouth = face === 'smug' ? <path d="M86 96q16 8 30-6" fill="none" stroke="#7A4A33" strokeWidth="3.500" strokeLinecap="round" />
    : face === 'angry' ? <><path d="M84 92q16 -6 32 0q-2 16 -16 16q-14 0 -16 -16z" fill="#5A1A1A" /><path d="M86 93h28" stroke="#fff" strokeWidth="4" /></>
      : <path d="M86 100q14 -9 28 0" fill="none" stroke="#7A4A33" strokeWidth="3.500" strokeLinecap="round" />;
  return <>
    <g stroke={INK} strokeWidth="5.500" strokeLinecap="round" fill="none">{brows}</g>
    {eyes}
    <rect x="68" y="62" width="26" height="19" rx="5" fill="#fff" fillOpacity=".28" stroke={INK} strokeWidth="3.500" />
    <rect x="106" y="62" width="26" height="19" rx="5" fill="#fff" fillOpacity=".28" stroke={INK} strokeWidth="3.500" />
    <path d="M94 70h12M68 68l-6-2M132 68l6-2" stroke={INK} strokeWidth="3" />
    {face === 'hurt' && <><path d="M110 64l8 8-4 3 7 5" fill="none" stroke="#fff" strokeWidth="1.600" /><path d="M140 40q7 10 0 16q-7-6 0-16z" fill="#6CB4EE" /><path d="M66 84q6 3 10 0" stroke="#E79A8A" strokeWidth="3" fill="none" /></>}
    {mouth}
  </>;
}
export function Admin({ face = 'smug', pose = 'idle', glow = false, size = 200 }: { face?: Face; pose?: Pose; glow?: boolean; size?: number | string }) {
  return <svg viewBox="0 0 200 300" width={size} height={typeof size === 'number' ? size * 1.5 : undefined} aria-hidden>
    <ellipse cx="100" cy="296" rx="62" ry="6" fill="#000" opacity=".35" />
    <rect x="78" y="238" width="17" height="54" fill={COAT2} /><rect x="105" y="238" width="17" height="54" fill={COAT2} />
    <rect x="68" y="286" width="30" height="11" rx="5" fill="#0A0A0F" /><rect x="102" y="286" width="30" height="11" rx="5" fill="#0A0A0F" />
    <path d="M58 118h84l14 134H44z" fill={COAT} /><path d="M100 118h42l14 134h-56z" fill={COAT2} />
    <path d="M88 118h24l-12 50z" fill="#E9E9F0" /><path d="M74 118h14l12 50-10 22zM126 118h-14l-12 50 10 22z" fill={COAT3} />
    <circle cx="100" cy="200" r="3.500" fill="#4A4A5C" /><circle cx="100" cy="226" r="3.500" fill="#4A4A5C" />
    <Arms pose={pose} glow={glow} />
    <rect x="89" y="98" width="22" height="24" fill={SKIN2} />
    <ellipse cx="63" cy="74" rx="6" ry="9" fill={SKIN2} /><ellipse cx="137" cy="74" rx="6" ry="9" fill={SKIN2} />
    <ellipse cx="100" cy="70" rx="37" ry="43" fill={SKIN} />
    <path d="M62 64Q58 22 100 20Q142 22 138 64Q134 42 112 38Q118 30 104 34Q72 36 62 64Z" fill={INK} />
    <FaceParts face={face} glow={glow} />
  </svg>;
}
/** A small admin: the same coat and glasses, a big head, red lenses and a tiny blaster. 60 × 80. */
export function Minion({ left = true }: { left?: boolean }) {
  return <svg viewBox="0 0 60 80" width="60" height="80" aria-hidden><g transform={left ? '' : 'translate(60 0) scale(-1 1)'}>
    <ellipse cx="30" cy="78" rx="16" ry="2.500" fill="#000" opacity=".35" />
    <rect x="22" y="64" width="6" height="13" fill="#15151E" /><rect x="32" y="64" width="6" height="13" fill="#15151E" />
    <path d="M18 44h24l5 24H13z" fill="#1C1C26" /><path d="M27 44h6l-3 10z" fill="#E9E9F0" />
    <rect x="2" y="49" width="14" height="6" rx="2" fill="#3A3A4C" /><rect x="0" y="50" width="4" height="4" fill="#FF3B5C" />
    <circle cx="30" cy="26" r="18" fill="#F0C8A0" />
    <path d="M12 24Q12 6 30 6Q48 6 48 24Q44 14 30 14Q16 14 12 24Z" fill="#0D0D12" />
    <path d="M13 17l12 5M47 17l-12 5" stroke="#0D0D12" strokeWidth="3" strokeLinecap="round" />
    <rect x="15" y="22" width="12" height="9" rx="2.500" fill="#FF3B5C" stroke="#0D0D12" strokeWidth="2" /><rect x="33" y="22" width="12" height="9" rx="2.500" fill="#FF3B5C" stroke="#0D0D12" strokeWidth="2" />
    <path d="M27 26h6" stroke="#0D0D12" strokeWidth="2" /><path d="M24 38q6 3 12 0" stroke="#7A4A33" strokeWidth="2" fill="none" />
  </g></svg>;
}
