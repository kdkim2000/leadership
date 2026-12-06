import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../public/lib/api.js';

const withFetch = async (impl, fn) => {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  try { await fn(); } finally { globalThis.fetch = orig; }
};
const res = (status, json) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (json === undefined) throw new Error('no body'); return json; } });

test('404 with {error} keeps message and exposes status and body', () => withFetch(async () => res(404, { error: '없음' }), async () => {
  await assert.rejects(api.get('/x'), (e) => e.message === '없음' && e.status === 404 && e.body.error === '없음');
}));

test('500 with non-JSON body falls back to the generic message', () => withFetch(async () => res(500), async () => {
  await assert.rejects(api.get('/x'), (e) => e.message === '요청을 처리하지 못했습니다.' && e.status === 500 && e.body === null);
}));

test('network failure gives the offline message and status 0', () => withFetch(async () => { throw new TypeError('fail'); }, async () => {
  await assert.rejects(api.get('/x'), (e) => e.message.startsWith('서버에 연결할 수 없습니다') && e.status === 0 && e.body === null);
}));

test('204 without a body resolves to null', () => withFetch(async () => res(204), async () => {
  assert.equal(await api.patch('/x', {}), null);
}));
