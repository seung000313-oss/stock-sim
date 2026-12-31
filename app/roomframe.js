// 방 안 화면 틀. 어느 방이든 이 틀 하나에 방 번호만 바꿔 쓴다. 글과 표가 있는 화면은 그대로 두고 둘레만 꾸민다.
// 휴대폰: 위쪽에 방 풍경 띠, PC: 왼쪽에 방 풍경 기둥. 그림은 첫 화면 것을 다시 써서 새로 받는 것이 없다.
import { roomArt } from './floor.js';
import { floorHtml as neonFloor } from './floor-neon.js';
import { seatMotion } from './seatmotion.js';
const NAME = { boss: '대표실', hold: '장부실', study: '분석실', meet: '회의실', news: '시황실', paper: '모의 매매석', train: '훈련실', lounge: '휴게실', info: '안내 데스크' };
const ORDER = ['boss', 'hold', 'study', 'meet', 'news', 'paper', 'train', 'lounge', 'info'];
// 화면 주소가 어느 방인지. 장부는 제안·관심이 분석실, 나머지가 장부실. 여기 없는 화면(문제 풀이, 이야기, 메뉴, 설정)은 풍경 없이 색과 틀만 맞춘다
let last = ''; // 대표실과 시황실은 같은 화면(today)을 쓰므로, 마지막에 누른 방으로 가른다
export function roomOf(at) {
  const [k, v = ''] = at.split(':');
  if (k === 'ledger') return !v || v === 'advise' || v === 'watch' ? 'study' : 'hold';
  if (k === 'today') return last === 'news' ? 'news' : 'boss';
  return { check: 'study', review: 'meet', paper: 'paper', home: 'train', sub: 'train', tales: 'lounge', people: 'lounge', who: 'lounge', guide: 'info', dex: 'info', con: 'info' }[k] ?? '';
}
const FOCUS = { hold: [388, 496], study: [811, 496], news: [469, 696], paper: [838, 696], train: [201, 768], meet: [100, 346], boss: [1100, 346], lounge: [1100, 652], info: [90, 630] }; // 네온 그림에서 볼 곳: 가운데 x, 띠의 아래 끝 y
let still = () => {}, seen = null;
const CLS = ['rf', 'rf-lite', 'rf-hub', 'rf-neon', 'rf-wood'];
function clear(app) { still(); still = () => {}; app.closest('#frame').classList.remove(...CLS); app.querySelectorAll('.rscene,.rzones').forEach((e) => e.remove()); }
function dress(app, { at, theme, sky, rooms, people }) {
  clear(app); const f = app.closest('#frame'), page = app.querySelector(':scope > .page, :scope > .home'), id = page ? roomOf(at) : '';
  if (page?.classList.contains('p-office')) return f.classList.add('rf-hub', `rf-${theme}`); // 첫 화면은 위쪽 막대 색만 맞춘다
  if (!id) return f.classList.add('rf', 'rf-lite', `rf-${theme}`);
  f.classList.add('rf', `rf-${theme}`); const r = rooms.find((x) => x.id === id), quiet = Object.fromEntries(Object.entries(people).map(([k, p]) => [k, { ...p, chip: null }]));
  const [fx, fy] = FOCUS[id], el = document.createElement('div'); el.className = `rscene rs-${theme} th-${theme} rsr-${id}`; el.setAttribute('aria-hidden', 'true'); el.inert = true; el.style.cssText = `--fx:${fx};--fy:${fy}`;
  el.innerHTML = theme === 'neon' ? `<div class="rsn">${neonFloor(rooms.map((x) => ({ ...x, chip: null })), quiet, {}, 'assets/room-neon/', sky)}</div>` : `<div class="owin sky-${sky}"></div><div class="rfloor">${roomArt({ ...r, chip: null }, quiet, '', 'assets/room/')}</div>`;
  if (theme === 'neon') el.querySelector('.nfloor').style.backgroundImage = `url("${new URL(`assets/room-neon/side-${sky}.webp`, document.baseURI).href}")`;
  app.prepend(el); still = seatMotion(el);
  const h = document.querySelector('#ttl h1'); if (h && (at === r.go || at.startsWith('ledger'))) h.textContent = NAME[id]; // 더 들어간 화면은 원래 제목을 둔다
  const z = document.createElement('nav'); z.className = 'ozones rzones'; z.setAttribute('aria-label', '구역');
  z.innerHTML = `<button data-go="hub">전체</button>${ORDER.map((k) => `<button data-room="${k}" data-go="${rooms.find((x) => x.id === k).go}"${k === id ? ' class="on" aria-current="page"' : ''}>${NAME[k]}</button>`).join('')}`;
  app.append(z); app.style.setProperty('--zb', `${z.offsetHeight}px`); const on = z.querySelector('.on'); z.scrollLeft = on.offsetLeft - (z.clientWidth - on.offsetWidth) / 2;
}
// 화면이 바뀌는 곳이 여러 군데라, #app의 바로 아래 내용이 새로 그려질 때마다 한 번에 꾸민다. now()는 { at, theme, sky, rooms, people }
export function watchRooms(app, now) {
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-go]'); if (!b) return; const who = b.dataset.who; last = b.dataset.room ?? (who ? now().rooms.find((r) => r.desks?.includes(who))?.id : b.closest('[data-zone]')?.dataset.zone) ?? ''; }, true);
  const run = () => { const m = app.firstElementChild?.classList.contains('rscene') ? app.children[1] : app.firstElementChild; if (m && m === seen && app.querySelector(':scope > .rscene, :scope > .p-office')) return; seen = m; dress(app, now()); };
  new MutationObserver((l) => { if (l.some((x) => [...x.addedNodes, ...x.removedNodes].some((n) => n.nodeType === 1 && !n.matches('.rscene,.rzones,.cover,.start')))) run(); }).observe(app, { childList: true });
}
