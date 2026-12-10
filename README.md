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

## The six games

Every game is played the same way: a question, an answer, and straight on to the next question. There are no extra moves to learn. Every mode can be played alone or in two teams; the host chooses on the setup page.

| Game | In one sentence | Every 4th question |
| --- | --- | --- |
| **HomiQuiz** | A fast right answer is worth up to 1,000 points; three right in a row add a bonus. | Double points |
| **Starforge**, Rocket Race | Right answers fire your rocket, faster answers fly further; first to the Homi Star wins. | Warp: double jump |
| **Dino Dominion**, Egg Rush | Right answers collect eggs, the fastest third gets one more. | The T-rex eats half the eggs of everyone who misses |
| **Cyber Vault**, Heist | Each right answer cracks one of 5 locks, a wrong one snaps a lock shut; the first to open the vault takes the prize. | Master key: 2 locks |
| **Treasure Frontier**, Island Grab | Right answers claim island tiles, the fastest get the best; once the island is full, you take tiles from those who got it wrong. | Treasure map: 2 tiles |
| **Wild Kingdom**, Pack Hunt | The fastest right answer makes you the alpha, and the alpha catches paw prints from everyone who got it wrong. | Full moon: everything double |

In teams, team totals are scaled to the bigger team, so a team of three can beat a team of four.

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
