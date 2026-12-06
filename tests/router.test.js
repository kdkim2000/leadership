import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRoute, parseHash } from '../public/lib/router.js';

test('parseHash splits path and query', () => {
  assert.deepEqual(parseHash(''), { path: '/', query: {} });
  assert.deepEqual(parseHash('#'), { path: '/', query: {} });
  assert.deepEqual(parseHash('#/members'), { path: '/members', query: {} });
  assert.deepEqual(parseHash('#/record/12?meeting=3&type=checkin'), {
    path: '/record/12',
    query: { meeting: '3', type: 'checkin' },
  });
  assert.deepEqual(parseHash('#/x?q=%EA%B0%80'), { path: '/x', query: { q: '가' } });
});

test('matchRoute matches :param segments', () => {
  assert.deepEqual(matchRoute('/', '/'), {});
  assert.deepEqual(matchRoute('/member/:id', '/member/7'), { id: '7' });
  assert.deepEqual(matchRoute('/member/:id', '/member/7/'), { id: '7' });
  assert.deepEqual(matchRoute('/member/:id', '/member/%EA%B0%80'), { id: '가' });
  assert.equal(matchRoute('/member/:id', '/member'), null);
  assert.equal(matchRoute('/member/:id', '/members/7'), null);
  assert.equal(matchRoute('/members', '/members/1'), null);
});
