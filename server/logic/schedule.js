import { addDays } from './dates.js';

const CYCLE_TYPES = [
  ['checkin', 'checkin_interval_days'],
  ['review', 'review_interval_days'],
  ['quick', 'quick_interval_days'],
];

const isDone = (m) => m.status === 'done' && m.held_on;

export function dueDates(member, meetings) {
  const result = [];
  for (const [type, field] of CYCLE_TYPES) {
    const days = member[field];
    if (days == null) continue;
    let base = member.joined_on;
    for (const m of meetings) {
      if (m.type === type && isDone(m) && m.held_on > base) base = m.held_on;
    }
    result.push({ type, dueOn: addDays(base, days) });
  }
  return result;
}

function latestDone(meetings) {
  let latest = null;
  for (const m of meetings) {
    if (!isDone(m)) continue;
    if (!latest || m.held_on > latest.held_on || (m.held_on === latest.held_on && m.id > latest.id)) {
      latest = m;
    }
  }
  return latest;
}

function earliestCycle(member, meetings) {
  let best = null;
  for (const d of dueDates(member, meetings)) {
    if (!best || d.dueOn < best.dueOn) best = d;
  }
  return best;
}

export function nextDueOn(member, meetings) {
  const cycle = earliestCycle(member, meetings);
  const explicit = latestDone(meetings)?.next_meeting_on || null;
  if (!cycle && !explicit) return null;
  if (explicit && (!cycle || explicit < cycle.dueOn)) return { dueOn: explicit, type: null };
  return { dueOn: cycle.dueOn, type: cycle.type };
}

// `today` is accepted for interface stability; the suggestion does not depend on it.
export function suggestNextType(member, meetings, today) {
  if (!meetings.some(isDone)) return 'orientation';
  return earliestCycle(member, meetings)?.type ?? 'checkin';
}

export function buildGrid(members, meetings, year) {
  const prefix = `${year}-`;
  return members.map((member) => {
    const months = Array.from({ length: 12 }, () => ({ done: [], planned: [] }));
    for (const m of meetings) {
      if (m.member_id !== member.id) continue;
      if (m.status === 'done' && m.held_on?.startsWith(prefix)) {
        months[Number(m.held_on.slice(5, 7)) - 1].done.push(m.type);
      } else if (m.status === 'planned' && m.scheduled_at?.startsWith(prefix)) {
        months[Number(m.scheduled_at.slice(5, 7)) - 1].planned.push(m.type);
      }
    }
    return { memberId: member.id, months };
  });
}
