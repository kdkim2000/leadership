import { h } from '../lib/dom.js';

const QUICK_OPTIONS = [['', '끄기'], ['7', '주 1회(7일)'], ['14', '격주(14일)']];

function field(id, label, control, help) {
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    control,
    help ? h('p', { class: 'help muted', id: `${id}-help` }, help) : null);
}

// Shared by the register form (members.js) and the edit form (member-detail.js).
// idp keeps element ids unique per form. v: {name, initials, memo, joinedOn, checkinIntervalDays, ...}.
export function memberFields(idp, v, { withActive = false } = {}) {
  const id = (k) => `${idp}-${k}`;
  const quickValue = v.quickIntervalDays == null ? '' : String(v.quickIntervalDays);
  const options = QUICK_OPTIONS.some(([val]) => val === quickValue)
    ? QUICK_OPTIONS : [...QUICK_OPTIONS, [quickValue, `${quickValue}일`]];
  const name = h('input', { id: id('name'), type: 'text', required: true, maxlength: '40', autocomplete: 'off', value: v.name ?? '' });
  const initials = h('input', { id: id('initials'), type: 'text', maxlength: '4', autocomplete: 'off', value: v.initials ?? '' });
  const memo = h('input', { id: id('memo'), type: 'text', autocomplete: 'off', value: v.memo ?? '' });
  const joined = h('input', { id: id('joined'), type: 'date', value: v.joinedOn ?? '' });
  const num = (key, value) => h('input', { id: id(key), type: 'number', min: '1', max: '365', step: '1', required: true, inputmode: 'numeric', value: String(value ?? '') });
  const checkin = num('checkin', v.checkinIntervalDays);
  const review = num('review', v.reviewIntervalDays);
  const quick = h('select', { id: id('quick') },
    options.map(([val, text]) => h('option', { value: val, selected: val === quickValue }, text)));
  quick.value = quickValue;
  const active = withActive
    ? h('input', { id: id('active'), type: 'checkbox', checked: v.active !== false, 'aria-describedby': id('active-help') })
    : null;

  const el = h('div', { class: 'member-fields' },
    h('div', { class: 'field-row' }, field(id('name'), '이름', name), field(id('initials'), '이니셜', initials)),
    field(id('memo'), '직무·연차 메모', memo),
    field(id('joined'), '합류일', joined),
    h('div', { class: 'field-row' },
      field(id('checkin'), '체크인 주기(일)', checkin),
      field(id('review'), '진척 리뷰 주기(일)', review),
      field(id('quick'), '퀵 커넥트', quick)),
    withActive ? h('div', { class: 'field' },
      h('label', { class: 'check', for: id('active') }, active, ' 재직 중'),
      h('p', { class: 'help muted', id: id('active-help') }, '퇴장 처리하면 홈 격자에서 빠집니다.')) : null);

  return {
    el,
    nameInput: name,
    // Re-apply values explicitly; form.reset() cannot restore a select option set via property.
    apply(d) {
      name.value = d.name ?? ''; initials.value = d.initials ?? ''; memo.value = d.memo ?? '';
      joined.value = d.joinedOn ?? ''; checkin.value = String(d.checkinIntervalDays ?? '');
      review.value = String(d.reviewIntervalDays ?? ''); quick.value = d.quickIntervalDays == null ? '' : String(d.quickIntervalDays);
    },
    read() {
      const body = {
        name: name.value.trim(),
        initials: initials.value.trim(),
        memo: memo.value.trim(),
        checkinIntervalDays: Number(checkin.value),
        reviewIntervalDays: Number(review.value),
        quickIntervalDays: quick.value === '' ? null : Number(quick.value),
      };
      if (joined.value) body.joinedOn = joined.value;
      if (active) body.active = active.checked;
      return body;
    },
  };
}
