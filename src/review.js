import { addDays, dayNumber } from './dates.js';

export const GAPS = [3, 7, 21]; // days until each revision

/** Puts newly solved problems on the schedule. Older solves join at the step that fits their age. */
export function seedReviews(reviews, solvedOn, today) {
  for (const [slug, day] of Object.entries(solvedOn)) {
    if (reviews[slug]) continue;
    const age = dayNumber(today) - dayNumber(day), fit = GAPS.findIndex(g => age <= g), step = fit < 0 ? GAPS.length - 1 : fit;
    reviews[slug] = { step, due: addDays(day, GAPS[step]) };
  }
}
/** Today's revision: what is due, newest learning first, then an old solve from a weak topic if there is room. */
export function pickRevision({ reviews, today, solved, topics, bySlug, count = 2 }) {
  const picks = Object.entries(reviews).filter(([slug, r]) => r.due && r.due <= today && bySlug.has(slug))
    .sort(([a, x], [b, y]) => x.step - y.step || x.due.localeCompare(y.due) || a.localeCompare(b))
    .slice(0, count).map(([slug]) => ({ slug, from: 'due' }));
  const weak = topics.filter(t => t.state !== 'unknown').sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  for (const t of weak) {
    if (picks.length >= count) break;
    const pool = (solved || []).filter(s => !reviews[s] && bySlug.get(s)?.difficulty !== 'Easy' && bySlug.get(s)?.tags.includes(t.slug)
      && !picks.some(p => p.slug === s)).sort();
    if (pool.length) picks.push({ slug: pool[dayNumber(today) % pool.length], from: 'archive' });
  }
  return picks;
}
/** Remembered: move to the next gap, or finish. Forgotten: start again. An old solve that is remembered is finished. */
export function nextReview(review, remembered, today) {
  if (!remembered) return { step: 0, due: addDays(today, GAPS[0]) };
  const step = review ? review.step + 1 : GAPS.length;
  return step < GAPS.length ? { step, due: addDays(today, GAPS[step]) } : { step, due: null };
}
