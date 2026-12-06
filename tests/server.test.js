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

function request(port, method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method, headers: body ? { 'Content-Type': 'application/json' } : {} }, (res) => {
      let data = '';
      res.on('data', (d) => (data += d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

test('input hardening', async () => {
  const app = createServer({ db: openDb(':memory:'), publicDir });
  app.router.route('GET', '/api/x/:id', ({ params }) => params);
  app.router.route('POST', '/api/post', ({ body }) => body);
  const port = await app.listen(0);
  try {
    assert.equal((await raw(port, '/api/x/%E0%A4%A')).status, 400);
    assert.equal((await raw(port, '/%5c..%5cpackage.json')).status, 404);
    assert.equal((await raw(port, '/%5c')).status, 404);
    assert.equal((await raw(port, '/%00')).status, 404);
    assert.equal((await raw(port, '/%E0%A4%A')).status, 404);

    assert.equal((await request(port, 'POST', '/api/post', '{bad')).status, 400);
    assert.deepEqual(JSON.parse((await request(port, 'POST', '/api/post', '{"a":1}')).body), { a: 1 });
    const big = await request(port, 'POST', '/api/post', JSON.stringify({ s: 'x'.repeat(1024 * 1024 + 10) }));
    assert.equal(big.status, 413);

    const post = await request(port, 'POST', '/index.html', '{}');
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, 'GET, HEAD');

    const head = await request(port, 'HEAD', '/index.html');
    assert.equal(head.status, 200);
    assert.match(head.headers['content-type'], /text\/html/);
    assert.ok(Number(head.headers['content-length']) > 0);
    assert.equal(head.body, '');
  } finally {
    await app.close();
  }
});
