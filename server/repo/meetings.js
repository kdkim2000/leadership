import { toCamel } from '../http.js';
import { insertAction, deleteActionsOf } from './actions.js';
import { inTransaction } from './members.js';

export function shapeMeeting(row) {
  if (!row) return null;
  const m = toCamel(row);
  m.avoidChecked = JSON.parse(row.avoid_checked || '[]');
  return m;
}

export function getMeeting(db, id) {
  return shapeMeeting(db.prepare('SELECT * FROM meetings WHERE id = ?').get(id));
}

// Raw snake_case rows, the shape logic/schedule.js expects.
export function getMemberRow(db, id) {
  return db.prepare('SELECT * FROM members WHERE id = ?').get(id) ?? null;
}

export function meetingRowsOf(db, memberId) {
  return db.prepare('SELECT * FROM meetings WHERE member_id = ?').all(memberId);
}

export function allMeetingRows(db) {
  return db.prepare('SELECT * FROM meetings').all();
}

// Raw snake_case rows for the advice rules; memberId narrows to one member.
export function recognitionRows(db, memberId = null) {
  const sql = 'SELECT id, meeting_id, member_id, fact, impact, strength FROM recognitions';
  return memberId === null ? db.prepare(sql).all() : db.prepare(`${sql} WHERE member_id = ?`).all(memberId);
}

export function tagRows(db, memberId = null) {
  const sql = 'SELECT t.meeting_id, t.tag FROM meeting_tags t JOIN meetings m ON m.id = t.meeting_id';
  return memberId === null
    ? db.prepare(`${sql} ORDER BY t.id`).all()
    : db.prepare(`${sql} WHERE m.member_id = ? ORDER BY t.id`).all(memberId);
}

export function insertPlanned(db, { memberId, type, scheduledAt, location = '', createdFrom = null }) {
  const r = db.prepare(
    `INSERT INTO meetings (member_id, type, status, scheduled_at, location, created_from_meeting_id)
     VALUES (?, ?, 'planned', ?, ?, ?)`,
  ).run(memberId, type, scheduledAt, location, createdFrom);
  return Number(r.lastInsertRowid);
}

export const PREP_COLUMNS = {
  prepMaterials: 'prep_materials', prepObservation: 'prep_observation', openPurpose: 'open_purpose',
  openNotEval: 'open_not_eval', openExpected: 'open_expected', prepRecFact: 'prep_rec_fact',
  prepRecImpact: 'prep_rec_impact', prepRecStrength: 'prep_rec_strength', growthQ1: 'growth_q1',
  growthQ2: 'growth_q2', expectedReaction: 'expected_reaction',
};

// fields: { camelKey: value }; avoidChecked is an array stored as JSON text.
export function updatePrep(db, id, fields) {
  const sets = [];
  const values = [];
  for (const [k, v] of Object.entries(fields)) {
    if (k === 'avoidChecked') { sets.push('avoid_checked = ?'); values.push(JSON.stringify(v)); }
    else { sets.push(`${PREP_COLUMNS[k]} = ?`); values.push(v); }
  }
  if (sets.length) db.prepare(`UPDATE meetings SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
  return getMeeting(db, id);
}

export function getRecognition(db, meetingId) {
  const row = db.prepare('SELECT id, meeting_id, member_id, fact, impact, strength FROM recognitions WHERE meeting_id = ?').get(meetingId);
  return row ? toCamel(row) : null;
}

export function listTags(db, meetingId) {
  return db.prepare('SELECT tag FROM meeting_tags WHERE meeting_id = ? ORDER BY id').all(meetingId).map((r) => r.tag);
}

export function allTagsByUsage(db) {
  const rows = db.prepare('SELECT tag, COUNT(*) AS n FROM meeting_tags GROUP BY tag').all();
  return rows.sort((a, b) => (b.n - a.n) || a.tag.localeCompare(b.tag, 'ko')).map((r) => r.tag);
}

// One transaction: (create or update) meeting -> replace its children -> replace the planned follow-up.
// rec is fully validated by the caller.
export function saveRecord(db, rec) {
  return inTransaction(db, () => {
    let id = rec.meetingId;
    if (id == null) {
      id = insertPlanned(db, { memberId: rec.memberId, type: rec.type, scheduledAt: rec.heldOn });
      // A fresh record settles older planned meetings of this member (held on or before this date); otherwise they stay "planned" forever.
      db.prepare(
        "UPDATE meetings SET status = 'skipped' WHERE member_id = ? AND status = 'planned' AND id <> ? AND substr(scheduled_at, 1, 10) <= ?",
      ).run(rec.memberId, id, rec.heldOn);
    }
    db.prepare(
      `UPDATE meetings SET type = ?, status = 'done', held_on = ?, location = COALESCE(?, location),
         heard_core = ?, new_insight = ?, next_tweak = ?, next_meeting_on = ? WHERE id = ?`,
    ).run(rec.type, rec.heldOn, rec.location ?? null, rec.heardCore, rec.newInsight, rec.nextTweak, rec.nextMeetingOn, id);

    deleteActionsOf(db, id);
    db.prepare('DELETE FROM recognitions WHERE meeting_id = ?').run(id);
    db.prepare('DELETE FROM meeting_tags WHERE meeting_id = ?').run(id);
    db.prepare("DELETE FROM meetings WHERE created_from_meeting_id = ? AND status = 'planned'").run(id);

    for (const a of rec.actions) insertAction(db, id, rec.memberId, a);
    if (rec.recognition) {
      db.prepare('INSERT INTO recognitions (meeting_id, member_id, fact, impact, strength) VALUES (?, ?, ?, ?, ?)')
        .run(id, rec.memberId, rec.recognition.fact, rec.recognition.impact, rec.recognition.strength);
    }
    for (const t of rec.tags) db.prepare('INSERT INTO meeting_tags (meeting_id, tag) VALUES (?, ?)').run(id, t);
    // A recorded (done) follow-up already is the follow-up; don't add a stray planned one.
    const doneFollowUp = db.prepare("SELECT 1 FROM meetings WHERE created_from_meeting_id = ? AND status = 'done'").get(id);
    if (!doneFollowUp) {
      insertPlanned(db, { memberId: rec.memberId, type: rec.nextType, scheduledAt: rec.nextMeetingOn, createdFrom: id });
    }
    return getMeeting(db, id);
  });
}
