import { spawn } from 'node:child_process';
import os from 'node:os';

/** Runs Claude Code in the background with the text on stdin, away from any project folder. */
export function runClaude(args, input, timeout = 180000, env = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn('claude', ['-p', '--no-session-persistence', ...args], { cwd: os.tmpdir(), windowsHide: true, timeout, env: { ...process.env, ...env } });
    let out = '', err = '';
    p.stdout.setEncoding('utf8').on('data', d => { out += d; });
    p.stderr.setEncoding('utf8').on('data', d => { err += d; });
    p.on('error', () => reject(new Error('Claude Code could not be started. Check that "claude" runs in a terminal.')));
    p.on('close', c => (c === 0 && out.trim() ? resolve(out.trim())
      : reject(new Error(`Claude Code did not answer. ${(err || out).trim().slice(0, 200)}`))));
    p.stdin.on('error', () => {});
    p.stdin.end(input);
  });
}
