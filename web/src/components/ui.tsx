import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import type { Lang } from '../../../shared/types.ts';
import { LANGS, useI18n } from '../i18n/index.tsx';
import { setPrefs, usePrefs } from '../lib.ts';

export function Logo({ size = 28 }: { size?: number }) {
  return <span className="logo" style={{ fontSize: size }}>H<svg viewBox="0 0 64 64" className="logo-o" aria-hidden><circle cx="32" cy="32" r="22" fill="#3346E8" /><ellipse cx="32" cy="36" rx="31" ry="8" fill="none" stroke="currentColor" strokeWidth="5.500" transform="rotate(-14 32 36)" /><path d="M10.700 27a22 22 0 0142.500-1.500Q32 24 10.700 27z" fill="#3346E8" /><circle cx="25" cy="25" r="4.300" fill="#fff" /><circle cx="39" cy="23" r="4.300" fill="#fff" /></svg>MIverse</span>;
}
/**
 * 27 languages are too many for a row of buttons, so the picker is a real select: on a phone
 * that opens the system's own language wheel, which is faster to use than anything we could draw.
 * Each option is written in its own language, so a player finds it without reading Czech first.
 */
/**
 * `only` narrows the list to languages the caller can actually serve. A translation question
 * uses it, because offering a language the question has no words in would quietly fall back to
 * English and ask the player to translate "blue" into "blue".
 */
export function LangPicker({ value, onPick, label, id, only }: { value: Lang; onPick(l: Lang): void; label: string; id?: string; only?: Lang[] }) {
  const { t } = useI18n(), usable = only ? LANGS.filter((l) => only.includes(l.id)) : LANGS, full = usable.filter((l) => l.full), rest = usable.filter((l) => !l.full);
  return <select id={id} className="lang-select" value={value} aria-label={label} onChange={(e) => onPick(e.target.value as Lang)}>
    {full.length > 0 && <optgroup label={t('lng.fullHead')}>{full.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}</optgroup>}
    {rest.length > 0 && <optgroup label={t('lng.other')}>{rest.map((l) => <option key={l.id} value={l.id} lang={l.id}>{l.name}</option>)}</optgroup>}
  </select>;
}
export function LangSwitch() {
  const { savedLang, setLang, t } = useI18n();
  return <div className="lang"><LangPicker value={savedLang} onPick={setLang} label={t('ui.language')} /></div>;
}
export function Prefs() {
  const p = usePrefs(), { t } = useI18n(), [open, set] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) set(false); }; document.addEventListener('pointerdown', f); document.addEventListener('keydown', f); return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', f); }; }, [open]);
  return <div className="prefs" ref={ref}><button type="button" className="icon-btn" aria-expanded={open} aria-label={t('ui.settings')} title={t('ui.settings')} onClick={() => set(!open)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M4 9v6h4l6 5V4L8 9z" fill="currentColor" />{p.sound ? <path d="M17 8q3 4 0 8M19.500 5.500q5 6.500 0 13" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" /> : <path d="M17 9l5 6M22 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}</svg></button>
    {open && <div className="prefs-pop"><Toggle label={t('ui.sound')} on={p.sound} set={(sound) => setPrefs({ sound })} /><Toggle label={t('ui.motion')} on={p.calm} set={(calm) => setPrefs({ calm })} /><Link className="prefs-more" to="/settings" onClick={() => set(false)}>{t('lng.title')}</Link></div>}</div>;
}
export function Toggle({ label, on, set, hint }: { label: string; on: boolean; set(v: boolean): void; hint?: string }) {
  return <label className="toggle"><span>{label}{hint && <small>{hint}</small>}</span><input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} /><i aria-hidden /></label>;
}
export function Header() {
  const { t } = useI18n();
  return <header className="top"><a href="#main" className="skip">{t('nav.skip')}</a><Link to="/" aria-label={t('nav.home')}><Logo /></Link><nav aria-label={t('nav.main')}><NavLink to="/play">{t('nav.play')}</NavLink><NavLink to="/quizzes">{t('nav.quizzes')}</NavLink><NavLink to="/host">{t('nav.host')}</NavLink></nav><div className="top-tools"><LangSwitch /><Prefs /></div></header>;
}
export function Footer() {
  const { t } = useI18n();
  return <footer className="foot"><Logo size={20} /><nav><Link to="/privacy">{t('foot.privacy')}</Link><Link to="/terms">{t('foot.terms')}</Link><Link to="/admin">{t('foot.admin')}</Link></nav></footer>;
}
export const Page = ({ children, className = '' }: { children: ReactNode; className?: string }) => <><Header /><main id="main" tabIndex={-1} className={`page ${className}`}>{children}</main><Footer /></>;

/** Plain text with {a/b} shown as a real fraction. A calculation after "Calculate:" moves to the next line as one piece. */
export function MathText({ children }: { children: string }) {
  const m = children.match(/^([^:?]{3,70}[:?]) ([^\p{L}]*(?:[xy](?!\p{L})[^\p{L}]*)*)$/u);
  return <span className="math">{m && m[2] ? <>{bits(m[1])} <span className="keep">{bits(m[2])}</span></> : bits(children)}</span>;
}
const bits = (text: string) => text.split(/(\{[^{}]+\/[^{}]+\})/).map((p, i) => {
  const m = p.match(/^\{([^/]+)\/(.+)\}$/);
  return m ? <span key={i} className="frac" role="img" aria-label={`${m[1]}/${m[2]}`}><span>{m[1]}</span><span>{m[2]}</span></span>
    // a number never leaves its minus sign or brackets at the end of a line
    : <Fragment key={i}>{p.replace(/([−(]) ?(?=[\d(−])/g, (x) => (x.endsWith(' ') ? `${x[0]}\u00a0` : `${x}\u2060`))}</Fragment>;
});
export function Modal({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), { t } = useI18n();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);
  return <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}><div className="dialog-in"><div className="dialog-head"><h2 id={id}>{title}</h2><button type="button" className="icon-btn" aria-label={t('ui.close')} onClick={onClose}><X /></button></div>{children}</div></dialog>;
}
export const X = () => <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>;
export function Confirm({ text, yes, onYes, onNo }: { text: string; yes: string; onYes(): void; onNo(): void }) {
  const { t } = useI18n();
  return <Modal title={text} onClose={onNo}><div className="row end"><button type="button" className="btn ghost" onClick={onNo}>{t('ui.cancel')}</button><button type="button" className="btn danger" onClick={onYes}>{yes}</button></div></Modal>;
}
export const ErrorNote = ({ code, children }: { code?: string | null; children?: ReactNode }) => { const { err } = useI18n(); return code || children ? <p className="error" role="alert">{children ?? err(code!)}</p> : null; };
export function Load({ error, retry }: { error: string | null; retry(): void }) { const { t } = useI18n(); return error ? <div className="center-box"><ErrorNote code={error} /><button type="button" className="btn" onClick={retry}>{t('ui.retry')}</button></div> : <p className="center-box" role="status">{t('ui.loading')}</p>; }
export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) { const id = useId(); return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>; }
export function Select<T extends string | number>({ label, value, set, options }: { label: string; value: T; set(v: T): void; options: { v: T; label: string }[] }) {
  return <Field label={label}>{(id) => <select id={id} value={String(value)} onChange={(e) => set(options.find((o) => String(o.v) === e.target.value)!.v)}>{options.map((o) => <option key={String(o.v)} value={String(o.v)}>{o.label}</option>)}</select>}</Field>;
}
export function Timer({ secs, part, label }: { secs: number; part: number; label: string }) {
  return <div className={`timer ${secs <= 5 ? 'low' : ''}`} role="timer" aria-label={`${label}: ${secs}`}><svg viewBox="0 0 64 64" aria-hidden><circle cx="32" cy="32" r="27" /><circle cx="32" cy="32" r="27" className="run" pathLength={1} strokeDasharray={`${part} 1`} transform="rotate(-90 32 32)" /></svg><b>{secs}</b></div>;
}
