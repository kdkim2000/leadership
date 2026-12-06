import { HttpError, toCamel } from '../http.js';
import { todayLocal } from '../logic/dates.js';
import { buildGrid, nextDueOn, suggestNextType } from '../logic/schedule.js';
import { buildAdvice, attentionList } from '../logic/advice.js';
import { getSettings } from '../repo/settings.js';
import { listMembers, memberRows } from '../repo/members.js';
import { actionRows } from '../repo/actions.js';
import {
  allMeetingRows, getMemberRow, meetingRowsOf, recognitionRows, tagRows, shapeMeeting,
} from '../repo/meetings.js';

const TYPES = ['orientation', 'quick', 'checkin', 'development', 'review'];
const HOME_RULES = ['T-1', 'T-2', 'T-3'];
const nonBlank = (s) => typeof s === 'string' && s.trim() !== '';
const byIdDesc = (a, b) => b.id - a.id;

export function memberRowOr404(db, v) {
  const n = Number(v);
  const row = Number.isInteger(n) ? getMemberRow(db, n) : null;
  if (!row) throw new HttpError(404, '부서원을 찾을 수 없습니다.');
  return row;
}

const adviceInput = (db, today, members, meetings, actions, recognitions, tags) => ({
  today, members, meetings, actions, recognitions, tags, settings: getSettings(db),
});

// Newest first: held_on desc, then scheduled_at desc, then id desc. Planned (no held_on) sort first.
function newestFirst(a, b) {
  const ha = a.held_on ?? '9999-99-99';
  const hb = b.held_on ?? '9999-99-99';
  if (ha !== hb) return ha < hb ? 1 : -1;
  if (a.scheduled_at !== b.scheduled_at) return a.scheduled_at < b.scheduled_at ? 1 : -1;
  return b.id - a.id;
}

function groupBy(rows, key) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(r);
  }
  return map;
}

function tagCounts(meetings, tags) {
  const doneIds = new Set(meetings.filter((m) => m.status === 'done').map((m) => m.id));
  const perTag = new Map();
  for (const t of tags) {
    if (!doneIds.has(t.meeting_id)) continue;
    if (!perTag.has(t.tag)) perTag.set(t.tag, new Set());
    perTag.get(t.tag).add(t.meeting_id);
  }
  return [...perTag].map(([tag, ids]) => ({ tag, count: ids.size }))
    .sort((a, b) => (b.count - a.count) || a.tag.localeCompare(b.tag, 'ko'));
}

function home({ query, deps: { db, now } }) {
  const today = todayLocal(now());
  let year = Number(today.slice(0, 4));
  if (query.year !== undefined) {
    if (!/^\d{4}$/.test(query.year)) throw new HttpError(400, 'year는 4자리 연도여야 합니다.');
    year = Number(query.year);
  }
  const members = memberRows(db).filter((m) => m.active === 1);
  const meetings = allMeetingRows(db);
  const advice = buildAdvice(adviceInput(db, today, members, meetings, actionRows(db), recognitionRows(db), tagRows(db)))
    .filter((a) => HOME_RULES.includes(a.rule));
  const nextDue = {};
  for (const m of members) nextDue[m.id] = nextDueOn(m, meetings.filter((x) => x.member_id === m.id));
  return {
    today,
    year,
    members: listMembers(db).filter((m) => m.active),
    grid: buildGrid(members, meetings, year),
    attention: attentionList(advice, members),
    nextDue,
  };
}

// Newest-first meetings of one member with their actions, recognition and tags attached.
export function memberTimeline(db, memberId) {
  const meetings = meetingRowsOf(db, memberId);
  const actionsOf = groupBy(actionRows(db, memberId), 'meeting_id');
  const recOf = new Map(recognitionRows(db, memberId).map((r) => [r.meeting_id, r]));
  const tagsOf = groupBy(tagRows(db, memberId), 'meeting_id');
  return [...meetings].sort(newestFirst).map((m) => ({
    ...shapeMeeting(m),
    actions: (actionsOf.get(m.id) ?? []).map(toCamel),
    recognition: recOf.has(m.id) ? toCamel(recOf.get(m.id)) : null,
    tags: (tagsOf.get(m.id) ?? []).map((t) => t.tag),
  }));
}

function detail({ params, deps: { db, now } }) {
  const row = memberRowOr404(db, params.id);
  const today = todayLocal(now());
  const meetings = meetingRowsOf(db, row.id);
  const actions = actionRows(db, row.id);
  const recognitions = recognitionRows(db, row.id);
  const tags = tagRows(db, row.id);
  const sorted = [...meetings].sort(newestFirst);

  const heldOf = new Map(meetings.map((m) => [m.id, m.held_on ?? m.scheduled_at.slice(0, 10)]));

  const open = actions.filter((a) => a.status === 'open');
  const growthQuestions = sorted.flatMap((m) => [m.growth_q1, m.growth_q2]
    .filter(nonBlank).map((question) => ({ heldOn: heldOf.get(m.id), question })));

  return {
    member: listMembers(db).find((m) => m.id === row.id),
    timeline: memberTimeline(db, row.id),
    openActions: open.map(toCamel),
    overdueActions: open.filter((a) => a.due_on && a.due_on < today).map(toCamel),
    recognitions: [...recognitions].sort((a, b) => byIdDesc(a, b))
      .map((r) => ({ fact: r.fact, impact: r.impact, strength: r.strength, heldOn: heldOf.get(r.meeting_id) }))
      .sort((a, b) => (a.heldOn < b.heldOn ? 1 : a.heldOn > b.heldOn ? -1 : 0)),
    growthQuestions,
    tagCounts: tagCounts(meetings, tags),
    advice: buildAdvice(adviceInput(db, today, [row], meetings, actions, recognitions, tags)),
    nextDue: nextDueOn(row, meetings),
  };
}

function brief({ params, query, deps: { db, guidance } }) {
  const row = memberRowOr404(db, params.memberId);
  const meetings = meetingRowsOf(db, row.id);
  const planned = meetings.filter((m) => m.status === 'planned')
    .sort((a, b) => (a.scheduled_at < b.scheduled_at ? -1 : a.scheduled_at > b.scheduled_at ? 1 : a.id - b.id));
  if (query.type !== undefined && !TYPES.includes(query.type)) throw new HttpError(400, '면담 유형이 올바르지 않습니다.');
  const type = query.type
    ?? nextDueOn(row, meetings)?.type
    ?? planned[0]?.type
    ?? suggestNextType(row, meetings);
  const plannedRow = planned.find((m) => m.type === type) ?? planned[0] ?? null;

  const done = meetings.filter((m) => m.status === 'done').sort(newestFirst);
  const latest = (field) => done.map((m) => m[field]).filter(nonBlank);
  const recs = recognitionRows(db, row.id);
  const heldOrder = new Map(done.map((m, i) => [m.id, i]));
  const recognitionMaterials = recs.filter((r) => heldOrder.has(r.meeting_id))
    .sort((a, b) => heldOrder.get(a.meeting_id) - heldOrder.get(b.meeting_id) || byIdDesc(a, b))
    .slice(0, 3).map(({ fact, impact, strength }) => ({ fact, impact, strength }));
  const open = actionRows(db, row.id).filter((a) => a.status === 'open').map(toCamel);

  return {
    member: listMembers(db).find((m) => m.id === row.id),
    type,
    plannedMeeting: plannedRow ? shapeMeeting(plannedRow) : null,
    openActions: open,
    mine: open.filter((a) => a.owner === 'me'),
    lastInsight: latest('new_insight')[0] ?? null,
    recentTweaks: latest('next_tweak').slice(0, 3),
    recognitionMaterials,
    questions: guidance?.types?.[type]?.questions ?? [],
    commonOpen: guidance?.commonOpen ?? null,
    commonClose: guidance?.commonClose ?? null,
    preChecklist: guidance?.preChecklist ?? [],
  };
}

export function register(router) {
  router.route('GET', '/api/home', home);
  router.route('GET', '/api/members/:id/detail', detail);
  router.route('GET', '/api/brief/:memberId', brief);
}
