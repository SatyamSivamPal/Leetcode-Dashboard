import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkSent, reminder, sendMail } from '../src/mail.js';
import { parseReview } from '../src/notes.js';
import { createService } from '../src/service.js';

const TOOL = 'mcp__claude_ai_Gmail__send_message';
const log = (to, error = false, name = TOOL) => [{ message: { content: [{ type: 'tool_use', id: '1', name, input: to }] } }, { message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: error }] } }, { type: 'result', result: 'done' }].map(x => JSON.stringify(x)).join('\n');
test('an email counts as sent only if Gmail accepted it for the right person', () => {
  checkSent(log({ to: ['me@x.com'] }), 'me@x.com');
  assert.throws(() => checkSent(log({ to: ['me@x.com'] }, true), 'me@x.com'), /refused/);
  assert.throws(() => checkSent(log({}, false, 'other'), 'me@x.com'), /not sent/);
  assert.throws(() => checkSent(log({ to: ['me@x.com'], bcc: ['b@x.com'] }), 'me@x.com'), /wrong recipient/);
  assert.throws(() => checkSent('done', 'me@x.com'), /not sent/);
});
test('sending waits for Gmail, and tries again only when nothing can have gone out', async () => {
  const init = tools => JSON.stringify({ type: 'system', subtype: 'init', tools }), mail = { to: 'me@x.com', subject: 's', body: 'b' };
  const runs = logs => { const seen = []; return [seen, async (a, i, t, env) => { seen.push(env); return logs[seen.length - 1]; }]; };
  let [seen, run] = runs([init([]), init([TOOL]) + '\n' + log({ to: ['me@x.com'] })]);
  await sendMail(mail, run);
  assert.equal(seen.length, 2); assert.equal(seen[0].MCP_CONNECTION_NONBLOCKING, 'false');
  [seen, run] = runs([init([TOOL]) + '\n' + log({ to: ['me@x.com'] }, true)]);
  await assert.rejects(sendMail(mail, run), /refused/); assert.equal(seen.length, 1);
  [seen, run] = runs([init([]), init([])]);
  await assert.rejects(sendMail(mail, run), /not connected/); assert.equal(seen.length, 2);
});
test('the reminder lists what is left', () => {
  const m = reminder({ open: [{ title: 'T', difficulty: 'Easy', topicName: 'Trie', slug: 't' }], revise: [{ title: 'R' }], streak: 4, url: 'U' });
  assert.equal(m.subject, '1 LeetCode question left today');
  for (const x of ['leetcode.com/problems/t/', 'R', '4 days', 'U']) assert.ok(m.body.includes(x));
});
test('reviews must be complete', () => {
  const r = { time: 'O(n)', space: 'O(1)', verdict: 'Good.', improve: 'None.', better: '' };
  assert.deepEqual(parseReview('```json\n' + JSON.stringify(r) + '\n```'), r);
  assert.throws(() => parseReview('{"time":"O(n)"}'), /unreadable/); assert.throws(() => parseReview('no'), /unreadable/);
});

function setup(over = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lcf-')); fs.mkdirSync(path.join(root, 'DSA'));
  let t = new Date(2026, 11, 19, 19, 0).getTime(); const sent = [], prompts = [];
  const lc = { hasCookie: true, profile: async () => ({ counts: {}, calendar: {}, total: 0 }), recent: async () => [], statuses: async () => ({ solved: [], tried: [] }), statement: async () => 's', submission: async () => 'CODE',
    catalog: async () => [1, 2, 3, 4, 5, 6].map(n => ({ slug: 'p' + n, title: 'P' + n, id: '1', difficulty: 'Easy', paid: false, likes: 1, tags: ['trie'] })) };
  const svc = createService({ config: { vault: root, mailTo: 'me@x.com', mailAt: '20:00', port: 1 }, dataDir: path.join(root, 'd'), leetcode: lc, now: () => t,
    mail: async m => { sent.push(m); }, draft: async p => { prompts.push(p); return '{"time":"O(n)","space":"O(1)","verdict":"v","improve":"i","better":""}'; }, ...over });
  return { svc, lc, sent, prompts, go: m => { t += m * 6e4; }, at: () => t };
}
test('the timer runs on one question at a time, pauses, and stops when solved', async () => {
  const { svc, lc, go, at } = setup(); await svc.sync();
  const [a, b] = svc.view().today;
  svc.timer(a.date, a.slug, true); go(10); svc.timer(b.date, b.slug, true); go(5);
  svc.timer(b.date, b.slug, false); go(60);
  let v = svc.view().today;
  assert.deepEqual([v[0].minutes, v[1].minutes, v[0].startedAt], [10, 5, undefined]);
  svc.timer(a.date, a.slug, true); go(12);
  const solved = at(); lc.recent = async () => [{ slug: a.slug, at: solved, id: '5' }]; go(30); await svc.sync();
  assert.equal(svc.view().today[0].minutes, 22);
  assert.equal(svc.view().weeks[0].focus.total, 22);
  assert.equal(svc.view().topics.find(x => x.slug === 'trie').minutes, 22);
  svc.timer(b.date, b.slug, true); go(175); svc.timer(b.date, b.slug, false);
  assert.equal(svc.view().today[1].minutes, 125);
  assert.throws(() => svc.timer(a.date, a.slug, true), /already solved/);
});
test('a review uses submitted code, or asks for it', async () => {
  const { svc, lc, prompts } = setup(); await svc.sync();
  const { date, slug } = svc.view().today[0];
  await assert.rejects(svc.makeReview(date, slug), /Solve the question/);
  svc.setSolved(date, slug, true);
  await assert.rejects(svc.makeReview(date, slug), /Paste it/);
  assert.equal(svc.view().today[0].needsCode, true);
  await svc.makeReview(date, slug, 'MINE');
  assert.ok(prompts.at(-1).includes('MINE')); assert.equal(svc.view().today[0].review.time, 'O(n)');
  lc.recent = async () => [{ slug, at: 1, id: '7' }];
  await svc.makeReview(date, slug);
  assert.ok(prompts.at(-1).includes('CODE'));
});
test('one reminder, at the set time, and only when something is left', async () => {
  const { svc, sent, go } = setup(); await svc.sync();
  await svc.remind(); assert.equal(sent.length, 0);
  go(61); await svc.remind(); await svc.remind(); assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'me@x.com'); assert.equal(svc.view().mail.sentToday, true);
  go(24 * 60); await svc.sync(); for (const p of svc.view().today) svc.setSolved(p.date, p.slug, true);
  for (const r of svc.view().revise) svc.revise(r.slug, true);
  await svc.remind(); assert.equal(sent.length, 1);
});
test('a failing reminder waits between tries and gives up after three', async () => {
  let n = 0; const { svc, go } = setup({ mail: async () => { n++; throw new Error('down'); } }); await svc.sync(); go(61);
  for (let i = 0; i < 100; i++) { await svc.remind().catch(() => {}); go(1); }
  assert.equal(n, 3); assert.match(svc.view().mail.error, /down/);
});
