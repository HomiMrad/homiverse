/**
 * Nickname moderation for Czech and English.
 * 1. The nickname is folded: diacritics, look-alike characters, separators and repeated letters are removed.
 * 2. STEMS match anywhere in the folded name. WORDS match only as a whole word, so "Bassist" or "Analog" stay allowed.
 */
const STEMS = [
  // Czech
  'kurv', 'pica', 'pico', 'picus', 'kokot', 'curak', 'mrdat', 'mrdk', 'zmrd', 'vymrd', 'jeba', 'zjeb', 'vyjeb', 'hovno', 'hoven', 'prdel',
  'debil', 'kreten', 'buzik', 'buzer', 'teplous', 'negr', 'cikan', 'cigan', 'sracka', 'srac', 'posran', 'vysrat', 'nasrat', 'devka', 'slapka',
  'sulin', 'kunda', 'kundo', 'idiot', 'blbec', 'retard', 'mongol', 'porno', 'sexi', 'honibrk', 'penis', 'vagin', 'prcat', 'soustat', 'chcipni', 'zabijse',
  // English
  'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'nigga', 'nigger', 'faggot', 'asshole', 'arsehole', 'bastard', 'whore', 'slut', 'pussy', 'wanker', 'dickhead',
  'motherf', 'bullsh', 'blowjob', 'handjob', 'hentai', 'rapist', 'pedofil', 'paedo', 'killyourself', 'suicide',
  // extremism
  'hitler', 'nazi', 'heilh', 'siegheil', 'isis', 'kkk', 'holocaust', 'holokaust', 'stalin', 'putin',
];
const WORDS = ['ass', 'dick', 'cock', 'fag', 'sex', 'cum', 'tit', 'tits', 'anal', 'anus', 'kys', 'hoe', 'rape', 'gay', 'lesba', 'homo', 'drogy', 'heroin', 'vul', 'vole', 'ser', 'ss', '88', '1488', 'smrt', 'pedo', 'pic', 'mrd', 'prd', 'wtf', 'stfu', 'nude', 'nudes', 'porn'];
const RESERVED = ['admin', 'administrator', 'moderator', 'ucitel', 'ucitelka', 'teacher', 'host', 'homiverse', 'system', 'spravce', 'reditel', 'reditelka', 'principal', 'support', 'podpora', 'panucitel', 'paniucitelka', 'official'];
/** Ordinary words that contain a blocked stem. */
const SAFE = ['sussex', 'essex', 'picolo', 'picollo', 'pikachu', 'mongolsko', 'picasso', 'crisis', 'isisek', 'tapico', 'epica', 'epicar', 'tropical', 'typical', 'topical', 'sedevka', 'odevka', 'devkalion', 'fuksie', 'fuksa', 'fukus', 'montenegro'];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', $: 's', '!': 'i', '|': 'i', '€': 'e', '+': 't' };
// Cyrillic and Greek letters that look Latin
const LOOKALIKE: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', к: 'k', і: 'i', в: 'b', н: 'h', т: 't', м: 'm', ο: 'o', α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', υ: 'u' };

const strip = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const look = (s: string) => [...s].map((c) => LOOKALIKE[c] ?? c).join('');
const leet = (s: string) => [...s].map((c) => LEET[c] ?? c).join('');
const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');
const letters = (s: string) => s.replace(/[^a-z]/g, '');

const STEMS_SQ = STEMS.map(squeeze);

export type NickError = 'nick_empty' | 'nick_long' | 'nick_chars' | 'nick_blocked' | 'nick_reserved';

export function checkNick(raw: unknown): { ok: true; nick: string } | { ok: false; error: NickError } {
  if (typeof raw !== 'string') return { ok: false, error: 'nick_empty' };
  const nick = raw.normalize('NFC').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim();
  if (!nick) return { ok: false, error: 'nick_empty' };
  if ([...nick].length > 16) return { ok: false, error: 'nick_long' };
  // names are letters, digits, spaces and a few separators; no links, emails or markup
  if (!/^[\p{L}\p{M}\p{N} _.\-!$@]+$/u.test(nick) || !/[\p{L}\p{N}]/u.test(nick)) return { ok: false, error: 'nick_chars' };
  if (/@.+\.|www\.|\.(com|cz|sk|net|org)\b|\d{7,}/i.test(nick)) return { ok: false, error: 'nick_chars' };

  const plain = look(strip(nick));
  const tokens = plain.split(/[^a-z0-9@$!|€+]+/).filter(Boolean);
  // a part made only of digits is read as that number, so 55 stays 55 and is not read as "ss"; 88 and 1488 are listed as numbers
  const wordForms = new Set(tokens.flatMap((t) => (/^\d+$/.test(t) ? [t] : [t, letters(t), letters(leet(t)), squeeze(letters(leet(t)))])).filter(Boolean));
  // "f u c k" and "a.s.s" – single letters joined together
  if (tokens.length > 1 && tokens.every((t) => t.length === 1)) wordForms.add(letters(leet(tokens.join(''))));

  let body = letters(leet(plain));
  let bodyPlain = letters(plain);
  for (const s of SAFE) { body = body.replaceAll(s, ' '); bodyPlain = bodyPlain.replaceAll(s, ' '); }
  const forms = [body, bodyPlain, squeeze(body), squeeze(bodyPlain)];
  if (STEMS.some((s) => forms[0].includes(s) || forms[1].includes(s)) || STEMS_SQ.some((s) => s.length > 2 && (forms[2].includes(s) || forms[3].includes(s)))) {
    return { ok: false, error: 'nick_blocked' };
  }
  if (WORDS.some((w) => wordForms.has(w))) return { ok: false, error: 'nick_blocked' };

  const whole = letters(leet(plain));
  if (RESERVED.some((r) => whole === r || wordForms.has(r) || (r.length >= 6 && whole.startsWith(r)))) return { ok: false, error: 'nick_reserved' };
  return { ok: true, nick };
}

/** Two nicknames that look the same in a room count as impersonation. "Ana" and "Anna", "Hráč 1" and "Hráč 11" stay different. */
export const nickKey = (nick: string) => look(strip(nick)).replace(/[^\p{L}\p{N}]/gu, '') || nick;
