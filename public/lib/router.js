import { h } from './dom.js';

// Pure helpers (unit-tested under node).
export function parseHash(hash) {
  const raw = String(hash ?? '').replace(/^#/, '');
  const q = raw.indexOf('?');
  const path = (q === -1 ? raw : raw.slice(0, q)) || '/';
  const query = q === -1 ? {} : Object.fromEntries(new URLSearchParams(raw.slice(q + 1)));
  return { path, query };
}

export function matchRoute(pattern, path) {
  const trim = (s) => (s.length > 1 ? s.replace(/\/+$/, '') : s).split('/').filter(Boolean);
  const want = trim(pattern);
  const have = trim(path);
  if (want.length !== have.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) {
      try { params[want[i].slice(1)] = decodeURIComponent(have[i]); } catch { return null; }
    } else if (want[i] !== have[i]) return null;
  }
  return params;
}

const routes = [];

export function route(pattern, render) {
  routes.push({ pattern, render });
}

export function navigate(hash) {
  location.hash = hash;
}

function notFoundView() {
  return h('section', null,
    h('h1', null, '페이지를 찾을 수 없습니다.'),
    h('p', null, h('a', { href: '#/' }, '홈으로 돌아가기')));
}

function errorView(err) {
  return h('section', null,
    h('h1', null, '화면을 불러오지 못했습니다.'),
    h('p', { class: 'error-text', role: 'alert' }, err?.message || String(err)),
    h('p', null, h('a', { href: '#/' }, '홈으로 돌아가기')));
}

let token = 0;

export async function render() {
  const mine = ++token;
  const { path, query } = parseHash(location.hash);
  const app = document.getElementById('app');
  let view;
  try {
    const hit = routes.map((r) => ({ r, params: matchRoute(r.pattern, path) })).find((x) => x.params);
    view = hit ? await hit.r.render({ ...query, ...hit.params }) : notFoundView();
  } catch (err) {
    view = errorView(err);
  }
  if (mine !== token) return; // a newer navigation superseded this one
  app.replaceChildren(view);
  document.querySelectorAll('nav a[data-route]').forEach((a) => {
    const prefixes = [a.dataset.route, ...(a.dataset.also ?? '').split(' ')].filter(Boolean);
    const on = path === a.dataset.route || prefixes.some((p) => p !== '/' && (path === p || path.startsWith(p + '/')));
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
  const title = app.querySelector('h1');
  if (title) {
    title.setAttribute('tabindex', '-1');
    title.focus({ preventScroll: true });
  }
  document.title = title ? `${title.textContent} · 면담도우미` : '면담도우미';
}

export function start() {
  window.addEventListener('hashchange', render);
  return render();
}

export function toast(message) {
  const region = document.getElementById('toast-region');
  const item = h('p', { class: 'toast' }, message);
  region.append(item);
  setTimeout(() => item.remove(), 4000);
}
