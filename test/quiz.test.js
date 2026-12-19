import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseQuiz, agreed, quizProblems } from '../src/quiz.js';
import { createService } from '../src/service.js';

const problems = [{ slug: 'a', title: 'A' }, { slug: 'b', title: 'B' }];
const good = { problem: 1, question: 'Why?', options: ['right', 'w1', 'w2', 'w3'], correct: 0, why: 'because' };
test('only well-formed questions survive, and the key follows the shuffle', () => {
  const bad = [{ ...good, problem: 9 }, { ...good, options: ['x', 'x', 'y', 'z'] }, { ...good, options: ['a', 'b'] }, { ...good, correct: 4 }, { ...good, why: '' }, null];
  const q = parseQuiz('Here you go [1]:\n```json\n' + JSON.stringify([good, ...bad, { ...good, problem: 2, correct: 2 }]) + '\n```', problems, 's');
  assert.equal(q.length, 2);
  assert.equal(q[0].options[q[0].answer], 'right');
  assert.equal(q[1].options[q[1].answer], 'w2');
  assert.deepEqual(parseQuiz('sorry, no', problems, 's'), []);
});
test('questions the second pass disagrees with are dropped', () => {
  const qs = [{ answer: 1 }, { answer: 2 }, { answer: 0 }];
  assert.deepEqual(agreed(qs, 'For 1, nums = [3, 1]...\n[1, 3, -1]'), [{ answer: 1 }]);
  assert.deepEqual(agreed(qs, '[1, 2]'), []);
  assert.deepEqual(agreed(qs, 'no idea'), []);
});
test('quiz problems start with recent solves and avoid the last quiz', () => {
  const slugs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'], solvedOn = { a: '2026-12-01', b: '2026-12-18', c: '2026-12-17' };
  const p = quizProblems({ slugs, solvedOn, avoid: new Set(['b']), seed: 'x' });
  assert.equal(p.length, 5);
  assert.deepEqual(p.slice(0, 2), ['c', 'a']);
  assert.ok(!p.includes('b'));
  assert.deepEqual(quizProblems({ slugs: ['a'], solvedOn, avoid: new Set(['a']), seed: 'x' }), ['a']);
});
test('a quiz hides its answers, marks choices, and sends misses to revision', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lcq-'));
  fs.mkdirSync(path.join(root, 'DSA'));
  let reply = 0;
  const items = ['a', 'b', 'c', 'd', 'e', 'f'].map(slug => ({ slug, title: slug, id: '1', difficulty: 'Medium', paid: false, likes: 1, tags: ['trie'] }));
  const svc = createService({ config: { vault: root }, dataDir: path.join(root, 'data'), now: () => new Date(2026, 11, 19, 9).getTime(),
    leetcode: { hasCookie: true, profile: async () => ({ counts: {}, calendar: {}, total: 5 }), recent: async () => [], catalog: async () => items,
      statuses: async () => ({ solved: ['a', 'b', 'c', 'd', 'e'], tried: [] }), statement: async () => 'st' },
    draft: async (p, system) => {
      reply++;
      if (!system.startsWith('You answer')) return JSON.stringify([1, 2, 3, 4, 5].map(n => ({ ...good, problem: n, question: 'Q' + n })));
      return JSON.stringify(p.split('\n\n').map(q => q.split('\n').slice(1).findIndex(l => l.endsWith('right'))));
    } });
  await svc.sync();
  await assert.rejects(svc.makeQuiz('nonsense'), /from the list/);
  await assert.rejects(svc.makeQuiz('heap-priority-queue'), /Solve a problem/);
  await svc.makeQuiz('trie');
  assert.equal(reply, 2);
  const { now: z } = svc.view().quiz;
  assert.equal(z.questions.length, 5);
  assert.ok(z.questions.every(q => q.answer === undefined && q.why === undefined));
  const right = z.questions[0].options.indexOf('right');
  svc.answerQuiz(z.id, 0, right);
  svc.answerQuiz(z.id, 1, (z.questions[1].options.indexOf('right') + 1) % 4);
  assert.throws(() => svc.answerQuiz(z.id, 0, 1), /already answered/);
  assert.throws(() => svc.answerQuiz(1, 2, 1), /no longer open/);
  const after = svc.view();
  assert.equal(after.quiz.now.questions[0].answer, right);
  assert.deepEqual(after.weeks[0].quiz, { asked: 2, right: 1 });
  assert.equal(after.streak, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'data/state.json')));
  assert.deepEqual(saved.reviews[after.quiz.now.questions[1].slug], { step: 0, due: '2026-12-22' });
});
