# Data protection notes for the operator

The public texts are at `/privacy` and `/terms`, in Czech and English. They describe what the software really does. They are a starting point, not legal advice: have them checked by your school's data protection officer before use with pupils.

| Data | Why | Where | How long |
| --- | --- | --- | --- |
| Nickname, character, answers, points | Running the game | Server memory only | Until the room closes: 20 minutes after the host leaves, 4 hours without activity at most |
| IP address | Limits against attacks | Server memory only | Minutes, at most until the room closes |
| Totals per game and per question | Statistics | Database, without any person | Permanent |
| Language, sound, character, coins, key to return to a game | Comfort of the player | The player's own device only | Until the browser data is cleared |
| Administrator session (hash) | Sign-in | Database | 8 hours |

**Before using it with pupils**

1. Fill in `OPERATOR_NAME` and `OPERATOR_CONTACT`.
2. Accept the data processing agreement of your hosting provider and choose a server in the EU (`render.yaml` uses Frankfurt).
3. Check the log settings of the hosting provider; its own logs can contain IP addresses.
4. Tell pupils not to use their full name as a nickname.

**Questions for whoever checks this** (a data protection officer or a lawyer)

1. Who is the controller when a teacher hosts a game in class: the operator, the school, or both? Is a contract with each school needed?
2. Which legal basis fits (for example legitimate interest), and should `/privacy` name it?
3. Is the name in `OPERATOR_NAME` the person or company that is really responsible?
4. Render and Neon (Databricks) are American companies. Are their data processing addenda (render.com/dpa, databricks.com/legal/dpa) enough? In which region is the Neon database?
5. Results show the number of right answers of each player on the big screen. Is that fine, or should it be possible to hide it?

**Built-in protection:** no accounts, no advertising, no tracking, no third-party fonts or scripts, only prepared chat messages, nickname filter for Czech and English, host can rename, remove and lock.
