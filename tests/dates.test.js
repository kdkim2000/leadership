import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidDate } from '../server/logic/dates.js';

test('isValidDate does a real calendar check', () => {
  assert.equal(isValidDate('2026-12-06'), true);
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2026-02-29'), false);
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026-13-45'), false);
  assert.equal(isValidDate('2026-1-5'), false);
  assert.equal(isValidDate('2026-12-06T10:00'), false);
  assert.equal(isValidDate(''), false);
  assert.equal(isValidDate(null), false);
  assert.equal(isValidDate(20261206), false);
});
