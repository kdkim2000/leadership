import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPE_LABELS, cellModel, isCurrentMonth, shiftYear } from '../public/views/home-model.js';

test('TYPE_LABELS has Korean names and short letters', () => {
  assert.equal(TYPE_LABELS.checkin.name, '체크인');
  assert.equal(TYPE_LABELS.checkin.letter, '체');
  assert.equal(TYPE_LABELS.quick.letter, '퀵');
  assert.equal(TYPE_LABELS.orientation.letter, '오');
});

test('cellModel: empty cell', () => {
  const m = cellModel('김철수', 2, { done: [], planned: [] }, { future: false });
  assert.deepEqual(m, { marks: [], overflow: 0, ariaLabel: '김철수 3월 면담 없음' });
});

test('cellModel: single done and single planned', () => {
  assert.deepEqual(cellModel('김철수', 2, { done: ['checkin'], planned: [] }, {}),
    { marks: [{ type: 'checkin', letter: '체', state: 'done' }], overflow: 0, ariaLabel: '김철수 3월 체크인 완료' });
  assert.deepEqual(cellModel('김철수', 11, { done: [], planned: ['review'] }, {}),
    { marks: [{ type: 'review', letter: '리', state: 'planned' }], overflow: 0, ariaLabel: '김철수 12월 진척 리뷰 예정' });
});

test('cellModel: done before planned, 2 marks max, overflow counts the rest', () => {
  const m = cellModel('이영희', 0, { done: ['quick', 'checkin', 'review'], planned: ['development'] }, {});
  assert.equal(m.marks.length, 2);
  assert.deepEqual(m.marks.map((x) => x.type), ['quick', 'checkin']);
  assert.equal(m.overflow, 2);
  assert.equal(m.ariaLabel, '이영희 1월 퀵 커넥트 완료, 체크인 완료, 진척 리뷰 완료, 개발 면담 예정');
});

test('cellModel: unknown type falls back safely', () => {
  const m = cellModel('가', 0, { done: ['zzz'], planned: [] }, {});
  assert.equal(m.marks[0].letter, '?');
});

test('isCurrentMonth', () => {
  assert.equal(isCurrentMonth(2026, '2026-12-06', 11), true);
  assert.equal(isCurrentMonth(2026, '2026-12-06', 10), false);
  assert.equal(isCurrentMonth(2025, '2026-12-06', 11), false);
});

test("shiftYear", () => {
  assert.equal(shiftYear(2026, -1, 2026), 2025);
  assert.equal(shiftYear(2026, 1, 2026), 2027);
  assert.equal(shiftYear(2026, -2, 2026), 2024);
});

test("shiftYear falls back when there is no year and clamps to 2000..2100", () => {
  assert.equal(shiftYear(null, -1, 2026), 2025);
  assert.equal(shiftYear(undefined, 1, 2026), 2027);
  assert.equal(shiftYear(Number.NaN, 1, 2026), 2027);
  assert.equal(shiftYear(2000, -1, 2026), 2000);
  assert.equal(shiftYear(2100, 1, 2026), 2100);
});
