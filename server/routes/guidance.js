import { HttpError } from '../http.js';

export function register(router, { guidance }) {
  router.route('GET', '/api/guidance', () => {
    if (guidance === undefined) throw new HttpError(404, '교재 문구를 불러오지 못했습니다.');
    return guidance;
  });
}
