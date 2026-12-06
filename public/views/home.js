import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { TYPE_LABELS, cellModel, isCurrentMonth, shiftYear } from './home-model.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);

const isFuture = (year, today, i) => {
  const ty = Number(today.slice(0, 4));
  return year > ty || (year === ty && i > Number(today.slice(5, 7)) - 1);
};

function markEl({ letter, state, type }) {
  return h('span', { class: `mark mark--${state}`, dataset: { type } }, letter);
}

function gridCell(member, i, cell, data) {
  const model = cellModel(member.name, i, cell);
  const current = isCurrentMonth(data.year, data.today, i);
  const empty = model.marks.length === 0;
  const cls = `grid__cell${current ? ' is-current' : ''}`;
  if (empty && isFuture(data.year, data.today, i)) return h('td', { class: cls });
  const inner = [model.marks.map(markEl), model.overflow ? h('span', { class: 'mark-more', 'aria-hidden': 'true' }, `+${model.overflow}`) : null];
  return h('td', { class: cls },
    h('a', { class: 'cell-link', href: `#/member/${member.id}`, 'aria-label': model.ariaLabel }, inner));
}

function gridTable(data) {
  const byId = new Map(data.grid.map((g) => [g.memberId, g]));
  const head = h('tr', null,
    h('th', { scope: 'col', class: 'grid__name' }, h('span', { class: 'sr-only' }, '부서원')),
    MONTHS.map((m, i) => h('th', {
      scope: 'col',
      class: `grid__month${isCurrentMonth(data.year, data.today, i) ? ' is-current' : ''}`,
      'aria-current': isCurrentMonth(data.year, data.today, i) ? 'date' : null,
    }, m)));
  const rows = data.members.map((member) => {
    const months = byId.get(member.id)?.months ?? [];
    return h('tr', null,
      h('th', { scope: 'row', class: 'grid__name' }, h('a', { href: `#/member/${member.id}` }, member.name)),
      MONTHS.map((_, i) => gridCell(member, i, months[i], data)));
  });
  return h('div', { class: 'grid-wrap' },
    h('table', { class: 'grid' },
      h('caption', { class: 'sr-only' }, `${data.year}년 부서원별 월간 면담 현황. 채운 칸은 완료, 윤곽만 있는 칸은 예정입니다.`),
      h('thead', null, head), h('tbody', null, rows)),
    legend());
}

function legend() {
  return h('p', { class: 'grid-legend muted' },
    h('span', { class: 'mark mark--done', 'aria-hidden': 'true' }, '체'), ' 완료 ·',
    h('span', { class: 'mark mark--planned', 'aria-hidden': 'true' }, '체'), ' 예정 ·',
    Object.values(TYPE_LABELS).map((t) => `${t.letter} ${t.name}`).join(' · '));
}

function attentionSection(data) {
  const groups = data.attention ?? [];
  return h('section', { class: 'attention', 'aria-labelledby': 'attention-title' },
    h('h2', { id: 'attention-title' }, '이번 달 챙길 사람'),
    groups.length === 0
      ? h('p', null, '이번 달 챙길 사람이 없습니다.')
      : h('ul', { class: 'attention__list' }, groups.map((g) => h('li', { class: 'attention__member' },
        h('a', { href: `#/brief/${g.memberId}` }, g.name),
        h('ul', { class: 'attention__items' }, g.items.map((it) =>
          h('li', { class: `attention__item is-${it.level}` }, it.message)))))));
}

function emptyMembers() {
  return h('div', { class: 'home-empty' },
    h('p', null, '부서원이 없습니다. 이름을 한 줄에 한 명씩 붙여 넣어 등록하세요.'),
    h('a', { class: 'button primary', href: '#/members' }, '부서원 등록'));
}

export function render() {
  let year = null;   // year of the last rendered response
  let target = null; // year of the last requested load (null = server default)
  let token = 0;     // only the latest request may render
  const body = h("div", { class: "home-body", "aria-live": "polite", tabindex: "-1" });
  const yearLabel = h("span", { class: "year-switch__year" });
  const step = (delta) => load(shiftYear(target ?? year, delta));
  const prev = h("button", { type: "button", "aria-label": "이전 해", onclick: () => step(-1) }, "이전 해");
  const next = h("button", { type: "button", "aria-label": "다음 해", onclick: () => step(1) }, "다음 해");
  const switcher = h("div", { class: "year-switch", role: "group", "aria-label": "연도 이동" }, prev, yearLabel, next);

  // Keep keyboard focus somewhere sensible when the element that had it was replaced.
  const restoreFocus = () => {
    const a = document.activeElement;
    if (!a || a === document.body || !a.isConnected) body.focus({ preventScroll: true });
  };

  async function load(y) {
    const mine = ++token;
    target = y;
    body.setAttribute("aria-busy", "true");
    body.replaceChildren(h("p", { class: "muted" }, "불러오는 중…"));
    try {
      const data = await api.get(y == null ? "/api/home" : `/api/home?year=${y}`);
      if (mine !== token) return;
      year = data.year;
      target = data.year;
      yearLabel.textContent = `${year}년`;
      switcher.hidden = false;
      body.replaceChildren(data.members.length === 0
        ? emptyMembers()
        : h("div", { class: "home-layout" }, attentionSection(data), gridTable(data)));
    } catch (err) {
      if (mine !== token) return;
      body.replaceChildren(h("div", null,
        h("p", { class: "error-text", role: "alert" }, err.message),
        h("button", { type: "button", onclick: () => load(y) }, "다시 시도")));
    }
    body.setAttribute("aria-busy", "false");
    restoreFocus();
  }

  switcher.hidden = true;
  load(null);
  return h("section", { class: "home" }, h("div", { class: "home-head" }, h("h1", null, "홈"), switcher), body);
}
