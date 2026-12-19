const $ = id => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k.includes('-') || k === 'role') n.setAttribute(k, v); else n[k] = v;
  n.append(...kids.filter(x => x !== null && x !== undefined && x !== false));
  return n;
}
const day = (key, o) => new Date(key + 'T12:00').toLocaleDateString(undefined, o);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const problem = slug => `https://leetcode.com/problems/${slug}/`;
const link = (slug, text, className = '') => el('a', { href: problem(slug), target: '_blank', rel: 'noreferrer', textContent: text, className });
const table = (head, rows) => el('table', {}, ...[head, ...rows].map((r, i) => el('tr', {}, ...r.map(c => el(i ? 'td' : 'th', { textContent: c })))));
let state, seen = '', editing = null, failed = '', weekAt = 0, quizId = null, quizAt = 0, open = -1, deckKey = '', picked = null, pickedDay = null, stale = {};

async function call(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}
async function load() {
  let s;
  try { s = await call('/api/state'); }
  catch { seen = ''; return notice('The dashboard has stopped. Run "npm start" in its folder, then reload this page.'); }
  update(s);
}
async function act(url, body) {
  failed = '';
  const wait = call(url, body);
  if (['/api/draft', '/api/hint', '/api/quiz', '/api/review', '/api/test-mail'].includes(url)) setTimeout(load, 300);
  try { update(await wait); } catch (e) { failed = e.message; seen = ''; await load(); }
}
const notice = text => { $('notice').textContent = text; $('notice').hidden = !text; };
function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); setTimeout(() => $('toast').classList.remove('show'), 3500); }
function tip(node, text) {
  const show = () => { const b = node.getBoundingClientRect(), p = $('tip'); p.textContent = text; p.hidden = false;
    p.style.left = Math.max(8, Math.min(b.left + b.width / 2 - p.offsetWidth / 2, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.max(8, b.top - p.offsetHeight - 8) + 'px'; };
  node.addEventListener('mouseenter', show); node.addEventListener('focus', show);
  for (const e of ['mouseleave', 'blur']) node.addEventListener(e, () => { $('tip').hidden = true; });
}

/* Header: today as a live instrument */
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, at, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); n.append(...kids); return n; };
const clockTime = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const through = t => { const d = new Date(t); return (100 * (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60)) / 1440; };
function core(s) {
  const n = s.today.length || 3, done = s.today.filter(q => q.solvedAt).length, R = 42, C = 2 * Math.PI * R, gap = 12, len = C / n - gap;
  const arcs = Array.from({ length: n }, (_, i) => svg('circle', { r: R, class: 'arc' + (s.today[i]?.solvedAt ? ' on' : ''), 'stroke-dasharray': `${len} ${C - len}`, 'stroke-dashoffset': -(i * (len + gap) + gap / 2) }));
  $('core').replaceChildren(svg('svg', { viewBox: '-60 -60 120 120' }, svg('circle', { r: 55, class: 'orbit' }), svg('g', { transform: 'rotate(-90)' }, ...arcs), svg('g', { class: 'spinner' }, svg('circle', { cx: 55, r: 3.5 })),
    svg('text', { 'text-anchor': 'middle', dy: '.36em' }, String(done))));
  $('core').setAttribute('aria-label', `${done} of ${s.today.length} solved today`);
}
function scale(s) {
  const ticks = Array.from({ length: 97 }, (_, i) => { const t = el('i', { className: i % 24 === 0 ? 'tick long' : i % 4 === 0 ? 'tick hour' : 'tick' }); t.style.left = (100 * i) / 96 + '%'; return t; });
  const labels = [0, 6, 12, 18, 24].map(h => { const n = el('span', { textContent: h % 24 ? new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' }) : 'Midnight' }); n.style.left = (100 * h) / 24 + '%'; return n; });
  const midnight = new Date(s.date + 'T00:00').getTime(), solves = [...s.today, ...s.backlog].filter(q => q.solvedAt >= midnight);
  const dots = solves.map(q => { const d = el('b', { className: 'solve' }); d.style.left = through(q.solvedAt) + '%'; tip(d, `${q.title}\nSolved at ${clockTime(q.solvedAt)}`); return d; });
  $('scale').replaceChildren(el('div', { className: 'spent' }), ...ticks, ...labels, ...dots, el('div', { className: 'needle' }));
  $('scale').setAttribute('aria-label', `Your day so far, with ${plural(solves.length, 'solve')}`);
}
function beat() {
  const now = new Date(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1), mins = Math.ceil((end - now) / 6e4);
  const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }).formatToParts(now), of = t => parts.find(p => p.type === t)?.value ?? '';
  $('hm').textContent = `${of('hour')}:${of('minute')}`; $('sec').textContent = of('second');
  $('scale').style.setProperty('--now', through(now) + '%');
  $('left').textContent = `New questions in ${mins >= 60 ? `${Math.floor(mins / 60)} h ` : ''}${mins % 60} min`;
  if (!state) return;
  const ago = Math.floor((now - state.syncedAt) / 6e4);
  $('synced').textContent = state.syncing ? 'Checking LeetCode…' : state.problem ? 'LeetCode is out of reach' : !state.syncedAt ? '' : ago < 1 ? 'In sync with LeetCode' : `Checked ${ago < 60 ? `${ago} min` : clockTime(state.syncedAt)}${ago < 60 ? ' ago' : ''}`;
  document.querySelector('header').classList.toggle('busy', state.syncing); $('beat').classList.toggle('off', Boolean(state.problem));
}
beat(); setInterval(beat, 1000);

/* Questions */
const meta = q => `${q.difficulty}, ${q.topicName}${q.solvedAt ? `, solved${q.minutes ? ` in ${span(q.minutes)}` : ''}` : ''}`;
const span = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
function controls(q) {
  const code = el('textarea', { 'aria-label': 'Your accepted code' });
  const id = { date: q.date, slug: q.slug }, acts = el('div', { className: 'acts' }), out = [acts];
  const btn = (text, fn, className = '') => el('button', { textContent: text, onclick: fn, className });
  if (!q.solvedAt) {
    const go = link(q.slug, 'Solve on LeetCode', 'go main');
    if (q.date === state.date) go.addEventListener('click', () => { if (!q.startedAt) act('/api/timer', { ...id, run: true }); });
    acts.append(go, btn('Mark solved', () => act('/api/solved', { ...id, solved: true })));
    if (q.hinting) acts.append(el('span', { textContent: 'Thinking of a hint…' }));
    else if (q.hintsLeft) acts.append(btn(q.hints?.length ? `Next hint (${q.hintsLeft} left)` : 'Give me a hint', () => act('/api/hint', id), 'text'));
    if (q.hints?.length) out.unshift(el('ol', { className: 'hints', tabIndex: 0, 'aria-label': 'Hints' }, ...q.hints.map(h => el('li', { textContent: h }))));
    if (q.hintError) out.push(el('p', { className: 'err', textContent: q.hintError }));
  } else if (q.notePath) acts.append(el('span', { textContent: `Note saved in ${q.notePath.split('/').slice(0, -1).join('/')}` }));
  else if (q.drafting) acts.append(el('span', { textContent: 'Writing your note…' }));
  else if (q.draft) acts.append(btn('Review note', () => edit(q), 'main'));
  else {
    acts.append(btn('Draft note', () => act('/api/draft', { ...id, code: code.value }), 'main'),
      btn('Not solved', () => act('/api/solved', { ...id, solved: false }), 'text'));
  }
  if (q.solvedAt) {
    if (q.reviewing) acts.append(el('span', { textContent: 'Reading your code…' }));
    else acts.append(q.review ? btn('See code review', () => review(q)) : btn('Review my code', () => act('/api/review', { ...id, code: code.value })));
    if (!q.reviewing && (q.needsCode || !state.hasCookie))
    out.push(el('details', { open: Boolean(q.needsCode) }, el('summary', { textContent: 'Paste your accepted code' }), code));
    if (q.reviewError && !q.review) out.push(el('p', { className: 'err', textContent: q.reviewError }));
  }
  if (q.draftError) out.push(el('p', { className: 'err', textContent: q.draftError }));
  return out;
}
function show(i) {
  open = i;
  [...$('deck').children].forEach((p, n) => { p.classList.toggle('open', n === i); p.querySelector('h3 button')?.setAttribute('aria-expanded', n === i); });
}
function panel(q, i) {
  let wait;
  const p = el('article', { className: 'panel' }, el('div', { className: 'lay blue' }), el('div', { className: 'lay green' }), el('div', { className: 'lay light' }), el('div', { className: 'timer' }),
    el('div', { className: 'in' }, el('div', { className: 'num', textContent: q.id, 'aria-hidden': 'true' }),
      el('div', { className: 'foot' }, el('h3', {}, el('button', { textContent: q.title, onclick: () => show(i) })), el('p', { className: 'meta' }), el('div', { className: 'more' }))));
  p.onclick = () => show(i);
  p.onpointerenter = e => { if (e.pointerType === 'mouse' && innerWidth > 800 && !$('deck').contains(document.activeElement?.closest('textarea'))) wait = setTimeout(() => show(i), 130); };
  p.onpointerleave = () => clearTimeout(wait);
  p.onpointermove = e => { const b = p.getBoundingClientRect(); p.style.setProperty('--x', e.clientX - b.left + 'px'); p.style.setProperty('--y', e.clientY - b.top + 'px'); };
  return p;
}
function deck(s) {
  const key = s.date + s.today.map(q => q.slug).join();
  if (key !== deckKey || !s.today.length) {
    const first = !deckKey && s.today.length;
    deckKey = s.today.length ? key : ''; stale = {};
    $('deck').classList.toggle('first', Boolean(first));
    if (first) setTimeout(() => $('deck').classList.remove('first'), 1300);
    $('deck').replaceChildren(...(s.today.length ? s.today.map(panel) : [el('p', { className: 'blank',
      textContent: s.syncing ? 'Reading your LeetCode profile. The first time takes about a minute.' : 'No questions yet. They appear after the first successful check of LeetCode.' })]));
    show(Math.max(0, s.today.findIndex(q => !q.solvedAt)));
  }
  $('hint').hidden = !s.today.length;
  // Panels stay in place and only their changed parts are redrawn, so the green can sweep in.
  s.today.forEach((q, i) => {
    const now = JSON.stringify(q);
    if (stale[q.slug] === now) return;
    stale[q.slug] = now;
    const p = $('deck').children[i];
    p.classList.toggle('done', Boolean(q.solvedAt));
    p.classList.toggle('hinted', Boolean(q.hints?.length && !q.solvedAt));
    p.querySelector('.meta').textContent = meta(q);
    p.querySelector('.more').replaceChildren(el('p', { className: 'why', textContent: q.kind === 'new' ? "A topic you've barely touched." : q.reason ? `Why this one: ${q.reason}.` : '' }), ...controls(q));
    timer(p.querySelector('.timer'), q);
    const h = p.querySelector('.hints'); if (h) h.scrollTop = h.scrollHeight;
  });
}
/* Focus timer */
const FOCUS = 25 * 6e4, spentOn = q => (q.spent || 0) + (q.startedAt ? Date.now() - q.startedAt : 0);
function timer(box, q) {
  if (q.solvedAt) return box.replaceChildren();
  const toggle = () => act('/api/timer', { date: q.date, slug: q.slug, run: !q.startedAt });
  box.replaceChildren(svg('svg', { viewBox: '-50 -50 100 100', 'aria-hidden': 'true' }, svg('circle', { r: 45, class: 'rail' }), svg('circle', { r: 45, class: 'run', transform: 'rotate(-90)', 'stroke-dasharray': '282.7' })),
    el('span', { className: 'digits' }), el('button', { textContent: q.startedAt ? 'Pause' : q.spent ? 'Resume' : 'Start timer', onclick: toggle }));
  box.classList.toggle('going', Boolean(q.startedAt)); tick();
}
const digits = ms => { const t = Math.floor(ms / 1000), m = Math.floor(t / 60); return `${m < 60 ? m : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`}:${String(t % 60).padStart(2, '0')}`; };
function tick() {
  let title = "Today's three";
  state?.today.forEach((q, i) => {
    const box = $('deck').children[i]?.querySelector('.timer'), ms = spentOn(q);
    if (q.solvedAt || !box?.firstChild) return;
    box.querySelector('.digits').textContent = digits(ms);
    box.querySelector('.run').setAttribute('stroke-dashoffset', 282.7 * (1 - Math.min(1, ms / FOCUS)));
    const late = ms >= FOCUS && q.startedAt; box.classList.toggle('late', Boolean(late));
    const why = $('deck').children[i].querySelector('.why');
    if (late && q.hintsLeft && !why.dataset.late) { why.dataset.late = 1; why.textContent = q.hints?.length ? 'Still stuck? There is another hint for you.' : '25 minutes in. A hint might get you moving.'; }
    if (q.startedAt) title = `${digits(ms)} ${q.title}`;
  });
  document.title = title;
}
setInterval(tick, 1000);

/* Code review */
function review(q) {
  const r = q.review;
  $('rv-h').textContent = q.title; $('rv-code').querySelector('pre').textContent = r.code;
  $('rv-big').replaceChildren(...[['Time', r.time], ['Space', r.space], ...(q.minutes ? [['Solved in', span(q.minutes)]] : [])].map(([k, v]) => el('div', {}, el('span', { textContent: k }), el('p', { textContent: v }))));
  $('rv-text').replaceChildren(el('p', { className: 'q-text' }, ...rich(r.verdict)), r.improve ? el('h3', { textContent: 'One thing to improve' }) : '', r.improve ? el('p', {}, ...rich(r.improve)) : '', r.better.trim() ? el('pre', { textContent: r.better, tabIndex: 0 }) : '');
  $('rv-again').onclick = () => { $('review').close(); act('/api/review', { date: q.date, slug: q.slug, code: r.code }); };
  $('review').showModal();
}
$('rv-close').onclick = () => $('review').close();

const item = q => el('article', { className: 'item' }, el('div', {}, el('h3', {}, link(q.slug, `${q.id}. ${q.title}`)), el('p', { className: 'meta', textContent: `${meta(q)}. From ${day(q.date, { day: 'numeric', month: 'long' })}` })), ...controls(q));

/* Revision */
const date = d => day(d, { day: 'numeric', month: 'long' });
function card(r) {
  const c = el('article', { className: 'card' }), front = el('div', { className: 'side' }), back = el('div', { className: 'side back', inert: true });
  const text = el('pre', { tabIndex: 0, 'aria-label': 'Your note' });
  const turn = async on => {
    c.classList.toggle('turned', on); front.inert = on; back.inert = !on;
    if (on && !text.textContent) {
      text.textContent = 'Opening your note…';
      try { text.textContent = (r.hasNote && (await call('/api/note/' + r.slug)).text) || "You don't have a note on this one. Open the problem to check yourself."; }
      catch { text.textContent = 'Your note could not be opened. Try turning the card again.'; }
    }
  };
  const grade = ok => act('/api/revise', { slug: r.slug, remembered: ok });
  const result = r.remembered === null ? (r.solvedOn ? `You solved it on ${date(r.solvedOn)}.` : 'One of your older solves.')
    : r.remembered ? (r.next ? `Remembered. It returns on ${date(r.next)}.` : "Remembered. You've finished revising it.") : `Forgotten. It returns on ${date(r.next)}.`;
  front.append(el('div', { className: 'num', textContent: r.id, 'aria-hidden': 'true' }), el('div', { className: 'foot' }, el('h3', { textContent: r.title }), el('p', { className: 'meta', textContent: `${r.difficulty}. ${result}` }),
    el('div', { className: 'acts' }, el('button', { className: r.remembered === null ? 'main' : 'text', textContent: r.remembered === null ? 'Turn to check' : 'Change answer', onclick: () => turn(true) }), link(r.slug, 'Solve it again', 'go'))));
  back.append(text, el('div', { className: 'acts' }, el('button', { className: 'main', textContent: 'I remembered', onclick: () => grade(true) }), el('button', { textContent: 'I forgot', onclick: () => grade(false) }),
    r.obsidian && el('a', { className: 'go text', href: r.obsidian, textContent: 'Open in Obsidian' })));
  c.classList.toggle('kept', r.remembered === true); c.append(el('div', { className: 'spin' }, front, back));
  return c;
}

/* Quiz */
function rich(text) {
  return text.split(/(```[\s\S]*?```|`[^`]+`)/).filter(Boolean).map(t => (t.startsWith('```') ? el('pre', { textContent: t.replace(/^```\w*\n?|```$/g, '') })
    : t.startsWith('`') ? el('code', { textContent: t.slice(1, -1) }) : t));
}
const newQuiz = () => act('/api/quiz', { topic: $('quiz-topic').value });
function quiz() {
  const z = state.quiz, q = z.now, box = $('quiz'), had = box.contains(document.activeElement);
  $('s-quiz').hidden = !z.topics.length;
  if ($('quiz-topic').options.length !== z.topics.length + 1) {
    const kept = $('quiz-topic').value;
    $('quiz-topic').replaceChildren(el('option', { value: '', textContent: 'A mix' }), ...z.topics.map(t => el('option', { value: t.slug, textContent: t.name })));
    $('quiz-topic').value = kept;
  }
  $('quiz-new').disabled = z.making; $('quiz-new').hidden = !q && !z.making;
  if (z.making) return box.replaceChildren(el('div', { className: 'ask waiting' }, el('p', { className: 'q-text', textContent: 'Writing your questions…' }), el('p', { className: 'sub', textContent: 'Each answer is checked twice, so this takes about half a minute.' }), el('div', { className: 'pulse' }, el('i'), el('i'), el('i'), el('i'), el('i'))));
  const err = z.error && el('p', { className: 'err', textContent: z.error });
  if (!q) return box.replaceChildren(el('div', { className: 'ask' }, el('p', { className: 'q-text', textContent: 'Five questions on problems you have solved' }),
    el('p', { className: 'sub', textContent: 'Choose a topic or keep the mix. Any you miss come back for revision in 3 days.' }), err || '', el('div', { className: 'acts' }, el('button', { className: 'main', textContent: 'Start a quiz', onclick: newQuiz }))));
  if (quizId !== q.id) { quizId = q.id; const i = q.questions.findIndex(x => x.chosen === undefined); quizAt = i < 0 ? q.questions.length : i; }
  const dots = el('ol', { className: 'dots', 'aria-label': 'Progress' }, ...q.questions.map((x, i) => el('li', { className: (x.chosen === undefined ? '' : x.chosen === x.answer ? 'hit' : 'miss') + (i === quizAt ? ' at' : ''), 'aria-label': `Question ${i + 1}${x.chosen === undefined ? '' : x.chosen === x.answer ? ', right' : ', missed'}` })));
  const go = n => { quizAt = n; quiz(); box.querySelector('.q-text').focus({ preventScroll: true }); };
  if (quizAt >= q.questions.length) {
    const right = q.questions.filter(x => x.chosen === x.answer).length, all = q.questions.length, missed = [...new Map(q.questions.filter(x => x.chosen !== x.answer).map(x => [x.slug, x])).values()];
    box.replaceChildren(el('div', { className: 'ask' }, dots, el('p', { className: 'score big q-text', tabIndex: -1, textContent: `${right} of ${all} right` }),
      missed.length ? el('div', {}, el('p', { textContent: 'Worth another look. These return for revision in 3 days:' }), el('ul', { className: 'missed' }, ...missed.map(x => el('li', {}, link(x.slug, x.title))))) : el('p', { textContent: "Every one right. You know these well." }),
      err || '', el('div', { className: 'acts' }, el('button', { className: 'main', textContent: 'Take another quiz', onclick: newQuiz }), el('button', { textContent: 'Look back', onclick: () => go(0) }))));
    return;
  }
  const x = q.questions[quizAt], done = x.chosen !== undefined;
  const opts = el('div', { className: 'opts' }, ...x.options.map((o, i) => {
    const mark = done ? (i === x.answer ? ' right' : i === x.chosen ? ' wrong' : ' dim') : '';
    const b = el('button', { className: 'opt' + mark, 'aria-disabled': done, onclick: () => { if (!done) act('/api/answer', { id: q.id, index: quizAt, choice: i }); } }, el('b', { textContent: 'ABCD'[i] }), el('span', {}, ...rich(o)));
    if (mark === ' right' || mark === ' wrong') b.append(el('em', { textContent: mark === ' right' ? 'Correct' : 'Your answer' }));
    return b;
  }));
  box.replaceChildren(el('div', { className: 'ask' }, dots, el('p', { className: 'meta', textContent: `Question ${quizAt + 1} of ${q.questions.length}, ${x.title}` }), el('div', { className: 'q-text', tabIndex: -1 }, ...rich(x.question)), opts,
    done && el('div', { className: 'because' }, el('p', {}, el('strong', { textContent: x.chosen === x.answer ? 'Right. ' : 'Not quite. ' }), ...rich(x.why)), el('div', { className: 'acts' },
      el('button', { className: 'main next', textContent: quizAt + 1 < q.questions.length ? 'Next question' : 'See your score', onclick: () => go(quizAt + 1) }), link(x.slug, 'Open the problem', 'go'))) || '', err || ''));
  if (had && done) box.querySelector('.next').focus({ preventScroll: true });
}
$('quiz-new').onclick = newQuiz;
$('mail-test').onclick = async () => { await act('/api/test-mail', {}); if (!state.mail.error) toast('Test email sent'); };

/* Week */
function week() {
  const w = state.weeks[weekAt], top = Math.max(1, ...w.days.map(d => d.solved + d.revised));
  $('range').textContent = `${date(w.start)} to ${date(w.end)}`;
  $('newer').disabled = !weekAt; $('older').disabled = weekAt === state.weeks.length - 1;
  const chart = el('div', { className: 'bars' }, ...w.days.map(d => {
    const a = el('i', { className: 'r' }), b = el('i', { className: 's' }), label = `${day(d.day, { weekday: 'long' })}\n${d.solved} solved, ${d.revised} revised`;
    a.style.height = (100 * d.revised) / top + '%'; b.style.height = (100 * d.solved) / top + '%';
    const n = el('div', { className: d.future ? 'future' : '', role: 'img', 'aria-label': label }, el('span', { className: 'col' }, d.revised ? a : null, d.solved ? b : null), el('span', { textContent: day(d.day, { weekday: 'short' }) }));
    tip(n, label); return n;
  }));
  const revised = w.remembered + w.forgot, facts = el('dl', { className: 'facts' });
  const fact = (k, v) => v && facts.append(el('dt', { textContent: k }), el('dd', { textContent: v }));
  const moved = l => l.map(m => `${m.topic} (${m.from} to ${m.to})`).join(', ');
  fact('Daily questions', w.asked ? `${w.answered} of ${w.asked} solved` : 'None set this week');
  fact('Focus time', w.focus.total ? `${span(w.focus.total)}, usually ${span(w.focus.typical)} a question` : 'Nothing timed yet');
  fact('Revision', revised ? `${w.remembered} remembered, ${w.forgot} forgotten` : 'None yet');
  fact('Quiz', w.quiz.asked ? `${w.quiz.right} of ${w.quiz.asked} right` : 'None yet');
  fact('Notes', w.notes ? `${w.notes} added or edited` : 'None');
  fact('Most practised', w.topics.map(t => `${t.topic} (${t.n})`).join(', '));
  fact('Needs less work', moved(w.better)); fact('Needs more work', moved(w.worse));
  if (w.current) fact('Focus on next', state.topics.filter(t => t.state === 'started').slice(0, 2).map(t => t.name).join(' and '));
  $('summary').replaceChildren(el('div', {}, el('p', { className: 'big', textContent: w.solved || revised ? `${w.solved} solved${revised ? `, ${revised} revised` : ''}` : w.current ? 'A fresh week' : 'A quiet week' }), chart,
    el('ul', { className: 'key' }, el('li', {}, el('i', { className: 'k s' }), 'Solved'), el('li', {}, el('i', { className: 'k r' }), 'Revised'))), facts);
}
$('older').onclick = () => { weekAt++; week(); };
$('newer').onclick = () => { weekAt--; week(); };

/* Strength ring */
const band = t => (t.score === null || t.score >= 30 ? 'weak' : t.score > 15 ? 'mid' : 'strong');
const BAND = { strong: 'Strong', mid: 'Getting there', weak: 'Weak' };
const strength = t => (t.score === null ? 0 : 100 - t.score);
function middle(slug) {
  const t = state.topics.find(x => x.slug === slug);
  $('ring').querySelector('.mid-name').textContent = t?.name ?? '';
  $('ring').querySelector('.mid-sub').textContent = t ? (t.score === null ? 'Barely touched' : `${BAND[band(t)]}, ${strength(t)} of 100`) : '';
}
function ring(s) {
  const list = s.topics.filter(t => t.state !== 'unknown').sort((a, b) => strength(b) - strength(a));
  const at = (r, a) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`, IN = 108, OUT = 196, step = (2 * Math.PI) / Math.max(1, list.length);
  const slice = (r, a, b) => `M${at(IN, a)}L${at(r, a)}A${r} ${r} 0 0 1 ${at(r, b)}L${at(IN, b)}A${IN} ${IN} 0 0 0 ${at(IN, a)}Z`;
  const root = svg('svg', { viewBox: '-330 -330 660 660', 'aria-hidden': 'true' });
  list.forEach((t, i) => {
    const a = i * step + 0.018, b = (i + 1) * step - 0.018, m = (a + b) / 2, deg = (m * 180) / Math.PI, flip = deg > 180;
    const label = svg('text', { transform: `rotate(${deg - 90}) translate(${OUT + 12} 0)${flip ? ' rotate(180)' : ''}`, 'text-anchor': flip ? 'end' : 'start', dy: '.35em' }, t.name);
    const g = svg('g', { class: `slice ${band(t)}`, 'data-slice': t.slug }, svg('path', { d: slice(OUT, a, b), class: 'lane' }), svg('path', { d: slice(IN + ((OUT - IN) * strength(t)) / 100, a, b), class: 'fill' }), label);
    g.style.setProperty('--dx', 7 * Math.sin(m) + 'px'); g.style.setProperty('--dy', -7 * Math.cos(m) + 'px');
    g.onclick = () => choose(t.slug); g.onmouseenter = () => middle(t.slug); g.onmouseleave = () => middle(picked);
    root.append(g);
  });
  $('ring').replaceChildren(root, el('div', { className: 'middle' }, el('p', { className: 'mid-name' }), el('p', { className: 'mid-sub' })));
  const group = (name, sub, ts) => el('div', {}, el('h3', {}, el('i', { className: 'k ' + name }), sub), ts.length ? el('div', { className: 'chips' }, ...ts.map(t =>
    el('button', { textContent: t.name, 'data-topic': t.slug, onclick: () => choose(t.slug) }))) : el('p', { className: 'sub', textContent: 'None yet.' }));
  const of = b => list.filter(t => band(t) === b);
  $('points').replaceChildren(group('strong', 'Strong points', of('strong')), group('weak', 'Weak points', of('weak').reverse()), group('mid', 'Getting there', of('mid')));
}

/* Topics */
const LOST = { volume: 'Too few solved', mix: 'Mostly easy ones', fails: 'Unfinished attempts', stale: 'Time since practice', notes: 'Thin notes' };
function detail() {
  const t = state.topics.find(x => x.slug === picked);
  if (!t) return $('topic').replaceChildren();
  const lost = el('dl', { className: 'lost' });
  for (const p of t.parts) { const b = el('b'); b.style.width = (100 * p.points) / p.of + '%'; lost.append(el('dt', { textContent: LOST[p.key] }), el('dd', { className: 'track' }, b), el('dd', { className: 'pts', textContent: `${p.points} of ${p.of}` })); }
  const levels = t.levels ? `${t.solved} solved: ${t.levels[0]} Easy, ${t.levels[1]} Medium, ${t.levels[2]} Hard.` : `${t.solved ?? 0} solved.`;
  $('topic').replaceChildren(
    el('div', {}, el('p', { className: 'big', textContent: t.name }), el('p', { textContent: t.score === null ? "You've barely touched this one." : `Scores ${t.score} out of 100 for needing work.` }),
      el('p', { className: 'sub', textContent: `${levels} ${t.notes ? plural(t.notes, 'note') : 'No notes'} in your vault.${t.minutes ? ` A question usually takes you ${span(t.minutes)}.` : ''}` })), lost,
    t.stuck.length && el('div', { className: 'stuck' }, el('p', { textContent: `You tried ${t.stuck.length === 1 ? 'this one' : 'these'} but never finished:` }), el('ul', {}, ...t.stuck.map(q => el('li', {}, link(q.slug, q.title))))) || '');
}
function choose(slug) {
  picked = slug;
  for (const b of document.querySelectorAll('[data-topic]')) { const on = b.dataset.topic === slug; b.setAttribute('aria-pressed', on); if (b.parentNode === $('sky')) b.tabIndex = on ? 0 : -1; }
  for (const g of document.querySelectorAll('[data-slice]')) g.classList.toggle('on', g.dataset.slice === slug);
  middle(slug); detail();
}
function skyline(s) {
  const started = s.topics.filter(t => t.state === 'started'), fresh = s.topics.filter(t => t.state === 'untouched'), unknown = s.topics.filter(t => t.state === 'unknown');
  if (!s.topics.some(t => t.slug === picked && t.state !== 'unknown')) picked = started[0]?.slug ?? null;
  const top = Math.max(1, ...started.map(t => t.score)), focused = document.activeElement?.parentNode === $('sky');
  $('sky').replaceChildren(...started.map(t => {
    const bar = el('i'), b = el('button', { onclick: () => choose(t.slug), 'data-topic': t.slug, 'aria-label': `${t.name}, ${t.score} out of 100` }, el('span', { className: 'tower' }, bar), el('span', { className: 'label', textContent: t.name }));
    bar.style.height = (100 * t.score) / top + '%'; tip(b, `${t.name}\n${t.score} out of 100`); return b;
  }));
  $('fresh').replaceChildren(...(fresh.length ? ['Barely touched: ', ...fresh.map(t => el('button', { className: 'text', textContent: t.name, 'data-topic': t.slug, onclick: () => choose(t.slug) }))] : []),
    unknown.length ? ` Can't tell without your login: ${unknown.map(t => t.name).join(', ')}.` : '');
  ring(s); choose(picked);
  if (focused) $('sky').querySelector('[tabindex="0"]')?.focus();
  $('sky-table').replaceChildren(table(['Topic', 'Needs work', 'Solved', 'Why'], [...started, ...fresh].map(t => [t.name, t.score ?? 'Barely touched', t.solved ?? '', t.reasons.join('; ')])));
}
$('sky').onkeydown = e => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], bars = [...$('sky').children], next = bars[bars.indexOf(document.activeElement) + step];
  if (step && next) { e.preventDefault(); choose(next.dataset.topic); next.focus(); }
};

/* Days */
function openDay(key) {
  pickedDay = pickedDay === key ? null : key;
  for (const b of document.querySelectorAll('button.day')) b.setAttribute('aria-pressed', b.dataset.day === pickedDay);
  const qs = state.heat[pickedDay];
  $('opened').replaceChildren(...(qs ? [el('h3', { textContent: day(pickedDay, { weekday: 'long', day: 'numeric', month: 'long' }) }),
    el('ul', {}, ...qs.map(q => el('li', {}, link(q.slug, q.title), ` ${q.topic}, ${q.solved ? 'solved' : 'not solved yet'}`)))] : []));
}
function heat(s) {
  const DAY = 864e5, t = Date.parse(s.date + 'T00:00:00Z'), wd = (new Date(t).getUTCDay() + 6) % 7, weeks = 32;
  const grid = el('div', { className: 'grid' }), rows = [], left = $('heat').firstChild ? $('heat').scrollLeft : 1e5;
  grid.append(el('span'), ...['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map(x => el('span', { className: 'wd', textContent: x })));
  let month = '';
  for (let w = weeks - 1; w >= 0; w--) {
    const start = t - (wd + w * 7) * DAY, m = day(new Date(start).toISOString().slice(0, 10), { month: 'short' });
    grid.append(el('span', { textContent: m === month ? '' : m })); month = m;
    for (let d = 0; d < 7; d++) {
      const at = start + d * DAY;
      if (at > t) { grid.append(el('span')); continue; }
      const key = new Date(at).toISOString().slice(0, 10), qs = s.heat[key], n = s.activity[key];
      const name = day(key, { day: 'numeric', month: 'long', year: 'numeric' }), done = qs?.filter(q => q.solved).length;
      const text = qs ? `${done} of ${qs.length} solved` : n ? plural(n, 'other submission') : 'No activity';
      const cls = 'day' + (qs ? '' : n ? ' act' : ' none') + (key === s.date ? ' now' : '');
      const c = qs ? el('button', { className: cls, onclick: () => openDay(key), 'data-day': key, 'aria-pressed': key === pickedDay, 'aria-label': `${name}, ${text}` }, ...qs.map(q => el('i', { className: q.solved ? 'on' : '' })))
        : el('div', { className: cls, role: 'img', 'aria-label': `${name}, ${text}` });
      if (qs) rows.push([name, text, qs.map(q => q.title).join(', ')]);
      tip(c, `${name}\n${text}`); grid.append(c);
    }
  }
  $('heat').replaceChildren(grid); $('heat').scrollLeft = left;
  if (pickedDay) { const k = pickedDay; pickedDay = null; openDay(k); }
  $('heat-table').replaceChildren(table(['Day', 'Solved', 'Questions'], rows.reverse()));
}

function update(s) {
  const now = JSON.stringify(s) + failed;
  // Leave the page alone while nothing changed or code is being pasted.
  if (now === seen || (document.activeElement?.matches('main textarea') && !failed)) return;
  const was = state; seen = now; state = s;
  $('date').textContent = day(s.date, { weekday: 'long', day: 'numeric', month: 'long' });
  beat();
  $('check').disabled = s.syncing;
  notice(failed || s.problem || (s.hasCookie ? '' : "Your LeetCode login isn't set, so a suggestion may be one you've already solved. Add LEETCODE_SESSION to .env and restart."));
  deck(s);
  $('streak').hidden = s.streak < 2; $('streak').textContent = `${s.streak} days in a row`;
  const m = s.mail;
  $('mail').textContent = !m.to ? 'Email reminders are off. Add REMINDER_EMAIL to .env and restart to turn them on.' : m.sending ? 'Sending an email…' : m.error ? `The last email failed. ${m.error}`
    : m.sentToday ? `Today's reminder went to ${m.to}.` : `If anything is left at ${m.at}, a reminder goes to ${m.to}.`;
  $('mail-test').hidden = !m.to; $('mail-test').disabled = m.sending;
  const same = k => was && JSON.stringify(was[k]) === JSON.stringify(s[k]);
  if (!same('today') || !same('backlog')) { core(s); scale(s); }
  if (!same('revise')) $('cards').replaceChildren(...s.revise.map(card));
  $('s-revise').hidden = !s.revise.length;
  $('waiting').textContent = s.waiting ? `${s.waiting} more ${s.waiting === 1 ? 'is' : 'are'} waiting. You get two a day.` : '';
  if (!same('quiz')) quiz();
  if (!same('weeks') || !same('topics')) week();
  if (!same('topics')) skyline(s);
  if (!same('heat') || !same('activity') || !same('date')) heat(s);
  $('backlog').replaceChildren(...s.backlog.slice(0, 4).map(item)); $('s-backlog').hidden = !s.backlog.length;
  $('backlog-old').replaceChildren(...s.backlog.slice(4).map(item)); $('more-back').hidden = s.backlog.length < 5;
  $('guesses').replaceChildren(...s.guesses.map(g => el('div', { className: 'item' }, el('p', { textContent: `Your note "${g.title}" and LeetCode's "${g.guess}"` }),
    el('div', { className: 'row' }, ...[['Same', true], ['Different', false]].map(([x, yes]) => el('button', { textContent: x, onclick: () => act('/api/match', { path: g.path, yes }) }))))));
  $('s-guess').hidden = !s.guesses.length;
}

/* Note editor */
function edit(q) {
  editing = { date: q.date, slug: q.slug };
  $('ed-title').value = q.title; $('ed-folder').value = q.folder || ''; $('ed-text').value = q.draft; $('ed-err').textContent = '';
  $('ed-again').textContent = 'Write it again';
  $('ed-src').textContent = (q.fromCode ? 'Written from your accepted code.' : "Written from the standard solution, because your code wasn't available.")
    + (q.image ? ' The picture is saved with the note; delete its ![[…]] line to leave it out.' : '');
  $('ed-shot').replaceChildren(q.image ? el('img', { src: `/shot/${q.slug}.png`, alt: `The problem statement for ${q.title}` })
    : el('p', { className: 'sub', textContent: q.shotError ? `No screenshot: ${q.shotError}` : 'This draft has no screenshot. Choose "Write it again" to add one.' }));
  $('folders').replaceChildren(...state.folders.map(f => el('option', { value: f })));
  $('editor').showModal(); $('ed-text').focus(); $('ed-text').setSelectionRange(0, 0); $('ed-text').scrollTop = 0;
}
$('ed-save').onclick = async () => {
  $('ed-save').disabled = true; $('ed-save').textContent = 'Saving…'; $('ed-err').textContent = '';
  try {
    const s = await call('/api/approve', { ...editing, title: $('ed-title').value, folder: $('ed-folder').value, content: $('ed-text').value });
    editing = null; $('editor').close(); update(s); toast('Saved to Obsidian');
  } catch (e) { $('ed-err').textContent = e.message; }
  $('ed-save').disabled = false; $('ed-save').textContent = 'Save to Obsidian';
};
$('ed-again').onclick = () => {
  if ($('ed-again').textContent === 'Write it again') { $('ed-again').textContent = 'Replace this draft?'; return; }
  const q = editing; editing = null; $('editor').close(); act('/api/draft', q);
};
$('ed-close').onclick = () => $('editor').close();
$('editor').onclose = () => { if (editing) act('/api/edit', { ...editing, content: $('ed-text').value }); editing = null; };
$('check').onclick = () => { $('check').disabled = true; if (state) state.syncing = true; seen = ''; beat(); act('/api/sync', {}); };
document.onkeydown = e => {
  if (e.ctrlKey || e.altKey || e.metaKey || $('editor').open || $('review').open || e.target.closest?.('input, textarea, select')) return;
  const choice = 'abcd'.indexOf(e.key.toLowerCase()), at = $('quiz').getBoundingClientRect();
  if (choice >= 0 && e.key.length === 1 && at.top < innerHeight * 0.8 && at.bottom > innerHeight * 0.2) return $('quiz').querySelectorAll('.opt')[choice]?.click();
  if (['1', '2', '3'].includes(e.key) && state?.today[e.key - 1]) show(e.key - 1);
};
load();
setInterval(load, 5000);
