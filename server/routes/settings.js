import { HttpError } from '../http.js';
import { SETTING_DEFAULTS, getSettings, saveSettings } from '../repo/settings.js';

const isPosInt = (v) => Number.isInteger(v) && v > 0;

function validate(key, v) {
  if (key === 'backupDir') {
    if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, '백업 폴더를 입력하세요.');
    return v.trim();
  }
  if (key === 'defaultQuickDays' && v === null) return null;
  if (!isPosInt(v)) throw new HttpError(400, `${key} 값은 1 이상의 정수여야 합니다.`);
  return v;
}

export function register(router, { db }) {
  router.route('GET', '/api/settings', () => getSettings(db));
  router.route('PUT', '/api/settings', ({ body }) => {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw new HttpError(400, '설정 값을 객체로 보내세요.');
    }
    const patch = {};
    for (const key of Object.keys(SETTING_DEFAULTS)) {
      if (key in body) patch[key] = validate(key, body[key]);
    }
    return saveSettings(db, patch);
  });
}
