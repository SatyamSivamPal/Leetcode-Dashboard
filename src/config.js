import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

export const root = path.resolve(import.meta.dirname, '..');

export function loadConfig(file = path.join(root, '.env')) {
  if (!fs.existsSync(file)) throw new Error('No .env file. Copy .env.example to .env and fill it in.');
  const e = parseEnv(fs.readFileSync(file, 'utf8'));
  for (const k of ['LEETCODE_USERNAME', 'OBSIDIAN_VAULT']) if (!e[k]) throw new Error(`${k} is missing in .env`);
  if (!fs.existsSync(e.OBSIDIAN_VAULT)) throw new Error(`OBSIDIAN_VAULT folder not found: ${e.OBSIDIAN_VAULT}`);
  if (e.REMINDER_TIME && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.REMINDER_TIME.trim())) throw new Error('REMINDER_TIME in .env must look like 20:00');
  return {
    username: e.LEETCODE_USERNAME.trim(), session: (e.LEETCODE_SESSION || '').trim(), csrf: (e.LEETCODE_CSRF || '').trim(),
    proxy: (e.LEETCODE_PROXY || '').trim(), mailTo: (e.REMINDER_EMAIL || '').trim(), mailAt: (e.REMINDER_TIME || '20:00').trim(), vault: e.OBSIDIAN_VAULT, port: Number(e.PORT) || 4321,
  };
}
