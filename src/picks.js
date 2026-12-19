import { dayNumber } from './dates.js';

const hash = s => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const ORDER = { Easy: ['Easy', 'Medium', 'Hard'], Medium: ['Medium', 'Easy', 'Hard'] };

function choose(topic, date, catalog, used) {
  const level = topic.state === 'untouched' || topic.solved < 10 ? 'Easy' : 'Medium';
  // Well-liked problems first, even one level up: obscure ones often don't teach the topic.
  for (const [least, d] of [1000, 0].flatMap(n => ORDER[level].slice(0, n ? 2 : 3).map(d => [n, d]))) {
    const pool = catalog.filter(q => q.difficulty === d && q.likes >= least && !q.paid && q.tags.includes(topic.slug) && !used.has(q.slug))
      .sort((a, b) => b.likes - a.likes || a.slug.localeCompare(b.slug)).slice(0, 12);
    if (pool.length) return pool[hash(date + topic.slug) % pool.length];
  }
  return null;
}
/** The weakest topic always gets a slot; the second rotates through the next three; the third is new ground. */
export function pickDaily({ date, topics, catalog, excluded, slots = [0, 1, 2] }) {
  const day = dayNumber(date), used = new Set(excluded), picks = [];
  const spin = (list, by) => list.map((_, i) => list[(i + by) % list.length]);
  const weak = topics.filter(t => t.state === 'started').sort((a, b) => b.score - a.score);
  const fresh = topics.filter(t => t.state === 'untouched');
  const lines = [[...weak, ...fresh], [...spin(weak.slice(1, 4), day), ...weak.slice(4), ...weak.slice(0, 1), ...fresh],
    [...spin(fresh, day), ...weak.slice(2), ...weak]];
  for (const s of slots) {
    const had = new Set(picks.map(p => p.topic));
    for (const topic of [...lines[s].filter(t => !had.has(t.slug)), ...lines[s]]) {
      const q = choose(topic, date, catalog, used);
      if (!q) continue;
      used.add(q.slug);
      picks.push({
        slug: q.slug, title: q.title, id: q.id, difficulty: q.difficulty, topic: topic.slug, topicName: topic.name,
        kind: topic.state === 'untouched' ? 'new' : 'weak', reason: topic.reasons[0] || '',
      });
      break;
    }
  }
  return picks;
}
export function markSolved(days, recent) {
  const hits = [];
  for (const p of Object.values(days).flat()) {
    if (p.solvedAt) continue;
    const r = recent.find(x => x.slug === p.slug && x.at >= p.assignedAt);
    if (r) { p.solvedAt = r.at; p.submissionId = r.id; hits.push(p); }
  }
  return hits;
}
