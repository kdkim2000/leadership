import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';
import { toCsv } from '../server/export.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const guidance = JSON.parse(fs.readFileSync(path.join(root, 'server', 'seed', 'guidance.json'), 'utf8'));

test('toCsv quotes commas, quotes and newlines; joins rows with CRLF; keeps Hangul', () => {
  assert.equal(toCsv([['가,나', '"인용"', '줄\n바꿈']]), '"가,나","""인용""","줄\n바꿈"');
  assert.equal(toCsv([['a', '한글'], ['b\r', 'c']]), 'a,한글\r\n"b\r",c');
  assert.equal(toCsv([]), '');
});

async function start() {
  const db = openDb(':memory:');
  const app = createServer({ db, publicDir: root, guidance, now: () => new Date(2026, 11, 6, 10, 0) });
  const port = await app.listen(0);
  const call = (method, p, body) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { 'Content-Type': 'application/json' } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        if ((res.headers['content-type'] ?? '').startsWith('application/json') && text) json = JSON.parse(text);
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  return { app, call };
}

async function seed(call) {
  const m = (await call('POST', '/api/members', { name: '김하나', joinedOn: '2026-01-01' })).json;
  await call('POST', '/api/records', {
    memberId: m.id, type: 'checkin', heldOn: '2026-11-20', heardCore: '일정이 "빠듯"하다, 힘들다',
    newInsight: '새 발견', nextTweak: '먼저 묻기', nextMeetingOn: '2026-12-20', nextType: 'checkin',
    actions: [{ owner: 'member', what: '보고서 정리', dueOn: '2026-12-20' }, { owner: 'me', what: '자료 공유', dueOn: null }],
    tags: ['성장', '업무량'], recognition: { fact: '사실A', impact: '영향B', strength: '강점C' },
  });
  await call('POST', '/api/records', {
    memberId: m.id, type: 'quick', heldOn: '2026-12-01', heardCore: '두번째\n줄', nextMeetingOn: '2027-01-15',
    nextType: 'checkin', actions: [], tags: [],
  });
  return m;
}

test('export.json has all tables, exportedAt and attachment filename', async () => {
  const { app, call } = await start();
  try {
    await seed(call);
    const r = await call('GET', '/api/export.json');
    assert.equal(r.status, 200);
    assert.match(r.headers['content-disposition'], /attachment; filename="leadership-export-20261206\.json"/);
    for (const k of ['members', 'meetings', 'actionItems', 'recognitions', 'meetingTags', 'settings']) {
      assert.ok(Array.isArray(r.json[k]), k);
    }
    assert.equal(r.json.members[0].name, '김하나');
    assert.ok('heardCore' in r.json.meetings[0]);
    assert.ok(r.json.exportedAt);
    assert.equal(r.json.actionItems.length, 2);
  } finally { await app.close(); }
});

test('export.md lists meetings newest first with their fields', async () => {
  const { app, call } = await start();
  try {
    const m = await seed(call);
    const r = await call('GET', `/api/members/${m.id}/export.md`);
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /^text\/markdown; charset=utf-8/);
    assert.ok(r.text.startsWith('# 김하나 면담 기록'));
    assert.ok(r.text.includes('## 2026-11-20 체크인 (완료)'));
    assert.ok(r.text.includes('- 들은 핵심: 일정이 "빠듯"하다, 힘들다'));
    assert.ok(r.text.includes('- 인정: 사실: 사실A / 영향: 영향B / 강점: 강점C'));
    assert.ok(r.text.includes('- 태그: 성장, 업무량'));
    assert.ok(r.text.indexOf('2026-12-01') < r.text.indexOf('2026-11-20'));
    assert.ok(r.text.indexOf('2026-12-20') < r.text.indexOf('2026-12-01')); // planned follow-up first
    assert.ok(!r.text.includes('- 새롭게 알게 된 점: \n'));
  } finally { await app.close(); }
});

test('export.csv: BOM, CRLF, header, quoting, oldest first, Korean filename', async () => {
  const { app, call } = await start();
  try {
    const m = await seed(call);
    const r = await call('GET', `/api/members/${m.id}/export.csv`);
    assert.equal(r.status, 200);
    assert.match(r.headers['content-type'], /^text\/csv; charset=utf-8/);
    assert.ok(r.text.startsWith('\uFEFF일시,종류,상태,들은 핵심,새롭게 알게 된 점,다음에 바꿔 볼 말,약속,태그\r\n'));
    assert.match(r.headers['content-disposition'], /filename="[\x20-\x7e]+"/);
    assert.ok(r.headers['content-disposition'].includes(`filename*=UTF-8''${encodeURIComponent('김하나-meetings.csv')}`));
    const lines = r.text.slice(1).split('\r\n');
    assert.ok(lines[1].startsWith('2026-11-20,체크인,완료,"일정이 ""빠듯""하다, 힘들다",새 발견,먼저 묻기,'));
    assert.ok(lines[1].includes('[부서원] 보고서 정리 (~2026-12-20) / [나] 자료 공유'));
    assert.ok(lines[1].endsWith(',"성장, 업무량"'));
    assert.ok(r.text.includes('2026-12-01,퀵 커넥트,완료,"두번째\n줄"'));
    assert.ok(r.text.indexOf('2026-11-20') < r.text.indexOf('2026-12-01'));
    assert.ok(r.text.includes('2026-12-20,체크인,예정,'));
  } finally { await app.close(); }
});

test('member exports 404 for unknown member', async () => {
  const { app, call } = await start();
  try {
    assert.equal((await call('GET', '/api/members/999/export.csv')).status, 404);
    assert.equal((await call('GET', '/api/members/999/export.md')).status, 404);
  } finally { await app.close(); }
});
