import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TYPE_NAMES, cycleSummary, parseSkipped, bulkMessage, isOverdue, formatActionLine, groupTags, timelineItemModel, localDate,
} from '../public/views/member-model.js';

test('cycleSummary: off, weekly, biweekly and custom quick connect', () => {
  const base = { checkinIntervalDays: 30, reviewIntervalDays: 90 };
  assert.equal(cycleSummary({ ...base, quickIntervalDays: null }), '체크인 30일 · 리뷰 90일 · 퀵 커넥트 끄기');
  assert.equal(cycleSummary({ ...base, quickIntervalDays: 7 }), '체크인 30일 · 리뷰 90일 · 퀵 커넥트 주 1회');
  assert.equal(cycleSummary({ ...base, quickIntervalDays: 14 }), '체크인 30일 · 리뷰 90일 · 퀵 커넥트 격주');
  assert.equal(cycleSummary({ ...base, quickIntervalDays: 10 }), '체크인 30일 · 리뷰 90일 · 퀵 커넥트 10일');
});

test('parseSkipped maps reasons to Korean', () => {
  assert.deepEqual(parseSkipped([{ line: '', reason: 'empty' }, { line: '김철수', reason: 'duplicate' }]), ['빈 줄', '중복(김철수)']);
  assert.deepEqual(parseSkipped([]), []);
  assert.deepEqual(parseSkipped(undefined), []);
  assert.deepEqual(parseSkipped([{ line: 'x', reason: 'weird' }]), ['건너뜀(x)']);
});

test('bulkMessage: created count with and without skipped lines', () => {
  assert.equal(bulkMessage({ created: [1, 2, 3], skipped: [{ line: '', reason: 'empty' }, { line: '김철수', reason: 'duplicate' }] }),
    '3명을 등록했습니다. 건너뛴 줄 2개: 빈 줄, 중복(김철수)');
  assert.equal(bulkMessage({ created: [1], skipped: [] }), '1명을 등록했습니다.');
  assert.equal(bulkMessage({ created: [], skipped: [{ line: '', reason: 'empty' }] }), '등록한 사람이 없습니다. 건너뛴 줄 1개: 빈 줄');
});

test('isOverdue: only open actions with a due date before today', () => {
  assert.equal(isOverdue({ status: 'open', dueOn: '2026-12-05' }, '2026-12-06'), true);
  assert.equal(isOverdue({ status: 'open', dueOn: '2026-12-06' }, '2026-12-06'), false);
  assert.equal(isOverdue({ status: 'open', dueOn: null }, '2026-12-06'), false);
  assert.equal(isOverdue({ status: 'done', dueOn: '2026-01-01' }, '2026-12-06'), false);
});

test('formatActionLine: owner me is 나, member shows the name', () => {
  assert.deepEqual(formatActionLine({ owner: 'me', what: '자료 보내기', dueOn: '2026-12-10' }, '김철수'),
    { owner: '나', mine: true, text: '자료 보내기', due: '기한 2026-12-10' });
  assert.deepEqual(formatActionLine({ owner: 'member', what: '보고서', dueOn: null }, '김철수'),
    { owner: '김철수', mine: false, text: '보고서', due: '기한 없음' });
});

test('groupTags marks 3+ as repeated and keeps order', () => {
  assert.deepEqual(groupTags([{ tag: '성장', count: 3 }, { tag: '업무량', count: 2 }]),
    [{ tag: '성장', count: 3, repeated: true }, { tag: '업무량', count: 2, repeated: false }]);
  assert.deepEqual(groupTags(undefined), []);
});

test('timelineItemModel: done meeting keeps only non-blank fields', () => {
  const m = {
    id: 5, memberId: 2, type: 'checkin', status: 'done', heldOn: '2026-12-01', scheduledAt: '2026-11-30',
    heardCore: '야근이 많다', newInsight: '  ', nextTweak: '먼저 묻기',
    actions: [{ id: 1, owner: 'me', what: 'a', dueOn: null, status: 'open' }], tags: ['성장'],
  };
  assert.deepEqual(timelineItemModel(m, TYPE_NAMES), {
    id: 5, date: '2026-12-01', typeLabel: '체크인', statusLabel: '완료', status: 'done',
    fields: [{ label: '들은 핵심', text: '야근이 많다' }, { label: '다음에 바꿔 볼 말', text: '먼저 묻기' }],
    actions: m.actions, tags: ['성장'],
    briefHref: null, recordHref: null, editHref: '#/record/2?meeting=5&type=checkin',
  });
});

test('timelineItemModel: planned meeting links to brief, no fields', () => {
  const m = { id: 7, memberId: 2, type: 'review', status: 'planned', heldOn: null, scheduledAt: '2026-12-20T10:00', heardCore: '', actions: [], tags: [] };
  assert.deepEqual(timelineItemModel(m, TYPE_NAMES), {
    id: 7, date: '2026-12-20', typeLabel: '진척 리뷰', statusLabel: '예정', status: 'planned',
    fields: [], actions: [], tags: [], briefHref: '#/brief/2', recordHref: '#/record/2?meeting=7&type=review', editHref: null,
  });
});

test('timelineItemModel: skipped meeting and unknown type', () => {
  const m = { id: 8, memberId: 2, type: 'odd', status: 'skipped', heldOn: null, scheduledAt: '2026-12-02' };
  const r = timelineItemModel(m, TYPE_NAMES);
  assert.equal(r.typeLabel, 'odd');
  assert.equal(r.statusLabel, '건너뜀');
  assert.deepEqual(r.actions, []);
  assert.deepEqual(r.tags, []);
  assert.equal(r.briefHref, null);
  assert.equal(r.editHref, null);
});

test('localDate formats the local calendar day', () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(localDate(new Date(2026, 11, 6, 0, 0)), '2026-12-06');
});
