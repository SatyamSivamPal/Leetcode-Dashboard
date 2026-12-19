import fs from 'node:fs';
import path from 'node:path';
import { addDays, dayKey } from './dates.js';
import { createStore } from './store.js';
import { TOPICS } from './topics.js';
import { analyzeTopics } from './analyze.js';
import { pickDaily, markSolved } from './picks.js';
import { matchTitle } from './match.js';
import { scanVault, saveNote, saveImage, removeImage, listFolders, styleSamples } from './vault.js';
import { buildPrompt, buildHintPrompt, buildReviewPrompt, parseReview, REVIEW_SYSTEM, draftWithClaude, htmlToText, HINTS, HINT_SYSTEM } from './notes.js';
import { seedReviews, pickRevision, nextReview } from './review.js';
import { quizProblems, quizPrompt, parseQuiz, checkPrompt, agreed, QUIZ_SYSTEM, CHECK_SYSTEM } from './quiz.js';
import { summarise, streak, weekStart } from './week.js';
import { sendMail, reminder } from './mail.js';
import { shotPage, takeShot } from './shot.js';

const HOUR = 36e5;
const SITTING = 2 * HOUR; // a timer left running overnight shouldn't count as practice
export function createService({ config, dataDir, leetcode, draft = draftWithClaude, shoot = takeShot, mail = sendMail, now = Date.now }) {
  const blank = { days: {}, profile: null, solved: null, tried: null, lastSolved: {}, matches: {}, syncedAt: null, fullAt: 0,
    reviews: {}, revise: {}, scores: {}, quizzes: [], mail: { on: null, tries: 0, next: 0, error: null } };
  const store = createStore(path.join(dataDir, 'state.json'), {});
  const shelf = createStore(path.join(dataDir, 'catalog.json'), { at: 0, items: [] });
  const s = { ...blank, ...store.load() }; // files saved by older versions lack newer fields
  let cat = shelf.load(), problem = null, running = null, quizzing = null, quizError = null, notes = [], topics = [];
  const drafting = new Map(), hinting = new Map(), reviewing = new Map();
  let mailing = null;
  const save = () => store.save(s);
  const today = () => dayKey(new Date(now()));

  function linkNotes() {
    for (const n of notes) {
      if (n.link) n.slug = n.link;
      else if (n.path in s.matches) n.slug = s.matches[n.path];
      else if (!n.theory) {
        const m = matchTitle(n.title, cat.items);
        if (m?.sure) n.slug = m.slug; else if (m) n.guess = m.slug;
      }
    }
  }
  function analyse() {
    notes = scanVault(config.vault);
    linkNotes();
    const per = {};
    for (const n of notes) for (const t of n.topics) {
      const x = (per[t] ||= { total: 0, thin: 0, last: null });
      x.total++; if (n.thin) x.thin++;
      if (!x.last || n.date > x.last) x.last = n.date;
    }
    topics = analyzeTopics({ today: today(), counts: s.profile?.counts || {}, solved: s.solved, tried: s.tried, notes: per,
      lastSolved: Object.fromEntries(Object.entries(s.lastSolved).map(([k, at]) => [k, dayKey(new Date(at))])), catalog: cat.items });
  }
  const excluded = () => new Set([...(s.solved || []), ...Object.keys(s.lastSolved), ...Object.values(s.days).flat().map(p => p.slug),
    ...notes.flatMap(n => [n.slug, n.guess].filter(Boolean))]);
  const stamp = p => ({ ...p, assignedAt: now() });

  function ensureToday() {
    if (s.days[today()] || !cat.items.length || !s.profile) return;
    analyse();
    const picks = pickDaily({ date: today(), topics, catalog: cat.items, excluded: excluded() });
    if (picks.length) { s.days[today()] = picks.map(stamp); save(); }
  }
  function solvedOn() {
    const at = { ...s.lastSolved };
    for (const p of Object.values(s.days).flat()) if (p.solvedAt) at[p.slug] = Math.max(at[p.slug] || 0, p.solvedAt);
    return Object.fromEntries(Object.entries(at).map(([slug, t]) => [slug, dayKey(new Date(t))]));
  }
  function ensureRevision() {
    if (s.revise[today()] || !cat.items.length || !s.syncedAt) return;
    seedReviews(s.reviews, solvedOn(), today());
    s.revise[today()] = pickRevision({ reviews: s.reviews, today: today(), solved: s.solved, topics, bySlug: new Map(cat.items.map(q => [q.slug, q])) })
      .map(r => ({ ...r, at: now() }));
    save();
  }
  function gradeRevision(r, remembered) {
    // Keep the schedule as it was, so changing an answer the same day doesn't count twice.
    if (r.remembered === undefined) r.before = s.reviews[r.slug] || null;
    r.remembered = remembered;
    s.reviews[r.slug] = nextReview(r.before, remembered, today());
  }
  // Picks made before the login was added may include old solves; swap those once.
  function swapOldSolves() {
    const day = s.days[today()];
    day?.forEach((p, i) => {
      if (p.solvedAt || !s.solved.includes(p.slug)) return;
      const [next] = pickDaily({ date: today(), topics, catalog: cat.items, excluded: excluded(), slots: [Math.min(i, 2)] });
      if (next) day[i] = stamp(next);
    });
  }
  async function run(force) {
    try {
      if (!cat.items.length || now() - cat.at > 7 * 24 * HOUR) {
        cat = { at: now(), items: await leetcode.catalog() };
        shelf.save(cat);
      }
      const recent = await leetcode.recent();
      for (const r of recent) s.lastSolved[r.slug] = Math.max(s.lastSolved[r.slug] || 0, r.at);
      const hits = markSolved(s.days, recent);
      for (const p of hits) stopTimer(p, p.solvedAt);
      save();
      const gained = leetcode.hasCookie && !s.solved;
      if (force || hits.length || gained || !s.profile || now() - s.fullAt > HOUR) {
        s.profile = await leetcode.profile();
        if (leetcode.hasCookie) Object.assign(s, await leetcode.statuses());
        s.fullAt = now();
      }
      analyse();
      if (gained) swapOldSolves();
      s.syncedAt = now();
      problem = null;
      save();
      ensureToday();
      seedReviews(s.reviews, solvedOn(), today());
      ensureRevision();
      for (const r of s.revise[today()] || []) if (r.remembered === undefined && recent.some(x => x.slug === r.slug && x.at >= r.at)) gradeRevision(r, true);
      s.scores[today()] = Object.fromEntries(topics.filter(t => t.score !== null).map(t => [t.slug, t.score]));
      save();
      if (leetcode.hasCookie) for (const p of hits) if (!noteFor(p)) makeDraft(dateOf(p), p.slug).catch(() => {});
    } catch (e) {
      problem = e.message;
      try { analyse(); ensureToday(); save(); } catch (x) { problem = x.message; }
    }
  }
  function stopTimer(p, at = now()) {
    if (!p.startedAt) return;
    p.spent = (p.spent || 0) + Math.max(0, Math.min(at - p.startedAt, SITTING));
    delete p.startedAt;
  }
  const dateOf = p => Object.keys(s.days).find(d => s.days[d].includes(p));
  const noteFor = p => p.notePath || notes.find(n => n.slug === p.slug)?.path || null;
  function find(date, slug) {
    const p = Object.hasOwn(s.days, date) && s.days[date].find(x => x.slug === slug);
    if (!p) throw new Error('That question is not in your history.');
    return p;
  }
  const shotFile = slug => path.join(dataDir, 'shots', slug + '.png');
  // A missing screenshot never blocks the note.
  async function makeShot(p, html) {
    p.image = p.shotError = null;
    try {
      const png = await shoot(await shotPage({ ...p, html, image: leetcode.image }));
      fs.mkdirSync(path.dirname(shotFile(p.slug)), { recursive: true });
      fs.writeFileSync(shotFile(p.slug), png);
      p.image = `leetcode-${p.id}-${p.slug}.png`;
    } catch (e) { p.shotError = e.message; }
  }
  // Pasted code first, then the recorded submission, then a recent one (for questions marked solved by hand).
  async function codeFor(p, pasted) {
    if (pasted.trim()) return pasted;
    if (!leetcode.hasCookie) return '';
    const id = p.submissionId || (await leetcode.recent().catch(() => [])).find(r => r.slug === p.slug)?.id;
    return (id && await leetcode.submission(id).catch(() => null)) || '';
  }
  async function writeReview(p, pasted) {
    p.reviewError = null;
    try {
      const code = (await codeFor(p, pasted)).slice(0, 20000);
      p.needsCode = !code;
      if (!code) throw new Error("Your code for this isn't on LeetCode yet. Paste it below, then choose Review my code.");
      const statement = htmlToText(await leetcode.statement(p.slug)).slice(0, 8000);
      p.review = { ...parseReview(await draft(buildReviewPrompt({ title: p.title, statement, code }), REVIEW_SYSTEM)), code };
    } catch (e) { p.reviewError = e.message; throw e; }
  }
  async function makeReview(date, slug, pasted = '') {
    const p = find(date, slug);
    if (!p.solvedAt) throw new Error('Solve the question first, then have its code reviewed.');
    if (!reviewing.has(slug)) reviewing.set(slug, writeReview(p, pasted).finally(() => { reviewing.delete(slug); save(); }));
    return reviewing.get(slug);
  }
  async function writeDraft(p, pasted) {
    p.draftError = null;
    try {
      const code = await codeFor(p, pasted);
      const html = await leetcode.statement(p.slug), statement = htmlToText(html).slice(0, 8000);
      const folder = TOPICS.find(t => t.slug === p.topic)?.folder || '';
      const [body] = await Promise.all([draft(buildPrompt({ title: p.title, statement, code: code.slice(0, 20000), samples: styleSamples(config.vault, folder) })), makeShot(p, html)]);
      p.draft = `https://leetcode.com/problems/${p.slug}/\n\n${p.image ? `![[${p.image}]]\n\n` : ''}${body}\n`;
      p.fromCode = Boolean(code);
    } catch (e) { p.draftError = e.message; throw e; }
  }
  async function writeHint(p) {
    p.hintError = null;
    try {
      const statement = htmlToText(await leetcode.statement(p.slug)).slice(0, 8000), hints = p.hints || [];
      p.hints = [...hints, (await draft(buildHintPrompt({ title: p.title, statement, hints }), HINT_SYSTEM)).slice(0, 600)];
    } catch (e) { p.hintError = e.message; throw e; }
  }
  async function makeHint(date, slug) {
    const p = find(date, slug);
    if ((p.hints || []).length >= HINTS) throw new Error('You have all the hints for this question.');
    if (!hinting.has(slug)) hinting.set(slug, writeHint(p).finally(() => { hinting.delete(slug); save(); }));
    return hinting.get(slug);
  }
  const quizPool = topic => [...new Set([...(s.solved || []), ...Object.keys(solvedOn())])].filter(x => {
    const q = cat.items.find(i => i.slug === x);
    return q && (!topic || q.tags.includes(topic));
  });
  async function writeQuiz(topic) {
    quizError = null;
    try {
      const pool = quizPool(topic), seed = `${now()}-`;
      if (!pool.length) throw new Error('Solve a problem on this topic first, then take its quiz.');
      const chosen = quizProblems({ slugs: pool, solvedOn: solvedOn(), avoid: new Set(s.quizzes.at(-1)?.questions.map(q => q.slug)), seed });
      const problems = await Promise.all(chosen.map(async slug => {
        const q = cat.items.find(i => i.slug === slug);
        return { slug, title: q.title, difficulty: q.difficulty, statement: htmlToText(await leetcode.statement(slug)).slice(0, 2500) };
      }));
      const made = parseQuiz(await draft(quizPrompt(problems, 7), QUIZ_SYSTEM), problems, seed);
      // A second pass answers without the key; questions it disagrees with are likely wrong or unclear.
      const questions = made.length ? agreed(made, await draft(checkPrompt(made), CHECK_SYSTEM)).slice(0, 5) : [];
      if (questions.length < 3) throw new Error('Too few questions passed the answer check. Try again.');
      s.quizzes = [...s.quizzes, { id: now(), topic: topic || null, questions }].slice(-60);
    } catch (e) { quizError = e.message; throw e; }
  }
  function weeks() {
    const done = solvedOn(), names = new Map(TOPICS.map(t => [t.slug, t.name])), tags = new Map(cat.items.map(q => [q.slug, q.tags]));
    const daily = Object.fromEntries(Object.entries(s.days).map(([d, l]) => [d, l.map(p => ({ solved: Boolean(p.solvedAt) }))]));
    const revised = Object.entries(s.revise).flatMap(([day, l]) => l.filter(r => r.remembered !== undefined).map(r => ({ day, remembered: r.remembered })));
    const middleOf = w => { const l = timed().filter(p => { const d = dayKey(new Date(p.solvedAt)); return d >= w.start && d <= w.end; }).map(minutes);
      return { total: l.reduce((a, b) => a + b, 0), typical: middle(l) }; };
    const named = l => l.map(x => ({ ...x, topic: names.get(x.topic) || x.topic }));
    const answered = s.quizzes.flatMap(z => z.questions).filter(q => q.on);
    return Array.from({ length: 8 }, (_, i) => {
      const w = summarise({ start: addDays(weekStart(today()), -7 * i), today: today(), solvedOn: done, revised, daily, notes: notes.map(n => n.date), scores: s.scores,
        // Nearly every problem is tagged Array, so it would always come first and say nothing.
        topicsOf: slug => (tags.get(slug) || []).filter(t => names.has(t) && t !== 'array') });
      const quiz = answered.filter(q => q.on >= w.start && q.on <= w.end);
      return { ...w, quiz: { asked: quiz.length, right: quiz.filter(q => q.chosen === q.answer).length }, focus: middleOf(w), topics: named(w.topics), better: named(w.better), worse: named(w.worse) };
    });
  }
  const minutes = p => Math.round((p.spent || 0) / 6e4);
  const timed = () => Object.values(s.days).flat().filter(p => p.solvedAt && minutes(p) >= 1);
  const middle = l => l.sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? null;
  const pending = () => ({ open: (s.days[today()] || []).filter(p => !p.solvedAt),
    revise: (s.revise[today()] || []).filter(r => r.remembered === undefined).map(r => ({ title: cat.items.find(q => q.slug === r.slug)?.title || r.slug })) });
  async function post(message) {
    if (!config.mailTo) throw new Error('Add REMINDER_EMAIL to .env and restart to get reminders.');
    return (mailing ||= mail({ to: config.mailTo, ...message }).then(() => { s.mail.error = null; }, e => { s.mail.error = e.message; throw e; })
      .finally(() => { mailing = null; save(); }));
  }
  const activeDays = () => [...Object.values(solvedOn()), ...s.quizzes.flatMap(z => z.questions.map(q => q.on)).filter(Boolean), ...Object.entries(s.revise).filter(([, l]) => l.some(r => r.remembered !== undefined)).map(([d]) => d)];
  async function makeDraft(date, slug, pasted = '') {
    const p = find(date, slug);
    if (!p.solvedAt) throw new Error('Solve the question first, then draft its note.');
    if (noteFor(p)) throw new Error(`This question already has a note at ${noteFor(p)}.`);
    if (!drafting.has(slug)) drafting.set(slug, writeDraft(p, pasted).finally(() => { drafting.delete(slug); save(); }));
    return drafting.get(slug);
  }
  analyse();

  return {
    sync(force = false) { return (running ||= run(force).finally(() => { running = null; })); },
    makeDraft, makeHint, makeReview,
    timer(date, slug, run) {
      const p = find(date, slug);
      if (run && p.solvedAt) throw new Error('This question is already solved.');
      for (const x of Object.values(s.days).flat()) if (x !== p || !run) stopTimer(x);
      if (run) p.startedAt ||= now();
      save();
    },
    /** Called every minute. At most one reminder a day, and only if something is left. */
    async remind() {
      if (!config.mailTo || s.mail.on === today() || now() < s.mail.next) return;
      const d = new Date(now()), time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (time < config.mailAt) return;
      await this.sync();
      const left = pending();
      if (!left.open.length && !left.revise.length) return;
      if (s.mail.day !== today()) Object.assign(s.mail, { day: today(), tries: 0 });
      if (s.mail.tries >= 3) return;
      s.mail.tries++; s.mail.next = now() + 15 * 6e4; save();
      await post(reminder({ ...left, streak: streak(activeDays(), today()), url: `http://localhost:${config.port}` }));
      s.mail.on = today(); save();
    },
    testMail: () => post({ subject: 'Your LeetCode reminders work', body: `This is a test from your dashboard. Reminders come at ${config.mailAt} when something is left for the day.` }),
    async makeQuiz(topic) {
      if (topic && !TOPICS.some(t => t.slug === topic)) throw new Error('Choose a topic from the list.');
      return (quizzing ||= writeQuiz(topic).finally(() => { quizzing = null; save(); }));
    },
    answerQuiz(id, index, choice) {
      const quiz = s.quizzes.at(-1), q = quiz?.id === id && quiz.questions[index];
      if (!q || ![0, 1, 2, 3].includes(choice)) throw new Error('That quiz question is no longer open.');
      if (q.chosen !== undefined) throw new Error('You already answered this question.');
      q.chosen = choice; q.on = today();
      // A miss means the idea has faded, so the problem comes back for revision soon.
      if (choice !== q.answer) s.reviews[q.slug] = { step: 0, due: addDays(today(), 3) };
      save();
    },
    revise(slug, remembered) {
      const r = (s.revise[today()] || []).find(x => x.slug === slug);
      if (!r) throw new Error("That problem isn't in today's revision.");
      gradeRevision(r, remembered); save();
    },
    /** The owner's note on a problem, for checking their memory against. */
    noteText(slug) {
      const at = notes.find(n => n.slug === slug)?.path, file = at && path.join(config.vault, at);
      return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/^!\[\[.*?\]\]\s*$/gm, '').trim() : null;
    },
    editDraft(date, slug, text) {
      const p = find(date, slug);
      if (p.notePath) throw new Error('This note is already saved.');
      p.draft = String(text); save();
    },
    approve(date, slug, { folder, title, content }) {
      const p = find(date, slug);
      if (p.notePath) throw new Error(`This question already has a note at ${p.notePath}.`);
      if (!String(content || '').trim()) throw new Error('The note is empty.');
      const wanted = p.image && String(content).includes(`![[${p.image}]]`) && fs.existsSync(shotFile(slug));
      const added = wanted && saveImage(config.vault, p.image, fs.readFileSync(shotFile(slug)));
      try { p.notePath = saveNote({ vault: config.vault, folder, title: String(title || ''), content: String(content) }); }
      catch (e) { if (added) removeImage(config.vault, p.image); throw e; }
      delete p.draft;
      save(); analyse();
    },
    setSolved(date, slug, solved) {
      const p = find(date, slug);
      if (solved) { p.solvedAt ||= now(); stopTimer(p, p.solvedAt); } else { delete p.solvedAt; delete p.submissionId; if (!s.lastSolved[slug]) delete s.reviews[slug]; }
      save();
    },
    shot(slug) {
      const known = Object.values(s.days).flat().some(p => p.slug === slug && p.image);
      return known && fs.existsSync(shotFile(slug)) ? fs.readFileSync(shotFile(slug)) : null;
    },
    setMatch(notePath, yes) {
      const n = notes.find(x => x.path === notePath && x.guess);
      if (!n) throw new Error('That note has no match to confirm.');
      s.matches[notePath] = yes ? n.guess : null;
      save(); analyse();
    },
    view() {
      ensureToday();
      ensureRevision();
      const show = (p, date) => ({ ...p, date, url: `https://leetcode.com/problems/${p.slug}/`, notePath: noteFor(p), drafting: drafting.has(p.slug),
        hinting: hinting.has(p.slug), hintsLeft: HINTS - (p.hints || []).length, reviewing: reviewing.has(p.slug), minutes: minutes(p),
        folder: TOPICS.find(t => t.slug === p.topic)?.folder });
      const items = new Map(cat.items.map(q => [q.slug, q])), titles = { get: slug => items.get(slug)?.title };
      return {
        date: today(), username: config.username, problem, syncing: Boolean(running), syncedAt: s.syncedAt, hasCookie: leetcode.hasCookie,
        total: s.profile?.total ?? null, noteCount: notes.length,
        topics: topics.map(t => ({ ...t, minutes: middle(timed().filter(p => p.topic === t.slug).map(minutes)) })),
        mail: { to: config.mailTo || null, at: config.mailAt, error: s.mail.error, sentToday: s.mail.on === today(), sending: Boolean(mailing) }, folders: listFolders(config.vault),
        today: (s.days[today()] || []).map(p => show(p, today())),
        backlog: Object.entries(s.days).filter(([d]) => d < today()).flatMap(([d, l]) => l.map(p => show(p, d)))
          .filter(p => !p.solvedAt || !p.notePath).reverse().sort((a, b) => Boolean(a.solvedAt) - Boolean(b.solvedAt)),
        revise: (s.revise[today()] || []).filter(r => items.has(r.slug)).map(r => {
          const q = items.get(r.slug), note = notes.find(n => n.slug === r.slug && n.size);
          return { slug: r.slug, title: q.title, id: q.id, difficulty: q.difficulty, from: r.from, remembered: r.remembered ?? null,
            solvedOn: solvedOn()[r.slug] || null, next: r.remembered === undefined ? null : s.reviews[r.slug]?.due ?? null, hasNote: Boolean(note),
            obsidian: note ? `obsidian://open?vault=${encodeURIComponent(path.basename(config.vault))}&file=${encodeURIComponent(note.path)}` : null };
        }),
        waiting: Object.entries(s.reviews).filter(([k, r]) => r.due && r.due <= today() && !(s.revise[today()] || []).some(x => x.slug === k)).length,
        quiz: {
          making: Boolean(quizzing), error: quizError, topics: TOPICS.filter(t => topics.some(x => x.slug === t.slug && x.solved)).map(t => ({ slug: t.slug, name: t.name })),
          // The answer stays on the server until the question has been answered.
          now: s.quizzes.length ? { id: s.quizzes.at(-1).id, topic: TOPICS.find(t => t.slug === s.quizzes.at(-1).topic)?.name || null,
            questions: s.quizzes.at(-1).questions.map(({ slug, title, question, options, answer, why, chosen }) =>
              (chosen === undefined ? { title, question, options } : { slug, title, question, options, answer, why, chosen })) } : null,
        },
        weeks: weeks(), streak: streak(activeDays(), today()),
        heat: Object.fromEntries(Object.entries(s.days).map(([d, l]) => [d, l.map(p => ({ title: p.title, slug: p.slug, topic: p.topicName, solved: Boolean(p.solvedAt) }))])),
        activity: s.profile?.calendar || {},
        guesses: notes.filter(n => n.guess).map(n => ({ path: n.path, title: n.title, guess: titles.get(n.guess) })),
      };
    },
  };
}
