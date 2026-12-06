import { toCamel } from '../http.js';

const COLS = 'id, name, initials, memo, joined_on, active, quick_interval_days, checkin_interval_days, review_interval_days';

function shape(row) {
  return row ? { ...toCamel(row), active: row.active === 1 } : row;
}

export function listMembers(db) {
  const rows = db.prepare(`SELECT ${COLS} FROM members`).all().map(shape);
  return rows.sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'ko') || a.id - b.id);
}

export function getMember(db, id) {
  return shape(db.prepare(`SELECT ${COLS} FROM members WHERE id = ?`).get(id));
}

// Raw snake_case rows, the shape logic/schedule.js and advice.js expect.
export function memberRows(db) {
  return db.prepare('SELECT * FROM members').all();
}

export function allNames(db) {
  return db.prepare('SELECT name FROM members').all().map((r) => r.name);
}

export function insertMember(db, m) {
  const r = db.prepare(
    `INSERT INTO members (name, initials, memo, joined_on, active, quick_interval_days, checkin_interval_days, review_interval_days)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
  ).run(m.name, m.initials, m.memo, m.joinedOn, m.quickIntervalDays, m.checkinIntervalDays, m.reviewIntervalDays);
  return getMember(db, Number(r.lastInsertRowid));
}

export function updateMember(db, id, m) {
  db.prepare(
    `UPDATE members SET name = ?, initials = ?, memo = ?, joined_on = ?, active = ?,
       quick_interval_days = ?, checkin_interval_days = ?, review_interval_days = ? WHERE id = ?`,
  ).run(m.name, m.initials, m.memo, m.joinedOn, m.active ? 1 : 0, m.quickIntervalDays, m.checkinIntervalDays, m.reviewIntervalDays, id);
  return getMember(db, id);
}

export function inTransaction(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
