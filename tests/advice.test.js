import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAdvice, attentionList } from '../server/logic/advice.js';

const settings = { cadenceGraceDays: 7, recognitionWindow: 3, tagRepeat: 3 };
const TODAY = '2026-12-06';

const member = (o = {}) => ({
  id: 1, name: '가', active: 1, joined_on: '2026-01-01',
  checkin_interval_days: null, review_interval_days: null, quick_interval_days: null, ...o,
});
const done = (id, held_on, o = {}) => ({
  id, member_id: 1, type: 'checkin', status: 'done', held_on, scheduled_at: null, next_meeting_on: null, ...o,
});
const run = (o = {}) => buildAdvice({
  today: TODAY, members: [member()], meetings: [], actions: [], recognitions: [], tags: [], settings, ...o,
});
const rule = (list, r) => list.filter((a) => a.rule === r);

test('T-1 warn: 기한이 유예일수보다 더 지남 (8일 발동, 7일 미발동)', () => {
  const m = member({ checkin_interval_days: 10 });
  // 마지막 체크인 2026-11-18 -> due 11-28 -> 8일 지남
  const warn = rule(run({ members: [m], meetings: [done(1, '2026-11-18')] }), 'T-1');
  assert.deepEqual(warn, [{ memberId: 1, rule: 'T-1', level: 'warn', message: '체크인 기한이 8일 지났습니다' }]);
  // due 11-29 -> 7일 지남: warn 아님 (유예 내, info)
  const edge = rule(run({ members: [m], meetings: [done(1, '2026-11-19')] }), 'T-1');
  assert.equal(edge.length, 1);
  assert.equal(edge[0].level, 'info');
  assert.equal(edge[0].message, '이번 달 체크인 예정 (11/29)');
});

test('T-1 유형명: 진척 리뷰 / 퀵 커넥트', () => {
  const m = member({ review_interval_days: 10, quick_interval_days: 10, joined_on: '2026-11-16' });
  const msgs = rule(run({ members: [m] }), 'T-1').map((a) => a.message);
  assert.deepEqual(msgs, ['진척 리뷰 기한이 10일 지났습니다', '퀵 커넥트 기한이 10일 지났습니다']);
});

test('T-1 info: 이번 달 안 예정, 다음 달이면 미발동', () => {
  const m = member({ checkin_interval_days: 14 });
  const info = rule(run({ members: [m], meetings: [done(1, '2026-12-06')] }), 'T-1');
  assert.deepEqual(info, [{ memberId: 1, rule: 'T-1', level: 'info', message: '이번 달 체크인 예정 (12/20)' }]);
  const none = rule(run({ members: [m], meetings: [done(1, '2026-12-20')] }), 'T-1');
  assert.deepEqual(none, []);
});

test('T-2: 기한 지난 약속, 내가 약속한 것 표기', () => {
  const actions = [
    { member_id: 1, owner: 'me', what: 'a', due_on: '2026-12-01', status: 'open' },
    { member_id: 1, owner: 'member', what: 'b', due_on: '2026-12-02', status: 'open' },
    { member_id: 1, owner: 'me', what: 'c', due_on: '2026-12-06', status: 'open' },
    { member_id: 1, owner: 'me', what: 'd', due_on: '2026-11-01', status: 'done' },
    { member_id: 1, owner: 'me', what: 'e', due_on: null, status: 'open' },
  ];
  assert.deepEqual(rule(run({ actions }), 'T-2'), [
    { memberId: 1, rule: 'T-2', level: 'warn', message: '기한 지난 약속 2건 (내가 약속한 것 1건)' },
  ]);
  assert.equal(rule(run({ actions: [actions[1]] }), 'T-2')[0].message, '기한 지난 약속 1건');
  assert.deepEqual(rule(run({ actions: actions.slice(2) }), 'T-2'), []);
});

test('T-3: 예정 날짜가 지났는데 기록 없는 면담', () => {
  const planned = (id, scheduled_at) => ({ id, member_id: 1, type: 'checkin', status: 'planned', held_on: null, scheduled_at, next_meeting_on: null });
  const out = rule(run({ meetings: [planned(1, '2026-12-01T10:00'), planned(2, '2026-12-06T10:00'), planned(3, '2026-12-10')] }), 'T-3');
  assert.deepEqual(out, [{ memberId: 1, rule: 'T-3', level: 'warn', message: '예정 면담(12/01)의 기록이 없습니다' }]);
});

test('T-4: 최근 N회 면담에 인정 문장 없음', () => {
  const meetings = [done(1, '2026-09-01'), done(2, '2026-10-01'), done(3, '2026-11-01')];
  assert.deepEqual(rule(run({ meetings }), 'T-4'), [
    { memberId: 1, rule: 'T-4', level: 'info', message: '최근 3회 면담에 인정 문장이 없습니다' },
  ]);
  // 최근 3회 중 하나라도 있으면 미발동
  assert.deepEqual(rule(run({ meetings, recognitions: [{ meeting_id: 2 }] }), 'T-4'), []);
  // 면담이 3회 미만이면 미발동
  assert.deepEqual(rule(run({ meetings: meetings.slice(0, 2) }), 'T-4'), []);
  // 오래된 면담의 인정 문장은 윈도우 밖
  const four = [done(0, '2026-08-01'), ...meetings];
  assert.equal(rule(run({ meetings: four, recognitions: [{ meeting_id: 0 }] }), 'T-4').length, 1);
});

test('T-5: 같은 태그 반복 (2회 미발동, 3회 발동)', () => {
  const meetings = [done(1, '2026-09-01'), done(2, '2026-10-01'), done(3, '2026-11-01')];
  const tag = (meeting_id, t = '요구사항 변경') => ({ meeting_id, tag: t });
  assert.deepEqual(rule(run({ meetings, tags: [tag(1), tag(2)] }), 'T-5'), []);
  assert.deepEqual(rule(run({ meetings, tags: [tag(1), tag(2), tag(3)] }), 'T-5'), [
    { memberId: 1, rule: 'T-5', level: 'info', message: "'요구사항 변경' 주제가 3회 반복되었습니다. 개발 면담이나 커리어 면담을 고려해 보세요" },
  ]);
  // 같은 면담의 중복 태그는 1회로 센다
  assert.deepEqual(rule(run({ meetings, tags: [tag(1), tag(1), tag(2)] }), 'T-5'), []);
});

test('active=0 부서원은 제외', () => {
  const m = member({ active: 0, checkin_interval_days: 10 });
  assert.deepEqual(run({ members: [m] }), []);
  assert.deepEqual(run({ members: [member({ active: false, checkin_interval_days: 10 })] }), []);
});

test('attentionList: warn 많은 순, 같으면 이름순, 조언 없는 부서원 제외', () => {
  const members = [member({ id: 1, name: '나' }), member({ id: 2, name: '다' }), member({ id: 3, name: '가' }), member({ id: 4, name: '라' })];
  const advice = [
    { memberId: 1, rule: 'T-4', level: 'info', message: 'i' },
    { memberId: 2, rule: 'T-2', level: 'warn', message: 'w1' },
    { memberId: 2, rule: 'T-3', level: 'warn', message: 'w2' },
    { memberId: 3, rule: 'T-3', level: 'warn', message: 'w3' },
  ];
  const list = attentionList(advice, members);
  assert.deepEqual(list.map((x) => x.memberId), [2, 3, 1]);
  assert.equal(list[0].name, '다');
  assert.deepEqual(list[0].items.map((a) => a.message), ['w1', 'w2']);
});

test('T-3/T-1 날짜는 MM/DD 두 자리로 표기', () => {
  const planned = { id: 1, member_id: 1, type: 'checkin', status: 'planned', held_on: null, scheduled_at: '2026-01-05T10:00', next_meeting_on: null };
  assert.equal(rule(run({ today: '2026-02-01', meetings: [planned] }), 'T-3')[0].message, '예정 면담(01/05)의 기록이 없습니다');
  const m = member({ checkin_interval_days: 4, joined_on: '2026-01-01' });
  assert.equal(rule(run({ today: '2026-01-02', members: [m] }), 'T-1')[0].message, '이번 달 체크인 예정 (01/05)');
});
