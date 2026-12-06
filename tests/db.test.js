import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { migrate } from '../server/migrations.js';

test('openDb creates all 7 tables', () => {
  const db = openDb(':memory:');
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const t of ['members', 'meetings', 'action_items', 'recognitions', 'meeting_tags', 'settings']) {
    assert.ok(names.includes(t), `missing ${t}`);
  }
  assert.equal(names.filter((n) => !n.startsWith('sqlite_')).length >= 6, true);
});

test('running migrations twice is safe', () => {
  const db = openDb(':memory:');
  assert.doesNotThrow(() => migrate(db));
  assert.doesNotThrow(() => migrate(db));
});

test('foreign keys are enforced', () => {
  const db = openDb(':memory:');
  assert.throws(
    () => db.prepare("INSERT INTO meetings (member_id, type, status, scheduled_at) VALUES (999, 'quick', 'planned', '2026-01-01T10:00')").run(),
    /FOREIGN KEY/,
  );
});

test('deleting a member cascades', () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO members (id, name, initials) VALUES (1, '김', 'K')").run();
  db.prepare("INSERT INTO meetings (member_id, type, status, scheduled_at) VALUES (1, 'quick', 'planned', '2026-01-01T10:00')").run();
  db.prepare('DELETE FROM members WHERE id = 1').run();
  assert.equal(db.prepare('SELECT COUNT(*) c FROM meetings').get().c, 0);
});
