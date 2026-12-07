import { useEffect, useState } from 'react';
import { CHARS, COLOR_COUNT, PARTS, randomAvatar } from '../../../shared/avatar.ts';
import type { Avatar as A } from '../../../shared/types.ts';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { Avatar, isHuman, swatches } from './Avatar.tsx';

const TABS = ['char', 'color', 'hair', 'hat', 'glasses', 'outfit', 'item', 'scene'] as const;
export function AvatarEditor({ a, set }: { a: A; set(a: A): void }) {
  const { t } = useI18n(), [tab, setTab] = useState<(typeof TABS)[number]>('char');
  const tabs = TABS.filter((x) => x !== 'hair' || isHuman(a.char)), cur = tabs.includes(tab) ? tab : 'char';
  // picking an animal takes the hair tab away, so do not leave the state pointing at it
  useEffect(() => { if (cur !== tab) setTab(cur); }, [cur, tab]);
  const pickChar = (char: string) => set({ ...a, char, hair: isHuman(char) ? (a.hair === 'none' ? 'short' : a.hair) : 'none' });
  const opt = (patch: Partial<A>, label: string, on: boolean, click = () => set({ ...a, ...patch })) => <button key={label} type="button" className="av-opt" aria-pressed={on} aria-label={label} title={label} onClick={click}><Avatar a={{ ...a, ...patch }} size="100%" scene={'scene' in patch} /></button>;
  return <section className="av-editor" aria-label={t('av.title')}>
    <div className="av-now"><Avatar a={a} size={150} title={t('av.title')} className="bob" /><button type="button" className="btn small" onClick={() => set(randomAvatar())}>{t('av.random')}</button></div>
    <div className="av-panel"><div className="tabs av-tabs" role="tablist">{tabs.map((x) => <button key={x} type="button" role="tab" aria-selected={cur === x} onClick={() => setTab(x)}>{t(`av.${x}`)}</button>)}</div>
      <div className="av-grid" role="tabpanel">
        {cur === 'char' && (Object.keys(CHARS) as (keyof typeof CHARS)[]).map((g) => <div key={g} className="av-group"><h3>{t(`av.${g}`)}</h3><div>{CHARS[g].map((c) => opt({ char: c, hair: isHuman(c) ? 'short' : 'none', color: 0 }, t(`char.${c}` as Key), a.char === c, () => pickChar(c)))}</div></div>)}
        {cur === 'color' && Array.from({ length: COLOR_COUNT }, (_, i) => <button key={i} type="button" className="av-color" aria-pressed={a.color === i} aria-label={t('av.colorN', { n: i + 1 })} style={{ background: swatches(a.char)[i] }} onClick={() => set({ ...a, color: i })} />)}
        {cur !== 'char' && cur !== 'color' && PARTS[cur].map((v) => opt({ [cur]: v }, t(`part.${v}` as Key), a[cur] === v))}
      </div></div>
  </section>;
}
