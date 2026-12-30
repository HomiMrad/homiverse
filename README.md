# HOMIverse

Multiplayer maths quizzes for a whole class. One person hosts on a laptop, everybody else joins on a phone with a PIN or QR code. Nobody needs an account.

## Try it now on your laptop

1. Install **Node.js LTS** from https://nodejs.org (once).
2. Unpack this folder.
3. Double-click **start-windows.bat** (Windows) or **start-mac-linux.command** (Mac, Linux). The first start downloads a few parts and needs internet.
4. The website opens at http://localhost:3000. Click **Host a game**.
5. Phones on the **same Wi-Fi** scan the QR code and play.

If Windows asks about the firewall, allow private networks. Some school Wi-Fi networks block devices from seeing each other; then use the online version or a phone hotspot.

The black window shows the **administrator code** on the very first start. Write it down, it opens `/admin`.

## Hosting a game

**Not enough players?** In the waiting room, *Fill with bots* adds as many bots as you want (up to 65 in the room; 0 takes them out, *Fill to the minimum* adds just enough). Bots play by themselves in every game: in the quiz games they answer after some thinking, right most of the time (less on hard questions); in Secret Physicist they walk to their tasks, solve them and vote (a bot is never a physicist); in Homi Fight they run, jump at the danger and answer revive and shield problems.

1. **Topic.** Pick a subject. For maths, pick a grade and a topic, for example *Negative numbers*; for the other subjects, pick a quiz. Problems are generated fresh for every game, so a class never runs out and never sees the same problem twice in one game. Negative numbers can be narrowed to one part (adding, the number line, word problems…). Quizzes written in the administration appear under their subject and under **All quizzes**.
2. **Game.** Secret Physicist, Homi Fight, Homi Robot, Smyčka, Blackout, Učitel je Admin or one of the seven quiz games.
3. **Difficulty.** Easy, medium, hard, or getting harder.

## Secret Physicist

A spaceship mission for 3 or more players, about 10 minutes.

- Everybody rides around the ship on their phone (joystick on the left side, or arrow keys and E on a laptop).
- **Mathematicians** repair the ship: each task is a console with a chain of three problems. A wrong answer locks the console for 3 seconds, shows the right answer, and swaps the problem. Every repair fills the shared repair bar.
- **Physicists** (about one in seven players, secret) only pretend. They knock mathematicians out with a ruler, hop through vents, turn off the lights or overheat the reactor.
- Find someone knocked out? **Report** it, or press the **emergency button** in the Dome (once each). Voting opens after 5 seconds; the class talks out loud while voting on their phones. Once more than half have voted, the rest get 10 seconds; once everybody has voted, the meeting ends. Preset phrases ("I suspect …", "… was with me") replace typing.
- **The ship grows with the class:** small up to 10 players, medium up to 20, large for more (about 2.9 times the floor of the small one, with wider corridors and slightly faster riding). The teacher can also pick a size.
- Mathematicians win by repairing the whole ship or voting out every physicist. Physicists win when they are as many as the mathematicians, when the reactor overheats, or when time runs out.
- Knocked-out mathematicians become ghosts and can still finish their tasks.
- The big screen shows the ship, the repair bar, alarms and the meetings, never where anybody is.
- Settings: ship size, length (6 to 15 minutes), number of physicists, tasks per player, ruler recharge, meeting length, whether the role of a voted-out player is revealed.

## The crew games (3.0)

The whole class plays together; everybody answers at their own pace. From 3 players, with bots if needed. The teacher picks easy, medium or hard. Rules in `server/game/crew.ts`, numbers in `shared/crew.ts`.

- **Homi Robot** (5 to 7 minutes). Four groups are the left arm, right arm, shield and legs of one robot. Right answers charge the group's part. A punch lands only when both arms press within 2.5 seconds (within 0.8 it hits harder). The shield stops fire, the legs jump over a stomp. Each time the monster loses a third, the groups swap parts.
- **Smyčka / The Loop** (3 to 6 minutes). A day lasts 60 seconds, then time goes back. A question missed once must be right on two different days. Whoever is done helps with other people's missed questions. The class escapes when everything is right.
- **Blackout** (about 5 minutes). Five nights: answer to make electricity, place 3 chips to share it between the hospital, the school, the stadium and the waterworks, then a storm hits. The hospital must stay lit; at least three places must be lit at the end.
- **Učitel je Admin / Teacher Is the Admin**. Homi Fight in which the teacher fires the Admin's attacks from the big screen (buttons or keys 1 to 4). A teacher who waits too long gets help.

## Homi Fight

A boss fight of the whole class against the Admin, a giant in a black coat with glasses, for 3 or more players. About 7 minutes on easy, 8 on medium, 9 on hard (the Admin's strength is a setting).

**One button.** The hero runs and shoots by itself; the player only jumps: a tap anywhere on the screen (or the Space bar, the up arrow, W or Enter on a laptop), a second tap in the air jumps once more. Everything dangerous comes along the floor, and when an attack is about to reach your hero the phone shows a big **JUMP!** (on the big screen, **JUMP!** for the floor laser that hits everyone). Before the game every phone shows the four rules in pictures and a place to try the jump.

1. **The run.** A few seconds of flat ground, then spikes and pits, each cleared by one jump (green arrows mark the ones just ahead). The Admin burns stretches of the floor from behind: a red band rises for about a second, then burns. A spike, a pit or the laser costs a heart; a pit also puts you back a few steps. Three parts of 40 to 50 seconds, each ending at a gate that opens when most of the class stands in front of it; stragglers are pulled along, the knocked out get up, everybody gets two hearts. Nobody can lose on the run.
2. **The arena.** 12 seconds to get ready (and to try a jump), all hearts refilled. Everybody has a spot on the floor facing the Admin and stays there.
3. **The fight.** Guns fire by themselves while the hero stands, at a small admin coming close or at the Admin. He burns the whole floor, stomps (a shock wave runs along the floor; two in his second half) and sends lines of small admins. At 70 %, 40 % and 15 % health he raises a **shield**: every phone gets a question, every right answer of anybody cracks it. Broken, it brings the knocked out back and gives everybody a heart; if nobody breaks it in 45 seconds it explodes and everybody loses a heart.
4. **Hearts and coming back.** 5 hearts. At zero you are out: answer **3 questions right** (a wrong one only waits a moment and never resets the count) and you are back with the class.
5. **The end.** The last hit opens a portal and everybody falls into a strange dimension. If everybody in the arena is out at once, the Admin wins. There is no ranking: the results show what each player did (damage, small admins, shield hits, dodges, right answers) and five awards.

Dodging is judged on the server with a little slack (about a third of a second before and almost half a second after the danger arrives), because a phone's jump reaches the server a moment later. The Admin's health grows with the number of players, so 3 and 30 players fight about equally long. Questions come from the chosen topic, so the game works for any subject.

**Voice and music.** The big screen speaks for the Admin; phones show his lines as subtitles. The Czech voice (all 20 lines, the ElevenLabs voice "Joe") and the battle music are in `web/public/audio`. Missing files are simply skipped: without a recording the line is only shown as text, and without music files the music is synthesized. File names:

- `web/public/audio/boss/<cs|en>/<line>.mp3`, where `<line>` is one of: `laugh`, `welcome`, `run`, `slow`, `allYouGot`, `getThem`, `laser`, `hide`, `oneDown`, `whoSaves`, `what`, `together`, `children`, `serious`, `nonono`, `fading`, `stopShooting`, `beatMe`, `argh`, `alwaysLose`. The texts are in `web/src/i18n/fight.ts` (`line.…`). English recordings are not there yet.
- `web/public/audio/music/fight.mp3` loops during the run and the fight; `rest.mp3` (optional) during the arena countdown.

## The quiz games

Every game is played the same way: a question, an answer, and straight on to the next question. Every mode can be played alone or in two teams.

| Game | In one sentence | Every 4th question |
| --- | --- | --- |
| **HomiQuiz** | A fast right answer is worth up to 1,000 points; three right in a row add a bonus. | Double points |
| **Starforge**, Rocket Race | Right answers fire your rocket, faster answers fly further; first to the Homi Star wins. | Warp: double jump |
| **Dino Dominion**, Egg Rush | Right answers collect eggs, the fastest third gets one more. | The T-rex eats half the eggs of everyone who misses |
| **Cyber Vault**, Heist | Each right answer cracks one of 5 locks, a wrong one snaps a lock shut; the first to open the vault takes the prize. | Master key: 2 locks |
| **Treasure Frontier**, Island Grab | Right answers claim island tiles, the fastest get the best; once the island is full, you take tiles from those who got it wrong. | Treasure map: 2 tiles |
| **Wild Kingdom**, Pack Hunt | The fastest right answer makes you the alpha, and the alpha catches paw prints from everyone who got it wrong. | Full moon: everything double |
| **Floor is Lava**, Rising lava | Everyone stands on 3 blocks; a right answer adds 1 to 5 (1000–850 points = 5, 849–700 = 4, 699–550 = 3, 549–400 = 2, less = 1). The lava rises 1, 2, 3, 4, then 5 after each question; a tower it reaches is out, and its player becomes a ghost whose right answers drop blocks on the lowest living tower. Questions go easy, medium, hard. The last one standing wins (in teams: the team with someone left). | The lava rests |

In teams, team totals are scaled to the bigger team, so a team of three can beat a team of four.

## Languages

A player picks a language in **Settings** (the link under the sound button, or `/settings`). The list holds
27 languages: every one the fonts can draw, which is Latin, Latin-Extended, Cyrillic and Vietnamese. Greek,
Arabic, Hebrew and the CJK languages would need a second font and are not offered.

Eight of them are translated for everything a player sees on a phone: Czech, English, Slovak, Polish,
Ukrainian, Vietnamese, German and Russian. The rest are listed and fall back to English, and the settings
page says so rather than pretending. Czech and English are built into the app; every other language is a
separate file fetched only when somebody picks it, so a phone downloads one dictionary, not 27.

Adding a language: add it to `shared/langs.ts`, drop a `web/src/i18n/dict/<id>.ts` next to the others
(`Partial<Record<Key, string>>`, so TypeScript names any key you invent), and set `full: true` once the
player screens are done. `tests/lang.test.ts` checks that every dictionary covers the same keys and keeps
every `{placeholder}`, because a lost `{n}` would print `{n}` at a child.

## Subjects

The library holds 24 subjects: maths, Czech, English, German, first science (prvouka), science, Czech lands (vlastivěda),
biology, geography, history, physics, chemistry, computer science, civics, money skills, music, art, health and first aid,
traffic safety, Spanish, French, Russian, entrance exams and general knowledge. `shared/subjects.ts` lists them with their
names, colours and grades; the home page and the host page follow that list.

- **Maths** also has endless problems made fresh for every game.
- **Physics** (grades 6 to 12) is in `server/seed/physics.ts`, German grade 6 (Beste Freunde A1.1, written for HOMIverse, not
  copied from the book) in `server/seed/german.ts` and English grade 6 in `server/seed/english.ts`.
- **Everything added in 2.9** is plain text in `server/seed/books/`, explained at the top of `server/seed/book.ts`:

```
# 8 | Atomy a prvky | Atoms and elements | Popis | Description
2 Jaký náboj má elektron? | What charge does an electron have?
= záporný | negative ~ kladný | positive ~ žádný | none ~ střídavý | alternating
! Proton je kladný. | A proton is positive.
```

The right answer comes first and is mixed on the screen. The books are written to the database in packs, once each
(`server/seed/books/index.ts`). To change a question that is already online, use the administration; to add quizzes, make a
new pack with a new id. `tests/books.test.ts` checks every question and recomputes the calculated answers. A teacher should
still look through a quiz before using it in a lesson.

**Translation questions** are the one kind that differs per player. The question shows an English word and
the four options are that word in each language, so a Czech player picks from Czech words and a Ukrainian
player from Ukrainian ones, with the same correct answer for everybody. A question can only be answered in
a language all four of its options carry a word for; the room works that set out and the phone offers only
those. A player whose own language is English cannot answer "what is blue in English", so they are asked
in the waiting room, and again on the question itself, to pick a language for this game. That choice lasts
for the game and never overwrites what they saved in Settings.

## Avatars and coins

Players pick a character, colour, hair, hat, glasses, clothes, an item, a pet, a ride for the ship (hoverboard, saucer, rocket…), a trail and a background. Most items are free. Some cost coins, which players earn by playing (10 for taking part, 3 per right answer, 20 for a top-three place or a win in Secret Physicist or Homi Fight). Coins are saved in the browser only: nothing is stored on the server and nothing can be bought with money.

## Put it on the internet

Then anyone on any laptop can open your address and host, and players can be anywhere. Steps: [docs/DEPLOY.md](docs/DEPLOY.md).

## What is inside

| Folder | Content |
| --- | --- |
| `web/` | Website (React, TypeScript) |
| `server/` | Server (Node.js, Socket.IO, PostgreSQL) and the question library |
| `shared/` | Types and game data used by both |
| `tests/` | Automated tests |
| `dist/` | Ready-to-run build |
| `docs/` | Deployment, privacy for schools, test report |

## For developers

`npm ci`, then `npm run dev` (website on port 5173, server on 3000), `npm test`, `npm run build`, `npm run test:browser` (needs Chrome, set `CHROME` to its path).

- **New language:** extend `Lang` in `shared/types.ts`, add a dictionary in `web/src/i18n`. TypeScript lists everything that is missing. Quiz texts are stored per language.
- **A game with its own engine** (like Secret Physicist and Homi Fight): the engine in `server/game/<name>.ts`, shared rules and level data in `shared/<name>.ts`, an adapter in `server/game/modes`, screens in `web/src/<name>/`.
- **New game mode:** rules in `server/game/modes` (one `resolve` per question, no separate moves), numbers in `shared/modes.ts`, board and phone card in `web/src/scenes/Scenes.tsx`, texts in both dictionaries, rule tests in `tests/modes.test.ts`.
- **New question type:** the database already accepts `matching` and `ordering`; add validation in `server/content.ts`, checking in `server/game/room.ts` and a screen.
- **New subject:** insert a row into `subjects`, then create topics in the administration.
