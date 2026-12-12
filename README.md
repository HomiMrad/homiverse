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

1. **Topic.** Pick a grade and a topic, for example *Negative numbers*. Problems are generated fresh for every game, so a class never runs out and never sees the same problem twice in one game. Negative numbers can be narrowed to one part (adding, the number line, word problems…). Own quizzes from the administration are under **Own quizzes**.
2. **Game.** Among Sums or one of the six quiz games.
3. **Difficulty.** Easy, medium, hard, or getting harder.

## Among Sums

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

In teams, team totals are scaled to the bigger team, so a team of three can beat a team of four.

## Avatars and coins

Players pick a character, colour, hair, hat, glasses, clothes, an item, a pet, a ride for the ship (hoverboard, saucer, rocket…), a trail and a background. Most items are free. Some cost coins, which players earn by playing (10 for taking part, 3 per right answer, 20 for a top-three place or a win in Among Sums). Coins are saved in the browser only: nothing is stored on the server and nothing can be bought with money.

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
- **New game mode:** rules in `server/game/modes` (one `resolve` per question, no separate moves), numbers in `shared/modes.ts`, board and phone card in `web/src/scenes/Scenes.tsx`, texts in both dictionaries, rule tests in `tests/modes.test.ts`.
- **New question type:** the database already accepts `matching` and `ordering`; add validation in `server/content.ts`, checking in `server/game/room.ts` and a screen.
- **New subject:** insert a row into `subjects`, then create topics in the administration.
