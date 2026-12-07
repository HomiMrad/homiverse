/** 6th grade: negative numbers. The centre of the first release. */
import { ask, calc, choice, J, N, par, pl, T, truefalse, X, type Gen, type Rng, type TopicDef } from './kit.ts';

const S = { signed: true };
const nz = (r: Rng, a: number, b: number) => { let x = 0; while (!x) x = r.int(a, b); return x; };
const neg = (r: Rng, a: number, b: number) => -r.int(a, b);

const RULE = {
  add: T('Dvě záporná čísla sečteme bez znamének a před výsledek napíšeme minus.', 'Add the two negatives without their signs and put a minus in front.'),
  sub: T('Odečíst číslo znamená přičíst číslo opačné.', 'Subtracting a number means adding its opposite.'),
  mul: T('Stejná znaménka dávají plus, různá znaménka dávají minus.', 'Equal signs give plus, different signs give minus.'),
  mix: T('Dvě stejná znaménka vedle sebe dávají plus, dvě různá dávají minus.', 'Two equal signs next to each other give plus, two different ones give minus.'),
  order: T('Nejdřív závorky, potom násobení a dělení, nakonec sčítání a odčítání.', 'Brackets first, then multiplication and division, then addition and subtraction.'),
};

const missing = (op: '+' | '-' | '*' | '/', lo: number, hi: number, rule: typeof RULE.add): Gen => (r, k) => {
  let a = nz(r, lo, hi), x = nz(r, lo, hi);
  if (op === '+' && rule === RULE.add) { a = -Math.abs(a); x = -Math.abs(x); }
  if (op === '*' && a > 0 && x > 0) x = -x;
  if (op === '/') {
    // a : x = c with a whole result
    const c = nz(r, -9, 9); if (Math.abs(x) < 2) x = -3; if (x > 0 && c > 0) x = -x;
    const total = c * x;
    return ask(r, k, 'missing', J(T('Které číslo patří místo otazníku? ', 'Which number replaces the question mark? '), X(`${total} / ? = ${c}`)), x, J(rule, ' ', X(`${total} / ${par(x)} = ${c}`)), [-x, c], true);
  }
  const res = op === '+' ? a + x : op === '-' ? a - x : a * x;
  return ask(r, k, 'missing', J(T('Které číslo patří místo otazníku? ', 'Which number replaces the question mark? '), X(`${a} ${op} ? = ${res}`)), x, J(rule, ' ', X(`${a} ${op} ${par(x)} = ${res}`)), [-x, res, a + res].filter(Boolean), true);
};

const extreme = (lo: number, hi: number, dec = false): Gen => (r, k) => {
  const set = new Set<number>(); while (set.size < 4) set.add(dec ? r.int(lo * 10, hi * 10) / 10 : r.int(lo, hi));
  const v = [...set]; const max = k % 2 === 0; const ans = max ? Math.max(...v) : Math.min(...v);
  return choice(r, max ? 'max' : 'min', max ? T(`Které číslo je největší? (${X(v.join('; ')).cs})`, `Which number is the greatest? (${X(v.join('; ')).en})`) : T(`Které číslo je nejmenší? (${X(v.join('; ')).cs})`, `Which number is the smallest? (${X(v.join('; ')).en})`),
    N(ans), v.filter((x) => x !== ans).map(N),
    max ? T('Největší číslo leží na číselné ose nejvíc vpravo.', 'The greatest number lies furthest right on the number line.') : T('Nejmenší číslo leží na číselné ose nejvíc vlevo.', 'The smallest number lies furthest left on the number line.'));
};
const isLess = (lo: number, hi: number, dec = false): Gen => (r) => {
  const g = () => (dec ? r.int(lo * 10, hi * 10) / 10 : r.int(lo, hi));
  let a = g(), b = g(); while (a === b) b = g();
  const s = r.pick(['<', '>']);
  return truefalse('compare-tf', J(T('Platí? ', 'Is this true? '), X(`${a} ${s} ${b}`)), s === '<' ? a < b : a > b, J(T('Správně je: ', 'Correct: '), X(`${a} ${a < b ? '<' : '>'} ${b}`), T('. Menší číslo leží na ose víc vlevo.', '. The smaller number lies further left.')));
};
const sortThem = (lo: number, hi: number): Gen => (r) => {
  const set = new Set<number>(); while (set.size < 4) set.add(r.int(lo, hi));
  const v = [...set].sort((a, b) => a - b); const show = (x: number[]) => X(x.join(' < '));
  const given = X(r.shuffle(v).join('; '));
  const byAbs = [...v].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
  const sw = (i: number, j: number) => { const c = [...v]; [c[i], c[j]] = [c[j], c[i]]; return c; };
  return { ...choice(r, 'sorted', T('Ve které možnosti jsou čísla správně seřazená od nejmenšího po největší?' + ` (${given.cs})`, 'Which option orders the numbers correctly from smallest to greatest?' + ` (${given.en})`), show(v), [byAbs, sw(0, 1), sw(2, 3), sw(1, 2), [...v].reverse()].filter((c) => c.join() !== v.join()).map(show), J(T('Správné pořadí: ', 'Correct order: '), show(v))), extraTime: 10 };
};
const absolute: Gen = (r, k) => {
  const a = neg(r, 2, 60);
  return ask(r, k, 'abs', J(T('Jaká je absolutní hodnota čísla ', 'What is the absolute value of '), X(String(a)), '?'), -a, T('Absolutní hodnota je vzdálenost čísla od nuly, proto není nikdy záporná.', 'Absolute value is the distance from zero, so it is never negative.'), [a, 0], true);
};
const opposite: Gen = (r, k) => {
  const a = nz(r, -50, 50);
  return ask(r, k, 'opp', J(T('Které číslo je opačné k číslu ', 'What is the opposite of '), X(String(a)), '?'), -a, T('Opačná čísla jsou od nuly stejně daleko, ale na opačných stranách.', 'Opposite numbers are equally far from zero, on opposite sides.'), [a, 0, 1], true);
};
const countBetween: Gen = (r, k) => {
  const a = neg(r, 2, 12), b = r.int(1, 9);
  return ask(r, k, 'between', J(T('Kolik celých čísel leží mezi čísly ', 'How many whole numbers lie between '), X(String(a)), T(' a ', ' and '), X(String(b)), T('? (Krajní čísla nepočítej.)', '? (Do not count the two ends.)')), b - a - 1, `${b} - (${a}) - 1`, [b - a, b - a + 1, b + a]);
};

// number line
const move = (max: number): Gen => (r, k) => {
  const a = r.int(-max, max), d = r.int(2, max), right = r.next() < 0.5;
  const s = pl(d, 'krok', 'kroky', 'kroků');
  return ask(r, k, right ? 'line-right' : 'line-left', right
    ? T(`Stojíš na číselné ose na čísle ${N(a).cs}. Posuneš se o ${d} ${s} doprava. Na kterém čísle stojíš?`, `You stand at ${N(a).en} on the number line. You move ${d} steps to the right. Where are you now?`)
    : T(`Stojíš na číselné ose na čísle ${N(a).cs}. Posuneš se o ${d} ${s} doleva. Na kterém čísle stojíš?`, `You stand at ${N(a).en} on the number line. You move ${d} steps to the left. Where are you now?`),
    right ? a + d : a - d, right ? `${a} + ${d}` : `${a} - ${d}`, [right ? a - d : a + d], true);
};
const distance = (max: number): Gen => (r, k) => {
  const a = neg(r, 1, max); let b = r.int(-max, max); while (b === a) b = r.int(-max, max);
  return ask(r, k, 'line-dist', J(T('Jaká je na číselné ose vzdálenost mezi čísly ', 'What is the distance on the number line between '), X(String(a)), T(' a ', ' and '), X(String(b)), '?'), Math.abs(a - b), `${Math.max(a, b)} - ${par(Math.min(a, b))}`, [Math.abs(a + b)]);
};
const middle: Gen = (r, k) => {
  const m = r.int(-12, 6), d = r.int(2, 9);
  return ask(r, k, 'line-mid', J(T('Které číslo leží na číselné ose přesně uprostřed mezi čísly ', 'Which number lies exactly halfway between '), X(String(m - d)), T(' a ', ' and '), X(String(m + d)), '?'), m, `(${m - d} + ${par(m + d)}) / 2`, [-m, d, m + 1, m - 1], true);
};
const twoMoves: Gen = (r, k) => {
  const a = r.int(-15, 10), b = r.int(5, 25), c = r.int(5, 25);
  return ask(r, k, 'line-two', T(`Začneš na čísle ${N(a).cs}, posuneš se o ${b} doleva a pak o ${c} doprava. Na kterém čísle skončíš?`, `You start at ${N(a).en}, move ${b} to the left and then ${c} to the right. Where do you end?`), a - b + c, `${a} - ${b} + ${c}`, [a + b - c, a - b - c], true);
};
const side: Gen = (r) => {
  let a = r.int(-20, 5), b = r.int(-20, 5); while (a === b) b = r.int(-20, 5);
  return truefalse('line-side', T(`Číslo ${N(a).cs} leží na číselné ose vlevo od čísla ${N(b).cs}.`, `The number ${N(a).en} lies to the left of ${N(b).en} on the number line.`), a < b, J(T('Vlevo leží vždy menší číslo: ', 'The smaller number is always on the left: '), X(`${Math.min(a, b)} < ${Math.max(a, b)}`)));
};
const scale: Gen = (r, k) => {
  const s = r.pick([2, 5, 10]), n = r.int(3, 9);
  return ask(r, k, 'line-scale', T(`Na číselné ose je jeden dílek ${s}. Které číslo najdeš ${n} ${pl(n, 'dílek', 'dílky', 'dílků')} vlevo od nuly?`, `On a number line one mark equals ${s}. Which number is ${n} marks to the left of zero?`), -s * n, `-${s} * ${n}`, [-n, -s - n], true);
};

// word problems
type W = Gen;
const tempUp: W = (r, k) => { const a = neg(r, 2, 15), d = r.int(3, 18); return ask(r, k, 'w-up', T(`Ráno bylo ${N(a).cs} °C. Do poledne se oteplilo o ${d} °C. Kolik stupňů bylo v poledne?`, `In the morning it was ${N(a).en} °C. By noon it got ${d} °C warmer. What was the temperature at noon?`), a + d, `${a} + ${d}`, [a - d], true); };
const tempDown: W = (r, k) => { const a = r.int(-5, 9), d = r.int(4, 16); return ask(r, k, 'w-down', T(`Večer bylo ${N(a).cs} °C. Přes noc se ochladilo o ${d} °C. Kolik stupňů bylo ráno?`, `In the evening it was ${N(a).en} °C. Overnight it got ${d} °C colder. What was the temperature in the morning?`), a - d, `${a} - ${d}`, [a + d], true); };
const lift: W = (r, k) => { const a = neg(r, 1, 4), d = r.int(3, 11); return ask(r, k, 'w-up', T(`Výtah stojí v patře ${N(a).cs}. Vyjede o ${d} ${pl(d, 'patro', 'patra', 'pater')} nahoru. Ve kterém patře zastaví?`, `A lift is on floor ${N(a).en}. It goes up ${d} floors. On which floor does it stop?`), a + d, `${a} + ${d}`, [a - d, d], true); };
const diver: W = (r, k) => { const a = neg(r, 3, 18), d = r.int(2, 15); return ask(r, k, 'w-down', T(`Potápěč je ve výšce ${N(a).cs} m vzhledem k hladině. Klesne o dalších ${d} m. V jaké výšce je teď?`, `A diver is at ${N(a).en} m relative to the surface. He goes down another ${d} m. At what height is he now?`), a - d, `${a} - ${d}`, [a + d], true); };
const tempDiff: W = (r, k) => { const a = neg(r, 3, 20), b = r.int(2, 25); return ask(r, k, 'w-diff', T(`Na horách bylo ${N(a).cs} °C, v údolí ${b} °C. O kolik stupňů bylo v údolí tepleji?`, `In the mountains it was ${N(a).en} °C, in the valley ${b} °C. How many degrees warmer was the valley?`), b - a, `${b} - (${a})`, [b + a]); };
const debt: W = (r, k) => { const a = -10 * r.int(5, 30), d = 10 * r.int(8, 60); return ask(r, k, 'w-up', T(`Stav herního účtu je ${N(a).cs} mincí. Hráč na něj vloží ${d} mincí. Jaký je nový stav účtu?`, `A game account shows ${N(a).en} coins. The player adds ${d} coins. What does the account show now?`), a + d, `${a} + ${d}`, [a - d], true); };
const submarine: W = (r, k) => { const a = -10 * r.int(8, 25), u = 10 * r.int(2, 7), d = 10 * r.int(3, 12); return ask(r, k, 'w-updown', T(`Ponorka je ve výšce ${N(a).cs} m. Vystoupá o ${u} m a pak klesne o ${d} m. V jaké výšce je?`, `A submarine is at ${N(a).en} m. It rises ${u} m and then sinks ${d} m. At what height is it?`), a + u - d, `${a} + ${u} - ${d}`, [a - u + d, a + u + d], true); };
const hourly: W = (r, k) => { const d = r.int(2, 5), h = r.int(3, 8); return ask(r, k, 'w-hourly', T(`Teplota klesá každou hodinu o ${d} °C. O půlnoci bylo 0 °C. Kolik stupňů bude za ${h} ${pl(h, 'hodinu', 'hodiny', 'hodin')}?`, `The temperature drops by ${d} °C every hour. At midnight it was 0 °C. What will it be after ${h} hours?`), -d * h, `-${d} * ${h}`, [-d - h], true); };
const quizPts: W = (r, k) => { const g = r.int(3, 9), b = r.int(4, 12); return ask(r, k, 'w-points', T(`Za správnou odpověď jsou 3 body, za špatnou −2 body. Ema měla správných odpovědí ${g} a špatných ${b}. Kolik má bodů?`, `A right answer gives 3 points, a wrong one −2 points. Ema had ${g} right and ${b} wrong answers. How many points does she have?`), 3 * g - 2 * b, `3 * ${g} + (-2) * ${b}`, [3 * g + 2 * b, g - b], true); };
const average: W = (r, k) => {
  const m = neg(r, 1, 6), a = r.int(1, 5), b = r.int(1, 5); const t = [m - a, m + a + b, m - b];
  return ask(r, k, 'w-avg', T(`Tři dny po sobě bylo ráno ${N(t[0]).cs} °C, ${N(t[1]).cs} °C a ${N(t[2]).cs} °C. Jaká byla průměrná ranní teplota ve stupních?`, `On three days the morning temperatures were ${N(t[0]).en} °C, ${N(t[1]).en} °C and ${N(t[2]).en} °C. What was the average in degrees?`), m, `(${t[0]} + ${par(t[1])} + ${par(t[2])}) / 3`, [-m, t[0] + t[1] + t[2]], true);
};
const share: W = (r, k) => { const n = r.int(3, 6), e = 10 * r.int(4, 15); return ask(r, k, 'w-share', T(`Parta má společný stav účtu ${N(-n * e).cs} Kč a rozdělí si ho rovným dílem. Je jich ${n}. Jaký stav připadne na jednoho?`, `A group has a shared balance of ${N(-n * e).en} CZK and splits it equally. There are ${n} of them. What balance does each get?`), -e, `-${n * e} / ${n}`, [e], true); };
const expedition: W = (r, k) => { const a = neg(r, 12, 30), u = r.int(2, 4), h = r.int(3, 6), d = r.int(5, 14); return ask(r, k, 'w-exped', T(`Na polární stanici bylo ${N(a).cs} °C. Potom se ${h} ${pl(h, 'hodinu', 'hodiny', 'hodin')} oteplovalo o ${u} °C za hodinu a nakonec se ochladilo o ${d} °C. Kolik stupňů je teď?`, `At a polar station it was ${N(a).en} °C. Then for ${h} hours it warmed by ${u} °C per hour and finally cooled by ${d} °C. What is the temperature now?`), a + h * u - d, `${a} + ${h} * ${u} - ${d}`, [a + h + u - d, a - h * u - d], true); };
const before: W = (r, k) => { const now = r.int(-9, 4), d = r.int(5, 15); return ask(r, k, 'w-before', T(`Teplota klesla o ${d} °C a teď je ${N(now).cs} °C. Kolik stupňů bylo předtím?`, `The temperature dropped by ${d} °C and now it is ${N(now).en} °C. What was it before?`), now + d, `${now} + ${d}`, [now - d], true); };

const mulSigns: Gen = (r) => {
  const n = r.int(3, 7); const product = n % 2 === 0;
  const claimPositive = r.next() < 0.5;
  return truefalse('sign-count', T(`Součin ${n} záporných čísel je ${claimPositive ? 'kladný' : 'záporný'}.`, `The product of ${n} negative numbers is ${claimPositive ? 'positive' : 'negative'}.`), claimPositive === product, T('Sudý počet záporných činitelů dává kladný součin, lichý počet záporný.', 'An even number of negative factors gives a positive product, an odd number a negative one.'));
};
const d1 = (r: Rng, a: number, b: number) => r.int(a * 10, b * 10) / 10;
const quot = (r: Rng, lo: number, hi: number, q: number) => { const b = nz(r, lo, hi) || 2, c = nz(r, -q, q); return Math.abs(b) < 2 || (b > 0 && c > 0) ? null : `${b * c} / ${par(b)}`; };
const retry = (f: (r: Rng) => string | null) => (r: Rng) => { for (;;) { const s = f(r); if (s) return s; } };

export const negativeTopics: TopicDef[] = [
  {
    grade: 6, split: true, name: T('Sčítání záporných čísel', 'Adding negative numbers'), desc: T('Sčítáme záporná čísla mezi sebou.', 'Adding negative numbers together.'),
    easy: [calc((r) => `${neg(r, 1, 10)} + ${par(neg(r, 1, 10))}`, RULE.add, S)],
    medium: [calc((r) => `${neg(r, 11, 60)} + ${par(neg(r, 11, 60))}`, RULE.add, S), calc((r) => `${neg(r, 2, 15)} + ${par(neg(r, 2, 15))} + ${par(neg(r, 2, 15))}`, RULE.add, S), missing('+', -20, 20, RULE.add)],
    hard: [calc((r) => `${neg(r, 120, 600)} + ${par(neg(r, 120, 399))}`, RULE.add, S), calc((r) => `${-d1(r, 1, 12)} + ${par(-d1(r, 1, 12))}`, RULE.add, S), calc((r) => `${neg(r, 15, 60)} + ${par(neg(r, 15, 60))} + ${par(neg(r, 15, 60))}`, RULE.add, S), missing('+', -90, -20, RULE.add)],
  },
  {
    grade: 6, split: true, name: T('Odčítání záporných čísel', 'Subtracting negative numbers'), desc: T('Minus a minus dává plus.', 'Minus a minus makes a plus.'),
    easy: [calc((r) => `${r.int(0, 10)} - ${par(neg(r, 1, 10))}`, RULE.sub, S), calc((r) => `${neg(r, 1, 10)} - ${par(neg(r, 1, 10))}`, RULE.sub, S)],
    medium: [calc((r) => `${neg(r, 11, 50)} - ${par(neg(r, 11, 50))}`, RULE.sub, S), calc((r) => `${neg(r, 2, 15)} - ${par(neg(r, 2, 15))} - ${par(neg(r, 2, 15))}`, RULE.sub, S), missing('-', -20, -2, RULE.sub)],
    hard: [calc((r) => `${neg(r, 100, 500)} - ${par(neg(r, 100, 500))}`, RULE.sub, S), calc((r) => `${-d1(r, 1, 12)} - ${par(-d1(r, 1, 12))}`, RULE.sub, S), calc((r) => `${neg(r, 5, 40)} - (${neg(r, 5, 30)} - ${par(neg(r, 5, 30))})`, RULE.sub, S), missing('-', -90, -20, RULE.sub)],
  },
  {
    grade: 6, split: true, name: T('Násobení záporných čísel', 'Multiplying negative numbers'), desc: T('Pravidla pro znaménka při násobení.', 'Sign rules for multiplication.'),
    easy: [calc((r) => (r.next() < 0.5 ? `${neg(r, 2, 10)} * ${r.int(2, 10)}` : `${r.int(2, 10)} * ${par(neg(r, 2, 10))}`), RULE.mul, S), calc((r) => `${neg(r, 1, 10)} * ${par(neg(r, 2, 10))}`, RULE.mul, S)],
    medium: [calc((r) => `${neg(r, 11, 25)} * ${par(nz(r, -9, 9))}`, RULE.mul, S), calc((r) => `${neg(r, 2, 6)} * ${par(nz(r, -5, 5))} * ${par(neg(r, 2, 5))}`, RULE.mul, S), missing('*', -12, 12, RULE.mul), mulSigns],
    hard: [calc((r) => `${neg(r, 12, 35)} * ${par(neg(r, 11, 25))}`, RULE.mul, S), calc((r) => `${neg(r, 2, 5)} * ${par(neg(r, 2, 5))} * ${par(neg(r, 2, 5))} * ${par(nz(r, -4, 4))}`, RULE.mul, S), calc((r) => `${-d1(r, 1, 6)} * ${par(nz(r, -9, 9))}`, RULE.mul, S), missing('*', -25, 25, RULE.mul)],
  },
  {
    grade: 6, split: true, name: T('Dělení záporných čísel', 'Dividing negative numbers'), desc: T('Pravidla pro znaménka při dělení.', 'Sign rules for division.'),
    easy: [calc(retry((r) => quot(r, -10, 10, 10)), RULE.mul, S)],
    medium: [calc(retry((r) => quot(r, -12, 12, 25)), RULE.mul, S), calc((r) => { const b = neg(r, 2, 6), c = neg(r, 2, 6), d = nz(r, -9, 9); return `${b * c * d} / ${par(b)} / ${par(c)}`; }, RULE.mul, S), missing('/', -12, 12, RULE.mul)],
    hard: [calc(retry((r) => quot(r, -25, -11, 40)), RULE.mul, S), calc((r) => { const b = neg(r, 2, 9), c = d1(r, 1, 9); return `${Math.round(b * c * 10) / 10} / ${par(b)}`; }, RULE.mul, S), calc((r) => { const b = neg(r, 3, 12), q = nz(r, -12, 12), c = neg(r, 2, 6); return `${b * q} / ${par(b)} * ${par(c)}`; }, T('Násobení a dělení počítáme zleva doprava.', 'Multiply and divide from left to right.'), S), missing('/', -25, 25, RULE.mul)],
  },
  {
    grade: 6, split: true, name: T('Sčítání a odčítání kladných a záporných čísel', 'Adding and subtracting positive and negative numbers'), desc: T('Kladná a záporná čísla v jednom příkladu.', 'Positive and negative numbers in one calculation.'),
    easy: [calc((r) => `${neg(r, 1, 12)} + ${r.int(1, 12)}`, RULE.mix, S), calc((r) => `${r.int(1, 9)} - ${r.int(10, 20)}`, RULE.mix, S), calc((r) => `${r.int(2, 15)} + ${par(neg(r, 2, 15))}`, RULE.mix, S)],
    medium: [calc((r) => `${neg(r, 10, 40)} + ${r.int(10, 60)} - ${r.int(5, 30)}`, RULE.mix, S), calc((r) => `${r.int(5, 25)} - ${par(neg(r, 5, 25))} + ${par(neg(r, 5, 25))}`, RULE.mix, S), missing('+', -25, 25, RULE.mix)],
    hard: [calc((r) => `${neg(r, 20, 90)} - ${par(neg(r, 20, 90))} + ${r.int(10, 60)} - ${r.int(30, 99)}`, RULE.mix, S), calc((r) => `${r.int(5, 30)} - (${r.int(5, 30)} - ${r.int(31, 70)}) + ${par(neg(r, 5, 40))}`, RULE.order, S), calc((r) => `${-d1(r, 1, 15)} + ${d1(r, 1, 15)} - ${par(-d1(r, 1, 9))}`, RULE.mix, S), missing('-', -80, 80, RULE.mix)],
  },
  {
    grade: 6, split: true, name: T('Kombinované příklady se zápornými čísly', 'Mixed calculations with negative numbers'), desc: T('Všechny početní operace dohromady.', 'All operations together.'),
    easy: [calc((r) => `${neg(r, 2, 6)} * ${r.int(2, 6)} + ${r.int(1, 12)}`, RULE.order, S), calc((r) => { const b = r.int(2, 6); return `${-b * r.int(2, 8)} / ${b} - ${r.int(1, 9)}`; }, RULE.order, S), calc((r) => `${r.int(1, 12)} + ${r.int(2, 5)} * ${par(neg(r, 2, 6))}`, RULE.order, S)],
    medium: [calc((r) => `${neg(r, 2, 9)} * ${par(neg(r, 2, 9))} - ${r.int(10, 60)}`, RULE.order, S), calc((r) => `(${neg(r, 2, 12)} + ${r.int(2, 12)}) * ${par(neg(r, 2, 8))}`, RULE.order, S), calc((r) => { const b = neg(r, 2, 8); return `${r.int(2, 20)} - ${b * nz(r, -9, 9)} / ${par(b)}`.replace(/- (-\d+)/, '- ($1)'); }, RULE.order, S)],
    hard: [calc((r) => `${neg(r, 2, 8)} * (${r.int(2, 9)} - ${r.int(10, 18)}) + ${par(neg(r, 10, 40))}`, RULE.order, S), calc((r) => { const b = neg(r, 2, 8), q = nz(r, -9, 9); return `${b * q} / ${par(b)} - ${r.int(2, 9)} * ${par(neg(r, 2, 9))}`; }, RULE.order, S), calc((r) => `(${neg(r, 3, 12)} - ${par(neg(r, 3, 12))}) * (${r.int(1, 6)} - ${r.int(7, 12)})`, RULE.order, S), calc((r) => { const b = r.int(2, 6), x = r.int(3, 12); return `(${-b * 5 - x} + ${x}) / ${b} * ${par(neg(r, 2, 7))}`; }, RULE.order, S)],
  },
  {
    grade: 6, split: true, name: T('Porovnávání záporných čísel', 'Comparing negative numbers'), desc: T('Větší, menší, absolutní hodnota a řazení.', 'Greater, smaller, absolute value and ordering.'),
    easy: [extreme(-12, 5), isLess(-12, 8), opposite],
    medium: [extreme(-60, -5), isLess(-99, -10), absolute, sortThem(-12, 8)],
    hard: [extreme(-9, -1, true), isLess(-9, 0, true), sortThem(-99, 20), countBetween],
  },
  {
    grade: 6, split: true, name: T('Číselná osa', 'The number line'), desc: T('Pohyb, vzdálenost a poloha čísel na ose.', 'Moves, distances and positions on the number line.'),
    easy: [move(8), side, distance(6)], medium: [move(25), distance(25), scale], hard: [middle, twoMoves, distance(90)],
  },
  {
    grade: 6, split: true, name: T('Slovní úlohy se zápornými čísly', 'Word problems with negative numbers'), desc: T('Teplota, výtah, potápění, účty a body.', 'Temperature, lifts, diving, accounts and points.'),
    easy: [tempUp, tempDown, lift, diver], medium: [tempDiff, debt, submarine, hourly, before], hard: [quizPts, average, share, expedition],
  },
];
