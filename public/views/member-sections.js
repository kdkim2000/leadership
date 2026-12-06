import { h } from '../lib/dom.js';
import { TYPE_NAMES, isOverdue, formatActionLine, groupTags, timelineItemModel } from './member-model.js';

const ACTION_STATUS = { open: '진행', done: '완료', cancelled: '취소' };

function section(id, title, ...children) {
  return h('section', { class: 'detail-section', 'aria-labelledby': id },
    h('h2', { id, tabindex: '-1' }, title), children);
}

export function adviceSection(advice) {
  return section('sec-advice', '조언',
    advice.length === 0
      ? h('p', null, '지금 알려 드릴 조언이 없습니다.')
      : h('ul', { class: 'advice' }, advice.map((a) => h('li', { class: `advice__item is-${a.level}` },
        h('span', { class: 'level-mark', 'aria-hidden': 'true' }),
        h('span', { class: 'sr-only' }, a.level === 'warn' ? '주의: ' : '참고: '),
        a.message))));
}

// Rows I owe come first; the owner text (나 / 이름) carries the distinction, not colour.
export function actionsSection(openActions, memberName, today, onStatus) {
  const rows = [...openActions].sort((a, b) => (b.owner === 'me') - (a.owner === 'me'));
  const error = h('p', { class: 'error-text form-msg', role: 'alert' });
  const act = (a, status, label, done) => h('button', {
    type: 'button', 'aria-label': `${label}: ${a.what}`,
    onclick: async (e) => {
      const buttons = e.currentTarget.closest('.action-row').querySelectorAll('button');
      buttons.forEach((b) => { b.disabled = true; });
      error.textContent = '';
      try {
        await onStatus(a, status, done, rows.indexOf(a));
      } catch (err) {
        error.textContent = err.message;
        buttons.forEach((b) => { b.disabled = false; });
      }
    },
  }, label);
  return section('sec-actions', '미완료 약속',
    rows.length === 0
      ? h('p', null, '미완료 약속이 없습니다.')
      : h('ul', { class: 'actions' }, rows.map((a) => {
        const line = formatActionLine(a, memberName);
        return h('li', { class: `action-row${line.mine ? ' is-mine' : ''}` },
          h('div', { class: 'action-row__text' },
            h('strong', { class: 'action-row__owner' }, line.owner),
            ' ', line.text, ' ',
            h('span', { class: 'muted' }, line.due), ' ',
            isOverdue(a, today)
              ? h('span', { class: 'overdue' }, h('span', { class: 'overdue__mark', 'aria-hidden': 'true' }), '기한 지남')
              : null),
          h('div', { class: 'action-row__buttons' },
            act(a, 'done', '완료', '약속을 완료했습니다.'),
            act(a, 'cancelled', '취소', '약속을 취소했습니다.')));
      })),
    error);
}

export function recognitionsSection(recognitions) {
  return section('sec-recog', '인정 문장 모음',
    recognitions.length === 0
      ? h('p', null, '아직 인정 문장이 없습니다. 기록하기에서 사실·영향·강점을 남겨 보세요.')
      : h('ul', { class: 'say-list' }, recognitions.map((r) => h('li', null,
        h('p', { class: 'muted say-date' }, r.heldOn),
        [['사실', r.fact], ['영향', r.impact], ['강점', r.strength]]
          .filter(([, text]) => text && text.trim())
          .map(([label, text]) => h('p', { class: 'say say-line' }, h('span', { class: 'say-label' }, label), text))))));
}

export function growthSection(questions) {
  return section('sec-growth', '성장 질문 기록',
    questions.length === 0
      ? h('p', null, '아직 성장 질문이 없습니다. 면담 준비에서 성장 질문을 적어 보세요.')
      : h('ul', { class: 'say-list' }, questions.map((q) => h('li', null,
        h('p', { class: 'muted say-date' }, q.heldOn),
        h('p', { class: 'say' }, q.question)))));
}

export function tagsSection(tagCounts) {
  const tags = groupTags(tagCounts);
  return section('sec-tags', '반복 주제',
    tags.length === 0
      ? h('p', null, '아직 주제 태그가 없습니다.')
      : h('ul', { class: 'tag-list' }, tags.map((t) => h('li', { class: `tag${t.repeated ? ' is-repeated' : ''}` },
        t.tag, ' ', h('span', { class: 'tag__count' }, `${t.count}회`),
        t.repeated ? h('span', { class: 'sr-only' }, ' (반복 주제)') : null))));
}

function timelineItem(meeting, memberName) {
  const m = timelineItemModel(meeting, TYPE_NAMES);
  return h('li', { class: `timeline__item is-${m.status}` },
    h('h3', { class: 'timeline__head' },
      h('time', { datetime: m.date }, m.date), ' ', m.typeLabel, ' ',
      h('span', { class: 'timeline__status' }, m.statusLabel)),
    m.fields.length === 0 ? null : h('dl', { class: 'timeline__fields' },
      m.fields.map((f) => [h('dt', null, f.label), h('dd', null, f.text)])),
    m.actions.length === 0 ? null : h('ul', { class: 'timeline__actions' }, m.actions.map((a) => {
      const line = formatActionLine(a, memberName);
      return h('li', null, h('strong', null, line.owner), ' ', line.text, ' ',
        h('span', { class: 'muted' }, `${line.due} · ${ACTION_STATUS[a.status] ?? a.status}`));
    })),
    m.tags.length === 0 ? null : h('ul', { class: 'tag-list tag-list--small' },
      m.tags.map((t) => h('li', { class: 'tag' }, t))),
    m.briefHref || m.editHref ? h('p', { class: 'timeline__links' },
      m.briefHref ? h('a', { href: m.briefHref, 'aria-label': `면담 준비: ${m.date} ${m.typeLabel}` }, '면담 준비') : null,
      m.recordHref ? h('a', { href: m.recordHref, 'aria-label': `기록하기: ${m.date} ${m.typeLabel}` }, '기록하기') : null,
      m.editHref ? h('a', { href: m.editHref, 'aria-label': `수정: ${m.date} ${m.typeLabel}` }, '수정') : null) : null);
}

export function timelineSection(timeline, memberName) {
  return section('sec-timeline', '면담 타임라인',
    timeline.length === 0
      ? h('p', null, '아직 면담 기록이 없습니다. 기록하기에서 첫 면담을 남겨 보세요.')
      : h('ol', { class: 'timeline' }, timeline.map((m) => timelineItem(m, memberName))));
}
