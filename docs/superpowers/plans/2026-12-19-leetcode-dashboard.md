# LeetCode Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A local page giving three fresh problems a day, topic analysis, a heatmap and approved Obsidian notes.
**Architecture:** One Node process serves a static page and a small JSON API on 127.0.0.1. Pure modules (analysis, picks, matching) sit apart from I/O (LeetCode, vault, Claude Code).
**Tech Stack:** Node 26, no npm dependencies, `node:test`, plain HTML/CSS/JS.
**Spec:** docs/superpowers/specs/2026-12-19-leetcode-dashboard-design.md

## Global Constraints
- Secrets only in `.env`; never sent to the page, logged, or committed.
- Never overwrite a vault note; write only under `<vault>/DSA`, only after approval.
- Draft with Claude Code with every tool disabled.
- Days are local calendar days.

## Review Focus
- LeetCode offline or cookie expired: show saved data and say what to fix.
- A note with the same title already exists: refuse, change nothing.
- Problem titles with characters Windows forbids: still produce a valid filename.
- Reload or restart on the same day: the same three questions.
- A solve made before the question was assigned: does not count.

## Tasks
- [ ] 1. `src/dates.js`, `src/config.js`, `src/store.js`: local day keys, `.env` loading, atomic JSON save
- [ ] 2. `src/topics.js`, `src/match.js`, `src/vault.js`: topic table, title matching, vault scan, safe `saveNote`
- [ ] 3. `src/analyze.js`: `analyzeTopics(input) -> [{slug,name,state,score,reasons}]`
- [ ] 4. `src/picks.js`: `pickDaily(input) -> [{slug,topic,kind,...}]`, `markSolved`
- [ ] 5. `src/leetcode.js`: profile, recent solves, catalogue, statuses, statement, submitted code
- [ ] 6. `src/notes.js`: prompt and Claude Code drafting
- [ ] 7. `src/service.js`, `src/server.js`: orchestration and HTTP API with Host/Origin checks
- [ ] 8. `public/`: the page
- [ ] 9. Run against the real profile, screenshot, README

Each task: failing test in `test/<module>.test.js`, implement, `npm test` passes.
