// Each migration runs once; applied version is tracked with PRAGMA user_version.
const migrations = [
  `
  CREATE TABLE members (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    initials TEXT NOT NULL DEFAULT '',
    memo TEXT NOT NULL DEFAULT '',
    joined_on TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    quick_interval_days INTEGER,
    checkin_interval_days INTEGER NOT NULL DEFAULT 14,
    review_interval_days INTEGER NOT NULL DEFAULT 90
  );
  CREATE TABLE meetings (
    id INTEGER PRIMARY KEY,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','done','skipped')),
    scheduled_at TEXT NOT NULL,
    held_on TEXT,
    location TEXT NOT NULL DEFAULT '',
    created_from_meeting_id INTEGER REFERENCES meetings(id) ON DELETE SET NULL,
    prep_materials TEXT NOT NULL DEFAULT '',
    prep_observation TEXT NOT NULL DEFAULT '',
    open_purpose TEXT NOT NULL DEFAULT '',
    open_not_eval TEXT NOT NULL DEFAULT '',
    open_expected TEXT NOT NULL DEFAULT '',
    prep_rec_fact TEXT NOT NULL DEFAULT '',
    prep_rec_impact TEXT NOT NULL DEFAULT '',
    prep_rec_strength TEXT NOT NULL DEFAULT '',
    growth_q1 TEXT NOT NULL DEFAULT '',
    growth_q2 TEXT NOT NULL DEFAULT '',
    expected_reaction TEXT NOT NULL DEFAULT '',
    avoid_checked TEXT NOT NULL DEFAULT '[]',
    heard_core TEXT NOT NULL DEFAULT '',
    new_insight TEXT NOT NULL DEFAULT '',
    next_tweak TEXT NOT NULL DEFAULT '',
    next_meeting_on TEXT
  );
  CREATE INDEX idx_meetings_member ON meetings(member_id);
  CREATE TABLE action_items (
    id INTEGER PRIMARY KEY,
    meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    owner TEXT NOT NULL CHECK (owner IN ('member','me')),
    what TEXT NOT NULL,
    due_on TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled'))
  );
  CREATE TABLE recognitions (
    id INTEGER PRIMARY KEY,
    meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    fact TEXT NOT NULL DEFAULT '',
    impact TEXT NOT NULL DEFAULT '',
    strength TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE meeting_tags (
    id INTEGER PRIMARY KEY,
    meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    tag TEXT NOT NULL
  );
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );
  `,
];

export function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < migrations.length; v++) {
    db.exec('BEGIN');
    try {
      db.exec(migrations[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}
