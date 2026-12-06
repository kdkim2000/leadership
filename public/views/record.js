import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { toast, navigate } from '../lib/router.js';
import { setFlash } from '../lib/flash.js';
import { TYPE_NAMES, localDate } from './member-model.js';
import {
  OWNER_LABELS, TAG_MAX, blankAction, recordFormFrom, recordPayload, addTag, removeTag, tagSuggestions, hasOptional,
} from './record-model.js';

const TYPES = Object.keys(TYPE_NAMES);

function notFoundView(message, href, linkText) {
  return h('section', null, h('h1', null, message), h('p', null, h('a', { href }, linkText)));
}

const catch404 = (err) => { if (err.status === 404) return null; throw err; };

export async function render({ memberId: rawId, meeting: meetingParam, type }) {
  const memberId = encodeURIComponent(rawId);
  const meetingId = meetingParam === undefined || meetingParam === '' ? null : encodeURIComponent(meetingParam);

  // Everything the form starts from is loaded before it is built, so no late response can touch what the user types.
  let detail;
  let meeting = null;
  let guidance;
  try {
    detail = await api.get(`/api/members/${memberId}/detail`);
  } catch (err) {
    if (err.status === 404) return notFoundView('부서원을 찾을 수 없습니다.', '#/members', '부서원 목록');
    throw err;
  }
  try {
    [meeting, guidance] = await Promise.all([
      meetingId === null ? null : api.get(`/api/meetings/${meetingId}`),
      api.get('/api/guidance').catch(catch404),
    ]);
  } catch (err) {
    if (err.status === 404) return notFoundView('면담을 찾을 수 없습니다.', `#/member/${memberId}`, '부서원 상세');
    throw err;
  }
  const member = detail.member;
  if (meeting && meeting.memberId !== member.id) {
    return notFoundView('면담을 찾을 수 없습니다.', `#/member/${member.id}`, '부서원 상세');
  }
  const followUp = meeting
    ? detail.timeline.find((m) => m.status === 'planned' && m.createdFromMeetingId === meeting.id) ?? null
    : null;
  const today = localDate();
  const form = recordFormFrom({ meeting, followUp, nextDue: detail.nextDue, today, type });

  document.title = `${member.name} 기록 · 면담도우미`;

  // ----- fields -----
  const errorBox = h('p', { class: 'error-text form-msg', role: 'alert' });

  function textArea(key, id, label, rows) {
    const ta = h('textarea', { id, rows });
    ta.value = form[key];
    ta.addEventListener('input', () => { form[key] = ta.value; });
    return h('div', { class: 'field' }, h('label', { for: id }, label), ta);
  }

  function typeSelect(key, id, label) {
    const sel = h('select', { id }, TYPES.map((t) => h('option', { value: t }, TYPE_NAMES[t])));
    sel.value = form[key];
    sel.addEventListener('change', () => { form[key] = sel.value; });
    return h('div', { class: 'field' }, h('label', { for: id }, label), sel);
  }

  function dateField(key, id, labelNodes, required) {
    const input = h('input', { type: 'date', id, 'aria-required': required ? 'true' : null });
    input.value = form[key];
    input.addEventListener('input', () => { form[key] = input.value; });
    return h('div', { class: 'field' }, h('label', { for: id }, labelNodes), input);
  }

  const requiredMark = () => h('span', { class: 'req' }, ' (필수)');

  const heardCore = textArea('heardCore', 'rec-heard', '', 5);
  heardCore.querySelector('label').replaceChildren('들은 핵심', requiredMark());
  heardCore.querySelector('textarea').setAttribute('aria-required', 'true');

  // ----- actions -----
  const actionList = h('div', { class: 'rec-actions' });
  let actionSeq = 0;
  function paintActions(focusLast) {
    actionList.replaceChildren(...form.actions.map((a, i) => {
      const n = ++actionSeq;
      const owner = h('select', { id: `act-${n}-owner` },
        Object.entries(OWNER_LABELS).map(([v, t]) => h('option', { value: v }, t)));
      owner.value = a.owner;
      owner.addEventListener('change', () => { a.owner = owner.value; });
      const what = h('input', { type: 'text', id: `act-${n}-what` });
      what.value = a.what;
      what.addEventListener('input', () => { a.what = what.value; });
      const due = h('input', { type: 'date', id: `act-${n}-due` });
      due.value = a.dueOn;
      due.addEventListener('input', () => { a.dueOn = due.value; });
      const del = h('button', { type: 'button', 'aria-label': `약속 ${i + 1} 삭제` }, '삭제');
      del.addEventListener('click', () => {
        form.actions.splice(i, 1);
        paintActions(false);
        (actionList.querySelector('button') ?? addButton).focus();
      });
      return h('div', { class: 'rec-action' },
        h('div', { class: 'field' }, h('label', { for: `act-${n}-owner` }, '담당'), owner),
        h('div', { class: 'field rec-action__what' }, h('label', { for: `act-${n}-what` }, '무엇을'), what),
        h('div', { class: 'field' }, h('label', { for: `act-${n}-due` }, '기한'), due),
        del);
    }));
    if (focusLast) actionList.querySelector('.rec-action:last-child input[type="text"]')?.focus();
  }
  const addButton = h('button', { type: 'button' }, '약속 추가');
  addButton.addEventListener('click', () => {
    form.actions.push(blankAction());
    paintActions(true);
  });

  // ----- tags -----
  const chips = h('ul', { class: 'tag-list rec-tags' });
  const datalist = h('datalist', { id: 'rec-tag-options' });
  let knownTags = [];
  const tagInput = h('input', { type: 'text', id: 'rec-tag-input', list: 'rec-tag-options', maxlength: TAG_MAX, autocomplete: 'off' });
  function paintTags() {
    chips.replaceChildren(...form.tags.map((t) => {
      const x = h('button', { type: 'button', class: 'chip-remove', 'aria-label': `태그 ${t} 삭제` }, '×');
      x.addEventListener('click', () => { form.tags = removeTag(form.tags, t); paintTags(); tagInput.focus(); });
      return h('li', { class: 'tag' }, t, ' ', x);
    }));
    datalist.replaceChildren(...tagSuggestions(knownTags, form.tags).map((t) => h('option', { value: t })));
  }
  function commitTag() {
    form.tags = addTag(form.tags, tagInput.value);
    tagInput.value = '';
    paintTags();
  }
  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commitTag(); }
  });
  const tagAdd = h('button', { type: 'button' }, '태그 추가');
  tagAdd.addEventListener('click', () => { commitTag(); tagInput.focus(); });

  // ----- save -----
  let saving = false;
  const saveButton = h('button', { type: 'submit', class: 'primary' }, '기록 저장');
  async function save(e) {
    e.preventDefault();
    if (saving) return; // synchronous: a second click in the same tick is ignored
    saving = true;
    saveButton.disabled = true;
    errorBox.textContent = '';
    try {
      if (tagInput.value.trim()) commitTag(); // a tag typed but not yet confirmed is not lost
      await api.post('/api/records', recordPayload(form, { memberId: member.id, meetingId: meeting?.id ?? null }));
      if (guidance?.postChecklist?.length) setFlash('postChecklist', guidance.postChecklist);
      navigate(`#/member/${member.id}`);
      toast('기록을 저장했습니다.');
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.scrollIntoView?.({ block: 'nearest' });
    } finally {
      saving = false;
      saveButton.disabled = false;
    }
  }

  paintActions(false);
  paintTags();
  // Suggestions only; never touches the form, so a late or failed response is harmless.
  api.get('/api/tags').then((all) => { knownTags = Array.isArray(all) ? all : []; paintTags(); }).catch(() => {});

  const optional = h('details', { class: 'rec-optional', open: hasOptional(form) },
    h('summary', null, '더 적어 둘 내용 (선택)'),
    h('fieldset', { class: 'prep-group' }, h('legend', null, '내가 한 인정'),
      textArea('recFact', 'rec-fact', '사실', 2),
      textArea('recImpact', 'rec-impact', '영향', 2),
      textArea('recStrength', 'rec-strength', '강점', 2)),
    h('fieldset', { class: 'prep-group' }, h('legend', null, '약속'), actionList, addButton),
    textArea('newInsight', 'rec-insight', '새롭게 알게 된 점', 3),
    textArea('nextTweak', 'rec-tweak', '다음에 바꿔 볼 말', 3),
    h('div', { class: 'field' }, h('label', { for: 'rec-tag-input' }, '주제 태그'),
      chips, h('div', { class: 'rec-tag-add' }, tagInput, datalist, tagAdd)));

  const nextDate = dateField('nextMeetingOn', 'rec-next-date', ['다음 면담 날짜', requiredMark()], true);

  const formEl = h('form', { class: 'record-form', novalidate: true, onsubmit: save },
    errorBox,
    heardCore,
    h('div', { class: 'field-row' }, nextDate, typeSelect('nextType', 'rec-next-type', '다음 면담 종류')),
    optional,
    h('div', { class: 'rec-meta field-row' },
      dateField('heldOn', 'rec-held', '면담 날짜', false),
      typeSelect('type', 'rec-type', '면담 종류')),
    saveButton);

  return h('section', { class: 'record' },
    h('p', null, h('a', { href: `#/member/${member.id}` }, `${member.name} 상세`)),
    h('h1', null, `${member.name} 면담 기록`),
    formEl);
}
