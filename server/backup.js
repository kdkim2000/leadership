import fs from 'node:fs';
import path from 'node:path';

const pad = (n) => String(n).padStart(2, '0');
const PATTERN = /^leadership-.*\.db$/;

function stamp(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

// dir must be absolute. Returns the created file path.
export function backupDb(db, dir, keep, now = new Date()) {
  fs.mkdirSync(dir, { recursive: true });
  const base = `leadership-${stamp(now)}`;
  let file = path.join(dir, `${base}.db`);
  for (let i = 1; fs.existsSync(file); i++) file = path.join(dir, `${base}-${i}.db`);
  db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);

  const limit = Math.max(1, Math.floor(Number(keep)) || 1);
  const names = fs.readdirSync(dir).filter((n) => PATTERN.test(n)).sort();
  for (const n of names.slice(0, Math.max(0, names.length - limit))) {
    fs.rmSync(path.join(dir, n), { force: true });
  }
  return file;
}
