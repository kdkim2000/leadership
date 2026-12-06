import { addDays, endOfMonth } from './dates.js';
import { dueDates } from './schedule.js';

const TYPE_NAMES = { checkin: '체크인', review: '진척 리뷰', quick: '퀵 커넥트' };

// 'YYYY-MM-DD...' -> 'M/D' (no zero padding)
const monthDay = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

function daysBetween(from, to) {
  const [fy, fm, fd] = from.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = to.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

const isDone = (m) => m.status === 'done';

function ruleT1(member, meetings, { today, settings }) {
  const out = [];
  for (const { type, dueOn } of dueDates(member, meetings)) {
    const name = TYPE_NAMES[type];
    if (today > addDays(dueOn, settings.cadenceGraceDays)) {
      out.push({ memberId: member.id, rule: 'T-1', level: 'warn', message: `${name} 기한이 ${daysBetween(dueOn, today)}일 지났습니다` });
    } else if (dueOn <= endOfMonth(today)) {
      out.push({ memberId: member.id, rule: 'T-1', level: 'info', message: `이번 달 ${name} 예정 (${monthDay(dueOn)})` });
    }
  }
  return out;
}

function ruleT2(member, _meetings, { today, actions }) {
  const overdue = actions.filter((a) => a.member_id === member.id && a.status === 'open' && a.due_on && a.due_on < today);
  if (overdue.length === 0) return [];
  const mine = overdue.filter((a) => a.owner === 'me').length;
  const suffix = mine > 0 ? ` (내가 약속한 것 ${mine}건)` : '';
  return [{ memberId: member.id, rule: 'T-2', level: 'warn', message: `기한 지난 약속 ${overdue.length}건${suffix}` }];
}

function ruleT3(member, meetings, { today }) {
  return meetings
    .filter((m) => m.status === 'planned' && m.scheduled_at && m.scheduled_at.slice(0, 10) < today)
    .map((m) => ({ memberId: member.id, rule: 'T-3', level: 'warn', message: `예정 면담(${monthDay(m.scheduled_at)})의 기록이 없습니다` }));
}

function ruleT4(member, meetings, { recognitions, settings }) {
  const n = settings.recognitionWindow;
  const recent = meetings
    .filter(isDone)
    .sort((a, b) => (a.held_on < b.held_on ? 1 : a.held_on > b.held_on ? -1 : b.id - a.id))
    .slice(0, n);
  if (recent.length < n) return [];
  const withRecognition = new Set(recognitions.map((r) => r.meeting_id));
  if (recent.some((m) => withRecognition.has(m.id))) return [];
  return [{ memberId: member.id, rule: 'T-4', level: 'info', message: `최근 ${n}회 면담에 인정 문장이 없습니다` }];
}

function ruleT5(member, meetings, { tags, settings }) {
  const doneIds = new Set(meetings.filter(isDone).map((m) => m.id));
  const perTag = new Map();
  for (const t of tags) {
    if (!doneIds.has(t.meeting_id)) continue;
    if (!perTag.has(t.tag)) perTag.set(t.tag, new Set());
    perTag.get(t.tag).add(t.meeting_id);
  }
  const out = [];
  for (const [tag, ids] of perTag) {
    if (ids.size >= settings.tagRepeat) {
      out.push({ memberId: member.id, rule: 'T-5', level: 'info', message: `'${tag}' 주제가 ${ids.size}회 반복되었습니다. 개발 면담이나 커리어 면담을 고려해 보세요` });
    }
  }
  return out;
}

export function buildAdvice({ today, members, meetings, actions, recognitions, tags, settings }) {
  const ctx = { today, actions, recognitions, tags, settings };
  const out = [];
  for (const member of members) {
    if (!member.active) continue;
    const own = meetings.filter((m) => m.member_id === member.id);
    for (const rule of [ruleT1, ruleT2, ruleT3, ruleT4, ruleT5]) out.push(...rule(member, own, ctx));
  }
  return out;
}

export function attentionList(advice, members) {
  const result = [];
  for (const member of members) {
    const items = advice.filter((a) => a.memberId === member.id);
    if (items.length > 0) result.push({ memberId: member.id, name: member.name, items });
  }
  const warns = (x) => x.items.filter((a) => a.level === 'warn').length;
  return result.sort((a, b) => warns(b) - warns(a) || a.name.localeCompare(b.name, 'ko'));
}
