import { addDays, dayNumber } from './dates.js';

export const weekStart = day => addDays(day, -((dayNumber(day) + 3) % 7)); // Monday

/** solvedOn: {slug: day}. revised: [{day, remembered}]. daily: {day: [{solved}]}. scores: {day: {topic: score}}. */
export function summarise({ start, today, solvedOn, revised, daily, notes, scores, topicsOf }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)), end = days[6];
  const inside = d => d >= start && d <= end;
  const solved = Object.entries(solvedOn).filter(([, d]) => inside(d)), rev = revised.filter(r => inside(r.day));
  const asked = days.flatMap(d => daily[d] || []);
  const counts = {};
  for (const [slug] of solved) for (const t of topicsOf(slug)) counts[t] = (counts[t] || 0) + 1;
  const known = Object.keys(scores).sort(), first = known.filter(d => d <= start).at(-1) || known.find(inside), last = known.filter(inside).at(-1);
  const moved = first && last && first < last ? Object.keys(scores[last]).filter(t => scores[first][t] !== undefined)
    .map(t => ({ topic: t, from: scores[first][t], to: scores[last][t] })).filter(m => m.from !== m.to) : [];
  return {
    start, end, current: inside(today),
    days: days.map(d => ({ day: d, solved: solved.filter(([, x]) => x === d).length, revised: rev.filter(r => r.day === d).length, future: d > today })),
    solved: solved.length, remembered: rev.filter(r => r.remembered).length, forgot: rev.filter(r => !r.remembered).length,
    asked: asked.length, answered: asked.filter(q => q.solved).length, notes: notes.filter(inside).length,
    topics: Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([topic, n]) => ({ topic, n })),
    better: moved.filter(m => m.to < m.from).sort((a, b) => (a.to - a.from) - (b.to - b.from)).slice(0, 3),
    worse: moved.filter(m => m.to > m.from).sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 2),
  };
}
/** Days in a row with a solve or revision. Today still counts as open, so it can't break the streak yet. */
export function streak(active, today) {
  const on = new Set(active);
  let day = on.has(today) ? today : addDays(today, -1), n = 0;
  while (on.has(day)) { n++; day = addDays(day, -1); }
  return n;
}
