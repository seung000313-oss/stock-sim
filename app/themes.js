// 첫 화면 테마 두 가지. 메뉴, 담당, 자료, 단추 이름은 같고 그림과 자리만 다르다. 저장값은 id('wood' | 'neon')
import * as wood from './floor.js';
import * as neon from './floor-neon.js';
export const THEMES = {
  wood: { id: 'wood', name: '나무 사무실', sub: '따뜻한 나무 책상과 넓은 창', dir: 'assets/room/', thumb: 'assets/theme/wood.webp', floorHtml: wood.floorHtml, mountFloor: wood.mountFloor },
  neon: { id: 'neon', name: '네온 관제실', sub: '벽 큰 화면과 도시 풍경', dir: 'assets/room-neon/', thumb: 'assets/theme/neon.webp', floorHtml: neon.floorHtml, mountFloor: neon.mountFloor },
};
export const themeOf = (id) => THEMES[id] ?? THEMES.wood;
// 고르는 작은 화면. 단추의 data-theme-pick을 받아 저장하고 첫 화면을 다시 그리면 된다
export function pickerHtml(now = 'wood') {
  return `<div class="tpick" role="radiogroup" aria-label="첫 화면 테마"><h2>첫 화면 테마</h2><p>그림과 자리만 바뀌고 장부와 기록은 그대로예요.</p><div class="tlist">${Object.values(THEMES).map((t) => `<button class="tcard" role="radio" aria-checked="${t.id === themeOf(now).id}" data-theme-pick="${t.id}"><img src="${t.thumb}" width="320" height="180" alt=""><span><b>${t.name}</b><small>${t.sub}</small></span><i aria-hidden="true">${t.id === themeOf(now).id ? '쓰는 중' : '고르기'}</i></button>`).join('')}</div></div>`;
}
