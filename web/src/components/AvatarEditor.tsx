import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CHARS, COLOR_COUNT, isFree, PARTS, PRICES, randomAvatar, type Part } from '../../../shared/avatar.ts';
import { isCrew, isFight } from '../../../shared/modes.ts';
import type { Avatar as A, PlayerSnapshot } from '../../../shared/types.ts';
import { useI18n } from '../i18n/index.tsx';
import type { Key } from '../i18n/cs.ts';
import { play, store } from '../lib.ts';
import { Avatar, isHuman, PetIcon, swatches } from './Avatar.tsx';
import { RideIcon, Rider } from './Rides.tsx';

// ───────────── coins: earned by playing, kept in this browser only ─────────────
interface Wallet { coins: number; owned: string[]; games: string[] }
let wallet: Wallet = { coins: 0, owned: [], games: [], ...(store.get<Wallet>('homi.wallet') ?? {}) };
const subs = new Set<() => void>();
const save = (w: Wallet) => { wallet = w; store.set('homi.wallet', w); subs.forEach((f) => f()); };
export const useWallet = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => wallet);
export const owns = (k: string) => wallet.owned.includes(k);

/** After a game: coins for taking part, for right answers and for a top place. Counted once per game. */
export function Coins({ s }: { s: PlayerSnapshot }) {
  const { t } = useI18n(), [got, setGot] = useState<number | null>(null), done = useRef(false);
  useEffect(() => {
    if (done.current) return; done.current = true;
    const id = `${s.pin}:${s.me.id}`;
    if (wallet.games.includes(id)) return;
    const won = (s.mode === 'sums' && (s.me.data as { winner?: string; role?: string } | null)?.winner === (s.me.data as { role?: string } | null)?.role)
      || (isCrew(s.mode) && (s.me.data as { state?: { winner?: string } } | null)?.state?.winner === 'class')
      || (isFight(s.mode) && (s.me.data as { winner?: string } | null)?.winner === 'class');
    const n = Math.min(100, 10 + Math.min(60, s.me.correct * 3) + (s.players.length > 2 && s.me.rank <= 3 ? 20 : 0) + (won ? 20 : 0));
    save({ ...wallet, coins: wallet.coins + n, games: [...wallet.games.slice(-40), id] });
    setGot(n); play('achieve');
  }, []);
  return got ? <p className="coins-earned" role="status"><CoinIcon /> {t('av.earned', { n: got })}</p> : null;
}
const CoinIcon = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><circle cx="12" cy="12" r="10" fill="#FFC629" stroke="#CF9300" strokeWidth="2" /><path d="M12 6v12M9 9h4.500a2 2 0 010 4H10a2 2 0 000 4h5" stroke="#8A5A00" strokeWidth="1.800" fill="none" strokeLinecap="round" /></svg>;

const TRAIL_DOTS: Record<string, string> = { sparkles: '✦', stars: '★', bubbles: '○', flames: '●', hearts: '♥', numbers: '7', rainbow: '●' };
const TRAIL_COL: Record<string, string[]> = { sparkles: ['#FFF3B0'], stars: ['#FFD84D'], bubbles: ['#9FE7FF'], flames: ['#FFB020', '#FF5A1F'], hearts: ['#FF5C8A'], numbers: ['#5CF2D6'], rainbow: ['#FF5C5C', '#FFB020', '#FFE14D', '#5CE08A', '#4DA6FF', '#9B6BE8'] };
function TrailSwatch({ id }: { id: string }) {
  if (id === 'none') return <svg viewBox="0 0 100 100" width="100%" aria-hidden><rect width="100" height="100" rx="18" fill="#1A1440" /><path d="M30 70L70 30" stroke="#55608F" strokeWidth="6" strokeLinecap="round" /></svg>;
  return <svg viewBox="0 0 100 100" width="100%" aria-hidden><rect width="100" height="100" rx="18" fill="#1A1440" />{Array.from({ length: 7 }, (_, i) => <text key={i} x={14 + i * 12} y={70 - Math.sin(i) * 14 - i * 4} fontSize={10 + i * 3} textAnchor="middle" fill={TRAIL_COL[id][i % TRAIL_COL[id].length]} opacity={0.35 + i * 0.1} fontWeight="800">{id === 'numbers' ? String((i * 3) % 10) : TRAIL_DOTS[id]}</text>)}</svg>;
}

const TABS = ['char', 'color', 'hair', 'hat', 'glasses', 'outfit', 'item', 'pet', 'ride', 'trail', 'scene'] as const;
type Tab = (typeof TABS)[number];
export function AvatarEditor({ a, set }: { a: A; set(a: A): void }) {
  const { t } = useI18n(), w = useWallet(), [tab, setTab] = useState<Tab>('char'), [want, setWant] = useState<{ key: string; patch: Partial<A>; price: number } | null>(null);
  const tabs = TABS.filter((x) => x !== 'hair' || isHuman(a.char)), cur = tabs.includes(tab) ? tab : 'char';
  // picking an animal takes the hair tab away, so do not leave the state pointing at it
  useEffect(() => { if (cur !== tab) setTab(cur); }, [cur, tab]);
  useEffect(() => setWant(null), [cur]);
  const pickChar = (char: string) => set({ ...a, char, hair: isHuman(char) ? (a.hair === 'none' ? 'short' : a.hair) : 'none' });
  const have = (part: string, v: string | number) => isFree(part, v) || w.owned.includes(`${part}.${v}`);
  const choose = (part: string, v: string | number, patch: Partial<A>) => {
    if (have(part, v)) { setWant(null); set({ ...a, ...patch }); return; }
    setWant({ key: `${part}.${v}`, patch, price: PRICES[`${part}.${v}`]! });
  };
  const buy = () => {
    if (!want || w.coins < want.price) return;
    save({ ...w, coins: w.coins - want.price, owned: [...w.owned, want.key] }); play('achieve');
    set({ ...a, ...want.patch }); setWant(null);
  };
  const lock = (part: string, v: string | number) => !have(part, v) && <span className="lock-tag" aria-hidden><svg viewBox="0 0 24 24" width="14"><path d="M7 10V7a5 5 0 0110 0v3" fill="none" stroke="currentColor" strokeWidth="2.600" /><rect x="5" y="10" width="14" height="11" rx="2" fill="currentColor" /></svg>{PRICES[`${part}.${v}`]}</span>;
  const opt = (part: Part, v: string) => {
    const label = t(`part.${v}` as Key) + (have(part, v) ? '' : ` (${t('av.locked', { n: PRICES[`${part}.${v}`]! })})`), on = a[part] === v, patch = { [part]: v } as Partial<A>;
    const view = part === 'ride' ? <RideIcon id={v} /> : part === 'pet' ? <PetIcon id={v} /> : part === 'trail' ? <TrailSwatch id={v} /> : <Avatar a={{ ...a, ...patch }} size="100%" scene={part === 'scene'} />;
    return <button key={v} type="button" className={`av-opt ${have(part, v) ? '' : 'locked'} ${want?.key === `${part}.${v}` ? 'wanted' : ''}`} aria-pressed={on} aria-label={label} title={label} onClick={() => choose(part, v, patch)}>{view}{lock(part, v)}</button>;
  };
  return <section className="av-editor" aria-label={t('av.title')}>
    <div className="av-now"><Rider a={a} size={150} /><button type="button" className="btn small" onClick={() => { setWant(null); set(randomAvatar(owns)); }}>{t('av.random')}</button><p className="wallet"><CoinIcon /> {t('av.coins', { n: w.coins })}</p></div>
    <div className="av-panel"><div className="tabs av-tabs" role="tablist">{tabs.map((x) => <button key={x} type="button" role="tab" aria-selected={cur === x} onClick={() => setTab(x)}>{t(`av.${x}` as Key)}</button>)}</div>
      <div className={`av-grid ${cur === 'ride' ? 'tall' : ''}`} role="tabpanel">
        {cur === 'char' && (Object.keys(CHARS) as (keyof typeof CHARS)[]).map((g) => <div key={g} className="av-group"><h3>{t(`av.${g}`)}</h3><div>{CHARS[g].map((c) => <button key={c} type="button" className="av-opt" aria-pressed={a.char === c} aria-label={t(`char.${c}` as Key)} title={t(`char.${c}` as Key)} onClick={() => pickChar(c)}><Avatar a={{ ...a, char: c, hair: isHuman(c) ? 'short' : 'none', color: 0 }} size="100%" scene={false} /></button>)}</div></div>)}
        {cur === 'color' && Array.from({ length: COLOR_COUNT }, (_, i) => <button key={i} type="button" className={`av-color ${have('color', i) ? '' : 'locked'} ${want?.key === `color.${i}` ? 'wanted' : ''}`} aria-pressed={a.color === i} aria-label={t('av.colorN', { n: i + 1 })} style={{ background: swatches(a.char)[i] }} onClick={() => choose('color', i, { color: i })}>{lock('color', i)}</button>)}
        {cur !== 'char' && cur !== 'color' && PARTS[cur].map((v) => opt(cur, v))}
      </div>
      {want && <div className="buy-bar" role="status">{w.coins >= want.price ? <button type="button" className="btn primary" onClick={buy}><CoinIcon /> {t('av.buy', { n: want.price })}</button> : <p>{t('av.poor')} ({t('av.coins', { n: w.coins })})</p>}</div>}
    </div>
  </section>;
}
