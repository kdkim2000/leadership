import test from 'node:test';
import assert from 'node:assert/strict';
import {
  prepFormFrom, prepPayload, toggleIndex, splitScheduled, joinScheduled, mineFirst, recognitionLines, PREP_FIELDS,
} from '../public/views/brief-model.js';

test('prepFormFrom fills every field with strings', () => {
  const f = prepFormFrom(null);
  assert.deepEqual(f.avoidChecked, []);
  for (const k of PREP_FIELDS) assert.equal(f[k], '');
  const g = prepFormFrom({ growthQ1: '질문', prepMaterials: null, avoidChecked: [1] });
  assert.equal(g.growthQ1, '질문');
  assert.equal(g.prepMaterials, '');
  assert.deepEqual(g.avoidChecked, [1]);
});

test('prepPayload sorts and dedupes avoidChecked and does not alias', () => {
  const f = prepFormFrom({ avoidChecked: [2, 0] });
  f.avoidChecked.push(2);
  const p = prepPayload(f);
  assert.deepEqual(p.avoidChecked, [0, 2]);
  assert.equal(p.openPurpose, '');
  assert.equal(Object.keys(p).length, PREP_FIELDS.length + 1);
});

test('toggleIndex', () => {
  assert.deepEqual(toggleIndex([0], 2, true), [0, 2]);
  assert.deepEqual(toggleIndex([0, 2], 0, false), [2]);
  assert.deepEqual(toggleIndex([1], 1, true), [1]);
});

test('scheduled split and join', () => {
  assert.deepEqual(splitScheduled('2026-12-10T14:30'), { date: '2026-12-10', time: '14:30' });
  assert.deepEqual(splitScheduled('2026-12-10'), { date: '2026-12-10', time: '' });
  assert.deepEqual(splitScheduled(undefined), { date: '', time: '' });
  assert.equal(joinScheduled('2026-12-10', '09:00'), '2026-12-10T09:00');
  assert.equal(joinScheduled('2026-12-10', ''), '2026-12-10');
  assert.equal(joinScheduled('', '09:00'), null);
});

test('mineFirst is stable and does not mutate', () => {
  const src = [{ id: 1, owner: 'member' }, { id: 2, owner: 'me' }, { id: 3, owner: 'member' }, { id: 4, owner: 'me' }];
  assert.deepEqual(mineFirst(src).map((a) => a.id), [2, 4, 1, 3]);
  assert.equal(src[0].id, 1);
});

test('recognitionLines skips blanks', () => {
  assert.deepEqual(recognitionLines({ fact: ' a ', impact: '', strength: '  ' }), [{ label: '사실', text: ' a ' }]);
});
