import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';
import { loadGuidance } from '../server/seed/load.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

function get(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve({ status: res.statusCode, json: JSON.parse(d) }));
    }).on('error', reject);
  });
}

function allStrings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => allStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => allStrings(x, out));
  return out;
}

test('guidance seed matches textbook', () => {
  const g = loadGuidance();
  assert.deepEqual(Object.keys(g.types), ['orientation', 'quick', 'checkin', 'development', 'review']);
  assert.equal(g.types.orientation.questions[0], '앞으로 3개월 동안 이루고 싶은 목표는 무엇인가요?');
  assert.equal(g.types.quick.questions[0], '지금 집중하는 일은 무엇이고, 방해가 되는 것은 무엇인가요?');
  assert.equal(g.types.checkin.questions[0], '목표 대비 어디까지 왔고, 도움이 필요한 것은 무엇인가요?');
  assert.equal(g.types.development.questions[0], '이 일을 통해 키우고 싶은 역량은 무엇인가요?');
  assert.equal(g.types.review.questions[0], '그동안 해낸 일 중 가장 의미 있었던 것은 무엇인가요?');
  for (const t of Object.values(g.types)) {
    assert.ok(t.label && t.when && t.questions.length === 1);
  }
  assert.equal(g.commonOpen, '요즘 어떻게 지내세요?');
  assert.equal(g.commonClose, '오늘 대화로 새롭게 알게 된 점은 무엇인가요?');
  assert.equal(g.preChecklist.length, 8);
  assert.equal(g.postChecklist.length, 5);
  assert.equal(g.openingFrames.length, 3);
  assert.equal(g.avoidCheck.length, 3);
  for (const s of allStrings(g)) {
    assert.ok(!s.includes('💡') && !s.includes('🎙') && !s.includes('**'), s);
    assert.equal(s, s.trim());
  }
});

test('GET /api/guidance returns the seed; 404 when not loaded', async () => {
  const g = loadGuidance();
  const app = createServer({ db: openDb(':memory:'), publicDir, guidance: g });
  const port = await app.listen(0);
  try {
    const r = await get(port, '/api/guidance');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, g);
  } finally { await app.close(); }

  const bare = createServer({ db: openDb(':memory:'), publicDir });
  const p2 = await bare.listen(0);
  try {
    const r = await get(p2, '/api/guidance');
    assert.equal(r.status, 404);
    assert.deepEqual(r.json, { error: '교재 문구를 불러오지 못했습니다.' });
  } finally { await bare.close(); }
});
