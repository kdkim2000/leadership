// Local-date helpers. Dates are 'YYYY-MM-DD' strings; never go through UTC.

const pad = (n) => String(n).padStart(2, '0');

function format(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parse(date) {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayLocal(now = new Date()) {
  return format(now);
}

export function addDays(date, n) {
  const d = parse(date);
  d.setDate(d.getDate() + n);
  return format(d);
}

export function monthOf(date) {
  return date.slice(0, 7);
}

export function endOfMonth(date) {
  const d = parse(date);
  return format(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

// Real calendar check: 'YYYY-MM-DD' that survives a parse/format round trip.
export function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  return format(parse(str)) === str;
}
