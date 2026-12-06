import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, raw, toCamel } from '../http.js';
import { todayLocal } from '../logic/dates.js';
import { getSettings } from '../repo/settings.js';
import { backupDb } from '../backup.js';
import { meetingsToCsv, meetingsToMarkdown } from '../export.js';
import { memberRowOr404, memberTimeline } from './views.js';

const projectRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SYNC_RE = /onedrive|dropbox|google drive/i;
const TABLES = [['members', 'members'], ['meetings', 'meetings'], ['actionItems', 'action_items'],
  ['recognitions', 'recognitions'], ['meetingTags', 'meeting_tags'], ['settings', 'settings']];

function backup({ deps: { db, now } }) {
  const { backupDir, backupKeep } = getSettings(db);
  const dir = path.resolve(projectRoot, backupDir);
  let file;
  try {
    file = backupDb(db, dir, backupKeep, now());
  } catch {
    throw new HttpError(500, `백업 폴더에 쓸 수 없습니다: ${dir}`);
  }
  return { path: file, syncWarning: SYNC_RE.test(dir) };
}

const compact = (d) => todayLocal(d).replaceAll('-', '');

function exportJson({ deps: { db, now } }) {
  const out = { exportedAt: now().toISOString() };
  for (const [key, table] of TABLES) out[key] = db.prepare(`SELECT * FROM ${table}`).all().map(toCamel);
  return raw(JSON.stringify(out, null, 2), {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="leadership-export-${compact(now())}.json"`,
  });
}

function exportMd({ params, deps: { db, guidance } }) {
  const row = memberRowOr404(db, params.id);
  return raw(meetingsToMarkdown(row.name, memberTimeline(db, row.id), guidance),
    { 'Content-Type': 'text/markdown; charset=utf-8' });
}

function exportCsv({ params, deps: { db, guidance } }) {
  const row = memberRowOr404(db, params.id);
  const file = `${row.name}-meetings.csv`;
  const ascii = `member-${row.id}-meetings.csv`;
  return raw(meetingsToCsv(memberTimeline(db, row.id), guidance), {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file)}`,
  });
}

export function register(router) {
  router.route('POST', '/api/backup', backup);
  router.route('GET', '/api/export.json', exportJson);
  router.route('GET', '/api/members/:id/export.md', exportMd);
  router.route('GET', '/api/members/:id/export.csv', exportCsv);
}
