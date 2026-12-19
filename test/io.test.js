import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scanVault, saveNote, safeFileName, listFolders } from '../src/vault.js';
import { createStore } from '../src/store.js';
import { createLeetCode } from '../src/leetcode.js';
import { buildPrompt, htmlToText } from '../src/notes.js';
import { shotPage } from '../src/shot.js';
import { createService } from '../src/service.js';
import { createApp } from '../src/server.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lcd-'));
function vault() {
  const v = tmp();
  fs.mkdirSync(path.join(v, 'DSA/Graphs/Shortest Path'), { recursive: true });
  fs.writeFileSync(path.join(v, 'DSA/Graphs/Shortest Path/Word Ladder II.md'), '');
  fs.writeFileSync(path.join(v, 'DSA/Graphs/Theory.md'), 'x'.repeat(300));
  return v;
}
test('scan finds notes, flags thin ones, maps folders to topics', () => {
  const n = scanVault(vault());
  const w = n.find(x => x.title === 'Word Ladder II');
  assert.equal(w.thin, true);
  assert.deepEqual(w.topics, ['shortest-path']);
  assert.equal(n.find(x => x.title === 'Theory').theory, true);
});
test('file names are legal on Windows', () => {
  assert.equal(safeFileName('Is Graph Bipartite?'), 'Is Graph Bipartite');
  assert.equal(safeFileName('a/b: c*'), 'a b c');
  assert.equal(safeFileName('CON'), 'CON note');
  assert.throws(() => safeFileName('???'));
});
test('saving never overwrites, even by different letter case', () => {
  const v = vault();
  assert.throws(() => saveNote({ vault: v, folder: 'Graphs/Shortest Path', title: 'word ladder ii', content: 'new' }), /already/);
  assert.equal(fs.readFileSync(path.join(v, 'DSA/Graphs/Shortest Path/Word Ladder II.md'), 'utf8'), '');
  const p = saveNote({ vault: v, folder: 'Trees', title: 'Max Depth', content: 'hello' });
  assert.equal(fs.readFileSync(path.join(v, p), 'utf8'), 'hello');
  assert.ok(listFolders(v).includes('Trees'));
});
test('saving cannot leave the DSA folder', () => {
  for (const folder of ['../x', '..', 'C:/x', '/x', 'Graphs/../../x'])
    assert.throws(() => saveNote({ vault: vault(), folder, title: 't', content: 'c' }), /folder/i);
});
test('store survives a restart', () => {
  const f = path.join(tmp(), 'd/state.json');
  createStore(f, { a: 1 }).save({ a: 2 });
  assert.deepEqual(createStore(f, { a: 1 }).load(), { a: 2 });
});
test('saving retries when Windows briefly locks the file', () => {
  const f = path.join(tmp(), 'state.json');
  let n = 0;
  createStore(f, {}, (a, b) => { if (n++ < 2) throw Object.assign(new Error('locked'), { code: 'EPERM' }); fs.renameSync(a, b); }).save({ a: 3 });
  assert.deepEqual(createStore(f, {}).load(), { a: 3 });
});
test('a save gets through a long lock, and a half-written file is recovered', () => {
  const f = path.join(tmp(), 'state.json');
  const store = createStore(f, {}, () => { throw Object.assign(new Error('locked'), { code: 'EPERM' }); });
  store.save({ a: 1 }); store.save({ a: 2 });
  assert.deepEqual(createStore(f, {}).load(), { a: 2 });
  fs.writeFileSync(f, '{"a":');
  assert.deepEqual(createStore(f, {}).load(), { a: 2 });
});
test('cookie is sent only when set, and errors never contain it', async () => {
  const calls = [];
  const f = async (u, o) => { calls.push(o); return { ok: false, status: 403, text: async () => '' }; };
  await assert.rejects(createLeetCode({ username: 'u', session: 'SECRET', csrf: 'C', fetch: f }).recent(),
    e => /403/.test(e.message) && !/SECRET/.test(e.message));
  assert.match(calls[0].headers.Cookie, /LEETCODE_SESSION=SECRET/);
  await assert.rejects(createLeetCode({ username: 'u', fetch: f }).recent());
  assert.equal(calls[1].headers.Cookie, undefined);
});
test('with a proxy set, LeetCode traffic goes through it', async () => {
  const http = await import('node:http');
  const asked = [];
  const proxy = http.createServer().on('connect', (req, sock) => { asked.push(req.url); sock.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
  await new Promise(r => proxy.listen(0, '127.0.0.1', r));
  try {
    await assert.rejects(createLeetCode({ username: 'u', proxy: `http://127.0.0.1:${proxy.address().port}` }).recent(), /proxy is running/);
    assert.deepEqual(asked, ['leetcode.com:443']);
  } finally { proxy.close(); }
});
test('prompt carries code, statement and style samples', () => {
  assert.equal(htmlToText('<p>a&lt;b &amp; c</p><p>d</p>'), 'a<b & c\nd');
  const p = buildPrompt({ title: 'T', statement: 'S1', code: 'int x;', samples: ['STYLE'] });
  for (const s of ['S1', 'int x;', 'STYLE']) assert.ok(p.includes(s));
  assert.match(buildPrompt({ title: 'T', statement: 'S', code: '', samples: [] }), /no submitted code/i);
});

const q = (slug, tag) => ({ slug, title: slug.toUpperCase(), id: '1', difficulty: 'Medium', paid: false, likes: 1, acRate: 5, tags: [tag] });
function service(over = {}) {
  const v = vault(), dir = tmp();
  let now = new Date(2026, 11, 19, 9).getTime();
  const lc = {
    hasCookie: false,
    profile: async () => ({ counts: { array: 20, 'shortest-path': 6, trie: 1 }, total: 27, calendar: {} }),
    recent: async () => [],
    catalog: async () => ['array', 'shortest-path', 'trie'].flatMap(t => [1, 2, 3, 4].map(n => q(t + n, t))),
    statement: async () => 'stmt', submission: async () => null, image: async () => null, ...over,
  };
  const make = () => createService({ config: { vault: v, username: 'u' }, dataDir: dir, leetcode: lc,
    draft: async () => 'DRAFT', shoot: async () => Buffer.from('PNG'), now: () => now });
  return { v, lc, make, svc: make(), tick: ms => { now += ms; }, now: () => now };
}
test('same three all day and after a restart, new three tomorrow, old go to backlog', async () => {
  const s = service(); await s.svc.sync();
  const a = s.svc.view().today.map(p => p.slug);
  assert.equal(a.length, 3);
  const again = s.make(); await again.sync();
  assert.deepEqual(again.view().today.map(p => p.slug), a);
  s.tick(864e5); await again.sync();
  const b = again.view();
  assert.ok(b.today.every(p => !a.includes(p.slug)));
  assert.equal(b.backlog.length, 3);
});
test('offline: keeps saved data and explains', async () => {
  const s = service(); await s.svc.sync();
  s.lc.recent = async () => { throw new Error('LeetCode could not be reached'); };
  await s.svc.sync();
  assert.equal(s.svc.view().today.length, 3);
  assert.match(s.svc.view().problem, /could not be reached/);
});
test('solve, draft, approve writes one note; nothing is written before approval', async () => {
  const s = service(); await s.svc.sync();
  const { date, slug } = s.svc.view().today[0];
  await assert.rejects(s.svc.makeDraft(date, slug), /solve/i);
  s.tick(6e4);
  s.lc.recent = async () => [{ slug, at: s.now(), id: '7' }];
  await s.svc.sync();
  assert.ok(s.svc.view().today[0].solvedAt);
  const before = scanVault(s.v).length;
  await s.svc.makeDraft(date, slug);
  assert.match(s.svc.view().today[0].draft, new RegExp('leetcode.com/problems/' + slug));
  assert.equal(scanVault(s.v).length, before);
  s.svc.approve(date, slug, { folder: 'Arrays', title: 'My note', content: 'EDITED' });
  assert.equal(fs.readFileSync(path.join(s.v, 'DSA/Arrays/My note.md'), 'utf8'), 'EDITED');
  assert.throws(() => s.svc.approve(date, slug, { folder: 'Arrays', title: 'Other', content: 'x' }), /already/);
});
test('the screenshot reaches the vault only with an approved note that still uses it', async () => {
  const s = service(); await s.svc.sync();
  const [a, b, c] = s.svc.view().today, images = path.join(s.v, 'DSA/Images');
  for (const p of [a, b, c]) { s.svc.setSolved(p.date, p.slug, true); await s.svc.makeDraft(p.date, p.slug); }
  const [x, y, z] = s.svc.view().today;
  assert.ok(x.draft.includes(`![[${x.image}]]`));
  assert.equal(s.svc.shot(x.slug).toString(), 'PNG');
  assert.equal(s.svc.shot('../state'), null);
  assert.ok(!fs.existsSync(images));
  assert.throws(() => s.svc.approve(x.date, x.slug, { folder: 'Graphs/Shortest Path', title: 'Word Ladder II', content: x.draft }), /already/);
  assert.deepEqual(fs.readdirSync(images), []);
  s.svc.approve(x.date, x.slug, { folder: 'Arrays', title: 'x', content: x.draft });
  s.svc.approve(y.date, y.slug, { folder: 'Arrays', title: 'y', content: 'I removed the picture' });
  assert.deepEqual(fs.readdirSync(images), [x.image]);
  fs.writeFileSync(path.join(images, z.image), 'MINE');
  s.svc.approve(z.date, z.slug, { folder: 'Arrays', title: 'z', content: z.draft });
  assert.equal(fs.readFileSync(path.join(images, z.image), 'utf8'), 'MINE');
});
test('a failed screenshot still leaves a usable draft', async () => {
  const s = service({ image: async () => { throw new Error('no'); } });
  const svc = createService({ config: { vault: s.v }, dataDir: tmp(), leetcode: s.lc, draft: async () => 'D', shoot: async () => { throw new Error('no browser'); } });
  await svc.sync();
  const p = svc.view().today[0];
  svc.setSolved(p.date, p.slug, true); await svc.makeDraft(p.date, p.slug);
  const q2 = svc.view().today[0];
  assert.ok(q2.draft.includes('D') && !q2.draft.includes('![['));
  assert.match(q2.shotError, /no browser/);
});
test('statement pictures come only from LeetCode, without the cookie', async () => {
  const calls = [];
  const lc = createLeetCode({ username: 'u', session: 'SECRET', fetch: async (u, o) => { calls.push([u, o]);
    return { ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => Buffer.from('hi') }; } });
  assert.equal(await lc.image('https://assets.leetcode.com/a.png'), 'data:image/png;base64,aGk=');
  for (const bad of ['https://evil.example/a.png', 'http://leetcode.com/a.png', 'https://notleetcode.com/a.png', 'file:///c:/x.png']) assert.equal(await lc.image(bad), null);
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(calls).includes('SECRET'));
  const page = await shotPage({ id: 1, title: '<b>', difficulty: 'Easy', html: '<img src="https://x/y.png"><p>ok</p>', image: async () => null });
  assert.ok(!page.includes('https://x') && page.includes("default-src 'none'") && !page.includes('<b>'));
});
test('hints come one at a time, stop at three, and build on each other', async () => {
  const s = service(), asked = [];
  const svc = createService({ config: { vault: s.v }, dataDir: tmp(), leetcode: s.lc, shoot: async () => Buffer.from(''),
    draft: async (p, system) => { asked.push([p, system]); return 'hint ' + asked.length; } });
  await svc.sync();
  const { date, slug } = svc.view().today[0];
  await svc.makeHint(date, slug); await svc.makeHint(date, slug); await svc.makeHint(date, slug);
  assert.deepEqual(svc.view().today[0].hints, ['hint 1', 'hint 2', 'hint 3']);
  assert.ok(asked[1][0].includes('hint 1') && /Never give code/.test(asked[0][1]));
  await assert.rejects(svc.makeHint(date, slug), /all the hints/);
});
test('a solved question comes back for revision, and changing the answer counts once', async () => {
  const s = service(); await s.svc.sync();
  const p = s.svc.view().today[0];
  s.svc.setSolved(p.date, p.slug, true); await s.svc.sync();
  assert.ok(!s.svc.view().revise.some(r => r.slug === p.slug));
  s.tick(3 * 864e5); await s.svc.sync();
  assert.ok(s.svc.view().revise.some(r => r.slug === p.slug));
  s.svc.revise(p.slug, false); s.svc.revise(p.slug, true);
  const r = s.svc.view().revise.find(x => x.slug === p.slug);
  assert.deepEqual([r.remembered, r.next], [true, '2026-12-29']);
  assert.equal(s.svc.view().weeks[0].remembered, 1);
  assert.throws(() => s.svc.revise('nope', true), /isn't in today/);
});
test('solving a revision problem again on LeetCode marks it remembered', async () => {
  const s = service(); await s.svc.sync();
  const p = s.svc.view().today[0];
  s.svc.setSolved(p.date, p.slug, true); s.tick(3 * 864e5); await s.svc.sync();
  s.tick(6e4); s.lc.recent = async () => [{ slug: p.slug, at: s.now(), id: '1' }]; await s.svc.sync();
  assert.equal(s.svc.view().revise.find(r => r.slug === p.slug).remembered, true);
});
test('data saved by the previous version still opens, and notes can be read back', async () => {
  const s = service(), dir = tmp();
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ days: {}, profile: null, solved: null, tried: null, lastSolved: {}, matches: {}, syncedAt: null, fullAt: 0 }));
  fs.writeFileSync(path.join(s.v, 'DSA/Graphs/n.md'), 'https://leetcode.com/problems/array1/\n\n![[a.png]]\n\nmy idea');
  const svc = createService({ config: { vault: s.v }, dataDir: dir, leetcode: s.lc, draft: async () => '' });
  await svc.sync();
  assert.equal(svc.view().problem, null);
  assert.equal(svc.view().weeks.length, 8);
  assert.match(svc.noteText('array1'), /my idea$/);
  assert.ok(!svc.noteText('array1').includes('![['));
  assert.equal(svc.noteText('unknown'), null);
});
test('problems already solved are swapped out when the full list first arrives', async () => {
  const s = service(); await s.svc.sync();
  const was = s.svc.view().today[0].slug;
  s.lc.hasCookie = true;
  s.lc.statuses = async () => ({ solved: [was], tried: [] });
  const next = s.make(); await next.sync();
  assert.equal(next.view().today.length, 3);
  assert.ok(!next.view().today.some(p => p.slug === was));
});
test('server refuses other hosts and cross-site posts', async () => {
  const s = service(); await s.svc.sync();
  const srv = createApp(s.svc).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const u = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal((await fetch(u + '/api/state')).status, 200);
    const post = h => fetch(u + '/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: '{}' });
    assert.equal((await post({ Origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({})).status, 403);
    assert.equal((await post({ Origin: u })).status, 200);
    assert.equal((await fetch(u + '/..%2f.env')).status, 404);
    const http = await import('node:http');
    const code = await new Promise(r => http.get(u + '/api/state', { headers: { Host: 'evil.example' } }, x => { x.resume(); r(x.statusCode); }));
    assert.equal(code, 403);
  } finally { srv.close(); srv.closeAllConnections(); }
});
