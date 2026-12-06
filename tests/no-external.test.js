import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../server/db.js';
import { createServer } from '../server/http.js';

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

function get(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: reqPath }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

test('public/ has no external URLs (only w3.org namespaces)', () => {
  const files = walk(publicDir).filter((f) => /\.(html|css|js)$/.test(f));
  assert.ok(files.length >= 8, 'expected the frontend files to exist');
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8').replaceAll('http://www.w3.org/', '');
    assert.doesNotMatch(text, /https?:\/\//, `${path.relative(publicDir, f)} contains an external URL`);
  }
});

test('frontend assets are served with the right types', async () => {
  const app = createServer({ db: openDb(':memory:'), publicDir });
  const port = await app.listen(0);
  try {
    const root = await get(port, '/');
    assert.equal(root.status, 200);
    assert.match(root.body.toString('utf8'), /<html lang="ko">/);

    const expected = {
      '/app.css': 'text/css',
      '/app.js': 'text/javascript',
      '/lib/dom.js': 'text/javascript',
      '/lib/api.js': 'text/javascript',
      '/lib/router.js': 'text/javascript',
    };
    for (const [p, type] of Object.entries(expected)) {
      const r = await get(port, p);
      assert.equal(r.status, 200, p);
      assert.ok(r.headers['content-type'].startsWith(type), p);
    }

    const fonts = fs.readdirSync(path.join(publicDir, 'fonts')).filter((f) => f.endsWith('.woff2'));
    assert.ok(fonts.length >= 3, 'woff2 fonts are vendored');
    for (const f of fonts) {
      const r = await get(port, `/fonts/${f}`);
      assert.equal(r.status, 200, f);
      assert.equal(r.headers['content-type'], 'font/woff2');
    }
  } finally {
    await app.close();
  }
});

test('fonts.css urls, stylesheets and views are all served', async () => {
  const app = createServer({ db: openDb(':memory:'), publicDir });
  const port = await app.listen(0);
  try {
    const css = await get(port, '/fonts.css');
    assert.equal(css.status, 200);
    assert.ok(css.headers['content-type'].startsWith('text/css'));
    const urls = [...css.body.toString('utf8').matchAll(/url\(([^)]+)\)/g)].map((m) => m[1].replace(/['"]/g, ''));
    assert.ok(urls.length >= 5, 'fonts.css references the vendored fonts');
    for (const u of urls) {
      assert.doesNotMatch(u, /^[a-z]+:|^\//i, `${u} must be a relative path`);
      const r = await get(port, '/' + u.replace(/^\.\//, ''));
      assert.equal(r.status, 200, u);
      assert.equal(r.headers['content-type'], 'font/woff2', u);
    }

    const app_css = await get(port, '/app.css');
    assert.equal(app_css.status, 200);
    assert.ok(app_css.headers['content-type'].startsWith('text/css'));

    const views = fs.readdirSync(path.join(publicDir, 'views')).filter((f) => f.endsWith('.js'));
    assert.ok(views.length >= 6, 'stub views exist');
    for (const v of views) {
      const r = await get(port, `/views/${v}`);
      assert.equal(r.status, 200, v);
      assert.ok(r.headers['content-type'].startsWith('text/javascript'), v);
    }
  } finally {
    await app.close();
  }
});
