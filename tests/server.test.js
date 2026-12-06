import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer, HttpError, toCamel } from '../server/http.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// raw request so that '..' paths are not normalized by a client
function raw(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
}

test('server basics', async () => {
  const app = createServer({ db: openDb(':memory:'), publicDir });
  app.router.route('GET', '/api/boom', () => { throw new HttpError(418, 'teapot'); });
  app.router.route('GET', '/api/echo/:id', ({ params, query, deps }) => ({ id: params.id, q: query.q, hasNow: deps.now() instanceof Date }));
  const port = await app.listen(0);
  try {
    assert.equal(app.server.address().address, '127.0.0.1');

    const h = await raw(port, '/api/health');
    assert.deepEqual(JSON.parse(h.body), { ok: true });

    const e = await raw(port, '/api/echo/7?q=x');
    assert.deepEqual(JSON.parse(e.body), { id: '7', q: 'x', hasNow: true });

    const b = await raw(port, '/api/boom');
    assert.equal(b.status, 418);
    assert.deepEqual(JSON.parse(b.body), { error: 'teapot' });

    assert.equal((await raw(port, '/../package.json')).status, 404);
    assert.equal((await raw(port, '/%2e%2e/package.json')).status, 404);

    const idx = await raw(port, '/');
    assert.equal(idx.status, 200);
    assert.match(idx.headers['content-type'], /text\/html/);
  } finally {
    await app.close();
  }
});

test('second listen on same port rejects with EADDRINUSE', async () => {
  const a = createServer({ db: openDb(':memory:'), publicDir });
  const port = await a.listen(0);
  const b = createServer({ db: openDb(':memory:'), publicDir });
  try {
    await assert.rejects(() => b.listen(port), { code: 'EADDRINUSE' });
  } finally {
    await a.close();
  }
});

test('toCamel converts keys', () => {
  assert.deepEqual(toCamel({ member_id: 1, held_on: 'x', name: 'n' }), { memberId: 1, heldOn: 'x', name: 'n' });
});
