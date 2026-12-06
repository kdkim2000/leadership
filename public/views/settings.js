import { h } from '../lib/dom.js';

// 설정 화면은 아직 없습니다. 메뉴에서는 숨겨져 있고, 주소로 직접 들어온 경우를 위한 안내만 둡니다.
export function render() {
  return h('section', null,
    h('h1', null, '설정'),
    h('p', null, '설정 화면은 아직 만들지 않았습니다. 부서원별 주기는 부서원 상세 화면에서 바꿀 수 있습니다.'),
    h('p', null, h('a', { href: '/api/export.json', download: 'leadership-export.json' }, '전체 내보내기(JSON)')));
}
