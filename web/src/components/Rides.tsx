import type { ReactNode } from 'react';
import type { Avatar as A } from '../../../shared/types.ts';
import { Avatar } from './Avatar.tsx';

/**
 * What carries a player around the Secret Physicist ship. Drawn in a 120 × 48 box under the avatar:
 * `back` goes behind the avatar, `front` over it (the bubble, the scooter bar).
 */
const RIDE: Record<string, { back: ReactNode; front?: ReactNode }> = {
  hoverboard: { back: <><ellipse cx="60" cy="30" rx="40" ry="7" fill="#5CF2D6" opacity=".35" className="glow" /><path d="M22 18Q20 12 30 12H90Q100 12 98 18Q96 25 86 25H34Q24 25 22 18Z" fill="#3B4EFF" /><path d="M28 15H92" stroke="#9FB0FF" strokeWidth="3" strokeLinecap="round" /><circle cx="38" cy="22" r="2.500" fill="#5CF2D6" /><circle cx="60" cy="22" r="2.500" fill="#5CF2D6" /><circle cx="82" cy="22" r="2.500" fill="#5CF2D6" /></> },
  skateboard: { back: <><path d="M18 14Q16 9 24 10H96Q104 9 102 14Q100 19 94 19H26Q20 19 18 14Z" fill="#E5402F" /><path d="M26 13H94" stroke="#FF9A8A" strokeWidth="2.500" strokeLinecap="round" /><g fill="#2A1248"><circle cx="34" cy="25" r="5" /><circle cx="86" cy="25" r="5" /></g><g fill="#FFC629"><circle cx="34" cy="25" r="2" /><circle cx="86" cy="25" r="2" /></g></> },
  saucer: { back: <><ellipse cx="60" cy="18" rx="52" ry="12" fill="#8FA3B8" /><ellipse cx="60" cy="14" rx="52" ry="8" fill="#C7D3E0" /><g fill="#FFC629" className="blink"><circle cx="20" cy="19" r="3" /><circle cx="42" cy="23" r="3" /><circle cx="60" cy="24" r="3" /><circle cx="78" cy="23" r="3" /><circle cx="100" cy="19" r="3" /></g><path d="M44 30L36 46H84L76 30Z" fill="#5CF2D6" opacity=".25" /></> },
  cloud: { back: <g fill="#fff" stroke="#D5E4F5" strokeWidth="2"><circle cx="36" cy="22" r="12" /><circle cx="56" cy="16" r="15" /><circle cx="78" cy="20" r="13" /><circle cx="92" cy="26" r="9" /><circle cx="26" cy="28" r="8" /><path d="M24 30H96V36H24Z" stroke="none" /></g> },
  rocket: { back: <><path d="M10 18L2 12V28L10 22Z" fill="#FF8A1F" className="flame" /><path d="M12 10H86Q108 10 116 20Q108 30 86 30H12Z" fill="#F3F6FA" stroke="#B9C7D6" strokeWidth="2" /><path d="M86 10Q108 10 116 20Q108 30 86 30Z" fill="#E5402F" /><circle cx="66" cy="20" r="5" fill="#5CF2D6" stroke="#3B4EFF" strokeWidth="2" /><path d="M16 10L8 2H28L32 10ZM16 30L8 38H28L32 30Z" fill="#E5402F" /></> },
  scooter: { back: <><path d="M22 20H88" stroke="#2A1248" strokeWidth="6" strokeLinecap="round" /><path d="M92 20L100 -30" stroke="#8FA3B8" strokeWidth="4" strokeLinecap="round" /><g fill="#2A1248"><circle cx="26" cy="28" r="7" /><circle cx="94" cy="28" r="7" /></g><g fill="#5CF2D6"><circle cx="26" cy="28" r="3" /><circle cx="94" cy="28" r="3" /></g></>, front: <path d="M92 -30H110" stroke="#2A1248" strokeWidth="5" strokeLinecap="round" transform="translate(-6 0)" /> },
  carpet: { back: <><path d="M14 14Q37 6 60 14T106 14L104 26Q81 18 58 26T16 26Z" fill="#9B2FAE" /><path d="M18 16Q38 10 60 17T102 16" stroke="#FFC629" strokeWidth="2.500" fill="none" /><path d="M16 26Q37 18 58 26T104 26" stroke="#FFC629" strokeWidth="1.500" fill="none" opacity=".7" /><g stroke="#FFC629" strokeWidth="2" strokeLinecap="round"><path d="M14 14l-6-2M16 26l-6 2M106 14l6-2M104 26l6 2" /></g></> },
  bubble: { back: <ellipse cx="60" cy="22" rx="30" ry="6" fill="#9FE7FF" opacity=".5" />, front: <><circle cx="60" cy="-44" r="64" fill="#BFF3FF" fillOpacity=".16" stroke="#9FE7FF" strokeWidth="3" /><path d="M22 -80Q32 -100 54 -104" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity=".8" /></> },
};
export const rideParts = (id: string) => RIDE[id] ?? RIDE.hoverboard;

/** The avatar standing on its ride: 120 wide, 162 high. Used in the editor and for the ship's sprites. */
export function Rider({ a, size = 120, scene = false }: { a: A; size?: number | string; scene?: boolean }) {
  const r = rideParts(a.ride);
  return <svg viewBox="0 -12 120 162" width={size} height={typeof size === 'number' ? (size * 162) / 120 : size} aria-hidden className="rider">
    {scene && <rect x="0" y="-12" width="120" height="162" rx="24" fill="#1A1440" />}
    <g transform="translate(0 100)">{r.back}</g>
    <svg x="4" y="0" width="112" height="112" viewBox="0 0 120 120" overflow="visible"><Avatar a={a} size={120} scene={false} /></svg>
    {r.front && <g transform="translate(0 100)">{r.front}</g>}
  </svg>;
}

/** Only the ride, for the editor's list. */
export function RideIcon({ id }: { id: string }) {
  const r = rideParts(id);
  return <svg viewBox="-2 -36 124 90" width="100%" aria-hidden><rect x="-2" y="-36" width="124" height="90" rx="18" fill="#1A1440" />
    {id === 'bubble' ? <><circle cx="60" cy="8" r="34" fill="#BFF3FF" fillOpacity=".25" stroke="#9FE7FF" strokeWidth="4" /><path d="M38 -10Q44 -20 56 -22" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" /></> : <>{r.back}{r.front}</>}</svg>;
}
