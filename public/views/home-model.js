// Pure helpers for the home view (unit-tested under node).
export const TYPE_LABELS = {
  orientation: { name: '오리엔테이션', letter: '오' },
  quick: { name: '퀵 커넥트', letter: '퀵' },
  checkin: { name: '체크인', letter: '체' },
  development: { name: '개발 면담', letter: '개' },
  review: { name: '진척 리뷰', letter: '리' },
};

const MAX_MARKS = 2;

const labelOf = (type) => TYPE_LABELS[type] ?? { name: String(type), letter: '?' };

// monthIndex is 0-based. Done meetings come before planned ones.
export function cellModel(memberName, monthIndex, cell) {
  const all = [
    ...(cell?.done ?? []).map((type) => ({ type, state: 'done' })),
    ...(cell?.planned ?? []).map((type) => ({ type, state: 'planned' })),
  ];
  const month = `${monthIndex + 1}월`;
  const marks = all.slice(0, MAX_MARKS).map(({ type, state }) => ({ type, letter: labelOf(type).letter, state }));
  const what = all.length === 0
    ? '면담 없음'
    : all.map(({ type, state }) => `${labelOf(type).name} ${state === 'done' ? '완료' : '예정'}`).join(', ');
  return { marks, overflow: Math.max(0, all.length - MAX_MARKS), ariaLabel: `${memberName} ${month} ${what}` };
}

export function isCurrentMonth(year, today, monthIndex) {
  return Number(today.slice(0, 4)) === year && Number(today.slice(5, 7)) - 1 === monthIndex;
}

// Years are clamped to 2000..2100. A missing year (null) falls back to fallbackYear before shifting.
export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;
export function shiftYear(year, delta, fallbackYear = new Date().getFullYear()) {
  const base = Number.isInteger(year) ? year : fallbackYear;
  return Math.min(MAX_YEAR, Math.max(MIN_YEAR, base + delta));
}
