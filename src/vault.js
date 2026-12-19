import fs from 'node:fs';
import path from 'node:path';
import { dayKey } from './dates.js';
import { topicsForFolder } from './topics.js';

const THIN = 120; // characters
const GENERAL = /^theory$|traversal|algorithm \(|^merge sort/i;
const dsa = vault => path.join(vault, 'DSA');
const slash = p => p.split(path.sep).join('/');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true });
}
export function scanVault(vault) {
  const base = dsa(vault);
  return walk(base).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => {
    const full = path.join(e.parentPath, e.name), title = e.name.slice(0, -3);
    const text = fs.readFileSync(full, 'utf8').trim();
    const folder = slash(path.relative(base, e.parentPath));
    return {
      path: slash(path.relative(vault, full)), title, folder, topics: topicsForFolder(folder), size: text.length,
      thin: text.length < THIN, theory: GENERAL.test(title), date: dayKey(fs.statSync(full).mtime),
      link: text.match(/leetcode\.com\/problems\/([a-z0-9-]+)/)?.[1] || null,
    };
  });
}
export const listFolders = vault => walk(dsa(vault)).filter(e => e.isDirectory() && e.name !== 'Images')
  .map(e => slash(path.relative(dsa(vault), path.join(e.parentPath, e.name)))).sort();

export function safeFileName(title) {
  const s = title.replace(/[<>:"/\\|?*#^[\]\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[. ]+$/, '');
  if (!s) throw new Error('The note needs a title.');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? s + ' note' : s;
}
export function saveNote({ vault, folder, title, content }) {
  const base = path.resolve(dsa(vault));
  const parts = String(folder || '').split(/[\\/]/);
  if (parts.some(p => !p.trim() || /^\.+$/.test(p.trim()) || /[<>:"|?*]/.test(p))) throw new Error('Choose a folder inside DSA.');
  const dir = path.resolve(base, ...parts), file = safeFileName(title) + '.md';
  const rel = slash(path.relative(vault, path.join(dir, file)));
  const taken = () => new Error(`A note already exists at ${rel}. It was left unchanged.`);
  if (fs.existsSync(dir) && fs.readdirSync(dir).some(n => n.toLowerCase() === file.toLowerCase())) throw taken();
  fs.mkdirSync(dir, { recursive: true });
  try { fs.writeFileSync(path.join(dir, file), content, { flag: 'wx' }); }
  catch (e) { throw e.code === 'EEXIST' ? taken() : e; }
  return rel;
}
/** Adds a picture to DSA/Images. Returns true if it was created, false if one by that name was already there. */
export function saveImage(vault, name, data) {
  const dir = path.join(dsa(vault), 'Images');
  fs.mkdirSync(dir, { recursive: true });
  try { fs.writeFileSync(path.join(dir, name), data, { flag: 'wx' }); return true; }
  catch (e) { if (e.code === 'EEXIST') return false; throw e; }
}
export const removeImage = (vault, name) => fs.rmSync(path.join(dsa(vault), 'Images', name), { force: true });

export function styleSamples(vault, folder, n = 3) {
  const notes = scanVault(vault).filter(x => x.size > 700 && !x.theory);
  notes.sort((a, b) => (b.folder === folder) - (a.folder === folder) || b.date.localeCompare(a.date));
  return notes.slice(0, n).map(x => `${x.title}\n${fs.readFileSync(path.join(vault, x.path), 'utf8').slice(0, 2500)}`);
}
