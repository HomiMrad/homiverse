import { Page } from '../components/ui.tsx';
import { useI18n } from '../i18n/index.tsx';
import { useApi } from '../lib.ts';

type Doc = { title: string; intro: string; parts: [string, string[]][] };
const PRIVACY: Record<'cs' | 'en', Doc> = {
  cs: { title: 'Ochrana soukromí', intro: 'HOMIverse je pro děti a školy, proto pracuje s co nejmenším množstvím údajů. Hráči ani hostitelé nepotřebují účet.', parts: [
    ['Co se zpracovává během hry', ['Přezdívka, vzhled postavy, odpovědi a body. Jsou jen v paměti serveru a zmizí po zavření místnosti, nejpozději 4 hodiny po poslední aktivitě.', 'Údaje slouží jen k tomu, aby hra fungovala. Nevytváříme profily dětí a údaje neprodáváme.', 'IP adresa připojení, aby šlo omezit útoky a hádání PINů. Aplikace ji neukládá do databáze. Poskytovatel hostingu může vést vlastní krátkodobé provozní záznamy.']],
    ['Co se ukládá', ['Anonymní součty odehraných her: kvíz, režim, počet hráčů a počty správných a špatných odpovědí. U každé otázky také to, kolikrát byla zodpovězena správně a špatně. Nikdy přezdívky ani odpovědi jednotlivců.']],
    ['Kde služba běží', ['Hru provozujeme na serveru společnosti Render ve Frankfurtu. Databáze s anonymními součty běží u služby Neon (Databricks). Obě společnosti jsou americké a zpracovávají údaje jen pro provoz služby.']],
    ['Co zůstává ve vašem zařízení', ['Jazyk, zvuk, poslední vzhled postavy, herní mince a odemčené předměty a klíč pro návrat do rozehrané hry. Jediná cookie slouží přihlášení správce. Nepoužíváme reklamu ani sledování.']],
    ['Co hráči vidí navzájem', ['Přezdívku, postavu, pořadí a připravené zprávy. Na velké obrazovce může být po hře vidět i počet správných odpovědí každého hráče. Volné psaní ani soukromé zprávy neexistují. Hostitel může hráče přejmenovat nebo odebrat.', 'Prosíme, nepoužívejte jako přezdívku celé jméno.']],
    ['Fotoaparát', ['Použije se jen po klepnutí na skenování QR kódu. Obraz se zpracuje přímo v zařízení a nikam se neodesílá.']],
    ['Vaše práva', ['Podle GDPR můžete žádat o přístup k údajům, jejich výmaz nebo vznést námitku u provozovatele. V Česku se můžete obrátit také na Úřad pro ochranu osobních údajů.']]] },
  en: { title: 'Privacy', intro: 'HOMIverse is made for children and schools, so it works with as little data as possible. Neither players nor hosts need an account.', parts: [
    ['What is processed during a game', ['Nickname, character, answers and points. They exist only in the server memory and disappear when the room closes, at the latest 4 hours after the last activity.', 'The data is used only to run the game. We do not build profiles of children and do not sell data.', 'The IP address of the connection, to limit attacks and PIN guessing. The application does not store it in the database. The hosting provider may keep its own short-term technical logs.']],
    ['What is stored', ['Anonymous totals of finished games: quiz, mode, number of players and numbers of right and wrong answers. For each question also how often it was answered right and wrong. Never nicknames or answers of individuals.']],
    ['Where the service runs', ['The game runs on a server of the company Render in Frankfurt. The database with anonymous totals runs at Neon (Databricks). Both are American companies and process data only to run the service.']],
    ['What stays on your device', ['Language, sound, your last character, game coins and unlocked items and a key for returning to a running game. The only cookie is for administrator sign-in. There is no advertising and no tracking.']],
    ['What players see about each other', ['Nickname, character, ranking and prepared messages. After a game the big screen can also show how many right answers each player had. There is no free text and no private messaging. The host can rename or remove a player.', 'Please do not use your full name as a nickname.']],
    ['Camera', ['It is used only after you tap to scan a QR code. The picture is processed on your device and never sent anywhere.']],
    ['Your rights', ['Under the GDPR you can ask the operator for access to your data, for its deletion, or object to its use. In Czechia you can also contact the Office for Personal Data Protection.']]] },
};
const TERMS: Record<'cs' | 'en', Doc> = {
  cs: { title: 'Podmínky používání', intro: 'Používáním HOMIverse souhlasíte s těmito jednoduchými pravidly.', parts: [
    ['Pro koho je HOMIverse', ['Pro výuku a zábavné procvičování. Děti mladší 15 let hrají pod dohledem učitele, rodiče nebo jiné odpovědné osoby.']],
    ['Hostitel', ['Hostovat může kdokoli. Hostitel odpovídá za to, koho do místnosti pozve, a řeší nevhodné chování: může hráče přejmenovat, odebrat a místnost zamknout.']],
    ['Slušné chování', ['Nepoužívejte urážlivé přezdívky, nevydávejte se za jiné a nerušte hru ostatním. Je zakázáno obcházet zabezpečení, přetěžovat server nebo automatizovat odpovědi.']],
    ['Obsah', ['Otázky kontrolujeme, ale ne všechny už četl učitel, takže se může objevit chyba. Napište nám o ní na kontakt níže. Herní výsledky nenahrazují školní hodnocení.', 'Režim Cyber Vault je smyšlená hra s tvary a neučí skutečné útoky.']],
    ['Zvuk a hudba', ['Hlas Admina a hudba v Homi Fight byly vytvořeny umělou inteligencí ElevenLabs (elevenlabs.io, Eleven Music).']],
    ['Dostupnost', ['Služba je poskytována tak, jak je. Údržba nebo výpadek mohou přerušit rozehranou hru.']]] },
  en: { title: 'Terms of use', intro: 'By using HOMIverse you agree to these simple rules.', parts: [
    ['Who HOMIverse is for', ['Teaching and enjoyable practice. Children under 15 play under the supervision of a teacher, parent or another responsible person.']],
    ['The host', ['Anyone can host. The host is responsible for who is invited to the room and deals with bad behaviour: the host can rename and remove players and lock the room.']],
    ['Fair behaviour', ['Do not use offensive nicknames, pretend to be somebody else or disturb the game. Bypassing security, overloading the server and automated answers are forbidden.']],
    ['Content', ['We check the questions, but a teacher has not read all of them yet, so a mistake can appear. Please tell us at the contact below. Game results do not replace school assessment.', 'Cyber Vault is a fictional game with shapes and does not teach real attacks.']],
    ['Voice and music', ['The Admin’s voice and the music in Homi Fight were made with artificial intelligence from ElevenLabs (elevenlabs.io, Eleven Music).']],
    ['Availability', ['The service is provided as it is. Maintenance or an outage can interrupt a running game.']]] },
};
export function Legal({ doc }: { doc: 'privacy' | 'terms' }) {
  const { lang } = useI18n(), d = (doc === 'privacy' ? PRIVACY : TERMS)[lang === 'cs' ? 'cs' : 'en'], i = useApi<{ operator: string | null; contact: string | null }>('/info').data, cs = lang === 'cs';
  return <Page className="narrow legal"><h1>{d.title}</h1><p>{d.intro}</p>{d.parts.map(([h, ps]) => <section key={h}><h2>{h}</h2>{ps.map((p) => <p key={p}>{p}</p>)}</section>)}<section><h2>{cs ? 'Provozovatel' : 'Operator'}</h2><p>{i?.operator ?? (cs ? 'Provozovatel zatím nebyl doplněn.' : 'The operator has not been filled in yet.')}</p>{i?.contact && <p>{i.contact}</p>}</section></Page>;
}
