export const SETTING_DEFAULTS = {
  cadenceGraceDays: 7,
  recognitionWindow: 3,
  tagRepeat: 3,
  backupKeep: 14,
  backupDir: 'data/backups',
  defaultCheckinDays: 30,
  defaultReviewDays: 90,
  defaultQuickDays: null,
};

export function getSettings(db) {
  const out = { ...SETTING_DEFAULTS };
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    if (key in out && value !== null) out[key] = JSON.parse(value);
  }
  return out;
}

export function saveSettings(db, patch) {
  const stmt = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );
  db.exec('BEGIN');
  try {
    for (const [k, v] of Object.entries(patch)) stmt.run(k, JSON.stringify(v));
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return getSettings(db);
}
