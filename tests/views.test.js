import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const guidance = JSON.parse(fs.readFileSync(path.join(root, 'server', 'seed', 'guidance.json'), 'utf8'));

async function start({ withGuidance = true } = {}) {
  const db = openDb(':memory:');
  const app = createServer({
    db, publicDir: path.join(root, 'public'), guidance: withGuidance ? guidance : undefined,
    now: () => new Date(2026, 11, 6, 10, 0),
  });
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
  const member = async (name, extra = {}) => (await call('POST', '/api/members', { name, joinedOn: '2026-01-01', reviewIntervalDays: 365, ...extra })).json;
  const record = (memberId, extra = {}) => call('POST', '/api/records', {
    memberId, type: 'checkin', heldOn: '2026-12-01', heardCore: '핵심', nextMeetingOn: '2027-01-15',
    nextType: 'checkin', actions: [], tags: [], ...extra,
  });
  return { app, call, db, member, record };
}

test('home: grid has 12 months, overdue holder in attention, T-5-only member excluded', async () => {
  const { app, call, member, record } = await start();
  try {
    const a = await member('가나');
    const b = await member('나다', { checkinIntervalDays: 60 });
    const c = await member('다라');
    const inactive = await member('퇴직');
    await call('PUT', `/api/members/${inactive.id}`, { ...inactive, active: false });
    await record(a.id, { actions: [{ owner: 'me', what: '확인', dueOn: '2026-11-30' }] });
    for (const d of ['2026-10-01', '2026-11-01', '2026-12-01']) {
      await record(b.id, { heldOn: d, tags: ['성장'], recognition: { fact: '사실', impact: '', strength: '' } });
    }
    await record(c.id, { heldOn: '2026-12-02' });
    const r = await call('GET', '/api/home');
    assert.equal(r.status, 200);
    assert.equal(r.json.today, '2026-12-06');
    assert.equal(r.json.year, 2026);
    assert.equal(r.json.members.length, 3);
    assert.ok(r.json.members.every((m) => m.active === true && 'joinedOn' in m));
    assert.equal(r.json.grid.length, 3);
    for (const g of r.json.grid) assert.equal(g.months.length, 12);
    const gridA = r.json.grid.find((g) => g.memberId === a.id);
    assert.deepEqual(gridA.months[11].done, ['checkin']);
    const att = r.json.attention.find((x) => x.memberId === a.id);
    assert.ok(att.items.some((i) => i.rule === 'T-2'));
    assert.equal(att.name, '가나');
    assert.ok(!r.json.attention.some((x) => x.memberId === b.id), 'T-5 only member excluded');
    assert.ok(r.json.attention.every((x) => x.items.every((i) => ['T-1', 'T-2', 'T-3'].includes(i.rule))));
    assert.deepEqual(r.json.nextDue[a.id], { dueOn: '2026-12-31', type: 'checkin' });
    assert.deepEqual(Object.keys(r.json.nextDue).sort(), [a.id, b.id, c.id].map(String).sort());
  } finally { await app.close(); }
});

test('home: year param, invalid year 400', async () => {
  const { app, call, member, record } = await start();
  try {
    const a = await member('가나');
    await record(a.id, { heldOn: '2025-03-05' });
    const r = await call('GET', '/api/home?year=2025');
    assert.equal(r.json.year, 2025);
    assert.deepEqual(r.json.grid[0].months[2].done, ['checkin']);
    assert.equal((await call('GET', '/api/home?year=abc')).status, 400);
    assert.equal((await call('GET', '/api/home?year=99999')).status, 400);
  } finally { await app.close(); }
});

test('home: member registered today with no meetings is not in attention; registered 12-01 shows T-1 info', async () => {
  const { app, call, member } = await start();
  try {
    const fresh = await member('오늘', { joinedOn: '2026-12-06' });
    const early = await member('초순', { joinedOn: '2026-12-01' });
    const r = await call('GET', '/api/home');
    assert.ok(!r.json.attention.some((x) => x.memberId === fresh.id));
    const att = r.json.attention.find((x) => x.memberId === early.id);
    assert.ok(att);
    assert.ok(att.items.some((i) => i.rule === 'T-1' && i.level === 'info'));
  } finally { await app.close(); }
});

test('detail: timeline newest first, overdue subset, advice incl. T-4/T-5, growth, tagCounts', async () => {
  const { app, call, member, record } = await start();
  try {
    const m = await member('가나');
    await record(m.id, { heldOn: '2026-10-01', tags: ['성장', '커리어'], newInsight: '첫' });
    await record(m.id, { heldOn: '2026-11-01', tags: ['성장'], actions: [{ owner: 'me', what: '약속', dueOn: '2026-11-10' }, { owner: 'member', what: '미래', dueOn: '2027-01-01' }] });
    await record(m.id, { heldOn: '2026-12-01', tags: ['성장', '가'], recognition: { fact: '사실', impact: '영향', strength: '강점' } });
    const meetings = (await call('GET', `/api/members/${m.id}/detail`)).json.timeline.filter((x) => x.status === 'done');
    // set growth questions on the oldest meeting and a planned one
    await call('PUT', `/api/meetings/${meetings[2].id}/prep`, { growthQ1: '질문1', growthQ2: '  ' });
    const r = await call('GET', `/api/members/${m.id}/detail`);
    assert.equal(r.status, 200);
    const d = r.json;
    assert.equal(d.member.name, '가나');
    assert.deepEqual(d.timeline.map((t) => t.status), ['planned', 'planned', 'planned', 'done', 'done', 'done']);
    const doneItems = d.timeline.filter((t) => t.status === 'done');
    assert.deepEqual(doneItems.map((t) => t.heldOn), ['2026-12-01', '2026-11-01', '2026-10-01']);
    assert.equal(doneItems[0].recognition.fact, '사실');
    assert.deepEqual(doneItems[0].tags.sort(), ['가', '성장']);
    assert.equal(doneItems[1].actions.length, 2);
    assert.equal(d.openActions.length, 2);
    assert.deepEqual(d.overdueActions.map((a) => a.what), ['약속']);
    assert.ok(d.overdueActions.every((o) => d.openActions.some((a) => a.id === o.id)));
    assert.deepEqual(d.recognitions, [{ fact: '사실', impact: '영향', strength: '강점', heldOn: '2026-12-01' }]);
    assert.deepEqual(d.growthQuestions, [{ heldOn: '2026-10-01', question: '질문1' }]);
    assert.deepEqual(d.tagCounts, [{ tag: '성장', count: 3 }, { tag: '가', count: 1 }, { tag: '커리어', count: 1 }]);
    assert.ok(d.advice.some((a) => a.rule === 'T-5'));
    assert.ok(d.advice.some((a) => a.rule === 'T-2'));
    assert.deepEqual(d.nextDue, { dueOn: '2026-12-31', type: 'checkin' });
  } finally { await app.close(); }
});

test('detail: 404 for unknown or malformed id, inactive member viewable', async () => {
  const { app, call, member } = await start();
  try {
    assert.equal((await call('GET', '/api/members/999/detail')).status, 404);
    assert.equal((await call('GET', '/api/members/abc/detail')).status, 404);
    const m = await member('퇴직');
    await call('PUT', `/api/members/${m.id}`, { ...m, active: false });
    const r = await call('GET', `/api/members/${m.id}/detail`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.advice, []);
  } finally { await app.close(); }
});

test('brief: questions from guidance, mine only open owner=me, recent lists', async () => {
  const { app, call, member, record } = await start();
  try {
    const m = await member('가나');
    await record(m.id, { heldOn: '2026-09-01', newInsight: '옛', nextTweak: '하나', nextMeetingOn: '2026-12-20', nextType: 'review', recognition: { fact: 'f1', impact: 'i1', strength: 's1' } });
    await record(m.id, { heldOn: '2026-10-01', newInsight: '', nextTweak: '둘', nextMeetingOn: '2026-12-20', nextType: 'review', recognition: { fact: 'f2', impact: '', strength: '' } });
    await record(m.id, {
      heldOn: '2026-11-01', newInsight: '최근', nextTweak: ' ', nextMeetingOn: '2026-12-20', nextType: 'review',
      actions: [{ owner: 'me', what: '내것' }, { owner: 'member', what: '그의것' }, { owner: 'me', what: '끝난것' }],
    });
    const done = (await call('GET', `/api/members/${m.id}/detail`)).json.openActions.find((a) => a.what === '끝난것');
    await call('PATCH', `/api/actions/${done.id}`, { status: 'done' });
    await record(m.id, { heldOn: '2026-11-15', newInsight: '', nextTweak: '셋', nextMeetingOn: '2026-12-20', nextType: 'review' });
    const r = await call('GET', `/api/brief/${m.id}`);
    assert.equal(r.status, 200);
    const b = r.json;
    assert.equal(b.member.name, '가나');
    assert.equal(b.type, 'checkin');
    assert.equal(b.plannedMeeting.type, 'review', 'no planned checkin: falls back to the earliest planned meeting');
    assert.equal(b.plannedMeeting.scheduledAt, '2026-12-20');
    assert.deepEqual(b.questions, guidance.types.checkin.questions);
    assert.equal(b.commonOpen, guidance.commonOpen);
    assert.equal(b.commonClose, guidance.commonClose);
    assert.deepEqual(b.preChecklist, guidance.preChecklist);
    assert.deepEqual(b.mine.map((a) => a.what), ['내것']);
    assert.equal(b.openActions.length, 2);
    assert.equal(b.lastInsight, '최근');
    assert.deepEqual(b.recentTweaks, ['셋', '둘', '하나']);
    assert.deepEqual(b.recognitionMaterials, [
      { fact: 'f2', impact: '', strength: '' }, { fact: 'f1', impact: 'i1', strength: 's1' },
    ]);
    const q = await call('GET', `/api/brief/${m.id}?type=review`);
    assert.equal(q.json.type, 'review');
    assert.deepEqual(q.json.questions, guidance.types.review.questions);
    assert.equal(q.json.plannedMeeting.type, 'review');
    assert.equal((await call('GET', `/api/brief/${m.id}?type=nope`)).status, 400);
  } finally { await app.close(); }
});

test('brief: 404 unknown member; defaults without meetings; missing guidance does not crash', async () => {
  const { app, call, member } = await start({ withGuidance: false });
  try {
    assert.equal((await call('GET', '/api/brief/999')).status, 404);
    const m = await member('신규');
    const r = await call('GET', `/api/brief/${m.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.type, 'checkin');
    assert.equal(r.json.plannedMeeting, null);
    assert.equal(r.json.lastInsight, null);
    assert.deepEqual(r.json.questions, []);
    assert.deepEqual(r.json.preChecklist, []);
    assert.equal(r.json.commonOpen, null);
    assert.equal(r.json.commonClose, null);
  } finally { await app.close(); }
});
