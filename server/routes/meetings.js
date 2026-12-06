import { HttpError, reply } from '../http.js';
import { isValidDate } from '../logic/dates.js';
import { suggestNextType } from '../logic/schedule.js';
import { getAction, listActions, setActionStatus } from '../repo/actions.js';
import {
  getMeeting, getMemberRow, meetingRowsOf, insertPlanned, updatePrep, PREP_COLUMNS,
  getRecognition, listTags, allTagsByUsage, saveRecord,
} from '../repo/meetings.js';

const TYPES = ['orientation', 'quick', 'checkin', 'development', 'review'];
const OWNERS = ['member', 'me'];
const ACTION_STATUSES = ['open', 'done', 'cancelled'];

const bad = (msg) => new HttpError(400, msg);

function object(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw bad('요청 형식이 올바르지 않습니다.');
  return body;
}

function id(v) {
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

function date(v, label) {
  if (!isValidDate(v)) throw bad(`${label}은(는) 유효한 YYYY-MM-DD 날짜여야 합니다.`);
  return v;
}

function scheduledAt(v) {
  const m = typeof v === 'string' ? /^(\d{4}-\d{2}-\d{2})(?:T([01]\d|2[0-3]):([0-5]\d))?$/.exec(v) : null;
  if (!m || !isValidDate(m[1])) throw bad('예정 일시는 YYYY-MM-DD 또는 YYYY-MM-DDTHH:MM 형식이어야 합니다.');
  return v;
}

function type(v) {
  if (!TYPES.includes(v)) throw bad('면담 유형이 올바르지 않습니다.');
  return v;
}

function str(v, label, fallback = '') {
  if (v === undefined || v === null) return fallback;
  if (typeof v !== 'string') throw bad(`${label}은(는) 문자열이어야 합니다.`);
  return v;
}

function findMember(db, v) {
  const mid = id(v);
  const member = mid === null ? null : getMemberRow(db, mid);
  if (!member) throw new HttpError(404, '부서원을 찾을 수 없습니다.');
  return member;
}

function cleanActions(v) {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw bad('약속 목록 형식이 올바르지 않습니다.');
  return v.map((a) => {
    object(a);
    if (!OWNERS.includes(a.owner)) throw bad('약속 담당은 member 또는 me여야 합니다.');
    const what = typeof a.what === 'string' ? a.what.trim() : '';
    if (!what) throw bad('약속 내용을 입력하세요.');
    const dueOn = a.dueOn === undefined || a.dueOn === null || a.dueOn === '' ? null : date(a.dueOn, '약속 기한');
    return { owner: a.owner, what, dueOn };
  });
}

function cleanTags(v) {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw bad('태그 목록 형식이 올바르지 않습니다.');
  const out = [];
  for (const t of v) {
    if (typeof t !== 'string') throw bad('태그는 문자열이어야 합니다.');
    const tag = t.trim();
    if (!tag) continue;
    if ([...tag].length > 20) throw bad('태그는 20자 이하여야 합니다.');
    if (!out.includes(tag)) out.push(tag);
  }
  return out;
}

function cleanRecognition(v) {
  if (v === undefined || v === null) return null;
  object(v);
  const r = {
    fact: str(v.fact, '인정 사실').trim(),
    impact: str(v.impact, '인정 영향').trim(),
    strength: str(v.strength, '인정 강점').trim(),
  };
  return r.fact || r.impact || r.strength ? r : null;
}

function validateRecord(db, body) {
  object(body);
  const member = findMember(db, body.memberId);
  let meetingId = null;
  if (body.meetingId !== undefined && body.meetingId !== null) {
    meetingId = id(body.meetingId);
    const meeting = meetingId === null ? null : getMeeting(db, meetingId);
    if (!meeting) throw new HttpError(404, '면담을 찾을 수 없습니다.');
    if (meeting.memberId !== member.id) throw bad('면담의 부서원과 memberId가 다릅니다.');
  }
  const t = type(body.type);
  const heldOn = date(body.heldOn, '면담일');
  const heardCore = typeof body.heardCore === 'string' ? body.heardCore.trim() : '';
  if (!heardCore) throw bad('들은 핵심 내용을 입력하세요.');
  const nextMeetingOn = date(body.nextMeetingOn, '다음 면담일');
  if (nextMeetingOn < heldOn) throw bad('다음 면담일은 면담일 이후여야 합니다.');
  const location = body.location === undefined || body.location === null ? null : str(body.location, '장소');
  const nextType = body.nextType === undefined || body.nextType === null ? null : type(body.nextType);
  const newInsight = str(body.newInsight, '새로 알게 된 점');
  const nextTweak = str(body.nextTweak, '다음에 바꿀 점');
  const recognition = cleanRecognition(body.recognition);
  const actions = cleanActions(body.actions);
  const tags = cleanTags(body.tags);
  return { member, meetingId, type: t, heldOn, heardCore, nextMeetingOn, location, nextType, newInsight, nextTweak, recognition, actions, tags };
}

function cleanPrep(body) {
  object(body);
  const fields = {};
  for (const k of Object.keys(PREP_COLUMNS)) {
    if (body[k] !== undefined) fields[k] = str(body[k], k);
  }
  if (body.avoidChecked !== undefined) {
    const a = body.avoidChecked;
    if (!Array.isArray(a) || !a.every((n) => Number.isInteger(n) && n >= 0)) {
      throw bad('avoidChecked는 0 이상의 정수 배열이어야 합니다.');
    }
    fields.avoidChecked = a;
  }
  return fields;
}

export function register(router, { db }) {
  router.route('POST', '/api/meetings', ({ body }) => {
    object(body);
    const member = findMember(db, body.memberId);
    const t = type(body.type);
    const at = scheduledAt(body.scheduledAt);
    const location = str(body.location, '장소');
    const mid = insertPlanned(db, { memberId: member.id, type: t, scheduledAt: at, location });
    return reply(201, getMeeting(db, mid));
  });

  router.route('GET', '/api/meetings/:id', ({ params }) => {
    const mid = id(params.id);
    const meeting = mid === null ? null : getMeeting(db, mid);
    if (!meeting) throw new HttpError(404, '면담을 찾을 수 없습니다.');
    return { ...meeting, actions: listActions(db, mid), recognition: getRecognition(db, mid), tags: listTags(db, mid) };
  });

  router.route('PUT', '/api/meetings/:id/prep', ({ params, body }) => {
    const mid = id(params.id);
    if (mid === null || !getMeeting(db, mid)) throw new HttpError(404, '면담을 찾을 수 없습니다.');
    return updatePrep(db, mid, cleanPrep(body));
  });

  router.route('POST', '/api/records', ({ body }) => {
    const v = validateRecord(db, body);
    const { member, ...rec } = v;
    rec.memberId = member.id;
    if (!rec.nextType) {
      const others = meetingRowsOf(db, member.id).filter((m) => m.id !== rec.meetingId);
      const asDone = { id: rec.meetingId ?? Number.MAX_SAFE_INTEGER, type: rec.type, status: 'done', held_on: rec.heldOn };
      rec.nextType = suggestNextType(member, [...others, asDone], rec.heldOn);
    }
    return saveRecord(db, rec);
  });

  router.route('PATCH', '/api/actions/:id', ({ params, body }) => {
    const aid = id(params.id);
    if (aid === null || !getAction(db, aid)) throw new HttpError(404, '약속을 찾을 수 없습니다.');
    object(body);
    if (!ACTION_STATUSES.includes(body.status)) throw bad('상태는 open, done, cancelled 중 하나여야 합니다.');
    return setActionStatus(db, aid, body.status);
  });

  router.route('GET', '/api/tags', () => allTagsByUsage(db));
}
