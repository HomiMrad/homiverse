import type { Difficulty, L } from '../../shared/types.ts';
import { Rng, T, type SeedQuestion, type SeedQuiz } from './kit.ts';
import type { SeedTopic } from './kit.ts';

const TIME: Record<Difficulty, number> = { easy: 20, medium: 30, hard: 45 };
type P = [string, string] | string;
const t = (p: P): L => (typeof p === 'string' ? T(p, p) : T(p[0], p[1]));
/** "Doplň / Fill in" around a German sentence with a gap. */
const fill = (s: string): P => [`Doplň: ${s}`, `Fill in: ${s}`];
const pick = (cs: string, en: string): P => [cs, en];

function q(r: Rng, difficulty: Difficulty, text: P, right: P, wrong: [P, P, P], why: P): SeedQuestion {
  const all = [right, ...wrong].map(t);
  if (new Set(all.map((x) => x.cs)).size !== 4 || new Set(all.map((x) => x.en)).size !== 4) throw new Error(`Repeated option: ${t(text).en}`);
  const options = r.shuffle(all);
  return { tag: 'de', type: 'choice', text: t(text), data: { options, correct: options.indexOf(all[0]) }, explanation: t(why), difficulty, timeLimit: TIME[difficulty] };
}
const lesson = (n: number, cs: string, en: string, difficulty: Difficulty, questions: SeedQuestion[], featured = false): SeedQuiz => ({
  title: T(`Lekce ${n}: ${cs}`, `Lesson ${n}: ${en}`),
  description: T(`Podle učebnice Beste Freunde A1.1, lekce ${n}.`, `Follows the Beste Freunde A1.1 coursebook, lesson ${n}.`),
  difficulty, questions, featured,
});

/**
 * German for grade 6, one quiz per lesson of Beste Freunde A1.1 (Hueber), in the book's order and on the
 * grammar and words each lesson teaches. The questions are written for HOMIverse, not copied from the book.
 */
export function buildGerman(): SeedTopic[] {
  const r = new Rng(9201);
  return [{ grade: 6, name: T('Němčina, 6. třída (Beste Freunde A1.1)', 'German, grade 6 (Beste Freunde A1.1)'), quizzes: [
    lesson(1, 'Kdo jsi?', 'Who are you?', 'easy', [
      q(r, 'easy', fill('___ heißt du?'), 'Wie', ['Was', 'Wo', 'Wer'], ['Na jméno se ptáme: Wie heißt du?', 'You ask for a name with: Wie heißt du?']),
      q(r, 'easy', fill('Ich ___ Laura.'), 'heiße', ['heißt', 'heißen', 'heißst'], ['ich heiße, du heißt.', 'ich heiße, du heißt.']),
      q(r, 'easy', fill('Woher ___ du?'), 'kommst', ['komme', 'kommt', 'kommen'], ['U du má sloveso koncovku -st.', 'With du the verb ends in -st.']),
      q(r, 'easy', fill('Ich komme ___ Berlin.'), 'aus', ['in', 'nach', 'zu'], ['Odkud jsem: aus + město.', 'Where you are from: aus + city.']),
      q(r, 'easy', fill('___ Tisch'), 'der', ['die', 'das', 'den'], ['der Tisch je mužského rodu.', 'Tisch is masculine: der Tisch.']),
      q(r, 'easy', fill('___ Lampe'), 'die', ['der', 'das', 'den'], ['die Lampe je ženského rodu.', 'Lampe is feminine: die Lampe.']),
      q(r, 'medium', fill('___ Sofa'), 'das', ['der', 'die', 'den'], ['das Sofa je středního rodu.', 'Sofa is neuter: das Sofa.']),
      q(r, 'easy', fill('Du ___ zwölf Jahre alt.'), 'bist', ['bin', 'ist', 'sind'], ['ich bin, du bist.', 'ich bin, du bist.']),
    ], true),
    lesson(2, 'Laura ráda leze', 'Laura likes climbing', 'easy', [
      q(r, 'easy', fill('Laura ___ gern.'), 'klettert', ['klettern', 'kletterst', 'klettere'], ['er/sie má koncovku -t.', 'er/sie takes the ending -t.']),
      q(r, 'easy', fill('Wir ___ Fußball.'), 'spielen', ['spielt', 'spielst', 'spiele'], ['wir má koncovku -en.', 'wir takes the ending -en.']),
      q(r, 'medium', fill('Ihr ___ super!'), 'singt', ['singen', 'singst', 'singe'], ['ihr má koncovku -t.', 'ihr takes the ending -t.']),
      q(r, 'easy', fill('Er ___ dreizehn.'), 'ist', ['bist', 'sind', 'seid'], ['er ist.', 'er ist.']),
      q(r, 'medium', fill('___ ihr Freunde?'), 'Seid', ['Sind', 'Ist', 'Bist'], ['ihr seid.', 'ihr seid.']),
      q(r, 'medium', pick('Která otázka je správně?', 'Which question is correct?'), 'Was machst du gern?', ['Was du machst gern?', 'Was gern machst du?', 'Du was machst gern?'], ['V otázce s W-slovem je sloveso na 2. místě.', 'In a W-question the verb comes second.']),
      q(r, 'medium', pick('Která otázka je správně?', 'Which question is correct?'), 'Spielst du Tennis?', ['Tennis du spielst?', 'Spielst Tennis du?', 'Du Tennis spielst?'], ['Otázka bez W-slova začíná slovesem.', 'A yes/no question starts with the verb.']),
      q(r, 'easy', pick('Co znamená „schwimmen“?', 'What does "schwimmen" mean?'), ['plavat', 'to swim'], [['běhat', 'to run'], ['lézt', 'to climb'], ['skákat', 'to jump']], ['schwimmen = plavat.', 'schwimmen = to swim.']),
    ]),
    lesson(3, 'Co dělají kamarádi spolu', 'What friends do together', 'medium', [
      q(r, 'easy', fill('Sie (= oni) ___ aus Österreich.'), 'kommen', ['kommt', 'kommst', 'komme'], ['sie (oni) má koncovku -en.', 'sie (they) takes the ending -en.']),
      q(r, 'easy', fill('Ich wohne ___ Wien.'), 'in', ['aus', 'nach', 'an'], ['Kde bydlím: in + město.', 'Where you live: in + city.']),
      q(r, 'easy', fill('Wir ___ Freunde.'), 'sind', ['seid', 'ist', 'bin'], ['wir sind.', 'wir sind.']),
      q(r, 'medium', fill('Ich schwimme ___ gern.'), 'nicht', ['kein', 'nein', 'nichts'], ['Sloveso se zápory pomocí nicht.', 'A verb is negated with nicht.']),
      q(r, 'easy', fill('Wien liegt in ___.'), 'Österreich', ['Deutschland', 'der Schweiz', 'Polen'], ['Vídeň je hlavní město Rakouska.', 'Vienna is the capital of Austria.']),
      q(r, 'medium', fill('Bern liegt in ___.'), 'der Schweiz', ['Österreich', 'Deutschland', 'Italien'], ['Bern je ve Švýcarsku: in der Schweiz.', 'Bern is in Switzerland: in der Schweiz.']),
      q(r, 'medium', fill('Sie (= oni) ___ gern Musik.'), 'hören', ['hört', 'hörst', 'höre'], ['sie (oni) má koncovku -en.', 'sie (they) takes the ending -en.']),
      q(r, 'easy', pick('Co znamená „zusammen“?', 'What does "zusammen" mean?'), ['spolu', 'together'], [['sám', 'alone'], ['často', 'often'], ['rychle', 'fast']], ['zusammen = spolu.', 'zusammen = together.']),
    ]),
    lesson(4, 'Simon miluje informatiku', 'Simon loves computer science', 'medium', [
      q(r, 'easy', fill('Ich ___ Mathe toll.'), 'finde', ['findest', 'findet', 'finden'], ['ich má koncovku -e.', 'ich takes the ending -e.']),
      q(r, 'medium', fill('Du ___ gut Englisch.'), 'sprichst', ['sprechst', 'spricht', 'spreche'], ['sprechen mění e na i: du sprichst.', 'sprechen changes e to i: du sprichst.']),
      q(r, 'medium', fill('Er ___ heute Sport.'), 'hat', ['habt', 'hast', 'habe'], ['ich habe, du hast, er hat.', 'ich habe, du hast, er hat.']),
      q(r, 'hard', fill('„Spielst du nicht Fußball?“ – „___, ich spiele Fußball!“'), 'Doch', ['Ja', 'Nein', 'Nicht'], ['Na zápornou otázku se kladně odpovídá doch.', 'A yes to a negative question is doch.']),
      q(r, 'easy', fill('___ Montag habe ich Sport.'), 'Am', ['Um', 'Im', 'In'], ['Se dny v týdnu: am Montag.', 'With weekdays: am Montag.']),
      q(r, 'easy', pick('Co znamená „Physik“?', 'What does "Physik" mean?'), ['fyzika', 'physics'], [['chemie', 'chemistry'], ['zeměpis', 'geography'], ['dějepis', 'history']], ['Physik = fyzika.', 'Physik = physics.']),
      q(r, 'medium', pick('Co znamená „Erdkunde“?', 'What does "Erdkunde" mean?'), ['zeměpis', 'geography'], [['dějepis', 'history'], ['přírodopis', 'biology'], ['výtvarka', 'art']], ['Erdkunde = zeměpis.', 'Erdkunde = geography.']),
      q(r, 'hard', pick('Která věta je správně?', 'Which sentence is correct?'), 'Heute habe ich Englisch.', ['Heute ich habe Englisch.', 'Heute Englisch ich habe.', 'Ich heute habe Englisch.'], ['Sloveso je vždy na 2. místě, i když věta začíná slovem heute.', 'The verb is always second, even when the sentence starts with heute.']),
    ]),
    lesson(5, 'Potřebuju propisku', 'I need a pen', 'medium', [
      q(r, 'medium', fill('Ich brauche ___ Kuli.'), 'einen', ['ein', 'eine', 'einer'], ['Po brauchen je 4. pád: der Kuli → einen Kuli.', 'brauchen takes the accusative: der Kuli → einen Kuli.']),
      q(r, 'medium', fill('Hast du ___ Heft?'), 'ein', ['einen', 'eine', 'einem'], ['das Heft ve 4. pádě: ein Heft.', 'das Heft in the accusative: ein Heft.']),
      q(r, 'easy', fill('Ich brauche ___ Schere.'), 'eine', ['einen', 'ein', 'einer'], ['die Schere ve 4. pádě: eine Schere.', 'die Schere in the accusative: eine Schere.']),
      q(r, 'hard', fill('Ich finde ___ Bleistift nicht.'), 'den', ['der', 'die', 'das'], ['der Bleistift ve 4. pádě: den Bleistift.', 'der Bleistift in the accusative: den Bleistift.']),
      q(r, 'easy', fill('Das ist ___ Lineal.'), 'ein', ['einen', 'eine', 'einer'], ['Po das ist je 1. pád: ein Lineal.', 'After das ist comes the nominative: ein Lineal.']),
      q(r, 'easy', fill('___ du ein Eis?'), 'Möchtest', ['Möchte', 'Möchten', 'Möchtet'], ['du möchtest.', 'du möchtest.']),
      q(r, 'medium', fill('Er ___ einen Radiergummi.'), 'möchte', ['möchtet', 'möchtest', 'möchten'], ['ich möchte, er möchte: stejný tvar.', 'ich möchte and er möchte are the same.']),
      q(r, 'easy', pick('Co znamená „der Radiergummi“?', 'What does "der Radiergummi" mean?'), ['guma', 'an eraser'], [['pravítko', 'a ruler'], ['nůžky', 'scissors'], ['sešit', 'an exercise book']], ['der Radiergummi = guma.', 'der Radiergummi = an eraser.']),
    ]),
    lesson(6, 'Máš čas?', 'Do you have time?', 'medium', [
      q(r, 'easy', fill('Ich ___ heute lernen.'), 'muss', ['musst', 'müssen', 'müsst'], ['ich muss, du musst.', 'ich muss, du musst.']),
      q(r, 'easy', fill('___ du schwimmen?'), 'Kannst', ['Kann', 'Können', 'Könnt'], ['du kannst.', 'du kannst.']),
      q(r, 'hard', pick('Která věta je správně?', 'Which sentence is correct?'), 'Ich kann heute nicht kommen.', ['Ich kann heute nicht komme.', 'Ich kommen kann heute nicht.', 'Ich kann kommen heute nicht.'], ['Modální sloveso na 2. místě, infinitiv na konci.', 'The modal verb comes second, the infinitive goes to the end.']),
      q(r, 'easy', fill('___ Nachmittag spiele ich Tennis.'), 'Am', ['Um', 'Im', 'An'], ['S částmi dne: am Nachmittag.', 'With times of day: am Nachmittag.']),
      q(r, 'easy', fill('Der Film beginnt ___ acht Uhr.'), 'um', ['am', 'im', 'an'], ['S hodinami: um acht Uhr.', 'With clock times: um acht Uhr.']),
      q(r, 'medium', pick('Kolik je 7:30? (hovorově)', 'What is 7:30? (informal)'), 'halb acht', ['halb sieben', 'Viertel nach sieben', 'sieben Uhr'], ['halb acht = půl osmé, tedy 7:30.', 'halb acht means half way to eight: 7:30.']),
      q(r, 'medium', pick('Kolik je 9:15? (hovorově)', 'What is 9:15? (informal)'), 'Viertel nach neun', ['Viertel vor neun', 'halb zehn', 'Viertel nach zehn'], ['nach = po: čtvrt po deváté.', 'nach = past: a quarter past nine.']),
      q(r, 'hard', pick('Kolik je 10:45? (hovorově)', 'What is 10:45? (informal)'), 'Viertel vor elf', ['Viertel nach elf', 'Viertel vor zehn', 'halb elf'], ['vor = před: čtvrt před jedenáctou.', 'vor = to: a quarter to eleven.']),
    ]),
    lesson(7, 'Můj brácha je prostě super!', 'My brother is just great!', 'medium', [
      q(r, 'easy', fill('Das ist ___ Bruder. (můj / my)'), 'mein', ['meine', 'meinen', 'meiner'], ['der Bruder: mein Bruder.', 'der Bruder: mein Bruder.']),
      q(r, 'easy', fill('Ist das ___ Schwester? (tvoje / your)'), 'deine', ['dein', 'deinen', 'deiner'], ['die Schwester: deine Schwester.', 'die Schwester: deine Schwester.']),
      q(r, 'hard', fill('Ich habe ___ Hund.'), 'keinen', ['kein', 'keine', 'keiner'], ['der Hund ve 4. pádě: keinen Hund.', 'der Hund in the accusative: keinen Hund.']),
      q(r, 'medium', fill('Das ist ___ Katze.'), 'keine', ['kein', 'keinen', 'keiner'], ['die Katze: keine Katze.', 'die Katze: keine Katze.']),
      q(r, 'medium', fill('Das ist ___ Fahrrad. (Simonovo / Simon\'s)'), 'Simons', ['Simon', 'Simones', 'Simon\'', ], ['U jmen se přidá -s: Simons Fahrrad.', 'Names add -s: Simons Fahrrad.']),
      q(r, 'easy', fill('Die Mutter von meiner Mutter ist meine ___.'), 'Oma', ['Tante', 'Schwester', 'Cousine'], ['Máma mojí mámy je babička: Oma.', 'Your mum\'s mum is your grandma: Oma.']),
      q(r, 'easy', fill('Er kommt ___ Polen.'), 'aus', ['in', 'nach', 'zu'], ['aus + země: aus Polen.', 'aus + country: aus Polen.']),
      q(r, 'easy', fill('Sie unterrichtet in der Schule. Sie ist ___.'), 'Lehrerin', ['Ärztin', 'Köchin', 'Verkäuferin'], ['Kdo učí ve škole, je učitelka.', 'Someone who teaches at school is a teacher.']),
    ]),
    lesson(8, 'Dáme si karibský koktejl?', 'Shall we drink a Caribbean cocktail?', 'medium', [
      q(r, 'easy', fill('Ich ___ Orangensaft.'), 'mag', ['magst', 'mögen', 'möge'], ['ich mag, du magst.', 'ich mag, du magst.']),
      q(r, 'easy', fill('___ du Cola?'), 'Magst', ['Mag', 'Mögen', 'Mögt'], ['du magst.', 'du magst.']),
      q(r, 'medium', fill('Was ___ Sie, Herr Braun?'), 'möchten', ['möchtest', 'möchte', 'möchtet'], ['Vykání Sie má stejný tvar jako oni: möchten.', 'Formal Sie uses the same form as they: möchten.']),
      q(r, 'medium', pick('Množné číslo od „der Apfel“:', 'Plural of "der Apfel":'), 'die Äpfel', ['die Apfels', 'die Apfel', 'die Äpfeln'], ['der Apfel → die Äpfel (přehláska).', 'der Apfel → die Äpfel (with an umlaut).']),
      q(r, 'medium', pick('Množné číslo od „das Getränk“:', 'Plural of "das Getränk":'), 'die Getränke', ['die Getränks', 'die Getränken', 'die Getränker'], ['das Getränk → die Getränke.', 'das Getränk → die Getränke.']),
      q(r, 'medium', pick('Kolik je „siebenundvierzig“?', 'What number is "siebenundvierzig"?'), '47', ['74', '407', '57'], ['Němčina říká jednotky před desítkami: sieben-und-vierzig = 47.', 'German says the ones before the tens: sieben-und-vierzig = 47.']),
      q(r, 'medium', pick('Jak se řekne 2,50 €?', 'How do you say €2.50?'), 'zwei Euro fünfzig', ['zwei Euro fünf', 'zwanzig Euro fünfzig', 'zwei Euro fünfzehn'], ['2,50 € = zwei Euro fünfzig.', '€2.50 = zwei Euro fünfzig.']),
      q(r, 'hard', fill('Sind das ___ Bücher? (tvoje / your)'), 'deine', ['dein', 'deinen', 'deiner'], ['V množném čísle: deine Bücher.', 'In the plural: deine Bücher.']),
    ]),
    lesson(9, 'Co rád jíš?', 'What do you like to eat?', 'medium', [
      q(r, 'easy', fill('Was ___ du gern?'), 'isst', ['esst', 'isse', 'essen'], ['essen mění e na i: du isst.', 'essen changes e to i: du isst.']),
      q(r, 'medium', fill('Er ___ lange.'), 'schläft', ['schlaft', 'schläfst', 'schlafen'], ['schlafen dostane přehlásku: er schläft.', 'schlafen gets an umlaut: er schläft.']),
      q(r, 'hard', pick('Která věta je správně?', 'Which sentence is correct?'), 'Ich stehe um sieben Uhr auf.', ['Ich aufstehe um sieben Uhr.', 'Ich auf stehe um sieben Uhr.', 'Ich um sieben Uhr aufstehe.'], ['Odlučitelná předpona jde na konec věty: aufstehen → ich stehe … auf.', 'A separable prefix goes to the end: aufstehen → ich stehe … auf.']),
      q(r, 'medium', pick('„Tim räumt sein Zimmer auf.“ Jaký je infinitiv?', '"Tim räumt sein Zimmer auf." What is the infinitive?'), 'aufräumen', ['räumen auf', 'aufräumt', 'räumenauf'], ['Předpona se v infinitivu píše dopředu: aufräumen.', 'In the infinitive the prefix comes first: aufräumen.']),
      q(r, 'medium', fill('Das ist Lisa. Das ist ___ Hund.'), 'ihr', ['sein', 'ihre', 'seine'], ['Lisin pes: ihr Hund.', 'Lisa\'s dog: ihr Hund.']),
      q(r, 'medium', fill('Das ist Tom. Das ist ___ Schwester.'), 'seine', ['sein', 'ihre', 'ihr'], ['Tomova sestra: seine Schwester.', 'Tom\'s sister: seine Schwester.']),
      q(r, 'medium', fill('Ich habe Schule ___ acht ___ zwei Uhr.'), 'von … bis', ['ab … zu', 'um … am', 'seit … nach'], ['Od … do = von … bis.', 'From … to = von … bis.']),
      q(r, 'easy', fill('Das ist Anna. ___ ist nett.'), 'Sie', ['Er', 'Es', 'Ihr'], ['Anna je ona: sie.', 'Anna is she: sie.']),
    ]),
  ] }];
}
