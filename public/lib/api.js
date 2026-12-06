const GENERIC = '요청을 처리하지 못했습니다.';
const OFFLINE = '서버에 연결할 수 없습니다. start.bat이 실행 중인지 확인하세요.';

// Thrown errors carry `status` (HTTP status, 0 for network failure) and `body` (parsed JSON or null).
function fail(message, status, body) {
  return Object.assign(new Error(message), { status, body });
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw fail(OFFLINE, 0, null);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw fail((data && data.error) || GENERIC, res.status, data);
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body ?? {}),
  put: (path, body) => request('PUT', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body ?? {}),
};
