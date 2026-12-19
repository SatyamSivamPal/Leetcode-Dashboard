import test from 'node:test';
import assert from 'node:assert/strict';
import { seedReviews, pickRevision, nextReview } from '../src/review.js';
import { summarise, streak, weekStart } from '../src/week.js';

const today = '2026-12-19'; // Saturday
test('a fresh solve comes back after 3, 7 and 21 days, then is finished', () => {
  const r = {}; seedReviews(r, { a: today }, today);
  assert.deepEqual(r.a, { step: 0, due: '2026-12-22' });
  const b = nextReview(r.a, true, '2026-12-22'); assert.deepEqual(b, { step: 1, due: '2026-12-29' });
  const c = nextReview(b, true, '2026-12-29'); assert.deepEqual(c, { step: 2, due: '2027-01-19' });
  assert.equal(nextReview(c, true, '2027-01-19').due, null);
  assert.deepEqual(nextReview(c, false, '2027-01-19'), { step: 0, due: '2027-01-22' });
});
test('older solves join by age, and seeding never resets progress', () => {
  const r = { kept: { step: 2, due: '2027-01-01' } };
  seedReviews(r, { kept: today, old: '2026-11-01', mid: '2026-12-14' }, today);
  assert.equal(r.kept.due, '2027-01-01');
  assert.deepEqual(r.mid, { step: 1, due: '2026-12-21' });
  assert.deepEqual(r.old, { step: 2, due: '2026-11-22' });
});
test('revision picks due problems first, then old solves from the weakest topic', () => {
  const q = (slug, tag, difficulty = 'Medium') => [slug, { slug, difficulty, tags: [tag] }];
  const bySlug = new Map([q('due', 'x'), q('later', 'x'), q('weak', 'w'), q('easy', 'w', 'Easy'), q('fine', 'x')]);
  const topics = [{ slug: 'x', state: 'started', score: 5 }, { slug: 'w', state: 'started', score: 50 }];
  const reviews = { due: { step: 0, due: today }, later: { step: 0, due: '2026-12-20' }, finished: { step: 3, due: null } };
  assert.deepEqual(pickRevision({ reviews, today, solved: ['due', 'later', 'weak', 'easy', 'fine'], topics, bySlug }),
    [{ slug: 'due', from: 'due' }, { slug: 'weak', from: 'archive' }]);
  assert.equal(pickRevision({ reviews: {}, today, solved: null, topics, bySlug }).length, 0);
});
test('weeks run Monday to Sunday', () => {
  assert.equal(weekStart(today), '2026-12-14');
  assert.equal(weekStart('2026-12-14'), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
});
test('the summary counts only its own week and reports topic changes', () => {
  const w = summarise({ start: '2026-12-14', today, solvedOn: { a: '2026-12-14', b: '2026-12-19', c: '2026-12-13' },
    revised: [{ day: '2026-12-15', remembered: true }, { day: '2026-12-15', remembered: false }, { day: '2026-12-01', remembered: true }],
    daily: { '2026-12-19': [{ solved: true }, { solved: false }, { solved: false }] }, notes: ['2026-12-19', '2026-12-01'],
    scores: { '2026-12-13': { heap: 40, dfs: 5 }, '2026-12-18': { heap: 33, dfs: 9 } }, topicsOf: s => (s === 'c' ? ['dfs'] : ['heap']) });
  assert.deepEqual([w.solved, w.remembered, w.forgot, w.answered, w.asked, w.notes], [2, 1, 1, 1, 3, 1]);
  assert.deepEqual(w.topics, [{ topic: 'heap', n: 2 }]);
  assert.deepEqual(w.better, [{ topic: 'heap', from: 40, to: 33 }]);
  assert.deepEqual(w.worse, [{ topic: 'dfs', from: 5, to: 9 }]);
  assert.equal(w.days[1].revised, 2);
  assert.equal(w.days[6].future, true);
});
test('a streak survives until the day is over', () => {
  assert.equal(streak(['2026-12-17', '2026-12-18'], today), 2);
  assert.equal(streak(['2026-12-17', '2026-12-18', today], today), 3);
  assert.equal(streak(['2026-12-17'], today), 0);
});
