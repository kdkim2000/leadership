import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

async function start() {
  const app = createServer({ db: openDb(':memory:'), publicDir, now: () => new Date(2026, 11, 6, 23, 30) });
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
  return { app, call };
}

test('member defaults, no rating field', async () => {
  const { app, call } = await start();
  try {
    const r = await call('POST', '/api/members', { name: '김철수', rating: 5 });
    assert.equal(r.status, 201);
    assert.equal(r.json.initials, '김');
    assert.equal(r.json.joinedOn, '2026-12-06');
    assert.equal(r.json.active, true);
    assert.equal(r.json.checkinIntervalDays, 30);
    assert.equal(r.json.reviewIntervalDays, 90);
    assert.equal(r.json.quickIntervalDays, null);
    assert.equal('rating' in r.json, false);
    const list = await call('GET', '/api/members');
    assert.equal('rating' in list.json[0], false);
  } finally { await app.close(); }
});

test('member validation', async () => {
  const { app, call } = await start();
  try {
    assert.equal((await call('POST', '/api/members', { name: '   ' })).status, 400);
    assert.equal((await call('POST', '/api/members', { name: '가'.repeat(41) })).status, 400);
    assert.equal((await call('POST', '/api/members', { name: '가'.repeat(40) })).status, 201);
    const bad = await call('POST', '/api/members', { name: '홍', checkinIntervalDays: 0 });
    assert.equal(bad.status, 400);
    assert.match(bad.json.error, /1~365/);
    assert.equal((await call('POST', '/api/members', { name: '홍', reviewIntervalDays: 366 })).status, 400);
    assert.equal((await call('POST', '/api/members', { name: '홍', quickIntervalDays: null })).status, 201);
    assert.equal((await call('PUT', '/api/members/999', { name: 'x' })).status, 404);
  } finally { await app.close(); }
});

test('bulk register handles pasted lists', async () => {
  const { app, call } = await start();
  try {
    await call('POST', '/api/members', { name: '최기존' });
    const text = '김철수\r\n\r\n  이영희  \r\n김철수\r\n박민수\t백엔드 5년\r\n최기존';
    const r = await call('POST', '/api/members/bulk', { text });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.created.map((m) => m.name), ['김철수', '이영희', '박민수']);
    assert.equal(r.json.created[2].memo, '백엔드 5년');
    assert.equal(r.json.created[0].joinedOn, '2026-12-06');
    assert.deepEqual(r.json.skipped, [
      { line: '', reason: 'empty' },
      { line: '김철수', reason: 'duplicate' },
      { line: '최기존', reason: 'duplicate' },
    ]);
    assert.equal((await call('POST', '/api/members/bulk', { text: 5 })).status, 400);
  } finally { await app.close(); }
});

test('inactive members sort last; PUT updates', async () => {
  const { app, call } = await start();
  try {
    const a = (await call('POST', '/api/members', { name: '가나' })).json;
    await call('POST', '/api/members', { name: '다라' });
    const put = await call('PUT', `/api/members/${a.id}`, { name: '가나', active: false, memo: 'm' });
    assert.equal(put.status, 200);
    assert.equal(put.json.active, false);
    assert.equal(put.json.memo, 'm');
    const list = await call('GET', '/api/members');
    assert.deepEqual(list.json.map((m) => m.name), ['다라', '가나']);
  } finally { await app.close(); }
});

test('settings defaults and partial update', async () => {
  const { app, call } = await start();
  try {
    const g = await call('GET', '/api/settings');
    assert.deepEqual(g.json, {
      cadenceGraceDays: 7, recognitionWindow: 3, tagRepeat: 3, backupKeep: 14,
      backupDir: 'data/backups', defaultCheckinDays: 30, defaultReviewDays: 90, defaultQuickDays: null,
    });
    const p = await call('PUT', '/api/settings', { backupKeep: 5, defaultQuickDays: 60, bogus: 1 });
    assert.equal(p.status, 200);
    assert.equal(p.json.backupKeep, 5);
    assert.equal(p.json.defaultQuickDays, 60);
    assert.equal(p.json.tagRepeat, 3);
    assert.equal('bogus' in p.json, false);
    assert.equal((await call('PUT', '/api/settings', { tagRepeat: 0 })).status, 400);
    assert.equal((await call('PUT', '/api/settings', { backupDir: '' })).status, 400);
    const m = await call('POST', '/api/members', { name: '설정' });
    assert.equal(m.json.quickIntervalDays, 60);
    const back = await call('PUT', '/api/settings', { defaultQuickDays: null });
    assert.equal(back.json.defaultQuickDays, null);
  } finally { await app.close(); }
});
