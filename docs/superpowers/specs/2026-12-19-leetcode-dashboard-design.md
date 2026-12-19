# LeetCode Dashboard: plan for review

I think this is for steady interview-style practice: you open one page each day and it tells you what to solve next. Correct me if not.

## What I found in your vault (path set in `.env`)
- 77 DSA notes: Graphs 33, Arrays 18, Binary Search 16, Linked List 5, Hashing 5. The Trees folder has no notes.
- 5 notes are empty: Aggressive Cows, Book Allocation, M Bouquets, Word Ladder II, Path With Minimum Effort. A few others are only a line or two. I'll treat these as signs of weakness.
- No note has a LeetCode link, so I'll match by title and show you uncertain matches to confirm.
- Your style: example I/O, then Brute / Better / Optimal, pseudocode, then T.C and S.C. New notes will follow it.

## Your decisions
1. **LeetCode username:** set in `.env`. I'll check that it resolves to your profile as the first step.
2. **Login:** use your session cookie, kept in a git-ignored local file. You paste it into that file, not into chat.
3. **Daily questions:** a mix of started and untouched topics. My proposed split is 2 from your weakest started topics and 1 beginner-level question from an untouched topic.
4. **Notes:** Claude drafts, you edit the draft in the dashboard if needed, and nothing reaches the vault until you approve.

## How it will be built
- **Recommended:** a small Node app on your PC, opened in the browser. It can read LeetCode, write to your vault and refresh itself.
- **Not chosen:** an Obsidian-only dashboard (weaker for syncing and heatmaps) or a hosted site (can't reach your local vault).

## Steps
1. **Scan:** import LeetCode solves and vault notes, merge them, and save the result locally.
2. **Find weak topics:** score each topic on problems solved, difficulty mix, failed attempts, time since last practice, and empty or thin notes. Show the reason beside each score.
3. **Pick three daily:** unsolved, free problems: 2 from weak started topics, 1 from an untouched topic, matched to your level. They change each local day, or at the next launch if the PC was off; unsolved ones move to a backlog.
4. **Build the page:** today's three with links and status, weakest topic, topics to improve, topics not started, and a heatmap that turns greener with each daily question solved.
5. **Detect solves:** check LeetCode regularly, with a "Check now" button, and turn the question green once accepted.
6. **Create the note:** Claude Code drafts it from your accepted code, in your style and with the problem link. You edit and approve it in the dashboard, then it is saved in the matching topic folder. Never overwrite a note; if one exists, leave it and tell you.
7. **Test:** cover scoring, daily picks, title matching and note safety with automated tests, then try one real solve end to end.

## Worth knowing
- Your vault has the Obsidian Git plugin, so approved notes may also sync to your GitHub repo.
- LeetCode has no official public API, so a site change could break syncing. The last saved data will still show, and you can mark solves by hand.

## Added while building
- All personal settings (username, cookie, vault path) live in a git-ignored `.env`.
- LeetCode shows 412 solves, far more than the vault covers. A topic is "untouched" only if it has fewer than 5 LeetCode solves and fewer than 3 notes.
- Topics LeetCode's public data omits (such as Heap) are "unknown" until the cookie is added. They are never assumed weak.
- Obsidian Git auto-push is off in the vault, so notes are pushed only when the owner does it.
