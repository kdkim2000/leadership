import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createServer } from './http.js';
import { loadGuidance } from './seed/load.js';
import { backupDb } from './backup.js';
import { getSettings } from './repo/settings.js';

const PORT = 4310;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const dbFile = path.join(dataDir, 'leadership.db');
const hadData = fs.existsSync(dbFile) && fs.statSync(dbFile).size > 0;
const db = openDb(dbFile);

// Back up on every start, but only when there already is data to protect.
if (hadData) {
  try {
    const { backupDir, backupKeep } = getSettings(db);
    console.log(`백업했습니다: ${backupDb(db, path.resolve(root, backupDir), backupKeep)}`);
  } catch (err) {
    console.warn(`백업에 실패했습니다: ${err.message}`);
  }
}
const app = createServer({ db, guidance: loadGuidance(), publicDir: path.join(root, 'public'), backupDir: path.join(dataDir, 'backups') });

try {
  await app.listen(PORT);
  console.log(`면담도우미 실행 중: http://127.0.0.1:${PORT}`);
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.error('이미 면담도우미가 실행 중이거나 4310 포트를 다른 프로그램이 쓰고 있습니다.');
    process.exit(1);
  }
  throw err;
}
