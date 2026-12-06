// Pure helpers for the members list and member detail views (unit-tested under node).
export const TYPE_NAMES = {
  orientation: '오리엔테이션',
  quick: '퀵 커넥트',
  checkin: '체크인',
  development: '개발 면담',
  review: '진척 리뷰',
};

const STATUS_LABELS = { planned: '예정', done: '완료', skipped: '건너뜀' };

const quickText = (days) => {
  if (days === null || days === undefined) return '끄기';
  if (days === 7) return '주 1회';
  if (days === 14) return '격주';
  return `${days}일`;
};

export function cycleSummary(member) {
  return `체크인 ${member.checkinIntervalDays}일 · 리뷰 ${member.reviewIntervalDays}일 · 퀵 커넥트 ${quickText(member.quickIntervalDays)}`;
}

export function parseSkipped(skipped) {
  return (skipped ?? []).map(({ line, reason }) => {
    if (reason === 'empty') return '빈 줄';
    if (reason === 'duplicate') return `중복(${line})`;
    return `건너뜀(${line})`;
  });
}

export function bulkMessage({ created, skipped }) {
  const head = created.length === 0 ? '등록한 사람이 없습니다.' : `${created.length}명을 등록했습니다.`;
  const reasons = parseSkipped(skipped);
  return reasons.length === 0 ? head : `${head} 건너뛴 줄 ${reasons.length}개: ${reasons.join(', ')}`;
}

export function isOverdue(action, today) {
  return action.status === 'open' && Boolean(action.dueOn) && action.dueOn < today;
}

export function formatActionLine(action, memberName) {
  const mine = action.owner === 'me';
  return {
    owner: mine ? '나' : memberName,
    mine,
    text: action.what,
    due: action.dueOn ? `기한 ${action.dueOn}` : '기한 없음',
  };
}

export const REPEAT_AT = 3;

export function groupTags(tagCounts) {
  return (tagCounts ?? []).map(({ tag, count }) => ({ tag, count, repeated: count >= REPEAT_AT }));
}

const nonBlank = (s) => typeof s === 'string' && s.trim() !== '';

export function timelineItemModel(meeting, typeLabels) {
  const done = meeting.status === 'done';
  const fields = done
    ? [['들은 핵심', meeting.heardCore], ['새롭게 알게 된 점', meeting.newInsight], ['다음에 바꿔 볼 말', meeting.nextTweak]]
      .filter(([, text]) => nonBlank(text)).map(([label, text]) => ({ label, text }))
    : [];
  return {
    id: meeting.id,
    date: meeting.heldOn ?? String(meeting.scheduledAt ?? '').slice(0, 10),
    typeLabel: typeLabels[meeting.type] ?? String(meeting.type),
    statusLabel: STATUS_LABELS[meeting.status] ?? String(meeting.status),
    status: meeting.status,
    fields,
    actions: meeting.actions ?? [],
    tags: meeting.tags ?? [],
    briefHref: meeting.status === 'planned' ? `#/brief/${meeting.memberId}` : null,
    recordHref: meeting.status === 'planned' ? `#/record/${meeting.memberId}?meeting=${meeting.id}&type=${meeting.type}` : null,
    editHref: done ? `#/record/${meeting.memberId}?meeting=${meeting.id}&type=${meeting.type}` : null,
  };
}

// Local calendar date (the server also compares due dates against its local today).
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
