import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { toast } from '../lib/router.js';
import { TYPE_NAMES, localDate } from './member-model.js';
import { memberFields } from './member-form.js';
import {
  adviceSection, actionsSection, recognitionsSection, growthSection, tagsSection, timelineSection,
} from './member-sections.js';

const NOT_FOUND = '부서원을 찾을 수 없습니다.';

function notFoundView() {
  return h('section', null,
    h('h1', null, NOT_FOUND),
    h('p', null, h('a', { href: '#/members' }, '부서원 목록')));
}

function nextDueText(nextDue) {
  if (!nextDue) return '정해진 기한이 없습니다.';
  const type = nextDue.type ? ` (${TYPE_NAMES[nextDue.type] ?? nextDue.type})` : '';
  return `다음 기한: ${nextDue.dueOn}${type}`;
}

export async function render({ id }) {
  const memberId = encodeURIComponent(id);
  const url = `/api/members/${memberId}/detail`;
  let data;
  try {
    data = await api.get(url);
  } catch (err) {
    if (err.status === 404) return notFoundView();
    throw err;
  }
  const today = localDate();
  let token = 0; // only the latest reload may paint

  const title = h('h1', null, data.member.name);
  const meta = h('p', { class: 'detail-meta' });
  const head = h('div', { class: 'detail-actions' });
  const body = h('div', { class: 'detail-body' });

  async function reload() {
    const mine = ++token;
    const next = await api.get(url);
    if (mine !== token) return false;
    data = next;
    paint();
    return true;
  }

  async function changeStatus(action, status, message, index) {
    await api.patch(`/api/actions/${action.id}`, { status });
    toast(message);
    if (!(await reload())) return;
    const rows = body.querySelectorAll('.action-row');
    const next = rows[Math.min(index, rows.length - 1)]?.querySelector('button');
    (next ?? body.querySelector('#sec-actions')).focus({ preventScroll: true });
  }

  function paint() {
    const m = data.member;
    title.textContent = m.name;
    document.title = `${m.name} · 면담도우미`;
    meta.replaceChildren(...[nextDueText(data.nextDue), m.active ? null : h('span', { class: 'inactive-flag' }, '퇴장')].filter(Boolean));
    head.replaceChildren(
      h('a', { class: 'button primary', href: `#/brief/${m.id}` }, '면담 준비'),
      h('a', { class: 'button', href: `#/record/${m.id}` }, '기록하기'),
      h('a', { class: 'text-link', href: `/api/members/${m.id}/export.md`, download: '' }, '마크다운으로 내보내기'),
      h('a', { class: 'text-link', href: `/api/members/${m.id}/export.csv`, download: '' }, 'CSV로 내보내기'));
    body.replaceChildren(
      adviceSection(data.advice),
      actionsSection(data.openActions, m.name, today, changeStatus),
      timelineSection(data.timeline, m.name),
      recognitionsSection(data.recognitions),
      growthSection(data.growthQuestions),
      tagsSection(data.tagCounts));
  }

  // 정보 수정
  const fields = memberFields('edit', data.member, { withActive: true });
  const editError = h('p', { class: 'error-text form-msg', role: 'alert' });
  let editBusy = false;
  const editButton = h('button', { type: 'submit', class: 'primary' }, '정보 저장');
  const editForm = h('form', { class: 'member-form', onsubmit: async (e) => {
    e.preventDefault();
    if (editBusy) return;
    editBusy = true;
    editButton.disabled = true;
    editError.textContent = '';
    try {
      await api.put(`/api/members/${memberId}`, fields.read());
      toast('정보를 저장했습니다.');
      await reload();
    } catch (err) {
      editError.textContent = err.message;
    } finally {
      editBusy = false;
      editButton.disabled = false;
    }
  } }, fields.el, editError, editButton);

  paint();
  return h('section', { class: 'member-detail' },
    h('div', { class: 'detail-head' }, title, meta, head),
    body,
    h('details', { class: 'member-edit' }, h('summary', null, '부서원 정보와 주기'), editForm));
}
