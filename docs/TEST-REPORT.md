# HOMIverse 1.2 test report

12 December 2026: ship sizes and quicker voting added. 11 December 2026: after Among Sums, endless topics and the new avatar wardrobe were added (1.1: 10 December, the six games). Everything under "Performed" was really run on the delivered code. Everything not run is listed under "Not tested".

## Performed

| Area | What was done | Result |
| --- | --- | --- |
| Mathematics | All 1,002 questions in 74 quizzes. Except for 32 fixed facts, each one was solved a second time by separate code that reads the displayed Czech and English text. Also checked: no wrong option is accidentally right, same numbers and signs in both languages, notation, no repeats within a quiz. The checker was checked too: 970 deliberately wrong answers were all detected. | pass |
| Mathematics, facts | The 32 fixed facts (for example "a cube has 12 edges") were read one by one by the AI author. | pass |
| Game rules | 12 tests that play the rules of each game exactly: points and streaks, rocket distance, warp, overtaking and landing, eggs and the T-rex, locks, alarms and who opens the vault, best tiles first, one stolen tile per player per question, chests, the alpha and its catch limit, team versions of each, lead changes. | pass |
| Game balance | Simulated classes of 30 with mixed skill, each game solo and in teams, three times each. Before tuning, Island Grab left 20 of 30 players with nothing and Pack Hunt let one player run away; both were changed. After tuning nobody ends at zero, the lead changes hands 2 to 6 times per game, and team scores end close. | pass |
| Among Sums rules | 15 tests on the game engine: roles (one physicist per seven, always a minority, physicists know each other), a task as a chain of three problems at its console, the lock and swap after a wrong answer, ruler range, recharge, walls and fellow physicists, report and emergency button, talk-first voting, ties and skips, one emergency per player, every way to win (repair, catch, outnumber, reactor, time), physicists' answers never repairing, lights and reactor sabotage, vents, vision through walls and distance, ghosts, server-checked walking speed and walls, pause, late joining, removing a player. | pass |
| Among Sums ship sizes and voting | 4 tests: on the small, medium and large ship every console, vent, panel and up to 50 seats are reachable and outside walls, each console stays in its room, and each ship is clearly bigger than the last; the size follows the number of players or the teacher's choice; a task works at the large ship's consoles; a meeting ends as soon as every connected player has voted, gives the rest 10 seconds once more than half have voted, and still ends on time if nobody votes. Seen in Chrome with 25 players on the large ship, phone and big screen. | pass |
| Among Sums over the network | 3 tests: three players needed; a whole mission through real connections (roles reach phones but not the big screen, moves accepted and teleports refused, a task, a knockout, a report, a vote, results and saved statistics); its actions refused outside the mission. Scores stay hidden while playing, so points cannot give a physicist away. | pass |
| Endless problems | 7 tests: one topic for negative numbers with nine parts; every topic at every level checked for 40 problems (four different options, real answers, no "undefined" or "NaN" in Czech or English); 1,000 negative-number problems per level, at least 990 different; no true/false in Among Sums; a 30-question game without repeats, easier first. | pass, see limits |
| Game server | 28 tests: full 30-player games in all six games, solo and in teams (12 games), 50 players in one room, six rooms at once, solo or teams by default and switchable, scoring, timers, pause during a question and during the result, skip, end, late joining into the smaller team, reconnecting of one player, of everybody and of the host, unique PINs. | pass |
| Security | 17 tests: every administrator address without sign-in, sessions, logout, requests from other websites, invalid data, duplicate answers, spam, PIN and code guessing, host controls used by students, data exposure, nickname filter with 78 sample names. | pass |
| Databases | All 92 automated tests ran on the built-in database and on PostgreSQL 16. Upgrading a 1.1 database (as on the live site) adds Among Sums, keeps mode settings and game statistics, and changes nothing when run twice; checked on both databases. | pass |
| Browser, Among Sums | Desktop Chrome, one host screen and four phones (one in English, one 360 px wide): the new setup (topic, part, difficulty), roles on phones only, driving with the arrow keys followed by the server, a whole task through the real keypad and options, lights out, a knockout, a ghost, a report, a meeting with a phrase and votes, the ejection, results and coins. | pass |
| Browser | Desktop Chrome: every page in Czech and English at desktop and phone size, Czech also at tablet size. Six complete 12-question games, one per game, with one host and four phone-sized players, one of them in English; three of the six in teams. The game board on the big screen and the status card on the phone checked in every round. Quiz creation, editing, publishing, deletion. Renaming, moving, banning, locking. QR code decoded from the screen and read through a simulated camera. | pass |
| Avatar editor | Every customising tab opened and a choice made in each, at four screen widths from 360 px up, with the processor slowed to six times slower than this computer. Checked that no tab sits off screen and that a choice changes the avatar. | pass |
| Result timing | Two phones answer the same question, one right and one wrong. Measured how long each keeps its own result on screen. Right: 1.3 s. Wrong: 3.4 s. | pass |
| Accessibility | Automatic axe check (WCAG A and AA) on every captured screen. | no findings |
| Load, Among Sums | Production build in its own process, phones simulated in another: 30 phones driving around one ship, each sending 10 moves a second, for 25 seconds. Server: 5 % of one processor core, 8 updates a second per phone, 2.4 KB a second per phone, buttons answered in 1 ms. 60 phones in two ships: 6 %. | pass, see limits |
| Load | Production build, one computer: 10 rooms with 350 players. Reply to an answer: median 8 ms, 95 % under 34 ms, slowest 54 ms, no errors. Repeated with the six games, 6 rooms of 32 players: median 6 ms, 95 % under 14 ms, no errors. | pass |
| Start | Clean copy started with the Linux/Mac script, data kept after a restart. | pass |

## Bugs found and fixed

1. "Hráč 1" and "Hráč 11", or "Ana" and "Anna", were treated as the same nickname.
2. The filter refused the ordinary name Nigel.
3. Moving between pages crashed the website in current Chrome.
4. The QR code first showed an address that phones cannot open and changed a moment later.
5. A font was blocked by the website's own security rules.
6. Some buttons and labels were invisible on dark game backgrounds; several contrast problems.
7. The limit for joining was too strict for a whole school behind one internet address.
8. The built-in database needs about 950 MB of memory, too much for free hosting. The online setup therefore uses a separate PostgreSQL.
9. Czech grammar in several generated word problems.
10. On a phone, four of the seven avatar tabs ("Glasses", "Clothes", "In hand", "Background") sat outside the screen in a narrow side-scrolling strip, so they looked broken. The tabs now wrap onto two lines and all of them are visible.
11. Every tap in the avatar editor redrew all 18 preview figures, because each preview was built as a new object. On a slow phone one tap took 148 ms. Now 38 ms.
12. A pause during the result screen did not stop a phone's own countdown.
13. Found while building the six games: a player's rank movement (▲▼) and the "takes the lead" message were measured after this question's answers had already been counted, so some lead changes were missed.
14. In Rocket Race, passing a planet hid the bigger news of overtaking somebody, and pulling away from a rocket that was level did not count as overtaking.
15. New style names collided with existing ones: the teacher's warning mark looked like an island flag, and planets were drawn over the answers.
16. Score labels for screen readers were not allowed on their element; two new texts had too little contrast.
17. Found while building 1.2: the setup page showed "Getting harder" as a blank white button.
18. The role card on a phone ("MATHEMATICIAN") was wider than the screen.
19. Characters on the ship were too small to recognise on a phone; the camera now comes closer.
20. Thumbnails of rides and pets were too small to tell apart; they now show the ride or pet alone.
21. The big screen's results showed an empty statistics panel after Among Sums.
22. Five accessibility findings on the new screens (contrast of the Sabotage, Ruler and Vent buttons, crossed-out names, a step counter label).
23. My own browser test picked the player to vote for by position in the list, which follows the score order; it now picks by name.
25. The ship map drew a line under every row of floor, so it looked striped; the outline now follows the walls only.
24. Four items that were free in 1.1 (crown, cape, knight armour, wand) briefly had a price in the new wardrobe; they are free again, so nobody loses what they already wear.

## Not tested

- **Real phones and tablets.** iPhone, Android and Safari were not available. Test with two or three real phones before the first lesson.
- **Real online deployment.** The Render blueprint was used to put the site online from GitHub, but no test was run against the live address; the results above come from this computer. The Dockerfile was not run, and the Windows start file was not run on Windows.
- **Real pupils.** Difficulty, pace and game balance need a trial lesson. A teacher should also look through the quizzes.
- **Among Sums balance.** Not simulated: how fast children walk, solve and find each other cannot be guessed honestly. The default (10 minutes, one physicist per seven players, 4 tasks of 3 problems, ruler every 25 s) follows the pacing of the original game and needs a trial lesson. Every number is a setting on the setup page.
- **Touch joystick on real phones.** Tested with a mouse and keyboard in Chrome's phone mode, not with fingers.
- **Screen readers** and a manual accessibility review.
- **Legal review** of the privacy and terms pages.

## Known limits

- Running games live in memory. Restarting the server ends them. Only one server instance can run.
- A banned player who clears the browser data could return with another nickname. Use **Lock room** as well.
- No nickname filter is complete. The host can always rename or remove.
- Unusual activity is only shown to the host. Nothing is punished automatically.
- The load test used a fast local connection, not school Wi-Fi.
- Matching and ordering questions, accounts and achievements are prepared for, not included.
- Free hosting: Render's free plan gives about a tenth of a processor core. One class of 30 in Among Sums measured about half of that on this computer, so one class fits; two classes playing Among Sums at the same moment may lag.
- Endless problems: the first- and second-grade topics about shapes and geometry have only about a dozen different questions per level, so they repeat in a long game. Every other topic gave 40 different problems per level in the test; negative numbers gave 990+ in 1,000.
- Coins are saved in the browser. Clearing browser data, or another phone, starts again from zero.
- Game balance was tuned with simulated classes, not real pupils. The numbers (points, thrust, eggs, prizes, catch limit) are in one place each and easy to change after a trial lesson.
