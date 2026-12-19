import fs from 'node:fs';
import path from 'node:path';

const LOCKED = new Set(['EPERM', 'EACCES', 'EBUSY']);
// Windows antivirus and indexers can hold a file for a moment, so try again briefly.
function replaceFile(from, to, rename) {
  for (let i = 0; ; i++) {
    try { return rename(from, to); }
    catch (e) {
      if (!LOCKED.has(e.code)) throw e;
      // Still held: copy over it instead. The side file stays behind, so load() can recover if this is cut short.
      if (i >= 9) return fs.copyFileSync(from, to);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10 * (i + 1));
    }
  }
}

export function createStore(file, initial, rename = fs.renameSync) {
  return {
    load() {
      if (!fs.existsSync(file)) return structuredClone(initial);
      try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) {
        if (!(e instanceof SyntaxError) || !fs.existsSync(file + '.tmp')) throw e;
        return JSON.parse(fs.readFileSync(file + '.tmp', 'utf8'));
      }
    },
    // Write to a side file and rename, so a crash never leaves a half-written file.
    save(data) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 1));
      replaceFile(file + '.tmp', file, rename);
    },
  };
}
