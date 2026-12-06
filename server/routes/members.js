import { HttpError, reply } from '../http.js';
import { todayLocal } from '../logic/dates.js';
import { getSettings } from '../repo/settings.js';
import { listMembers, getMember, allNames, insertMember, updateMember, inTransaction } from '../repo/members.js';

const MSG_INTERVAL = '주기는 1~365 사이의 정수여야 합니다.';

function cleanName(v) {
  const name = typeof v === 'string' ? v.trim() : '';
  if (!name) throw new HttpError(400, '이름을 입력하세요.');
  if ([...name].length > 40) throw new HttpError(400, '이름은 40자 이하여야 합니다.');
  return name;
}

function interval(v, allowNull) {
  if (v === null && allowNull) return null;
  if (!Number.isInteger(v) || v < 1 || v > 365) throw new HttpError(400, MSG_INTERVAL);
  return v;
}

function text(v, label) {
  if (typeof v !== 'string') throw new HttpError(400, `${label}은(는) 문자열이어야 합니다.`);
  return v;
}

function joinedOn(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    throw new HttpError(400, '입사일은 YYYY-MM-DD 형식이어야 합니다.');
  }
  return v;
}

// base: values used when a field is absent (settings defaults on create, current row on update)
function build(body, base) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, '요청 형식이 올바르지 않습니다.');
  }
  const has = (k) => body[k] !== undefined;
  const name = has('name') || !base.name ? cleanName(body.name) : base.name;
  const initials = has('initials') && String(body.initials).trim()
    ? text(body.initials, '이니셜').trim()
    : (base.initials || [...name][0]);
  return {
    name,
    initials,
    memo: has('memo') ? text(body.memo, '메모') : base.memo,
    joinedOn: has('joinedOn') ? joinedOn(body.joinedOn) : base.joinedOn,
    quickIntervalDays: has('quickIntervalDays') ? interval(body.quickIntervalDays, true) : base.quickIntervalDays,
    checkinIntervalDays: has('checkinIntervalDays') ? interval(body.checkinIntervalDays, false) : base.checkinIntervalDays,
    reviewIntervalDays: has('reviewIntervalDays') ? interval(body.reviewIntervalDays, false) : base.reviewIntervalDays,
  };
}

function createDefaults(db, now) {
  const s = getSettings(db);
  return {
    name: '',
    initials: '',
    memo: '',
    joinedOn: todayLocal(now()),
    quickIntervalDays: s.defaultQuickDays,
    checkinIntervalDays: s.defaultCheckinDays,
    reviewIntervalDays: s.defaultReviewDays,
  };
}

export function register(router, { db, now }) {
  router.route('GET', '/api/members', () => listMembers(db));

  router.route('POST', '/api/members', ({ body }) => {
    const m = build(body, createDefaults(db, now));
    return reply(201, insertMember(db, m));
  });

  router.route('POST', '/api/members/bulk', ({ body }) => {
    if (!body || typeof body.text !== 'string') throw new HttpError(400, '등록할 명단 텍스트를 보내세요.');
    const defaults = createDefaults(db, now);
    const seen = new Set(allNames(db));
    const created = [];
    const skipped = [];
    inTransaction(db, () => {
      for (const rawLine of body.text.split(/\r?\n/)) {
        const [first = '', second = ''] = rawLine.split('\t');
        const name = first.trim();
        if (!name) { skipped.push({ line: '', reason: 'empty' }); continue; }
        if (seen.has(name)) { skipped.push({ line: name, reason: 'duplicate' }); continue; }
        const m = build({ name, memo: second.trim() }, defaults);
        seen.add(name);
        created.push(insertMember(db, m));
      }
    });
    return { created, skipped };
  });

  router.route('PUT', '/api/members/:id', ({ params, body }) => {
    const id = Number(params.id);
    const cur = Number.isInteger(id) ? getMember(db, id) : null;
    if (!cur) throw new HttpError(404, '부서원을 찾을 수 없습니다.');
    const m = build(body, cur);
    let active = cur.active;
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') throw new HttpError(400, 'active는 true 또는 false여야 합니다.');
      active = body.active;
    }
    return updateMember(db, id, { ...m, active });
  });
}
