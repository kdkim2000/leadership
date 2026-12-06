import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

async function start() {
  const db = openDb(':memory:');
  const app = createServer({ db, publicDir, now: () => new Date(2026, 11, 6, 12, 0) });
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
  const member = async (name = '김철수') => (await call('POST', '/api/members', { name })).json;
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return { app, call, db, member, count };
}

const rec = (memberId, extra = {}) => ({
  memberId, type: 'checkin', heldOn: '2026-12-06', heardCore: '핵심', nextMeetingOn: '2026-12-20',
  nextType: 'checkin', actions: [], tags: [], ...extra,
});

test('save a new record creates done meeting, rows and planned follow-up', async () => {
  const { app, call, db, member, count } = await start();
  try {
    const m = await member();
    const r = await call('POST', '/api/records', rec(m.id, {
      location: '카페',
      recognition: { fact: '사실', impact: '', strength: '' },
      actions: [{ owner: 'member', what: '문서', dueOn: '2026-12-13' }, { owner: 'me', what: '확인' }],
      tags: [' 성장 ', '커리어', '성장'],
    }));
    assert.equal(r.status, 200);
    assert.equal(r.json.status, 'done');
    assert.equal(r.json.heldOn, '2026-12-06');
    assert.equal(r.json.location, '카페');
    assert.deepEqual(r.json.avoidChecked, []);
    const owners = db.prepare('SELECT owner FROM action_items WHERE meeting_id = ? ORDER BY id').all(r.json.id).map((x) => x.owner);
    assert.deepEqual(owners, ['member', 'me']);
    assert.equal(count('recognitions'), 1);
    assert.equal(count('meeting_tags'), 2);
    const planned = db.prepare("SELECT * FROM meetings WHERE status = 'planned'").all();
    assert.equal(planned.length, 1);
    assert.equal(planned[0].scheduled_at, '2026-12-20');
    assert.equal(planned[0].type, 'checkin');
    assert.equal(planned[0].created_from_meeting_id, r.json.id);
    const g = await call('GET', `/api/meetings/${r.json.id}`);
    assert.equal(g.json.actions.length, 2);
    assert.equal(g.json.recognition.fact, '사실');
    assert.deepEqual(g.json.tags.sort(), ['성장', '커리어']);
  } finally { await app.close(); }
});

test('nextType defaults to suggestion', async () => {
  const { app, call, db, member } = await start();
  try {
    const m = (await call('POST', '/api/members', { name: '주기', reviewIntervalDays: 10 })).json;
    const body = rec(m.id); delete body.nextType;
    await call('POST', '/api/records', body);
    const planned = db.prepare("SELECT type FROM meetings WHERE status = 'planned'").get();
    assert.equal(planned.type, 'review');
  } finally { await app.close(); }
});

test('validation failures leave nothing behind', async () => {
  const { app, call, member, count } = await start();
  try {
    const m = await member();
    const bad = [
      rec(m.id, { heardCore: '  ' }),
      rec(m.id, { nextMeetingOn: '2026-12-01' }),
      rec(m.id, { nextMeetingOn: '2026-02-30' }),
      rec(m.id, { heldOn: '2026-13-45' }),
      rec(m.id, { actions: [{ owner: 'member', what: '   ' }] }),
      rec(m.id, { actions: [{ owner: 'boss', what: 'x' }] }),
      rec(m.id, { actions: [{ owner: 'me', what: 'x', dueOn: '2026-02-30' }] }),
      rec(m.id, { tags: ['가'.repeat(21)] }),
      rec(m.id, { type: 'nope' }),
    ];
    for (const b of bad) assert.equal((await call('POST', '/api/records', b)).status, 400);
    assert.equal((await call('POST', '/api/records', rec(9999))).status, 404);
    assert.equal((await call('POST', '/api/records', rec(m.id, { meetingId: 9999 }))).status, 404);
    for (const t of ['meetings', 'action_items', 'recognitions', 'meeting_tags']) assert.equal(count(t), 0);
  } finally { await app.close(); }
});

test('meetingId of another member is 400', async () => {
  const { app, call, member } = await start();
  try {
    const a = await member('가'); const b = await member('나');
    const mt = (await call('POST', '/api/meetings', { memberId: a.id, type: 'checkin', scheduledAt: '2026-12-10' })).json;
    assert.equal((await call('POST', '/api/records', rec(b.id, { meetingId: mt.id }))).status, 400);
  } finally { await app.close(); }
});

test('DB error mid-save rolls everything back', async () => {
  const { app, call, db, member, count } = await start();
  try {
    const m = await member();
    db.exec(`CREATE TRIGGER boom BEFORE INSERT ON meeting_tags BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    const origError = console.error;
    console.error = () => {};
    const r = await call('POST', '/api/records', rec(m.id, {
      actions: [{ owner: 'me', what: 'x' }], tags: ['a'], recognition: { fact: 'f', impact: '', strength: '' },
    }));
    console.error = origError;
    assert.equal(r.status, 500);
    for (const t of ['meetings', 'action_items', 'recognitions', 'meeting_tags']) assert.equal(count(t), 0);
  } finally { await app.close(); }
});

test('re-save replaces rows and the planned follow-up; done follow-up survives', async () => {
  const { app, call, db, member, count } = await start();
  try {
    const m = await member();
    const mt = (await call('POST', '/api/meetings', { memberId: m.id, type: 'checkin', scheduledAt: '2026-12-06T10:00' })).json;
    assert.equal(mt.status, 'planned');
    const body = rec(m.id, { meetingId: mt.id, actions: [{ owner: 'me', what: 'a' }], tags: ['x', 'y'] });
    const r1 = await call('POST', '/api/records', body);
    assert.equal(r1.json.id, mt.id);
    const r2 = await call('POST', '/api/records', { ...body, nextMeetingOn: '2026-12-27' });
    assert.equal(r2.status, 200);
    assert.equal(count('action_items'), 1);
    assert.equal(count('meeting_tags'), 2);
    const planned = db.prepare("SELECT * FROM meetings WHERE status = 'planned'").all();
    assert.equal(planned.length, 1);
    assert.equal(planned[0].scheduled_at, '2026-12-27');
    // user records the follow-up -> done; re-saving the first must not delete it
    const fu = planned[0].id;
    await call('POST', '/api/records', rec(m.id, { meetingId: fu, heldOn: '2026-12-27', nextMeetingOn: '2027-01-10' }));
    await call('POST', '/api/records', { ...body, nextMeetingOn: '2027-01-03' });
    assert.equal(db.prepare('SELECT status FROM meetings WHERE id = ?').get(fu).status, 'done');
    // no stray planned follow-up from the first meeting; only the done follow-up's own follow-up remains
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM meetings WHERE created_from_meeting_id = ? AND status = ?').get(mt.id, 'planned').n, 0);
    const planned2 = db.prepare("SELECT * FROM meetings WHERE status = 'planned'").all();
    assert.equal(planned2.length, 1);
    assert.equal(planned2[0].created_from_meeting_id, fu);
  } finally { await app.close(); }
});

test('recognition: all blank -> no row; one part -> row', async () => {
  const { app, call, member, count } = await start();
  try {
    const m = await member();
    await call('POST', '/api/records', rec(m.id, { recognition: { fact: ' ', impact: '', strength: '  ' } }));
    assert.equal(count('recognitions'), 0);
    await call('POST', '/api/records', rec(m.id, { recognition: { fact: '', impact: '', strength: '강점' } }));
    assert.equal(count('recognitions'), 1);
  } finally { await app.close(); }
});

test('actions PATCH and tags ordering', async () => {
  const { app, call, db, member } = await start();
  try {
    const m = await member();
    const r = await call('POST', '/api/records', rec(m.id, { actions: [{ owner: 'me', what: 'a' }], tags: ['나', '가', '다'] }));
    await call('POST', '/api/records', rec(m.id, { heldOn: '2026-12-07', tags: ['다'] }));
    const id = db.prepare('SELECT id FROM action_items').get().id;
    const p = await call('PATCH', `/api/actions/${id}`, { status: 'done' });
    assert.equal(p.status, 200);
    assert.equal(p.json.status, 'done');
    assert.equal(p.json.memberId, m.id);
    assert.equal((await call('PATCH', `/api/actions/${id}`, { status: 'x' })).status, 400);
    assert.equal((await call('PATCH', '/api/actions/999', { status: 'done' })).status, 404);
    assert.deepEqual((await call('GET', '/api/tags')).json, ['다', '가', '나']);
    assert.equal(r.status, 200);
  } finally { await app.close(); }
});

test('prep partial update with avoidChecked', async () => {
  const { app, call, member } = await start();
  try {
    const m = await member();
    const mt = (await call('POST', '/api/meetings', { memberId: m.id, type: 'checkin', scheduledAt: '2026-12-10' })).json;
    assert.equal((await call('POST', '/api/meetings', { memberId: m.id, type: 'zzz', scheduledAt: '2026-12-10' })).status, 400);
    assert.equal((await call('POST', '/api/meetings', { memberId: m.id, type: 'quick', scheduledAt: '2026-02-30' })).status, 400);
    assert.equal((await call('POST', '/api/meetings', { memberId: 999, type: 'quick', scheduledAt: '2026-12-10' })).status, 404);
    const p = await call('PUT', `/api/meetings/${mt.id}/prep`, { openPurpose: '목적', avoidChecked: [0, 2] });
    assert.equal(p.status, 200);
    assert.deepEqual(p.json.avoidChecked, [0, 2]);
    await call('PUT', `/api/meetings/${mt.id}/prep`, { growthQ1: 'q' });
    const g = (await call('GET', `/api/meetings/${mt.id}`)).json;
    assert.equal(g.openPurpose, '목적');
    assert.equal(g.growthQ1, 'q');
    assert.deepEqual(g.avoidChecked, [0, 2]);
    assert.equal(g.recognition, null);
    assert.equal((await call('PUT', `/api/meetings/${mt.id}/prep`, { avoidChecked: [-1] })).status, 400);
    assert.equal((await call('PUT', `/api/meetings/${mt.id}/prep`, { openPurpose: 5 })).status, 400);
    assert.equal((await call('PUT', '/api/meetings/999/prep', {})).status, 404);
  } finally { await app.close(); }
});

test('a record saved without meetingId settles older planned meetings, keeps later ones', async () => {
  const { app, call, db, member } = await start();
  try {
    const m = await member();
    const old = await call('POST', '/api/meetings', { memberId: m.id, type: 'checkin', scheduledAt: '2026-12-01' });
    const later = await call('POST', '/api/meetings', { memberId: m.id, type: 'checkin', scheduledAt: '2026-12-30' });
    assert.equal(old.status, 201);
    const r = await call('POST', '/api/records', rec(m.id));
    assert.equal(r.status, 200);
    const st = (id) => db.prepare('SELECT status FROM meetings WHERE id = ?').get(id).status;
    assert.equal(st(old.json.id), 'skipped');
    assert.equal(st(later.json.id), 'planned');
  } finally { await app.close(); }
});

test('API rejects foreign Host headers and non-JSON writes', async () => {
  const { app, db } = await start();
  try {
    const port = app.server?.address?.().port;
    assert.ok(db);
    if (!port) return;
    const send = (headers, body) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/members', method: body ? 'POST' : 'GET', headers }, (res) => { res.resume(); resolve(res.statusCode); });
      req.on('error', reject); req.end(body);
    });
    assert.equal(await send({ Host: 'evil.example' }), 403);
    assert.equal(await send({ 'Content-Type': 'text/plain' }, '{"name":"x"}'), 415);
  } finally { await app.close(); }
});
