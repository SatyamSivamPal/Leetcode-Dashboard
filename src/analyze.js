import { TOPICS } from './topics.js';
import { dayNumber } from './dates.js';

const WEIGHT = { volume: 40, mix: 20, fails: 15, stale: 15, notes: 10 };
const clamp = n => Math.max(0, Math.min(1, n));

/** counts: solves per tag from the public profile. solved/tried: full slug lists, or null without a login. */
export function analyzeTopics({ today, counts, solved, tried, notes, lastSolved, catalog }) {
  const bySlug = new Map(catalog.map(q => [q.slug, q]));
  const group = list => {
    const g = {};
    for (const s of list || []) for (const t of bySlug.get(s)?.tags || []) (g[t] ||= []).push(bySlug.get(s));
    return g;
  };
  const solvedBy = group(solved), triedBy = group(tried);
  const lastBy = {};
  for (const [s, at] of Object.entries(lastSolved))
    for (const t of bySlug.get(s)?.tags || []) if (!lastBy[t] || at > lastBy[t]) lastBy[t] = at;

  return TOPICS.map(topic => {
    const { slug, name, target } = topic;
    const n = solved ? (solvedBy[slug]?.length || 0) : counts[slug];
    const note = notes[slug] || { total: 0, thin: 0, last: null };
    const out = { slug, name, solved: n ?? null, notes: note.total, thin: note.thin, score: null, reasons: [], parts: [],
      levels: solved ? ['Easy', 'Medium', 'Hard'].map(d => (solvedBy[slug] || []).filter(q => q.difficulty === d).length) : null,
      stuck: (triedBy[slug] || []).map(q => ({ slug: q.slug, title: q.title, difficulty: q.difficulty })) };
    if (n === undefined && note.total < 3) return { ...out, state: 'unknown' };
    if ((n || 0) < 5 && note.total < 3) return { ...out, state: 'untouched' };

    const part = {}, why = {};
    if (n !== undefined) {
      part.volume = 1 - clamp(n / target);
      why.volume = `${n} solved, aim for ${target}`;
    }
    if (solved && n >= 5) {
      const hard = solvedBy[slug].filter(q => q.difficulty !== 'Easy').length / n;
      part.mix = 1 - clamp(hard / 0.6);
      why.mix = `only ${Math.round(hard * 100)}% were Medium or Hard`;
    }
    if (tried) {
      const f = triedBy[slug]?.length || 0;
      part.fails = clamp((f / Math.max(1, f + (n || 0))) * 4);
      why.fails = `${f} attempted but never solved`;
    }
    const last = [note.last, lastBy[slug]].filter(Boolean).sort().at(-1);
    if (last) {
      const gap = Math.max(0, dayNumber(today) - dayNumber(last));
      part.stale = clamp(gap / 60);
      why.stale = `last practised ${gap} days ago`;
    }
    if (note.total) {
      part.notes = note.thin / note.total;
      why.notes = `${note.thin} of ${note.total} notes are empty or very short`;
    }
    // Signals we don't have are left out and the rest rescaled, so missing data never looks like weakness.
    const keys = Object.keys(part), total = keys.reduce((s, k) => s + WEIGHT[k], 0);
    out.score = total ? Math.round((100 * keys.reduce((s, k) => s + WEIGHT[k] * part[k], 0)) / total) : 0;
    out.parts = keys.map(k => ({ key: k, points: Math.round((100 * WEIGHT[k] * part[k]) / total), of: Math.round((100 * WEIGHT[k]) / total) }));
    out.reasons = keys.filter(k => part[k] > 0.15).sort((a, b) => WEIGHT[b] * part[b] - WEIGHT[a] * part[a]).slice(0, 2).map(k => why[k]);
    return { ...out, state: 'started' };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}
