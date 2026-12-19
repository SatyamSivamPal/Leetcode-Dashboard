# LeetCode dashboard

A personal practice dashboard that runs on your own PC. Every day it picks three fresh LeetCode problems from your weak topics, tracks what you solve, helps you revise, and drafts Obsidian notes for you to approve.

## What it does
| Feature | What you get |
|---|---|
| Daily three | Two problems from weak topics and one from a topic you've barely touched |
| Focus timer | Starts when you open a problem and stops when LeetCode accepts your answer |
| Hints | Up to three per problem, each more specific, never with code |
| Code review | Time and space complexity, plus one useful improvement to your accepted code |
| Obsidian notes | A draft in your own style with a picture of the problem; saved only when you approve it |
| Revision cards | Solved problems return after 3, 7 and 21 days |
| Quiz | Multiple-choice questions on problems you've already solved |
| Topic ring and bars | Your strong and weak topics, and the reasons behind each score |
| Heatmap, streak and weekly summary | Your progress over time |
| Email reminder | One evening email, only if something is left to do |

## What you need
- Windows with [Node.js](https://nodejs.org) 22 or later. There are no packages to install.
- An Obsidian vault with a `DSA` folder.
- [Claude Code](https://claude.com/claude-code), signed in, for notes, hints, reviews, quizzes and email. These use your Claude plan.
- Chrome or Edge, for problem pictures.

## Set up
1. Copy `.env.example` to `.env` and fill it in. Git ignores `.env`; never share it.
2. Sign in at leetcode.com, press F12 and open Application > Cookies. Copy `LEETCODE_SESSION` and `csrftoken` into `LEETCODE_SESSION` and `LEETCODE_CSRF`. Without them, the app sees only topic counts and your latest solves.
3. For reminders, connect Gmail in your Claude settings, then set `REMINDER_EMAIL` and `REMINDER_TIME`.
4. If you reach LeetCode through a proxy, set `LEETCODE_PROXY`.

| Setting | Meaning |
|---|---|
| `LEETCODE_USERNAME` | Your LeetCode username (required) |
| `OBSIDIAN_VAULT` | Full path to your vault (required) |
| `LEETCODE_SESSION`, `LEETCODE_CSRF` | Your LeetCode login cookies |
| `LEETCODE_PROXY` | Proxy used only for LeetCode |
| `REMINDER_EMAIL`, `REMINDER_TIME` | Where and when to send the reminder, such as `20:00` |
| `PORT` | Defaults to `4321` |

## Every day
1. Start your proxy, if you use one.
2. Run `npm start` in this folder and keep the window open. Press Ctrl + C to stop.
3. Open http://localhost:4321.

Restart after changing `.env`.

## If something goes wrong
| Message | Fix |
|---|---|
| Port 4321 is busy | The dashboard is probably already running. Open the link, or change `PORT` |
| LeetCode could not be reached | Start your proxy or check your connection, then choose Check now |
| Your LeetCode login has expired | Copy fresh cookies into `.env` and restart |
| Gmail is not connected in Claude | Type `/mcp` in Claude Code, reconnect Gmail, then send a test email from the page |

## How it decides
- **Topic score (0 to 100, higher is weaker):** solves against a target 40%, share of Medium and Hard 20%, failed attempts 15%, time since last practice 15%, empty or short notes 10%. Missing signals are left out. Targets are in `src/topics.js`.
- **Barely touched:** fewer than 5 solves and fewer than 3 notes.
- **Ring:** strength is 100 minus the score. Strong is 85 and up; weak is 70 and below, or barely touched.
- **Daily three:** your weakest topic, one of the next three weakest, and one barely touched topic. New ones appear at midnight, or the next time you start the app.
- **Solves:** checked every 5 minutes. Only solves made after a problem was assigned count.
- **Revision:** two cards a day. "I forgot" starts again at 3 days. Solving a problem again on LeetCode counts as remembered.
- **Quiz:** Claude answers its own questions a second time without the key, and mismatches are dropped. A missed question sends its problem back to revision in 3 days.
- **Timer:** one problem at a time, and at most 2 hours per sitting.

## Privacy and safety
- The page is served only to your own PC.
- Your cookie goes only to leetcode.com. It is never shown on the page or written to the data files.
- Claude Code runs with its tools turned off, except for email, where it can use only Gmail's send tool.
- Existing notes are never overwritten, and nothing reaches your vault until you approve it.
- `data/` holds your history and is ignored by Git. Deleting it resets your progress.

LeetCode has no official public API, so a change to the site could break syncing.

## Project layout
| Path | Contents |
|---|---|
| `src/server.js`, `src/service.js` | The local server and the logic that ties everything together |
| `src/leetcode.js`, `src/vault.js`, `src/claude.js`, `src/mail.js` | LeetCode, Obsidian, Claude Code and email |
| `src/analyze.js`, `src/picks.js`, `src/review.js`, `src/week.js`, `src/quiz.js` | Scoring, daily picks, revision, weekly summary and quiz |
| `public/` | The page |
| `test/` | Automated tests; run them with `npm test` |
