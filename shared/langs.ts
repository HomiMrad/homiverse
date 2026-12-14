import type { Lang } from './types.ts';

/**
 * Every language the player can choose. The list is limited by the fonts: Unbounded and
 * Onest carry Latin, Latin-Extended, Cyrillic and Vietnamese, so these all draw properly.
 * Greek, Arabic, Hebrew and the CJK languages would need a second font and are not here.
 *
 * `name` is the language's own name, so a player finds it without reading Czech first.
 * `locale` formats numbers. `full` marks a language whose player screens are translated;
 * the rest fall back to English where a text is missing, which the settings page says out loud.
 */
export interface LangInfo { id: Lang; name: string; locale: string; full: boolean }

export const LANGS: LangInfo[] = [
  { id: 'cs', name: 'Čeština', locale: 'cs-CZ', full: true },
  { id: 'en', name: 'English', locale: 'en-GB', full: true },
  { id: 'sk', name: 'Slovenčina', locale: 'sk-SK', full: true },
  { id: 'pl', name: 'Polski', locale: 'pl-PL', full: true },
  { id: 'uk', name: 'Українська', locale: 'uk-UA', full: true },
  { id: 'vi', name: 'Tiếng Việt', locale: 'vi-VN', full: true },
  { id: 'de', name: 'Deutsch', locale: 'de-DE', full: true },
  { id: 'ru', name: 'Русский', locale: 'ru-RU', full: true },
  { id: 'es', name: 'Español', locale: 'es-ES', full: false },
  { id: 'fr', name: 'Français', locale: 'fr-FR', full: false },
  { id: 'it', name: 'Italiano', locale: 'it-IT', full: false },
  { id: 'pt', name: 'Português', locale: 'pt-PT', full: false },
  { id: 'nl', name: 'Nederlands', locale: 'nl-NL', full: false },
  { id: 'hu', name: 'Magyar', locale: 'hu-HU', full: false },
  { id: 'ro', name: 'Română', locale: 'ro-RO', full: false },
  { id: 'hr', name: 'Hrvatski', locale: 'hr-HR', full: false },
  { id: 'sr', name: 'Српски', locale: 'sr-RS', full: false },
  { id: 'bg', name: 'Български', locale: 'bg-BG', full: false },
  { id: 'sl', name: 'Slovenščina', locale: 'sl-SI', full: false },
  { id: 'sv', name: 'Svenska', locale: 'sv-SE', full: false },
  { id: 'no', name: 'Norsk', locale: 'nb-NO', full: false },
  { id: 'da', name: 'Dansk', locale: 'da-DK', full: false },
  { id: 'fi', name: 'Suomi', locale: 'fi-FI', full: false },
  { id: 'tr', name: 'Türkçe', locale: 'tr-TR', full: false },
  { id: 'et', name: 'Eesti', locale: 'et-EE', full: false },
  { id: 'lv', name: 'Latviešu', locale: 'lv-LV', full: false },
  { id: 'lt', name: 'Lietuvių', locale: 'lt-LT', full: false },
];

export const LANG_IDS = LANGS.map((x) => x.id);
export const info = (id: Lang): LangInfo => LANGS.find((x) => x.id === id) ?? LANGS[0];
/** The language's own name, for "What is 'blue' in Polski?" and the settings list. */
export const langName = (id: Lang) => info(id).name;
export const isLang = (x: unknown): x is Lang => typeof x === 'string' && LANG_IDS.includes(x as Lang);
