import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { toast } from '../lib/router.js';
import { cycleSummary, bulkMessage, localDate } from './member-model.js';
import { memberFields } from './member-form.js';

function memberTable(members) {
  if (members.length === 0) {
    return h('p', null, '아직 부서원이 없습니다. 아래에서 이름을 한 줄에 한 명씩 붙여 넣어 등록하세요.');
  }
  const rows = members.map((m) => h('tr', { class: m.active ? null : 'is-inactive' },
    h('th', { scope: 'row' }, h('a', { href: `#/member/${m.id}` }, m.name)),
    h('td', null, m.memo),
    h('td', null, cycleSummary(m)),
    h('td', null, m.active ? '재직' : '퇴장')));
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'roster' },
      h('caption', { class: 'sr-only' }, '부서원 명단'),
      h('thead', null, h('tr', null,
        ['이름', '직무 메모', '주기 요약', '재직 상태'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, rows)));
}

export async function render() {
  let token = 0;
  const settings = await api.get('/api/settings').catch(() => ({}));
  const defaults = {
    name: '', initials: '', memo: '', joinedOn: localDate(),
    checkinIntervalDays: settings.defaultCheckinDays ?? 14,
    reviewIntervalDays: settings.defaultReviewDays ?? 90,
    quickIntervalDays: settings.defaultQuickDays ?? null,
  };

  const list = h('div', { class: 'roster-body', 'aria-live': 'polite' });
  async function loadList() {
    const mine = ++token;
    try {
      const members = await api.get('/api/members');
      if (mine !== token) return;
      list.replaceChildren(memberTable(members));
    } catch (err) {
      if (mine !== token) return;
      list.replaceChildren(h('p', { class: 'error-text', role: 'alert' }, err.message),
        h('button', { type: 'button', onclick: loadList }, '다시 시도'));
    }
  }

  // 개별 등록
  const fields = memberFields('new', defaults);
  const oneError = h('p', { class: 'error-text form-msg', role: 'alert' });
  let oneBusy = false;
  const oneButton = h('button', { type: 'submit', class: 'primary' }, '부서원 등록');
  const oneForm = h('form', { class: 'member-form', onsubmit: async (e) => {
    e.preventDefault();
    if (oneBusy) return;
    oneBusy = true;
    oneButton.disabled = true;
    oneError.textContent = '';
    try {
      await api.post('/api/members', fields.read());
      toast('부서원을 등록했습니다.');
      fields.apply(defaults);
      fields.nameInput.focus();
      loadList();
    } catch (err) {
      oneError.textContent = err.message;
    } finally {
      oneBusy = false;
      oneButton.disabled = false;
    }
  } }, fields.el, oneError, oneButton);

  // 일괄 등록
  const area = h('textarea', { id: 'bulk-text', rows: '6', 'aria-describedby': 'bulk-help', spellcheck: 'false' });
  const bulkStatus = h('p', { class: 'form-msg', role: 'status' });
  const bulkError = h('p', { class: 'error-text form-msg', role: 'alert' });
  let bulkBusy = false;
  const bulkButton = h('button', { type: 'submit', class: 'primary' }, '일괄 등록');
  const bulkForm = h('form', { class: 'member-form', onsubmit: async (e) => {
    e.preventDefault();
    if (bulkBusy) return;
    bulkBusy = true;
    bulkButton.disabled = true;
    bulkStatus.textContent = '';
    bulkError.textContent = '';
    try {
      const result = await api.post('/api/members/bulk', { text: area.value });
      area.value = '';
      bulkStatus.textContent = bulkMessage(result);
      loadList();
    } catch (err) {
      bulkError.textContent = err.message;
    } finally {
      bulkBusy = false;
      bulkButton.disabled = false;
    }
  } },
  h('label', { for: 'bulk-text' }, '이름을 한 줄에 한 명씩 붙여 넣으세요'),
  area,
  h('p', { class: 'help muted', id: 'bulk-help' }, '엑셀에서 두 열을 복사하면 둘째 열은 직무 메모로 들어갑니다.'),
  bulkStatus, bulkError,
  bulkButton);

  loadList();
  return h('section', { class: 'members' },
    h('h1', null, '부서원'),
    h('section', { 'aria-labelledby': 'roster-title' }, h('h2', { id: 'roster-title' }, '명단'), list),
    h('section', { 'aria-labelledby': 'one-title' }, h('h2', { id: 'one-title' }, '개별 등록'), oneForm),
    h('section', { 'aria-labelledby': 'bulk-title' }, h('h2', { id: 'bulk-title' }, '일괄 등록'), bulkForm));
}
