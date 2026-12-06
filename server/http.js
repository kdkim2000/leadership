import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { routeModules } from './routes/index.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Return reply(status, data) from a handler to answer with a non-200 status.
export class Reply {
  constructor(status, data) {
    this.status = status;
    this.data = data;
  }
}
export const reply = (status, data) => new Reply(status, data);

export function toCamel(row) {
  if (row === null || typeof row !== 'object') return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase())] = v;
  }
  return out;
}

// Return raw(body, headers) from a handler to send a non-JSON body (downloads).
export class Raw {
  constructor(body, headers, status) {
    this.body = body;
    this.headers = headers;
    this.status = status;
  }
}
export const raw = (body, headers = {}, status = 200) => new Raw(body, headers, status);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function createRouter() {
  const routes = [];
  return {
    route(method, pattern, handler) {
      const keys = [];
      const re = new RegExp(
        '^' + pattern.replace(/:([A-Za-z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$',
      );
      routes.push({ method: method.toUpperCase(), re, keys, handler });
    },
    match(method, pathname) {
      for (const r of routes) {
        if (r.method !== method) continue;
        const m = r.re.exec(pathname);
        if (!m) continue;
        const params = {};
        try {
          r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        } catch {
          throw new HttpError(400, '잘못된 요청 경로입니다.');
        }
        return { handler: r.handler, params };
      }
      return null;
    },
  };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data ?? null);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

const MAX_BODY_BYTES = 1024 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        if (!tooBig) reject(new HttpError(413, '요청 본문이 너무 큽니다.'));
        tooBig = true;
        chunks.length = 0;
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooBig) return;
      if (chunks.length === 0) return resolve(undefined);
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, '잘못된 JSON 형식입니다.')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, publicDir, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return notFound(res); }
  if (rel.includes('\0') || rel.split(/[\\/]/).includes('..')) return notFound(res);
  if (rel.endsWith('/')) rel += 'index.html';
  const root = path.resolve(publicDir);
  const file = path.resolve(root, '.' + path.sep + rel);
  if (file !== root && !file.startsWith(root + path.sep)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': st.size,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

export function createServer({ db, publicDir, guidance, backupDir, now = () => new Date() }) {
  const router = createRouter();
  const deps = { db, publicDir, guidance, backupDir, now };
  router.route('GET', '/api/health', () => ({ ok: true }));
  for (const mod of routeModules) mod.register(router, deps);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        const hit = router.match(req.method, url.pathname);
        if (!hit) throw new HttpError(404, '찾을 수 없습니다.');
        const host = String(req.headers.host ?? '');
        if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new HttpError(403, '허용되지 않은 접속 주소입니다.');
        if (['POST', 'PUT', 'PATCH'].includes(req.method) && Number(req.headers['content-length'] ?? 0) > 0
          && !String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          throw new HttpError(415, 'JSON 형식으로만 보낼 수 있습니다.');
        }
        const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await readBody(req) : undefined;
        const result = await hit.handler({
          params: hit.params,
          query: Object.fromEntries(url.searchParams),
          body,
          deps,
        });
        if (result instanceof Raw) {
          res.writeHead(result.status, result.headers);
          return res.end(result.body);
        }
        if (result instanceof Reply) return sendJson(res, result.status, result.data);
        return sendJson(res, 200, result);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Method Not Allowed');
      }
      serveStatic(req, res, publicDir, url.pathname);
    } catch (err) {
      if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
      console.error(err);
      sendJson(res, 500, { error: '서버 오류가 발생했습니다.' });
    }
  });

  return {
    router,
    server,
    listen(port) {
      return new Promise((resolve, reject) => {
        const onError = (err) => reject(err);
        server.once('error', onError);
        server.listen(port, '127.0.0.1', () => {
          server.off('error', onError);
          resolve(server.address().port);
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    },
  };
}
