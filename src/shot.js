import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BROWSERS = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
  .flatMap(d => [path.join(d, 'Google/Chrome/Application/chrome.exe'), path.join(d, 'Microsoft/Edge/Application/msedge.exe')]);
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

/** The statement as a standalone page. Pictures are inlined; the policy blocks scripts and every network request. */
export async function shotPage({ id, title, difficulty, html, image }) {
  const tags = [...new Set(html.match(/<img\b[^>]*>/gi) || [])];
  for (const tag of tags) {
    const src = tag.match(/\bsrc\s*=\s*["']([^"']+)/i)?.[1];
    const data = src && await image(src).catch(() => null);
    html = html.replaceAll(tag, data ? `<img src="${data}">` : '');
  }
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>body{margin:0;padding:32px 36px;width:760px;box-sizing:border-box;background:#fff;color:#10284d;font:16px/1.55 "Segoe UI",sans-serif}
h1{font:600 28px/1.2 Bahnschrift,"Segoe UI",sans-serif;margin:0 0 2px}.d{color:#4a6285;margin:0 0 18px}img{max-width:100%;max-height:420px;width:auto;display:block;margin:10px 0}
code{font:14px Consolas,monospace;background:#eaf1fd;padding:1px 5px;border-radius:3px}pre{font:14px/1.5 Consolas,monospace;background:#f3f7fe;border-left:4px solid #2468d8;padding:12px 16px;white-space:pre-wrap;margin:10px 0}
pre code{background:none;padding:0}p{margin:10px 0}ul{padding-left:22px}</style>
<h1>${esc(id)}. ${esc(title)}</h1><p class="d">${esc(difficulty)}</p>${html}`;
}

export async function takeShot(page) {
  const exe = BROWSERS.find(f => fs.existsSync(f));
  if (!exe) throw new Error('Chrome or Edge is needed to make the screenshot.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lcd-shot-'));
  const proc = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank'], { windowsHide: true });
  const gone = new Promise(r => proc.once('close', r));
  let ws, timer;
  try {
    return await Promise.race([
      new Promise((_, no) => { timer = setTimeout(() => no(new Error('The screenshot took too long.')), 25000); proc.once('error', no); }),
      (async () => {
        const url = await new Promise((yes, no) => {
          let log = '';
          proc.stderr.on('data', d => { log += d; const m = log.match(/listening on (ws:\S+)/); if (m) yes(m[1]); });
          proc.once('close', () => no(new Error('The browser closed before the screenshot.')));
        });
        ws = new WebSocket(url);
        await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = () => no(new Error('The browser could not be controlled.')); });
        let n = 0;
        const waiting = new Map();
        ws.onmessage = m => { const j = JSON.parse(m.data); if (j.id) waiting.get(j.id)(j); };
        const cmd = (method, params = {}, sessionId) => new Promise((yes, no) => {
          waiting.set(++n, j => (j.error ? no(new Error(j.error.message)) : yes(j.result)));
          ws.send(JSON.stringify({ id: n, method, params, sessionId }));
        });
        const { targetId } = await cmd('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await cmd('Target.attachToTarget', { targetId, flatten: true });
        const tab = (m, p) => cmd(m, p, sessionId);
        await tab('Emulation.setScriptExecutionDisabled', { value: true });
        await tab('Emulation.setDeviceMetricsOverride', { width: 760, height: 600, deviceScaleFactor: 1.5, mobile: false });
        const { frameTree } = await tab('Page.getFrameTree');
        await tab('Page.setDocumentContent', { frameId: frameTree.frame.id, html: page });
        await new Promise(r => setTimeout(r, 300)); // inlined pictures decode
        const { cssContentSize: c } = await tab('Page.getLayoutMetrics');
        const { data } = await tab('Page.captureScreenshot', { captureBeyondViewport: true,
          clip: { x: 0, y: 0, width: 760, height: Math.min(Math.ceil(c.height), 5000), scale: 1 } });
        cmd('Browser.close').catch(() => {});
        return Buffer.from(data, 'base64');
      })(),
    ]);
  } finally {
    clearTimeout(timer);
    await Promise.race([gone, new Promise(r => setTimeout(r, 2000))]);
    proc.kill();
    try { ws?.close(); } catch {}
    fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }, () => {});
  }
}
