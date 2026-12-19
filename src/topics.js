// slug: LeetCode tag. target: solves at which volume stops counting as a weakness. folder: where notes go under DSA.
const t = (slug, name, target, folder) => ({ slug, name, target, folder });
export const TOPICS = [
  t('array', 'Arrays', 100, 'Arrays/Linear Scan'),
  t('two-pointers', 'Two Pointers', 40, 'Arrays/Two Pointers'),
  t('sliding-window', 'Sliding Window', 30, 'Arrays/Sliding Window'),
  t('prefix-sum', 'Prefix Sum', 25, 'Arrays/Prefix Sum'),
  t('matrix', 'Matrix', 30, 'Arrays/Matrix'),
  t('sorting', 'Sorting', 40, 'Arrays/Sorting'),
  t('hash-table', 'Hashing', 60, 'Hashing'),
  t('string', 'Strings', 60, 'Strings'),
  t('binary-search', 'Binary Search', 45, 'Binary Search/Binary search'),
  t('linked-list', 'Linked List', 30, 'Linked List'),
  t('stack', 'Stack', 35, 'Stack'),
  t('monotonic-stack', 'Monotonic Stack', 15, 'Stack'),
  t('heap-priority-queue', 'Heap', 30, 'Heap'),
  t('binary-tree', 'Binary Tree', 50, 'Trees'),
  t('binary-search-tree', 'Binary Search Tree', 20, 'Trees'),
  t('trie', 'Trie', 10, 'Trie'),
  t('segment-tree', 'Segment Tree', 8, 'Trees'),
  t('depth-first-search', 'DFS', 50, 'Graphs/BFS & DFS'),
  t('breadth-first-search', 'BFS', 40, 'Graphs/BFS & DFS'),
  t('topological-sort', 'Topological Sort', 12, 'Graphs/Ordering & Connectivity'),
  t('union-find', 'Union-Find', 15, 'Graphs/Ordering & Connectivity'),
  t('shortest-path', 'Shortest Path', 12, 'Graphs/Shortest Path'),
  t('backtracking', 'Backtracking', 25, 'Backtracking'),
  t('greedy', 'Greedy', 45, 'Greedy'),
  t('dynamic-programming', 'Dynamic Programming', 90, 'Dynamic Programming'),
  t('bit-manipulation', 'Bit Manipulation', 25, 'Bit Manipulation'),
];
// Folders whose notes shouldn't count for every topic that files into them.
const EXISTING = {
  'Binary Search/Search on answer': ['binary-search'], 'Binary Search/Search on Partition': ['binary-search'],
  'Graphs/Ordering & Connectivity': ['topological-sort'], Trees: ['binary-tree'], Stack: ['stack'],
};
export const topicsForFolder = folder =>
  EXISTING[folder] || TOPICS.filter(x => x.folder.toLowerCase() === folder.toLowerCase()).map(x => x.slug);
