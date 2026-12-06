import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayLocal, addDays, monthOf, endOfMonth } from '../server/logic/dates.js';
import { dueDates, nextDueOn, suggestNextType, buildGrid } from '../server/logic/schedule.js';

const member = (over = {}) => ({
  id: 1,
  joined_on: '2026-01-05',
  quick_interval_days: null,
  checkin_interval_days: 30,
  review_interval_days: 90,
  ...over,
});
const meeting = (over = {}) => ({
  id: 1,
  member_id: 1,
  type: 'checkin',
  status: 'done',
  scheduled_at: null,
  held_on: null,
  next_meeting_on: null,
  ...over,
});
const due = (list, type) => list.find((d) => d.type === type)?.dueOn;

test('todayLocal uses local date, not UTC', () => {
  assert.equal(todayLocal(new Date(2026, 11, 31, 23, 30)), '2026-12-31');
  assert.equal(todayLocal(new Date(2026, 0, 1, 0, 10)), '2026-01-01');
});

test('addDays handles leap day and month/year boundaries', () => {
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('monthOf and endOfMonth', () => {
  assert.equal(monthOf('2026-02-14'), '2026-02');
  assert.equal(endOfMonth('2028-02-10'), '2028-02-29');
  assert.equal(endOfMonth('2026-12-01'), '2026-12-31');
});

test('dueDates with no meetings counts from joined_on; quick omitted when null', () => {
  const list = dueDates(member(), []);
  assert.equal(due(list, 'checkin'), '2026-02-04');
  assert.equal(due(list, 'review'), '2026-04-05');
  assert.equal(due(list, 'quick'), undefined);
});

test('dueDates includes quick when configured', () => {
  const list = dueDates(member({ quick_interval_days: 14 }), []);
  assert.equal(due(list, 'quick'), '2026-01-19');
});

test('dueDates uses last done meeting of that type', () => {
  const list = dueDates(member(), [
    meeting({ id: 1, held_on: '2026-02-01' }),
    meeting({ id: 2, held_on: '2026-03-01' }),
  ]);
  assert.equal(due(list, 'checkin'), '2026-03-31');
});

test('planned and skipped meetings do not move the base date', () => {
  const list = dueDates(member(), [
    meeting({ id: 1, status: 'planned', scheduled_at: '2026-03-01', held_on: '2026-03-01' }),
    meeting({ id: 2, status: 'skipped', held_on: '2026-03-02' }),
  ]);
  assert.equal(due(list, 'checkin'), '2026-02-04');
});

test('fresh members are never overdue (20 members joined today)', () => {
  const today = '2026-12-06';
  for (let i = 1; i <= 20; i++) {
    const m = member({ id: i, joined_on: today, quick_interval_days: i % 2 ? 7 : null });
    assert.ok(nextDueOn(m, []).dueOn > today);
  }
});

test('nextDueOn prefers earlier next_meeting_on from latest done meeting', () => {
  const r = nextDueOn(member(), [
    meeting({ id: 1, held_on: '2026-01-10', next_meeting_on: '2026-01-20' }),
  ]);
  assert.deepEqual(r, { dueOn: '2026-01-20', type: null });
});

test('nextDueOn returns cycle date and type otherwise; null when nothing', () => {
  assert.deepEqual(nextDueOn(member(), []), { dueOn: '2026-02-04', type: 'checkin' });
  const off = member({ checkin_interval_days: null, review_interval_days: null });
  assert.equal(nextDueOn(off, []), null);
});

test('suggestNextType', () => {
  assert.equal(suggestNextType(member(), [], '2026-01-05'), 'orientation');
  const done = [meeting({ id: 1, type: 'orientation', held_on: '2026-01-05' })];
  assert.equal(suggestNextType(member(), done, '2026-01-06'), 'checkin');
  assert.equal(suggestNextType(member({ quick_interval_days: 7 }), done, '2026-01-06'), 'quick');
  const off = member({ checkin_interval_days: null, review_interval_days: null });
  assert.equal(suggestNextType(off, done, '2026-01-06'), 'checkin');
});

test('buildGrid places done/planned by month and excludes other years and skipped', () => {
  const grid = buildGrid([member(), member({ id: 2 })], [
    meeting({ id: 1, type: 'checkin', held_on: '2026-01-15' }),
    meeting({ id: 2, type: 'review', status: 'planned', scheduled_at: '2026-07-10T14:00' }),
    meeting({ id: 3, type: 'checkin', held_on: '2025-01-15' }),
    meeting({ id: 4, type: 'quick', status: 'skipped', scheduled_at: '2026-03-01' }),
  ], 2026);
  assert.equal(grid.length, 2);
  assert.equal(grid[0].memberId, 1);
  assert.equal(grid[0].months.length, 12);
  assert.deepEqual(grid[0].months[0].done, ['checkin']);
  assert.deepEqual(grid[0].months[6].planned, ['review']);
  assert.deepEqual(grid[0].months[2], { done: [], planned: [] });
  assert.deepEqual(grid[1].months[0], { done: [], planned: [] });
});
