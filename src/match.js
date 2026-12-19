const WORDS = { one: '1', two: '2', three: '3', four: '4', five: '5', i: '1', ii: '2', iii: '3', iv: '4' };
const SKIP = new Set(['a', 'an', 'the', 'of', 'in', 'to', 'for', 'with', 'and', 'imp', 'number']);

const known = new Map(); // the catalogue is thousands of titles, read again on every save
function tokens(title) {
  if (!known.has(title)) known.set(title, split(title));
  return known.get(title);
}
function split(title) {
  const out = title.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/(\d)([a-z])/g, '$1 $2')
    .split(/[^a-z0-9]+/).filter(Boolean).map(w => WORDS[w] || w).filter(w => !SKIP.has(w));
  if (out.length > 1 && out.at(-1) === '1') out.pop(); // "Course Schedule I" is "Course Schedule"
  return out;
}
export const normalizeTitle = title => tokens(title).join(' ');

// Names used in DSA courses for problems that LeetCode calls something else.
const COURSE_NAMES = new Map(Object.entries({
  'Rotten Oranges': 'rotting-oranges', 'Adding two numbers in Linked list': 'add-two-numbers', 'Next Permutations': 'next-permutation',
  'Merge two sorted array without extra space': 'merge-sorted-array', 'Sort 0, 1 and 2 of an array': 'sort-colors',
  'Find First and last Occurrence': 'find-first-and-last-position-of-element-in-sorted-array', '0 1 Matrix': '01-matrix',
  'Find Safe State': 'find-eventual-safe-states', 'Cheapest flight with k stops': 'cheapest-flights-within-k-stops',
  'Path with minimum efforts': 'path-with-minimum-effort', 'Shortest Distance in a Binary Maze': 'shortest-path-in-binary-matrix',
}).map(([name, slug]) => [normalizeTitle(name), slug]));

export function matchTitle(title, catalog) {
  const course = COURSE_NAMES.get(normalizeTitle(title));
  if (course && catalog.some(q => q.slug === course)) return { slug: course, sure: true };
  const want = tokens(title), key = want.join(' ');
  if (!key) return null;
  let best = null, top = 0;
  for (const q of catalog) {
    const have = tokens(q.title);
    if (have.join(' ') === key) return { slug: q.slug, sure: true };
    const shared = want.filter(w => have.includes(w)).length;
    const score = (2 * shared) / (want.length + have.length);
    if (shared > 1 && score > top) { top = score; best = q.slug; }
  }
  return top >= 0.75 ? { slug: best, sure: false } : null;
}
