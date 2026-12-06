import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { toast } from '../lib/router.js';
import { TYPE_NAMES, localDate, formatActionLine } from './member-model.js';
import {
  prepFormFrom, prepPayload, toggleIndex, splitScheduled, joinScheduled, mineFirst, recognitionLines,
} from './brief-model.js';

const TYPES = Object.keys(TYPE_NAMES);
const EMPTY_FIRST = '아직 없습니다. 첫 면담 기록 후 여기에 나타납니다.';

function notFoundView() {
  return h('section', null,
    h('h1', null, '부서원을 찾을 수 없습니다.'),
    h('p', null, h('a', { href: '#/members' }, '부서원 목록')));
}

function block(id, title, ...children) {
  return h('section', { class: 'brief-block', 'aria-labelledby': id }, h('h2', { id }, title), children);
}

function summaryBlocks(data, today) {
  const m = data.member;
  const actions = mineFirst(data.openActions);
  const typeName = TYPE_NAMES[data.type] ?? data.type;
  return [
    block('b-actions', '지난 약속',
      actions.length === 0
        ? h('p', { class: 'muted' }, EMPTY_FIRST)
        : h('ul', { class: 'actions' }, actions.map((a) => {
          const line = formatActionLine(a, m.name);
          return h('li', { class: `action-row${line.mine ? ' is-mine' : ''}` },
            h('div', { class: 'action-row__text' },
              h('strong', { class: 'action-row__owner' }, line.owner), ' ', line.text, ' ',
              h('span', { class: 'muted' }, line.due), ' ',
              a.status === 'open' && a.dueOn && a.dueOn < today
                ? h('span', { class: 'overdue' }, h('span', { class: 'overdue__mark', 'aria-hidden': 'true' }), '기한 지남')
                : null));
        }))),
    block('b-insight', '지난번 새로 알게 된 점',
      data.lastInsight ? h('p', null, data.lastInsight) : h('p', { class: 'muted' }, EMPTY_FIRST)),
    block('b-recog', '인정 재료',
      data.recognitionMaterials.length === 0
        ? h('p', { class: 'muted' }, EMPTY_FIRST)
        : h('ul', { class: 'say-list' }, data.recognitionMaterials.map((r) => h('li', null,
          recognitionLines(r).map(({ label, text }) => h('p', { class: 'say say-line' },
            h('span', { class: 'say-label' }, label), text)))))),
    block('b-tweaks', '최근 "다음에 바꿔 볼 말"',
      data.recentTweaks.length === 0
        ? h('p', { class: 'muted' }, EMPTY_FIRST)
        : h('ul', { class: 'say-list' }, data.recentTweaks.map((t) => h('li', null, h('p', { class: 'say' }, t))))),
    block('b-questions', `${typeName} 대표 질문`,
      data.questions.length === 0
        ? h('p', { class: 'muted' }, '이 면담 종류의 교재 질문이 없습니다.')
        : h('ul', { class: 'say-list' }, data.questions.map((q) => h('li', null, h('p', { class: 'say' }, q))))),
    block('b-common', '공통 시작·마무리 질문',
      data.commonOpen ? h('p', { class: 'say-line' }, h('span', { class: 'say-label' }, '시작'), h('span', { class: 'say' }, data.commonOpen)) : null,
      data.commonClose ? h('p', { class: 'say-line' }, h('span', { class: 'say-label' }, '마무리'), h('span', { class: 'say' }, data.commonClose)) : null),
  ];
}

export async function render({ id, type }) {
  const memberId = encodeURIComponent(id);
  const query = (t) => `/api/brief/${memberId}${t ? `?type=${encodeURIComponent(t)}` : ''}`;
  let data;
  let guidance;
  try {
    [data, guidance] = await Promise.all([
      api.get(query(TYPES.includes(type) ? type : '')),
      api.get('/api/guidance').catch((err) => { if (err.status === 404) return null; throw err; }),
    ]);
  } catch (err) {
    if (err.status === 404) return notFoundView();
    throw err;
  }
  const today = localDate();
  let token = 0;
  let form = prepFormFrom(data.plannedMeeting);
  let formFor = data.plannedMeeting?.id ?? null;
  const frames = guidance?.openingFrames ?? [];
  const avoid = guidance?.avoidCheck ?? [];

  const title = h('h1', null, `${data.member.name} 면담 준비`);
  document.title = `${data.member.name} 면담 준비 · 면담도우미`;
  const typeSelect = h('select', { id: 'brief-type' },
    TYPES.map((t) => h('option', { value: t }, TYPE_NAMES[t])));
  const typeError = h('p', { class: 'error-text form-msg', role: 'alert' });
  const scheduleBox = h('div', { class: 'brief-schedule' });
  const summary = h('div', { class: 'brief-summary' });
  const prepBox = h('div', { class: 'brief-prep' });

  const dateInput = h('input', { type: 'date', id: 'brief-date', required: true });
  const timeInput = h('input', { type: 'time', id: 'brief-time' });
  const placeInput = h('input', { type: 'text', id: 'brief-place' });
  dateInput.value = today;

  function paintSchedule() {
    const pm = data.plannedMeeting;
    if (pm) {
      const s = splitScheduled(pm.scheduledAt);
      scheduleBox.replaceChildren(h('p', null,
        h('strong', null, '예정 면담: '),
        `${TYPE_NAMES[pm.type] ?? pm.type} · ${s.date}${s.time ? ` ${s.time}` : ''}${pm.location ? ` · ${pm.location}` : ''}`),
        h('p', null, h('a', { href: `#/record/${pm.memberId}?meeting=${pm.id}&type=${pm.type}` }, '기록하기')));
    } else {
      scheduleBox.replaceChildren(h('div', { class: 'field-row' },
        h('div', { class: 'field' }, h('label', { for: 'brief-date' }, '일시'), dateInput),
        h('div', { class: 'field' }, h('label', { for: 'brief-time' }, '시간'), timeInput),
        h('div', { class: 'field' }, h('label', { for: 'brief-place' }, '장소'), placeInput)));
    }
  }

  function area(key, label, placeholder, rows) {
    const ta = h('textarea', { id: `prep-${key}`, rows: rows ?? 3, placeholder: placeholder ?? '' });
    ta.value = form[key];
    ta.addEventListener('input', () => { form[key] = ta.value; });
    return h('div', { class: 'field' }, h('label', { for: `prep-${key}` }, label), ta);
  }

  let saving = false;
  const saveError = h('p', { class: 'error-text form-msg', role: 'alert' });
  const saveButton = h('button', { type: 'button', class: 'primary' }, '준비 저장');
  saveButton.addEventListener('click', async () => {
    if (saving) return;
    saving = true;
    saveButton.disabled = true;
    saveError.textContent = '';
    try {
      if (!data.plannedMeeting) {
        const scheduledAt = joinScheduled(dateInput.value, timeInput.value);
        if (!scheduledAt) { saveError.textContent = '면담 일시를 입력하세요.'; return; }
        data.plannedMeeting = await api.post('/api/meetings', {
          memberId: data.member.id, type: typeSelect.value, scheduledAt, location: placeInput.value.trim(),
        });
        formFor = data.plannedMeeting.id;
        paintSchedule();
      }
      data.plannedMeeting = await api.put(`/api/meetings/${data.plannedMeeting.id}/prep`, prepPayload(form));
      toast('준비 내용을 저장했습니다.');
    } catch (err) {
      saveError.textContent = err.message;
    } finally {
      saving = false;
      saveButton.disabled = false;
    }
  });

  function paintPrep() {
    const frame = (i) => frames[i] ?? '';
    prepBox.replaceChildren(
      h('details', { class: 'prep-sheet', open: Boolean(data.plannedMeeting) },
        h('summary', null, '준비 시트'),
        area('prepMaterials', '부서원이 준비할 자료'),
        area('prepObservation', '내가 정리한 관찰'),
        h('fieldset', { class: 'prep-group' }, h('legend', null, '여는 말'),
          area('openPurpose', '①', frame(0), 2),
          area('openNotEval', '②', frame(1), 2),
          area('openExpected', '③', frame(2), 2)),
        h('fieldset', { class: 'prep-group' }, h('legend', null, '인정 문장'),
          area('prepRecFact', '사실', '', 2),
          area('prepRecImpact', '영향', '', 2),
          area('prepRecStrength', '강점', '', 2)),
        h('fieldset', { class: 'prep-group' }, h('legend', null, '성장 질문'),
          area('growthQ1', '성장 질문 1', '', 2),
          area('growthQ2', '성장 질문 2', '', 2)),
        area('expectedReaction', '예상 반응'),
        avoid.length === 0 ? null : h('fieldset', { class: 'prep-group' }, h('legend', null, '피해야 할 것 점검'),
          avoid.map((text, i) => {
            const box = h('input', { type: 'checkbox', id: `avoid-${i}` });
            box.checked = form.avoidChecked.includes(i);
            box.addEventListener('change', () => { form.avoidChecked = toggleIndex(form.avoidChecked, i, box.checked); });
            return h('div', { class: 'check' }, box, ' ', h('label', { for: `avoid-${i}`, class: 'check-label' }, text));
          })),
        saveError, saveButton));
  }

  function paintSummary() {
    typeSelect.value = data.type;
    summary.replaceChildren(...summaryBlocks(data, today));
  }

  const checklist = (guidance?.preChecklist ?? data.preChecklist ?? []);
  const checkBox = checklist.length === 0 ? null : h('details', { class: 'prep-checklist' },
    h('summary', null, '면담 전 체크리스트'),
    h('ul', { class: 'check-list' }, checklist.map((text, i) => {
      const box = h('input', { type: 'checkbox', id: `pre-${i}` });
      return h('li', null, box, ' ', h('label', { for: `pre-${i}`, class: 'check-label' }, text));
    })));

  typeSelect.addEventListener('change', async () => {
    const mine = ++token;
    typeError.textContent = '';
    const wanted = typeSelect.value;
    try {
      const next = await api.get(query(wanted));
      if (mine !== token) return;
      data = { ...next, plannedMeeting: next.plannedMeeting };
      if ((data.plannedMeeting?.id ?? null) !== formFor) {
        form = prepFormFrom(data.plannedMeeting);
        formFor = data.plannedMeeting?.id ?? null;
        paintPrep();
      }
      paintSchedule();
      paintSummary();
      typeSelect.value = wanted;
    } catch (err) {
      if (mine !== token) return;
      typeError.textContent = err.message;
      typeSelect.value = data.type;
    }
  });

  paintSchedule();
  paintSummary();
  paintPrep();
  return h('section', { class: 'brief' },
    h('p', null, h('a', { href: `#/member/${data.member.id}` }, `${data.member.name} 상세`)),
    title,
    h('div', { class: 'brief-head' },
      h('div', { class: 'field' }, h('label', { for: 'brief-type' }, '면담 종류'), typeSelect, typeError),
      scheduleBox),
    summary, prepBox, checkBox);
}
