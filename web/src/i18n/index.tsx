import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GameEvent, L, Lang, ModeId } from '../../../shared/types.ts';
import { cs, type Key } from './cs.ts';
import { en } from './en.ts';

/** To add a language: extend Lang in shared/types.ts, add a dictionary and list it here. */
export const LANGS: { id: Lang; name: string }[] = [{ id: 'cs', name: 'Čeština' }, { id: 'en', name: 'English' }];
const DICT: Record<Lang, Record<Key, string>> = { cs, en };
export type Params = Record<string, string | number>;
interface I18n { lang: Lang; setLang(l: Lang): void; t(k: Key, p?: Params): string; l(x: L): string; num(n: number): string; err(code: string): string; event(prefix: 'ev' | 'log', e: GameEvent, mode: ModeId): string }
const Ctx = createContext<I18n>(null as any);

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, set] = useState<Lang>(() => (read('homi.lang') as Lang) || 'cs');
  const setLang = useCallback((l: Lang) => { set(l); try { localStorage.setItem('homi.lang', l); } catch { /* private mode */ } }, []);
  useEffect(() => { document.documentElement.lang = lang; document.title = `HOMIverse: ${DICT[lang]['app.tagline']}`; }, [lang]);
  const value = useMemo<I18n>(() => {
    const d = DICT[lang] ?? cs, has = (k: string): k is Key => k in d;
    const t = (k: Key, p?: Params) => (p ? d[k].replace(/\{(\w+)\}/g, (m, x) => (x in p ? String(p[x]) : m)) : d[k]);
    const named: Record<string, string[]> = { part: ['part6'], area: ['area'], dino: ['dino'], relic: ['relic'], item: ['item', 'legend'], building: ['build'], biome: ['biome'], animal: ['sp'] };
    return {
      lang, setLang, t, l: (x) => x[lang] || x.cs, num: (n) => n.toLocaleString(lang === 'cs' ? 'cs-CZ' : 'en-GB', { maximumFractionDigits: 6 }).replace('-', '−'),
      err: (c) => t(has(`err.${c}`) ? (`err.${c}` as Key) : 'err.unknown'),
      event: (prefix, e, mode) => t(`${prefix}.${e.key}` as Key, Object.fromEntries(Object.entries(e.params).map(([k, v]) => {
        if (k === 'team') return [k, t(`team.${mode}.${v}` as Key)];
        const hit = named[k]?.map((ns) => `${ns}.${v}`).find(has); return [k, hit ? t(hit) : v];
      }))),
    };
  }, [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
