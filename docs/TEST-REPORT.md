# HOMIverse 3.0 test report

14 December 2026, 2.2: 27 languages, a settings page, translation questions and the English subject. 13 December 2026, 2.1: Homi Fight made simple (one button) and the Admin's recorded voice and battle music added. 12 December 2026, 2.0: Homi Fight added. Earlier the same day: ship sizes and quicker voting. 11 December 2026: after Among Sums, endless topics and the new avatar wardrobe were added (1.1: 10 December, the six games). Everything under "Performed" was really run on the delivered code. Everything not run is listed under "Not tested".

## Performed

- 3.0: Homi Robot, Smyčka, Blackout and Učitel je Admin. 11 new tests: the rules of each game, pauses, late joiners, people who leave, a whole room over the network for all four, and balance with bot classes of 3, 12, 25 and 60 that get 72 % right. 154/154 unit and integration tests. Each game played in real Chrome on a host screen and four phones (Czech, English, Ukrainian, one 360 px wide) with a mistake, a pause and reloads. Found and fixed: two quick filter changes in the library could lose the first one; long words broke in the middle on phone answer buttons. Not tested: real classes, real phones.

- 2.9: twenty new subjects or new grades, 145 quizzes and 1,160 questions. 7 new tests: every question has four different options (or a truth or a number), an explanation, Czech and English text, no repeats within a subject, no Czech left in the English, the grades on the home page match the database, 33 calculated answers are recomputed. A database that already had English gets the missing grades and nothing twice. Questions whose right answer stood out by its length were rewritten (70). Not checked: no teacher has read the questions yet.

- 2.8: Zombie Outbreak removed with its tests, so nine games are left. The type check and all remaining unit and integration tests pass.

- 2.7: bots fill a room. 3 new tests: a quiz room with 1 person and 5 bots (adding, changing, removing, refused once the game runs, every bot answers every question and is right most of the time, the game reaches results); Among Sums and Homi Fight start with 1 person and 4 bots (no bot is a physicist, a bot walks to a task and solves a step; a bot hero runs on the course); Zombie Outbreak starts with 1 person and 19 bots and still fills to 100. 151/151 tests. The waiting room's bot panel looked at in Chrome.

- 2.6: Zombie Outbreak in 3D. 14 tests (13 on the engine: 100 with bots and no bot names, role shares, zombie counts, no secrets on other phones, shift rotation, punishment, alert people cannot be bitten, shooting unmasks and friendly fire stuns, the vote, early ends, every size from 20 to 65 ends within the time; 1 over the network: fewer than 20 need the practice switch, a whole room from lobby to results, an answer through a real connection, the phone never gets the correct option). Simulated 10 games for each size 20, 25 … 65 at three skill levels: at 70 % right answers humans win 40 to 80 % of games, at 85 % 80 to 100 %, at 55 % 10 to 90 %; every game 5 to 7 minutes, no endless loop. Real Chrome with software WebGL: host and two landscape phones (Czech and English) through the gate, the Boss, the tutorial, a shift answered on the phone, a wave, the vote, the Hive Core and results, axe clean; every screen looked at. Fixed on screenshots: people stuck at the door on slow computers, white explosions covering the field, the underground hidden behind earth, the Boss behind the phone's panel, the landing pad off screen, defenders looking as if they stood on the roof, fog hiding the whole base. 148/148 tests; the full real-Chrome suite "no problems" (its first run timed out once on the library's topic filter, which passed on the rerun and alone).

- 2.5: Floor is Lava redrawn: a tile grid during the question; after it a full-screen stage where blocks drop one by one, a lava wave rises and the camera keeps the lava at 1/6 of the screen and the leader at the middle; synthesized music, a final-duel track at two players. Looked at in real Chrome with 14 and 65 players (screenshots at 5 moments per reveal); fixed on them: dark names, overlapping top-3 names at 65, the grid's size. 134/134 tests; the Floor is Lava browser game "no problems".

- 2.4: Floor is Lava. 7 new rule tests (point bands, lava rises, falling, ghost blocks, the calm 4th question, late joiners as ghosts, easy-first order, early end solo and in teams); 133/133 unit and integration tests; a whole 12-question Floor is Lava game in real Chrome with host, 4 phones, pause and reloads: "no problems". Fixed on screenshots: avatars cut off on tall towers.

- 2.3: German grade 6 (9 quizzes, 72 questions, 2 new tests) and physics for grades 6 to 12 (14 quizzes, 112 questions). Type check clean; 122/122 unit and integration tests (3 new for physics, the seeding test now expects maths, English and physics); full real-Chrome suite "no problems"; no page wider than a 390 px phone in cs, en, uk, vi, sl including the grade-12 physics list.

- Types: `tsc --noEmit --noUnusedLocals` clean across server, web, shared and tests.
- Unit and integration: 119 of 119 pass (111 before, 8 new in `tests/lang.test.ts`).
- Languages: every dictionary is checked to cover the same keys, to invent none (the compiler names any key that is not real), to keep every `{placeholder}` that English has, and to leave no key that resolves to nothing through the fallback chain.
- Translation questions: the answerable languages are derived from the options and checked to be at least twelve, to exclude English, and to include Czech, Slovak, Polish, Ukrainian, Russian, Vietnamese and German. Every question in the English subject is checked to have four different options, in every language it carries, and one correct answer.
- Real Chrome: the whole suite again reports "no problems", now including the new settings page in Czech and English on desktop, tablet and phone, and the language switch through a select.
- Phone width: no page is wider than a 390 px screen in Czech, English, Ukrainian, Vietnamese and Slovenian, checked separately after the picker was capped.
- Accessibility: axe WCAG A and AA clean on the home, settings and play pages in Czech, English and Ukrainian.
- Fonts: the installed Unbounded and Onest carry Latin, Latin-Extended, Cyrillic and Vietnamese, which is what limited the list to 27 languages. Checked by reading the shipped font files, not assumed.

| Area | What was done | Result |
| --- | --- | --- |
| Mathematics | All 1,002 questions in 74 quizzes. Except for 32 fixed facts, each one was solved a second time by separate code that reads the displayed Czech and English text. Also checked: no wrong option is accidentally right, same numbers and signs in both languages, notation, no repeats within a quiz. The checker was checked too: 970 deliberately wrong answers were all detected. | pass |
| Mathematics, facts | The 32 fixed facts (for example "a cube has 12 edges") were read one by one by the AI author. | pass |
| Game rules | 12 tests that play the rules of each game exactly: points and streaks, rocket distance, warp, overtaking and landing, eggs and the T-rex, locks, alarms and who opens the vault, best tiles first, one stolen tile per player per question, chests, the alpha and its catch limit, team versions of each, lead changes. | pass |
| Game balance | Simulated classes of 30 with mixed skill, each game solo and in teams, three times each. Before tuning, Island Grab left 20 of 30 players with nothing and Pack Hunt let one player run away; both were changed. After tuning nobody ends at zero, the lead changes hands 2 to 6 times per game, and team scores end close. | pass |
| Among Sums rules | 15 tests on the game engine: roles (one physicist per seven, always a minority, physicists know each other), a task as a chain of three problems at its console, the lock and swap after a wrong answer, ruler range, recharge, walls and fellow physicists, report and emergency button, talk-first voting, ties and skips, one emergency per player, every way to win (repair, catch, outnumber, reactor, time), physicists' answers never repairing, lights and reactor sabotage, vents, vision through walls and distance, ghosts, server-checked walking speed and walls, pause, late joining, removing a player. | pass |
| Among Sums ship sizes and voting | 4 tests: on the small, medium and large ship every console, vent, panel and up to 50 seats are reachable and outside walls, each console stays in its room, and each ship is clearly bigger than the last; the size follows the number of players or the teacher's choice; a task works at the large ship's consoles; a meeting ends as soon as every connected player has voted, gives the rest 10 seconds once more than half have voted, and still ends on time if nobody votes. Seen in Chrome with 25 players on the large ship, phone and big screen. | pass |
| Among Sums over the network | 3 tests: three players needed; a whole mission through real connections (roles reach phones but not the big screen, moves accepted and teleports refused, a task, a knockout, a report, a vote, results and saved statistics); its actions refused outside the mission. Scores stay hidden while playing, so points cannot give a physicist away. | pass |
| Homi Fight levels | 4 tests: the course is flat (only spikes and pits, nothing the hero could get stuck at) and the same on every phone; each part takes as long as its time and later parts are busier; for every obstacle on 18 courses the stretch where a jump clears it is at least 1.65 tiles (about 0.3 s; a single spike 0.5 s, a pit 0.6 s), and a player who jumps about a tile before each obstacle clears every course; in the arena a jump clears the floor laser, and the class is spread over the floor for 1 to 40 players. | pass |
| Homi Fight rules | 15 tests on the engine: no running during the intro, server-checked speed and floor; the floor laser: its warning never hurts, standing gets hit, a jump just before it and a jump that reaches the server a moment late both count as dodges; a moment of blinking after a hit; five hits knock you out; a pit costs a heart and puts you a few steps back, a spike costs a heart; three right answers bring you back with the class and a wrong one only waits a moment; gates open on time, pull stragglers along and refill hearts; everybody keeps their spot in the arena; the Admin's health per player; guns fire only while standing, at small admins coming close first; small admins and shock waves hit who stands and miss who jumps, two waves in the second half; shields cracked by any right answer, bringing the knocked out back and giving a heart, or exploding; nobody loses on the run, everybody out in the arena means the Admin wins; the portal; pause. | pass |
| Homi Fight over the network | 1 test: three players needed; a whole room through real connections: settings, ticks to phones and the big screen, a move accepted, a knockout and three answers back, an answer refused without a question, ending, results and saved statistics. | pass |
| Browser, Homi Fight | Desktop Chrome, one host screen and four phones (one in English, one turned sideways, one 360 px wide): setup; the tutorial with the rules in pictures and a practice jump; the intro; heroes running by themselves; every phone pressing Space a moment before each obstacle, judged from the server's position, lost no heart; a tap anywhere on the screen jumps; the JUMP! cue before a floor laser; a knockout and three answers through the real options and keypad; waiting at a closed gate; three gates; the arena; the floor laser with JUMP! on the big screen; a shock wave and small admins with JUMP! on a small phone; a shield broken by answers on every phone; the portal, results and coins. The big screen loaded the recorded voice and the music. Every screen looked at by eye. | pass |
| Homi Fight balance | Whole games played by bot classes on the real engine: each bot runs the real physics, jumps at the danger with a human reaction time (a fifth of a second, sometimes a lot later) or misses it, and answers with some accuracy after 3.5 to 8.5 seconds of thinking. Average classes of 4, 12 and 25 won on easy in 6.3 to 6.7 minutes with about two knockouts each; 12 good players on medium 7.4 minutes; 25 good players on hard 8.5 minutes; 8 weak players on hard 10.6 to 10.9 minutes. A class that hardly jumps lost in the arena after 4.6 to 6.4 minutes. Before the change, a class that barely tried lost on the run in under a minute. | pass, see not tested |
| Sound files | 20 Czech voice lines and one battle track from ElevenLabs, trimmed of silence and levelled to the same loudness (voice about −15.5 LUFS, music −17.4 LUFS, so the voice stays on top); the music cut before its fade-out so it loops. Served as audio/mpeg; a missing file is detected and skipped. | pass |
| Endless problems | 7 tests: one topic for negative numbers with nine parts; every topic at every level checked for 40 problems (four different options, real answers, no "undefined" or "NaN" in Czech or English); 1,000 negative-number problems per level, at least 990 different; no true/false in Among Sums; a 30-question game without repeats, easier first. | pass, see limits |
| Game server | 28 tests: full 30-player games in all six games, solo and in teams (12 games), 50 players in one room, six rooms at once, solo or teams by default and switchable, scoring, timers, pause during a question and during the result, skip, end, late joining into the smaller team, reconnecting of one player, of everybody and of the host, unique PINs. | pass |
| Security | 17 tests: every administrator address without sign-in, sessions, logout, requests from other websites, invalid data, duplicate answers, spam, PIN and code guessing, host controls used by students, data exposure, nickname filter with 78 sample names. | pass |
| Databases | All 111 automated tests ran on the built-in database and on PostgreSQL 16. Upgrading a 1.2 database (as on the live site) adds Homi Fight, keeps mode settings and game statistics, and changes nothing when run twice; checked on both databases. | pass |
| Browser, Among Sums | Desktop Chrome, one host screen and four phones (one in English, one 360 px wide): the new setup (topic, part, difficulty), roles on phones only, driving with the arrow keys followed by the server, a whole task through the real keypad and options, lights out, a knockout, a ghost, a report, a meeting with a phrase and votes, the ejection, results and coins. | pass |
| Browser | Desktop Chrome: every page in Czech and English at desktop and phone size, Czech also at tablet size. Six complete 12-question games, one per game, with one host and four phone-sized players, one of them in English; three of the six in teams. The game board on the big screen and the status card on the phone checked in every round. Quiz creation, editing, publishing, deletion. Renaming, moving, banning, locking. QR code decoded from the screen and read through a simulated camera. | pass |
| Avatar editor | Every customising tab opened and a choice made in each, at four screen widths from 360 px up, with the processor slowed to six times slower than this computer. Checked that no tab sits off screen and that a choice changes the avatar. | pass |
| Result timing | Two phones answer the same question, one right and one wrong. Measured how long each keeps its own result on screen. Right: 1.3 s. Wrong: 3.4 s. | pass |
| Accessibility | Automatic axe check (WCAG A and AA) on every captured screen. | no findings |
| Load, Among Sums | Production build in its own process, phones simulated in another: 30 phones driving around one ship, each sending 10 moves a second, for 25 seconds. Server: 5 % of one processor core, 8 updates a second per phone, 2.4 KB a second per phone, buttons answered in 1 ms. 60 phones in two ships: 6 %. | pass, see limits |
| Load, Homi Fight | 30 simulated phones in one room, each hero running by itself and jumping now and then with the real physics, reporting up to 11 times a second; 10 seconds on the run, 10 in the arena with small admins, lasers, waves and everybody shooting. The server's game loop used under 1 % of one processor core; everything together, with the 30 phones in the same process, 5 to 9 %. 10 updates a second per phone, about 10 KB a second per phone. | pass, see limits |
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

26. Found while building 2.0: the Admin's picture was built inside a React effect, where React does not draw at once, so an empty picture was saved and a plain box appeared instead of the Admin.
27. On a narrow phone the Admin behind the course covered the whole screen; he is now smaller and fainter in portrait.
28. The arena showed a black band under the floor on wide screens.
29. Names of players standing close together were printed over each other; overlapping names are now left out.
30. A slam wave or laser wall coming from off screen gave no warning on a narrow phone; an orange mark and a green mark at the wall's opening now show it.
31. "Getting harder" was invisible again when selected (white text on a white button); fixed for good in the stylesheet.
32. The new mode card had no background colour, so its subtitle was yellow on yellow.
33. With eight games the home page left a gap in the grid; the two big games now share the first row.
34. A test of saved statistics read the newest row, which could belong to an older room finishing in the background on PostgreSQL; it now reads its own game.

35. Found while simplifying Homi Fight (2.1): the first pit came less than two seconds after the start; the run now begins with about five seconds of flat ground.
36. Two spikes side by side left only a quarter of a second to jump; the jump is a little higher now, every obstacle leaves at least 0.3 s.
37. A small class stood far from the Admin, so phones never showed him and waves came into view too late; a small class now stands close to him.
38. On a portrait phone the JUMP! sign covered the heroes; it now sits above them.
39. A class that barely jumped lost within a minute on the run; now only the arena can be lost, and the next gate brings everybody back.
40. The rules on the big screen took over the numbered style of the other games' rules and became unreadable; background lines crossed the rule cards.

41. A duplicated wrong answer ("sleeped" twice) in the irregular verbs quiz, caught by the new content test. The helper that builds an English question now refuses a repeated option instead of shipping a three-choice question.
42. The new settings page reused the class name `.settings`, which already belonged to the host's room-settings grid. It overrode that grid and pushed the host setup page to 580 px on a 390 px phone. The player's page is now `.page-settings`.
43. The settings cards used a class `.card` that does not exist in this stylesheet, so they had no white background and their text sat on the yellow page, failing colour contrast. They use `.panel`, like every other white box.
44. The English word art on the home page inherited the maths colouring, where a `:nth-child` rule beat it on specificity and kept the text coral on yellow (3.29:1). It has its own `.word-art` style now.
45. The language picker became a select, which at its natural width pushed the player's top bar past the edge of a phone screen. It is capped, and the row may shrink.
46. The browser test read the whole page looking for Czech text in the English version. The picker names every language in its own language, so "Čeština" is supposed to appear; the check now leaves the picker out.

47. Found on the live site right after deploying 2.2: the new English subject was missing, because the seed only filled a database that was completely empty and the running server already had maths in it. Seeding is now decided per subject, so a new subject reaches a server that has been running for weeks without touching what is already there. A test now seeds a maths-only database, checks English appears, and seeds again to check nothing is duplicated.

## Not tested

- Floor is Lava has not been played by a real class. The balance (3 start blocks, lava capped at +5) is worked out on paper, not watched; 60 towers on one projector were not looked at, only up to 4.

- 2.3 German: the 72 questions follow the Beste Freunde A1.1 table of contents, but no German teacher has checked them against the book.

- 2.3 physics: the 112 questions were checked by tests for shape, decimals and 26 recomputed answers, but not read by a physics teacher. Grades 10 to 12 follow a general secondary-school order, not one specific school's plan.

- The 19 languages that are listed but not translated. They fall back to English by design, which is tested, but no speaker has read them because there is nothing yet to read.
- The six new dictionaries have not been read by a native speaker. The compiler and the tests can prove a string is present and keeps its placeholders; they cannot prove it is good Slovak.
- Translation questions have never been played by a real class, only by the test suite.
- The English quizzes have not been checked by an English teacher.

- **Real phones and tablets.** iPhone, Android and Safari were not available. Test with two or three real phones before the first lesson.
- **Real online deployment.** The Render blueprint was used to put the site online from GitHub, but no test was run against the live address; the results above come from this computer. The Dockerfile was not run, and the Windows start file was not run on Windows.
- **Real pupils.** Difficulty, pace and game balance need a trial lesson. A teacher should also look through the quizzes.
- **Among Sums balance.** Not simulated: how fast children walk, solve and find each other cannot be guessed honestly. The default (10 minutes, one physicist per seven players, 4 tasks of 3 problems, ruler every 25 s) follows the pacing of the original game and needs a trial lesson. Every number is a setting on the setup page.
- **Touch on real phones.** Tested with a mouse and keyboard in Chrome's phone mode, not with fingers. Homi Fight now needs only a tap anywhere, which is the simplest possible input, but how quickly a real phone's tap reaches the server over school Wi-Fi was not measured; the dodge check allows about half a second.
- **Homi Fight balance and length with people.** The 7 to 9 minutes come from bot classes (see above), not from children or adults. How often real players get hit and come back needs a trial. The numbers are at the top of `server/game/fight.ts` and `shared/fight.ts`.
- **Sound.** Nothing was listened to (the test computer has no speakers): not the Admin's recorded lines, not the battle music, not the sound effects. The music was generated with ElevenLabs' instrumental switch off, so it may contain singing. Whether the bracketed directions such as "[laughs]" were acted rather than read out was not heard either. English recordings do not exist yet: English games show the Admin's lines as text.
- **Screen readers** and a manual accessibility review.
- **Legal review** of the privacy and terms pages.

## Known limits

- Running games live in memory. Restarting the server ends them. Only one server instance can run.
- A banned player who clears the browser data could return with another nickname. Use **Lock room** as well.
- No nickname filter is complete. The host can always rename or remove.
- Unusual activity is only shown to the host. Nothing is punished automatically.
- The load test used a fast local connection, not school Wi-Fi.
- Matching and ordering questions, accounts and achievements are prepared for, not included.
- Homi Fight sends about 10 KB a second to each phone: a 9-minute game of 30 players is about 160 MB of traffic.
- Free hosting: Render's free plan gives about a tenth of a processor core. One class of 30 in Among Sums measured about half of that on this computer, so one class fits; two classes playing Among Sums at the same moment may lag.
- Endless problems: the first- and second-grade topics about shapes and geometry have only about a dozen different questions per level, so they repeat in a long game. Every other topic gave 40 different problems per level in the test; negative numbers gave 990+ in 1,000.
- Coins are saved in the browser. Clearing browser data, or another phone, starts again from zero.
- Game balance was tuned with simulated classes, not real pupils. The numbers (points, thrust, eggs, prizes, catch limit) are in one place each and easy to change after a trial lesson.
