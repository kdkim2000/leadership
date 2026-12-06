import { DatabaseSync } from 'node:sqlite';
import { migrate } from './migrations.js';

export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}
