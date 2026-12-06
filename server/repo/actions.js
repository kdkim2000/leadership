import { toCamel } from '../http.js';

export function getAction(db, id) {
  const row = db.prepare('SELECT * FROM action_items WHERE id = ?').get(id);
  return row ? toCamel(row) : null;
}

export function listActions(db, meetingId) {
  return db.prepare('SELECT * FROM action_items WHERE meeting_id = ? ORDER BY id').all(meetingId).map(toCamel);
}

export function setActionStatus(db, id, status) {
  db.prepare('UPDATE action_items SET status = ? WHERE id = ?').run(status, id);
  return getAction(db, id);
}

export function insertAction(db, meetingId, memberId, a) {
  db.prepare('INSERT INTO action_items (meeting_id, member_id, owner, what, due_on) VALUES (?, ?, ?, ?, ?)')
    .run(meetingId, memberId, a.owner, a.what, a.dueOn ?? null);
}

export function deleteActionsOf(db, meetingId) {
  db.prepare('DELETE FROM action_items WHERE meeting_id = ?').run(meetingId);
}
