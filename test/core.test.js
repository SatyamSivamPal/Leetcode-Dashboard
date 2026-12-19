import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, addDays, dayNumber } from '../src/dates.js';
import { normalizeTitle, matchTitle } from '../src/match.js';
import { analyzeTopics } from '../src/analyze.js';
import { pickDaily, markSolved } from '../src/picks.js';

test('day keys use the local calendar day', () => {
  assert.equal(dayKey(new Date(2026, 11, 9, 0, 1)), '2026-12-09');
  assert.equal(dayKey(new Date(2026, 11, 9, 23, 59)), '2026-12-09');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(dayNumber('2026-12-10') - dayNumber('2026-12-09'), 1);
});

const cat = [
  { slug: '3sum', title: '3Sum' }, { slug: 'rotting-oranges', title: 'Rotting Oranges' },
  { slug: 'course-schedule', title: 'Course Schedule' }, { slug: 'course-schedule-ii', title: 'Course Schedule II' },
  { slug: 'majority-element-ii', title: 'Majority Element II' }, { slug: 'word-ladder', title: 'Word Ladder' },
];
test('title matching copes with number words and roman numerals', () => {
  assert.equal(normalizeTitle('Three Sum'), normalizeTitle('3Sum'));
  assert.deepEqual(matchTitle('Three Sum', cat), { slug: '3sum', sure: true });
  assert.deepEqual(matchTitle('Course Schedule I', cat), { slug: 'course-schedule', sure: true });
  assert.deepEqual(matchTitle('Course Schedule II', cat), { slug: 'course-schedule-ii', sure: true });
  assert.deepEqual(matchTitle('Majority Element - 2', cat), { slug: 'majority-element-ii', sure: true });
});
test('course names link to their LeetCode problems', () => {
  assert.deepEqual(matchTitle('Rotten Oranges', cat), { slug: 'rotting-oranges', sure: true });
  const more = [{ slug: 'find-eventual-safe-states', title: 'Find Eventual Safe States' }];
  assert.deepEqual(matchTitle('Find Safe State - (BFS) (Topological sort)', more), { slug: 'find-eventual-safe-states', sure: true });
  assert.equal(matchTitle('Sort 0, 1 and 2 of an array', more), null);
});
test('near titles are unsure, unrelated titles do not match', () => {
  assert.deepEqual(matchTitle('Word Ladder Problem', cat), { slug: 'word-ladder', sure: false });
  assert.equal(matchTitle('BFS Traversal', cat), null);
});

const base = { today: '2026-12-19', solved: null, tried: null, notes: {}, lastSolved: {}, catalog: [] };
const by = (r, s) => r.find(t => t.slug === s);
test('few solves and few notes is untouched; notes make it started; missing is unknown', () => {
  const r = analyzeTopics({ ...base, counts: { trie: 2, 'shortest-path': 2, array: 225 },
    notes: { 'shortest-path': { total: 10, thin: 3, last: '2026-11-25' } } });
  assert.equal(by(r, 'trie').state, 'untouched');
  assert.equal(by(r, 'shortest-path').state, 'started');
  assert.equal(by(r, 'heap-priority-queue').state, 'unknown');
});
test('a thinly practised topic scores weaker than a well practised one, with reasons', () => {
  const r = analyzeTopics({ ...base, counts: { array: 225, 'shortest-path': 6 } });
  assert.ok(by(r, 'shortest-path').score > by(r, 'array').score);
  assert.ok(by(r, 'shortest-path').reasons.length > 0);
});
test('full solved list fills in topics public data omits, and failures raise the score', () => {
  const catalog = Array.from({ length: 12 }, (_, i) => ({ slug: 'h' + i, difficulty: 'Medium', tags: ['heap-priority-queue'] }));
  const solved = catalog.slice(0, 6).map(q => q.slug);
  const a = analyzeTopics({ ...base, counts: {}, catalog, solved, tried: [] });
  const b = analyzeTopics({ ...base, counts: {}, catalog, solved, tried: catalog.slice(6).map(q => q.slug) });
  assert.equal(by(a, 'heap-priority-queue').solved, 6);
  assert.equal(by(a, 'trie').state, 'untouched');
  const h = by(b, 'heap-priority-queue');
  assert.equal(h.stuck.length, 6);
  assert.deepEqual(h.levels, [0, 6, 0]);
  assert.ok(Math.abs(h.parts.reduce((s, p) => s + p.points, 0) - h.score) <= 2);
  assert.ok(by(b, 'heap-priority-queue').score > by(a, 'heap-priority-queue').score);
});

const mk = (slug, tag, extra = {}) => ({ slug, title: slug, id: '1', difficulty: 'Medium', paid: false, likes: 10, acRate: 50, tags: [tag], ...extra });
const topics = [
  { slug: 'a', name: 'A', state: 'started', score: 90, solved: 20, reasons: ['r'] },
  { slug: 'b', name: 'B', state: 'started', score: 80, solved: 20, reasons: [] },
  { slug: 'c', name: 'C', state: 'untouched', score: null, solved: 1, reasons: [] },
];
const pool = [...'12345'].flatMap(n => [mk('a' + n, 'a'), mk('b' + n, 'b'), mk('c' + n, 'c', { difficulty: n === '3' ? 'Easy' : 'Medium' })]);
test('picks two weak and one untouched, repeatably', () => {
  const p = pickDaily({ date: '2026-12-19', topics, catalog: pool, excluded: new Set() });
  assert.deepEqual(p.map(x => x.topic), ['a', 'b', 'c']);
  assert.equal(p[2].slug, 'c3');
  assert.deepEqual(p, pickDaily({ date: '2026-12-19', topics, catalog: pool, excluded: new Set() }));
});
test('prefers a well-liked Medium over an obscure Easy', () => {
  const catalog = [mk('obscure', 'c', { difficulty: 'Easy', likes: 90 }), mk('classic', 'c', { likes: 9000 })];
  assert.equal(pickDaily({ date: '2026-12-19', topics: topics.slice(2), catalog, excluded: new Set(), slots: [2] })[0].slug, 'classic');
});
test('never picks paid or excluded problems, or the same one twice', () => {
  const catalog = [mk('x', 'a', { tags: ['a', 'b', 'c'] }), mk('paid', 'b', { paid: true }), mk('y', 'b'), mk('z', 'c'), mk('old', 'a')];
  const p = pickDaily({ date: '2026-12-19', topics, catalog, excluded: new Set(['old']) }).map(x => x.slug);
  assert.deepEqual([...p].sort(), ['x', 'y', 'z']);
});
test('fills three from weak topics when nothing is untouched', () => {
  assert.equal(pickDaily({ date: '2026-12-19', topics: topics.slice(0, 2), catalog: pool, excluded: new Set() }).length, 3);
});
test('only solves after assignment count', () => {
  const days = { '2026-12-18': [{ slug: 'p', assignedAt: 5000 }], '2026-12-19': [{ slug: 'q', assignedAt: 5000 }] };
  const hit = markSolved(days, [{ slug: 'p', at: 6000, id: '9' }, { slug: 'q', at: 4000, id: '8' }]);
  assert.deepEqual(hit.map(x => x.slug), ['p']);
  assert.equal(days['2026-12-18'][0].solvedAt, 6000);
  assert.equal(days['2026-12-19'][0].solvedAt, undefined);
});
