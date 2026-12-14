import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GameEvent, L, Lang, ModeId } from '../../../shared/types.ts';
import { cs, type Key } from './cs.ts';
import { en } from './en.ts';
import { info, isLang } from '../../../shared/langs.ts';

export { LANGS, langName } from '../../../shared/langs.ts';
export type { LangInfo } from '../../../shared/langs.ts';

/**
 * Czech and English are built in, because they are the fallback chain and every text has them.
 * Every other language is a separate file downloaded only when a player picks it, so a phone
 * never waits for 27 dictionaries it will not read.
 */
const EXTRA = import.meta.glob<{ default: Partial<Record<Key, string>> }>('./dict/*.ts');
const loadDict = async (l: Lang): Promise<Partial<Record<Key, string>>> => {
  const mod = EXTRA[`./dict/${l}.ts`];
  if (!mod) return {};
  try { return (await mod()).default; } catch { return {}; }
};

export type Params = Record<string, string | number>;
interface I18n {
  /** the language in use right now: the temporary game language if one is set, else the saved one */
  lang: Lang;
  /** what the player chose in settings, which a temporary switch never overwrites */
  savedLang: Lang;
  /** set in settings: remembered on this device */
  setLang(l: Lang): void;
  /** set from a game: lasts until the player leaves or clears it */
  setPlayLang(l: Lang | null): void;
  playLang: Lang | null;
  t(k: Key, p?: Params): string;
  l(x: L): string;
  num(n: number): string;
  err(code: string): string;
  event(prefix: 'ev' | 'log', e: GameEvent, mode: ModeId): string;
}
const Ctx = createContext<I18n>(null as any);

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export function I18nProvider({ children }: { children: ReactNode }) {
  const [savedLang, set] = useState<Lang>(() => { const v = read('homi.lang'); return isLang(v) ? v : 'cs'; });
  const [playLang, setPlayLang] = useState<Lang | null>(null);
  const lang = playLang ?? savedLang;
  const [extra, setExtra] = useState<Partial<Record<Key, string>>>({});

  const setLang = useCallback((l: Lang) => { set(l); try { localStorage.setItem('homi.lang', l); } catch { /* private mode */ } }, []);

  useEffect(() => {
    let live = true;
    if (lang === 'cs' || lang === 'en') { setExtra({}); return; }
    void loadDict(lang).then((d) => { if (live) setExtra(d); });
    return () => { live = false; };
  }, [lang]);

  const value = useMemo<I18n>(() => {
    const base = lang === 'cs' ? cs : en;
    const raw = (k: Key): string => extra[k] ?? (base as Record<Key, string>)[k] ?? en[k] ?? cs[k];
    const has = (k: string): k is Key => k in cs;
    const t = (k: Key, p?: Params) => { const s = raw(k); return p ? s.replace(/\{(\w+)\}/g, (m, x) => (x in p ? String(p[x]) : m)) : s; };
    const named: Record<string, string[]> = { planet: ['planet'] };
    return {
      lang, savedLang, playLang, setLang, setPlayLang, t,
      l: (x) => x[lang] || x.en || x.cs,
      num: (n) => n.toLocaleString(info(lang).locale, { maximumFractionDigits: 6 }).replace('-', '−'),
      err: (c) => t(has(`err.${c}`) ? (`err.${c}` as Key) : 'err.unknown'),
      event: (prefix, e, mode) => t(`${prefix}.${e.key}` as Key, Object.fromEntries(Object.entries(e.params).map(([k, v]) => {
        if (k === 'team') return [k, t(`team.${mode}.${v}` as Key)];
        const hit = named[k]?.map((ns) => `${ns}.${v}`).find(has); return [k, hit ? t(hit) : v];
      }))),
    };
  }, [lang, savedLang, playLang, extra, setLang]);

  useEffect(() => { document.documentElement.lang = lang; document.title = `HOMIverse: ${value.t('app.tagline')}`; }, [lang, value]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useI18n = () => useContext(Ctx);
