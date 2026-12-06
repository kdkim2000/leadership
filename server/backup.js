import fs from 'node:fs';
import path from 'node:path';

const pad = (n) => String(n).padStart(2, '0');
const PATTERN = /^(leadership-\d{8}-\d{6})(?:-(\d+))?\.db$/;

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
  const order = (n) => {
    const m = PATTERN.exec(n);
    return [m[1], Number(m[2] ?? 0)];
  };
  const names = fs.readdirSync(dir).filter((n) => PATTERN.test(n)).sort((x, y) => {
    const [tx, sx] = order(x);
    const [ty, sy] = order(y);
    return tx < ty ? -1 : tx > ty ? 1 : sx - sy;
  });
  const keepNames = new Set(names.slice(Math.max(0, names.length - limit)));
  keepNames.add(path.basename(file));
  for (const n of names) if (!keepNames.has(n)) fs.rmSync(path.join(dir, n), { force: true });
  return file;
}
