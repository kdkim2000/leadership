import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blankAction, defaultNextDate, defaultNextType, recordFormFrom, recordPayload,
  addTag, removeTag, tagSuggestions, hasOptional,
} from '../public/views/record-model.js';

test('defaultNextDate uses the due date only when it is not before the meeting date', () => {
  assert.equal(defaultNextDate({ dueOn: '2026-12-20' }, '2026-12-07'), '2026-12-20');
  assert.equal(defaultNextDate({ dueOn: '2026-12-07' }, '2026-12-07'), '2026-12-07');
  assert.equal(defaultNextDate({ dueOn: '2026-12-01' }, '2026-12-07'), '');
  assert.equal(defaultNextDate(null, '2026-12-07'), '');
});

test('defaultNextType falls back to checkin', () => {
  assert.equal(defaultNextType({ type: 'review' }), 'review');
  assert.equal(defaultNextType({ type: null }), 'checkin');
  assert.equal(defaultNextType(null), 'checkin');
  assert.equal(defaultNextType({ type: 'bogus' }), 'checkin');
});

test('recordFormFrom for a new record', () => {
  const f = recordFormFrom({ meeting: null, nextDue: { dueOn: '2026-12-20', type: 'quick' }, today: '2026-12-07', type: 'development' });
  assert.equal(f.type, 'development');
  assert.equal(f.heldOn, '2026-12-07');
  assert.equal(f.heardCore, '');
  assert.equal(f.nextMeetingOn, '2026-12-20');
  assert.equal(f.nextType, 'quick');
  assert.deepEqual(f.actions, []);
  assert.deepEqual(f.tags, []);
  assert.equal(hasOptional(f), false);
});

test('recordFormFrom ignores a bad type and defaults to checkin', () => {
  assert.equal(recordFormFrom({ meeting: null, today: '2026-12-07', type: 'x' }).type, 'checkin');
});

test('recordFormFrom fills from a done meeting, with strings only', () => {
  const meeting = {
    status: 'done', type: 'checkin', heldOn: '2026-12-01', heardCore: '핵심', newInsight: null, nextTweak: '말',
    nextMeetingOn: '2026-12-29', recognition: { fact: '사실', impact: '', strength: null },
    actions: [{ owner: 'me', what: '확인', dueOn: null, status: 'done' }], tags: ['성장'],
  };
  const f = recordFormFrom({ meeting, followUp: { type: 'review' }, nextDue: null, today: '2026-12-07', type: 'quick' });
  assert.equal(f.type, 'checkin');
  assert.equal(f.heldOn, '2026-12-01');
  assert.equal(f.heardCore, '핵심');
  assert.equal(f.newInsight, '');
  assert.equal(f.nextMeetingOn, '2026-12-29');
  assert.equal(f.nextType, 'review');
  assert.equal(f.recFact, '사실');
  assert.equal(f.recStrength, '');
  assert.deepEqual(f.actions, [{ owner: 'me', what: '확인', dueOn: '' }]);
  assert.equal(hasOptional(f), true);
});

test('recordFormFrom for a planned meeting keeps today and its type, not stale text', () => {
  const meeting = { status: 'planned', type: 'review', heldOn: null, heardCore: '', actions: [], tags: [] };
  const f = recordFormFrom({ meeting, nextDue: null, today: '2026-12-07' });
  assert.equal(f.type, 'review');
  assert.equal(f.heldOn, '2026-12-07');
});

test('recordPayload sends only what is filled and drops empty action rows', () => {
  const f = recordFormFrom({ meeting: null, nextDue: null, today: '2026-12-07' });
  f.heardCore = '들은 것';
  f.nextMeetingOn = '2026-12-14';
  f.actions = [blankAction(), { owner: 'me', what: '정리', dueOn: '' }, { owner: 'member', what: '', dueOn: '2026-12-10' }];
  const p = recordPayload(f, { memberId: '3', meetingId: null });
  assert.equal(p.memberId, 3);
  assert.equal('meetingId' in p, false);
  assert.equal(p.heardCore, '들은 것');
  assert.deepEqual(p.actions, [
    { owner: 'me', what: '정리', dueOn: null },
    { owner: 'member', what: '', dueOn: '2026-12-10' },
  ]);
  assert.deepEqual(p.recognition, { fact: '', impact: '', strength: '' });
  assert.equal(recordPayload(f, { memberId: 3, meetingId: '9' }).meetingId, 9);
});

test('recordPayload does not alias form arrays', () => {
  const f = recordFormFrom({ meeting: null, nextDue: null, today: '2026-12-07' });
  f.tags = ['a'];
  const p = recordPayload(f, { memberId: 1, meetingId: null });
  p.tags.push('b');
  assert.deepEqual(f.tags, ['a']);
});

test('tag helpers', () => {
  assert.deepEqual(addTag(['a'], ' b '), ['a', 'b']);
  const same = ['a'];
  assert.equal(addTag(same, 'a'), same);
  assert.equal(addTag(same, '   '), same);
  assert.deepEqual(removeTag(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(tagSuggestions(['x', 'y', 'z'], ['y']), ['x', 'z']);
  assert.deepEqual(tagSuggestions(undefined, []), []);
});
