import { useState, type ReactElement } from 'react';
import type { Avatar as A } from '../../../shared/types.ts';
import { Avatar } from '../components/Avatar.tsx';
import { useI18n } from '../i18n/index.tsx';
import { play } from '../lib.ts';

export type Rule = 'tap' | 'floor' | 'shield' | 'back';
/** small pictures for the four rules of Homi Fight */
const PICT: Record<Rule, ReactElement> = {
  tap: <><circle cx="32" cy="18" r="15" fill="none" stroke="#5CF2D6" strokeWidth="3" opacity=".45" /><circle cx="32" cy="18" r="7" fill="#5CF2D6" />
    <path d="M26 60V24a6 6 0 0112 0v13l9 2q6 2 5 8l-2 13z" fill="#FFD9B8" stroke="#2A1248" strokeWidth="2.5" strokeLinejoin="round" /></>,
  floor: <><rect x="3" y="50" width="58" height="9" rx="3" fill="#FF3B5C" /><path d="M8 50l4-9 4 9M48 50l4-9 4 9" fill="#C7CCE6" />
    <circle cx="32" cy="11" r="7" fill="#FFC629" /><rect x="25" y="17" width="14" height="13" rx="5" fill="#FFC629" />
    <path d="M32 46V35M25 41l7-7 7 7" stroke="#5CF2A6" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
  shield: <><path d="M32 4l24 14v28L32 60 8 46V18z" fill="#7CE0FF2e" stroke="#7CE0FF" strokeWidth="4" strokeLinejoin="round" />
    <path d="M30 14l-5 13 8 5-6 13" stroke="#fff" strokeWidth="3" fill="none" strokeLinejoin="round" />
    <circle cx="45" cy="44" r="11" fill="#FFC629" /><path d="M41 41q0-5 4.5-5t4.5 4q0 3-4 4v2" stroke="#2A1248" strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx="45.5" cy="51" r="1.8" fill="#2A1248" /></>,
  back: <><path d="M32 58Q5 40 7 21Q10 8 21 9q7 1 11 9 4-8 11-9 11-1 14 12 2 19-25 37z" fill="#FF4F7A" />
    <path d="M20 32l7 7 15-15" stroke="#fff" strokeWidth="5.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>,
};
export const Pict = ({ id, size = 56 }: { id: Rule; size?: number }) => <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden className="pict">{PICT[id]}</svg>;

/** the rules of Homi Fight as pictures with one line each */
export function Rules({ big = false, only }: { big?: boolean; only?: Rule[] }) {
  const { t } = useI18n(), list: Rule[] = only ?? ['tap', 'floor', 'shield', 'back'];
  return <ol className={`fight-rules ${big ? 'big' : ''}`}>{list.map((id) => <li key={id}><Pict id={id} size={big ? 72 : 52} /><p><b>{t(`fight.rule.${id}`)}</b><span>{t(`fight.rule.${id}Sub`)}</span></p></li>)}</ol>;
}

/** The tutorial card on a phone: the rules and a place to try the one button. */
export function FightTutorial({ mode = 'fight', avatar, ready }: { mode?: 'fight' | 'teacher'; avatar: A; ready: () => void }) {
  const { t } = useI18n(), [hops, setHops] = useState(0);
  const hop = () => { setHops((n) => n + 1); play('jump'); navigator.vibrate?.(20); };
  return <div className="ptut fight-tut"><h1>{t(`mode.${mode}`)}</h1>{mode === 'teacher' && <p>{t('tut.teacher.2')}</p>}
    <Rules />
    <button type="button" className={`try ${hops ? 'tried' : ''}`} onPointerDown={(e) => { e.preventDefault(); hop(); }} onClick={(e) => { if (e.detail === 0) hop(); }}>
      <span key={hops} className={hops ? 'hero hop' : 'hero'}><Avatar a={avatar} size={78} scene={false} /></span>
      <i className="spike" aria-hidden /><b>{t(hops ? 'fight.tryOk' : 'fight.try')}</b>
    </button>
    <button type="button" className="btn primary big" onClick={ready}>{t('fight.ready')}</button></div>;
}
