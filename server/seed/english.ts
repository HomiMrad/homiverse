import type { Difficulty, L, Lang } from '../../shared/types.ts';
import { Rng, T, type SeedQuestion, type SeedQuiz, type SeedTopic } from './kit.ts';

/** One word in every language we can offer it in. Czech and English are required, as everywhere. */
type Word = { cs: string; en: string } & Partial<Record<Lang, string>>;

const TIME: Record<Difficulty, number> = { easy: 20, medium: 30, hard: 45 };

/**
 * Colours in the languages a Czech classroom actually holds, plus the big western ones. A player
 * can only be asked to translate into a language present in EVERY word here, because a missing one
 * would fall back to English and ask for "blue" in English. The room works that set out from the
 * options, so adding a language to all ten words is all it takes to offer it.
 */
const COLOURS: Word[] = [
  { en: 'blue', cs: 'modrá', sk: 'modrá', pl: 'niebieski', uk: 'синій', ru: 'синий', vi: 'xanh dương', de: 'blau', es: 'azul', fr: 'bleu', it: 'blu', pt: 'azul', nl: 'blauw' },
  { en: 'green', cs: 'zelená', sk: 'zelená', pl: 'zielony', uk: 'зелений', ru: 'зелёный', vi: 'xanh lá', de: 'grün', es: 'verde', fr: 'vert', it: 'verde', pt: 'verde', nl: 'groen' },
  { en: 'red', cs: 'červená', sk: 'červená', pl: 'czerwony', uk: 'червоний', ru: 'красный', vi: 'đỏ', de: 'rot', es: 'rojo', fr: 'rouge', it: 'rosso', pt: 'vermelho', nl: 'rood' },
  { en: 'yellow', cs: 'žlutá', sk: 'žltá', pl: 'żółty', uk: 'жовтий', ru: 'жёлтый', vi: 'vàng', de: 'gelb', es: 'amarillo', fr: 'jaune', it: 'giallo', pt: 'amarelo', nl: 'geel' },
  { en: 'black', cs: 'černá', sk: 'čierna', pl: 'czarny', uk: 'чорний', ru: 'чёрный', vi: 'đen', de: 'schwarz', es: 'negro', fr: 'noir', it: 'nero', pt: 'preto', nl: 'zwart' },
  { en: 'white', cs: 'bílá', sk: 'biela', pl: 'biały', uk: 'білий', ru: 'белый', vi: 'trắng', de: 'weiß', es: 'blanco', fr: 'blanc', it: 'bianco', pt: 'branco', nl: 'wit' },
  { en: 'brown', cs: 'hnědá', sk: 'hnedá', pl: 'brązowy', uk: 'коричневий', ru: 'коричневый', vi: 'nâu', de: 'braun', es: 'marrón', fr: 'marron', it: 'marrone', pt: 'castanho', nl: 'bruin' },
  { en: 'orange', cs: 'oranžová', sk: 'oranžová', pl: 'pomarańczowy', uk: 'помаранчевий', ru: 'оранжевый', vi: 'cam', de: 'orange', es: 'naranja', fr: 'orange', it: 'arancione', pt: 'laranja', nl: 'oranje' },
  { en: 'pink', cs: 'růžová', sk: 'ružová', pl: 'różowy', uk: 'рожевий', ru: 'розовый', vi: 'hồng', de: 'rosa', es: 'rosa', fr: 'rose', it: 'rosa', pt: 'rosa', nl: 'roze' },
  { en: 'grey', cs: 'šedá', sk: 'sivá', pl: 'szary', uk: 'сірий', ru: 'серый', vi: 'xám', de: 'grau', es: 'gris', fr: 'gris', it: 'grigio', pt: 'cinzento', nl: 'grijs' },
];

/** Every language a word list covers, so the explanation can be written in each of them. */
const covered = (ws: Word[]): Lang[] => (Object.keys(ws[0]) as Lang[]).filter((k) => ws.every((w) => w[k]));

/**
 * A translation question. The text is only the English word; the bar above it on the player's
 * phone names the language they answer in, which keeps the sentence out of 27 grammars.
 */
function translation(r: Rng, right: Word, pool: Word[], difficulty: Difficulty): SeedQuestion {
  const wrong = r.shuffle(pool.filter((w) => w !== right)).slice(0, 3);
  const options = r.shuffle([right, ...wrong]) as L[];
  const langs = covered(pool);
  const explanation = Object.fromEntries(langs.map((k) => [k, `${right.en} = ${right[k]}`])) as L;
  return {
    tag: 'translate', type: 'choice', text: T(right.en, right.en),
    data: { options, correct: options.indexOf(right as L), translate: 'en' },
    explanation, difficulty, timeLimit: TIME[difficulty],
  };
}

/** A plain four-option question whose sentence is the English being tested, the same in every language. */
function en4(r: Rng, sentence: string, right: string, wrong: string[], why: L, difficulty: Difficulty): SeedQuestion {
  const all = [right, ...wrong.slice(0, 3)];
  if (new Set(all).size !== 4) throw new Error(`Repeated or missing option: ${sentence} (${all.join(', ')})`);
  const options = r.shuffle(all).map((x) => T(x, x));
  const correct = options.findIndex((o) => o.en === right);
  return { tag: 'en', type: 'choice', text: T(sentence, sentence), data: { options, correct }, explanation: why, difficulty, timeLimit: TIME[difficulty] };
}

/** Grade 6 English, the year the plan starts with because this class tests it first. */
export function buildEnglish(): SeedTopic[] {
  const r = new Rng(7001);

  const colours: SeedQuiz = {
    title: T('Barvy: překlad', 'Colours: translation'), difficulty: 'easy', featured: true,
    description: T('Přelož anglickou barvu do svého jazyka. Funguje ve 13 jazycích.', 'Translate the English colour into your own language. Works in 13 languages.'),
    questions: COLOURS.map((w) => translation(r, w, COLOURS, 'easy')),
  };

  const regular: SeedQuiz = {
    title: T('Minulý čas: pravidelná slovesa', 'Past simple: regular verbs'), difficulty: 'easy',
    description: T('Koncovka -ed a kdy se zdvojuje souhláska.', 'The -ed ending, and when a consonant doubles.'),
    questions: [
      en4(r, 'We ___ football yesterday.', 'played', ['play', 'plays', 'playing'], T('Minulý čas pravidelných sloves: play + ed.', 'Past simple of regular verbs: play + ed.'), 'easy'),
      en4(r, 'stop → past tense:', 'stopped', ['stoped', 'stopt', 'stoping'], T('Krátká samohláska před koncovou souhláskou, proto se p zdvojuje.', 'A short vowel before the final consonant, so the p doubles.'), 'easy'),
      en4(r, 'She ___ TV last night.', 'watched', ['watch', 'watchs', 'watching'], T('watch + ed = watched.', 'watch + ed = watched.'), 'easy'),
      en4(r, 'They ___ in the park on Sunday.', 'walked', ['walk', 'walken', 'walking'], T('walk + ed = walked.', 'walk + ed = walked.'), 'easy'),
      en4(r, 'study → past tense:', 'studied', ['studyed', 'studed', 'studying'], T('Po souhlásce se y mění na i: study → studied.', 'After a consonant, y becomes i: study → studied.'), 'medium'),
      en4(r, 'I ___ my homework before dinner.', 'finished', ['finish', 'finishs', 'finishing'], T('finish + ed = finished.', 'finish + ed = finished.'), 'easy'),
      en4(r, 'The film ___ at nine.', 'started', ['start', 'startd', 'starting'], T('start + ed = started.', 'start + ed = started.'), 'easy'),
      en4(r, 'plan → past tense:', 'planned', ['planed', 'plant', 'planing'], T('Krátká samohláska, proto se n zdvojuje.', 'A short vowel, so the n doubles.'), 'medium'),
    ],
  };

  const irregular: SeedQuiz = {
    title: T('Minulý čas: nepravidelná slovesa', 'Past simple: irregular verbs'), difficulty: 'medium',
    description: T('Slovesa, která se musíš naučit zpaměti.', 'The verbs you have to learn by heart.'),
    questions: [
      en4(r, 'I ___ a new phone last week.', 'bought', ['buyed', 'buy', 'buys'], T('buy – bought – bought.', 'buy – bought – bought.'), 'medium'),
      en4(r, 'They ___ to the cinema on Friday.', 'went', ['goed', 'go', 'gone'], T('go – went – gone. V minulém čase je went.', 'go – went – gone. The past simple is went.'), 'medium'),
      en4(r, 'She ___ her keys yesterday.', 'lost', ['losed', 'loose', 'losted'], T('lose – lost – lost.', 'lose – lost – lost.'), 'medium'),
      en4(r, 'We ___ pizza for dinner.', 'ate', ['eated', 'eat', 'eaten'], T('eat – ate – eaten. V minulém čase je ate.', 'eat – ate – eaten. The past simple is ate.'), 'medium'),
      en4(r, 'He ___ me the truth.', 'told', ['telled', 'tell', 'telt'], T('tell – told – told.', 'tell – told – told.'), 'medium'),
      en4(r, 'The baby ___ all night.', 'slept', ['sleeped', 'sleep', 'slepped'], T('sleep – slept – slept.', 'sleep – slept – slept.'), 'medium'),
      en4(r, 'I ___ my grandma on Sunday.', 'saw', ['seed', 'seen', 'see'], T('see – saw – seen. V minulém čase je saw.', 'see – saw – seen. The past simple is saw.'), 'medium'),
      en4(r, 'She ___ a letter to her friend.', 'wrote', ['writed', 'written', 'write'], T('write – wrote – written. V minulém čase je wrote.', 'write – wrote – written. The past simple is wrote.'), 'medium'),
    ],
  };

  const participle: SeedQuiz = {
    title: T('Třetí tvar slovesa', 'Past participle: the three verb forms'), difficulty: 'hard',
    description: T('Třetí tvar, který potřebuješ pro předpřítomný čas.', 'The third form, which you need for the present perfect.'),
    questions: [
      en4(r, 'write – wrote – ___', 'written', ['wrote', 'writed', 'writen'], T('write – wrote – written.', 'write – wrote – written.'), 'hard'),
      en4(r, 'break – broke – ___', 'broken', ['breaked', 'broke', 'braken'], T('break – broke – broken.', 'break – broke – broken.'), 'hard'),
      en4(r, 'Which line is correct?', 'go – went – gone', ['go – goed – gone', 'go – went – went', 'go – gone – went'], T('go – went – gone.', 'go – went – gone.'), 'hard'),
      en4(r, 'I have ___ my homework.', 'done', ['did', 'do', 'doing'], T('Po have stojí třetí tvar: done.', 'After have comes the third form: done.'), 'hard'),
      en4(r, 'She has ___ to Paris twice.', 'been', ['was', 'be', 'being'], T('be – was – been. Po has stojí been.', 'be – was – been. After has comes been.'), 'hard'),
      en4(r, 'take – took – ___', 'taken', ['tooked', 'took', 'takken'], T('take – took – taken.', 'take – took – taken.'), 'hard'),
      en4(r, 'We have ___ the film already.', 'seen', ['saw', 'see', 'seed'], T('see – saw – seen. Po have stojí seen.', 'see – saw – seen. After have comes seen.'), 'hard'),
      en4(r, 'eat – ate – ___', 'eaten', ['eated', 'ate', 'eating'], T('eat – ate – eaten.', 'eat – ate – eaten.'), 'hard'),
    ],
  };

  const hello: SeedQuiz = {
    title: T('Konverzace: pozdravy a představení', 'Conversation: greetings and introductions'), difficulty: 'easy', featured: true,
    description: T('Co odpovědět, když tě někdo pozdraví nebo představí.', 'What to say when somebody greets you or introduces you.'),
    questions: [
      en4(r, '"Meet my friend Tom."', 'Nice to meet you.', ['See you.', 'Good luck.', 'Nice to see.'], T('Při seznámení se říká Nice to meet you.', 'When you first meet somebody you say Nice to meet you.'), 'easy'),
      en4(r, '"I have to go now." You say:', 'It was nice talking to you.', ['Nice to meet you.', 'How do you do?', 'Welcome.'], T('Při loučení po rozhovoru.', 'This is how you end a conversation.'), 'easy'),
      en4(r, 'It is eight in the morning. You say:', 'Good morning!', ['Good night!', 'Good evening!', 'Goodbye!'], T('Ráno se zdraví Good morning.', 'In the morning you say Good morning.'), 'easy'),
      en4(r, 'It is 6 p.m. and you meet your teacher. You say:', 'Good evening.', ['Good morning.', 'Good night.', 'Good afternoon.'], T('Po šesté večer se říká Good evening. Good night je až na rozloučenou před spaním.', 'After six in the evening you say Good evening. Good night is only for leaving at bedtime.'), 'medium'),
      en4(r, '"How are you?"', 'Not bad, thanks. And you?', ['I am fifty.', 'I am Tom.', 'Yes, please.'], T('Otázka se ptá, jak se máš, ne kolik ti je.', 'The question asks how you feel, not how old you are.'), 'easy'),
      en4(r, '"Hi! I am Tom. What is your name?"', 'I am Anna. Nice to meet you.', ['I am nine.', 'Yes, I am Tom.', 'It is blue.'], T('Odpovídáš svým jménem.', 'You answer with your own name.'), 'easy'),
      en4(r, 'Which greeting is formal?', 'How do you do?', ['Hiya!', 'Yo!', 'What is up?'], T('How do you do? se používá při formálním seznámení.', 'How do you do? belongs to a formal introduction.'), 'medium'),
      en4(r, '"Have a nice weekend!"', 'Thanks, you too!', ['Good morning!', 'I am fine.', 'My name is Eva.'], T('Přání se vrací zpět.', 'You wish the same back.'), 'easy'),
    ],
  };

  const weekend: SeedQuiz = {
    title: T('Konverzace: povídání o sobě', 'Conversation: talking about yourself'), difficulty: 'medium', featured: true,
    description: T('Víkend, volný čas a odkud jsi, v minulém čase.', 'Your weekend, your free time and where you are from, in the past tense.'),
    questions: [
      en4(r, '"What did you do last weekend?"', 'I visited my grandma.', ['I visit my grandma.', 'I will visited my grandma.', 'I visiting my grandma.'], T('Otázka je v minulém čase, odpověď taky: visited.', 'The question is in the past, so the answer is too: visited.'), 'medium'),
      en4(r, '"Where are you from?"', 'I am from Brno.', ['I am nine.', 'I am Anna.', 'I am fine.'], T('Otázka se ptá na místo.', 'The question asks about a place.'), 'easy'),
      en4(r, '"How was your weekend?"', 'It was great, thanks!', ['I am fine.', 'Yes, I am.', 'It is Monday.'], T('Otázka je v minulém čase, proto It was.', 'The question is in the past, so It was.'), 'medium'),
      en4(r, 'What do you like doing in your free time?', 'I like drawing.', ['I am ten.', 'Yes, I do.', 'It is Monday.'], T('Po like stojí sloveso s -ing.', 'After like comes a verb with -ing.'), 'easy'),
      en4(r, 'I met him two days ___.', 'ago', ['before', 'last', 'past'], T('ago se pojí s dobou, která uplynula: two days ago.', 'ago goes with a length of time that has passed: two days ago.'), 'medium'),
      en4(r, 'We went there ___ summer.', 'last', ['ago', 'before', 'past'], T('last summer = minulé léto.', 'last summer means the summer before this one.'), 'medium'),
      en4(r, '"Tell me about yourself."', 'I am 12, I live in Brno and I love football.', ['Yes.', 'I do not know.', 'Tell me about you.'], T('Řekni věk, bydliště a co tě baví.', 'Give your age, where you live and what you enjoy.'), 'medium'),
      en4(r, 'At 8 o\'clock last night I ___ TV.', 'was watching', ['watched', 'am watching', 'were watching'], T('V určitý okamžik v minulosti se používá průběhový čas: I was watching.', 'For a moment in the past you use the continuous: I was watching.'), 'hard'),
    ],
  };

  return [{ grade: 6, name: T('Angličtina, 6. třída', 'English, grade 6'), quizzes: [colours, hello, weekend, regular, irregular, participle] }];
}
