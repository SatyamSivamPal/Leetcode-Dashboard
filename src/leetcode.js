import { proxyFetch } from './proxy.js';

const URL = 'https://leetcode.com/graphql';
const LIST = `query($s:Int!,$f:QuestionListFilterInput!){problemsetQuestionList:questionList(categorySlug:"",limit:100,skip:$s,filters:$f){
  total:totalNum questions:data{questionFrontendId title titleSlug difficulty acRate isPaidOnly likes topicTags{slug}}}}`;

export function createLeetCode({ username, session, csrf, proxy, fetch: f = proxy ? proxyFetch(proxy) : fetch }) {
  async function ask(query, variables = {}) {
    const headers = { 'Content-Type': 'application/json', Referer: 'https://leetcode.com', 'User-Agent': 'Mozilla/5.0' };
    if (session) {
      headers.Cookie = `LEETCODE_SESSION=${session}; csrftoken=${csrf || ''}`;
      if (csrf) headers['x-csrftoken'] = csrf;
    }
    let res;
    try {
      res = await f(URL, { method: 'POST', headers, body: JSON.stringify({ query, variables }), redirect: 'error', signal: AbortSignal.timeout(30000) });
    } catch { throw new Error(proxy ? 'LeetCode could not be reached. Check that your proxy is running.' : 'LeetCode could not be reached. Check your connection.'); }
    if (!res.ok) throw new Error(`LeetCode refused the request (${res.status}). Try again later${session ? ', or renew the cookie in .env' : ''}.`);
    const j = await res.json().catch(() => null);
    if (!j?.data) throw new Error('LeetCode sent an unexpected answer. The site may have changed.');
    return j.data;
  }
  async function list(filters) {
    const all = [];
    for (let skip = 0; ; skip += 100) {
      const page = (await ask(LIST, { s: skip, f: filters })).problemsetQuestionList;
      if (!page) throw new Error('LeetCode did not return its problem list.');
      all.push(...page.questions);
      if (!page.questions.length || all.length >= page.total) return all;
      await new Promise(r => setTimeout(r, 150));
    }
  }
  return {
    hasCookie: Boolean(session),
    async profile() {
      const { matchedUser: u } = await ask(`query($u:String!){matchedUser(username:$u){
        submitStatsGlobal{acSubmissionNum{difficulty count}} userCalendar{submissionCalendar}
        tagProblemCounts{advanced{tagSlug problemsSolved} intermediate{tagSlug problemsSolved} fundamental{tagSlug problemsSolved}}}}`, { u: username });
      if (!u) throw new Error('LeetCode has no public profile with the username in .env.');
      const counts = {}, calendar = {};
      for (const t of Object.values(u.tagProblemCounts).flat()) counts[t.tagSlug] = t.problemsSolved;
      for (const [s, n] of Object.entries(JSON.parse(u.userCalendar?.submissionCalendar || '{}')))
        calendar[new Date(s * 1000).toISOString().slice(0, 10)] = n;
      return { counts, calendar, total: u.submitStatsGlobal.acSubmissionNum.find(x => x.difficulty === 'All')?.count ?? 0 };
    },
    async recent() {
      const d = await ask('query($u:String!){recentAcSubmissionList(username:$u,limit:20){id titleSlug timestamp}}', { u: username });
      return (d.recentAcSubmissionList || []).map(x => ({ slug: x.titleSlug, at: Number(x.timestamp) * 1000, id: x.id }));
    },
    async catalog() {
      return (await list({})).map(q => ({
        slug: q.titleSlug, title: q.title, id: q.questionFrontendId, difficulty: q.difficulty, paid: q.isPaidOnly,
        likes: q.likes || 0, acRate: q.acRate, tags: q.topicTags.map(t => t.slug),
      }));
    },
    async statuses() {
      const { userStatus: u } = await ask('query{userStatus{isSignedIn username}}');
      if (!u?.isSignedIn) throw new Error('Your LeetCode login has expired. Paste a new LEETCODE_SESSION into .env and restart.');
      if (u.username.toLowerCase() !== username.toLowerCase()) throw new Error('The cookie in .env belongs to a different LeetCode account than LEETCODE_USERNAME.');
      const slugs = async status => (await list({ status })).map(q => q.titleSlug);
      return { solved: await slugs('AC'), tried: await slugs('TRIED') };
    },
    async statement(slug) {
      return (await ask('query($s:String!){question(titleSlug:$s){content}}', { s: slug })).question?.content || '';
    },
    /** A picture from a problem statement, as a data URI. LeetCode's own hosts only, and never with the cookie. */
    async image(src) {
      const u = new globalThis.URL(src, 'https://leetcode.com');
      if (u.protocol !== 'https:' || !/(^|\.)leetcode\.com$/.test(u.hostname)) return null;
      const res = await f(u.href, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'error', signal: AbortSignal.timeout(20000) });
      const type = res.headers.get('content-type')?.split(';')[0];
      if (!res.ok || !/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(type)) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      return buf.length > 8e6 ? null : `data:${type};base64,${buf.toString('base64')}`;
    },
    async submission(id) {
      const d = await ask('query($i:Int!){submissionDetails(submissionId:$i){code}}', { i: Number(id) });
      return d.submissionDetails?.code || null;
    },
  };
}
