import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';
import { backupDb } from '../server/backup.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mendam-bk-'));
const seed = (db, n = 3) => {
  for (let i = 0; i < n; i++) db.prepare('INSERT INTO members (name) VALUES (?)').run(`부서원${i}`);
};

test('backupDb creates a dated file whose rows match the source', () => {
  const base = tmp();
  try {
    const db = openDb(':memory:');
    seed(db);
    const p = backupDb(db, base, 5, new Date(2026, 11, 6, 9, 5, 7));
    assert.equal(path.basename(p), 'leadership-20261206-090507.db');
    const copy = new DatabaseSync(p);
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM members').get().n, 3);
    copy.close();
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('backupDb creates nested folders, handles quotes in path, and keeps only `keep` files', () => {
  const base = tmp();
  try {
    const db = openDb(':memory:');
    seed(db, 1);
    const dir = path.join(base, "a'b", 'c', 'd');
    for (let s = 0; s < 3; s++) backupDb(db, dir, 2, new Date(2026, 11, 6, 9, 0, s));
    assert.deepEqual(fs.readdirSync(dir).sort(), ['leadership-20261206-090001.db', 'leadership-20261206-090002.db']);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('backupDb: same-second calls get a suffix, unrelated files survive, keep<1 acts as 1', () => {
  const base = tmp();
  try {
    const db = openDb(':memory:');
    fs.writeFileSync(path.join(base, 'notes.txt'), 'x');
    const now = new Date(2026, 11, 6, 9, 0, 0);
    const a = backupDb(db, base, 10, now);
    const b = backupDb(db, base, 10, now);
    assert.notEqual(a, b);
    assert.ok(b.endsWith('-1.db'));
    backupDb(db, base, 0, new Date(2026, 11, 6, 9, 0, 5));
    const left = fs.readdirSync(base).sort();
    assert.deepEqual(left, ['leadership-20261206-090005.db', 'notes.txt']);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('backupDb never prunes the file it just created (same-second suffix order)', () => {
  const base = tmp();
  try {
    const db = openDb(':memory:');
    const now = new Date(2026, 11, 6, 9, 0, 0);
    backupDb(db, base, 1, now);
    const second = backupDb(db, base, 1, now);
    assert.deepEqual(fs.readdirSync(base), [path.basename(second)]);
    assert.ok(fs.existsSync(second));

    const dir2 = path.join(base, 'k2');
    backupDb(db, dir2, 2, now);
    const b = backupDb(db, dir2, 2, now);
    const c = backupDb(db, dir2, 2, now);
    assert.deepEqual(fs.readdirSync(dir2).sort(), [path.basename(b), path.basename(c)].sort());
    assert.ok(fs.existsSync(c));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

async function start() {
  const db = openDb(':memory:');
  const app = createServer({ db, publicDir: os.tmpdir() });
  const port = await app.listen(0);
  const call = (method, p, body) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'Content-Type': 'application/json' } }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode, json: d ? JSON.parse(d) : null }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  return { app, call, db };
}

test('POST /api/backup writes to the configured dir and flags sync folders', async () => {
  const base = tmp();
  const { app, call } = await start();
  try {
    const plain = path.join(base, 'out');
    await call('PUT', '/api/settings', { backupDir: plain });
    const r = await call('POST', '/api/backup');
    assert.equal(r.status, 200);
    assert.equal(r.json.syncWarning, false);
    assert.ok(fs.existsSync(r.json.path));
    assert.equal(path.dirname(r.json.path), plain);

    const synced = path.join(base, 'OneDrive', 'bk');
    await call('PUT', '/api/settings', { backupDir: synced });
    const r2 = await call('POST', '/api/backup');
    assert.equal(r2.json.syncWarning, true);
    for (const name of ['Dropbox', 'Google Drive']) {
      await call('PUT', '/api/settings', { backupDir: path.join(base, name) });
      assert.equal((await call('POST', '/api/backup')).json.syncWarning, true);
    }
  } finally { await app.close(); fs.rmSync(base, { recursive: true, force: true }); }
});

test('POST /api/backup returns 500 with a Korean message when the folder is not writable', async () => {
  const base = tmp();
  const { app, call } = await start();
  try {
    const file = path.join(base, 'afile');
    fs.writeFileSync(file, 'x');
    const target = path.join(file, 'sub'); // parent is a file -> cannot create
    await call('PUT', '/api/settings', { backupDir: target });
    const r = await call('POST', '/api/backup');
    assert.equal(r.status, 500);
    assert.equal(r.json.error, `백업 폴더에 쓸 수 없습니다: ${target}`);
  } finally { await app.close(); fs.rmSync(base, { recursive: true, force: true }); }
});
