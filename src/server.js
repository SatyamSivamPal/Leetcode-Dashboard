import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, root } from './config.js';
import { createLeetCode } from './leetcode.js';
import { createService } from './service.js';

const FILES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };

export function createApp(svc) {
  const actions = {
    '/api/sync': () => svc.sync(true),
    '/api/solved': b => svc.setSolved(b.date, b.slug, Boolean(b.solved)),
    '/api/draft': b => svc.makeDraft(b.date, b.slug, String(b.code || '')),
    '/api/hint': b => svc.makeHint(b.date, b.slug),
    '/api/revise': b => svc.revise(b.slug, Boolean(b.remembered)),
    '/api/quiz': b => svc.makeQuiz(b.topic ? String(b.topic) : null),
    '/api/answer': b => svc.answerQuiz(b.id, b.index, b.choice),
    '/api/review': b => svc.makeReview(b.date, b.slug, String(b.code || '')),
    '/api/timer': b => svc.timer(b.date, b.slug, Boolean(b.run)),
    '/api/test-mail': () => svc.testMail(),
    '/api/edit': b => svc.editDraft(b.date, b.slug, b.content),
    '/api/approve': b => svc.approve(b.date, b.slug, b),
    '/api/match': b => svc.setMatch(b.path, Boolean(b.yes)),
  };
  return http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'" });
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    try {
      // Only this PC's own page may talk to the app: blocks other sites and DNS rebinding.
      const port = req.socket.localPort, hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!hosts.includes(req.headers.host)) return send(403, { error: 'Forbidden' });
      const url = req.url.split('?')[0];
      if (req.method === 'GET') {
        if (url === '/api/state') return send(200, svc.view());
        const note = url.match(/^\/api\/note\/([a-z0-9-]+)$/);
        if (note) return send(200, { text: svc.noteText(note[1]) });
        const shot = url.match(/^\/shot\/([a-z0-9-]+)\.png$/), png = shot && svc.shot(shot[1]);
        if (png) return send(200, png, 'image/png');
        const f = Object.hasOwn(FILES, url) && FILES[url];
        return f ? send(200, fs.readFileSync(path.join(root, 'public', f[0])), f[1]) : send(404, { error: 'Not found' });
      }
      if (req.method !== 'POST' || !Object.hasOwn(actions, url)) return send(404, { error: 'Not found' });
      if (!hosts.some(h => req.headers.origin === 'http://' + h)) return send(403, { error: 'Forbidden' });
      let raw = '';
      req.setEncoding('utf8');
      for await (const c of req) if ((raw += c).length > 5e5) return send(413, { error: 'That is too long.' });
      await actions[url](JSON.parse(raw || '{}'));
      send(200, svc.view());
    } catch (e) { if (!res.headersSent) send(400, { error: e.message }); }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    const config = loadConfig();
    const svc = createService({ config, dataDir: path.join(root, 'data'), leetcode: createLeetCode(config) });
    createApp(svc).on('error', e => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${config.port} is busy. The dashboard may already be open; otherwise change PORT in .env.` : e.message);
      process.exit(1);
    }).listen(config.port, '127.0.0.1', () => {
      console.log(`Dashboard: http://localhost:${config.port}`);
      svc.sync();
      setInterval(() => svc.sync(), 5 * 60000);
      setInterval(() => svc.remind().catch(() => {}), 60000);
    });
  } catch (e) { console.error(e.message); process.exit(1); }
}
