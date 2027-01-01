// 첫 화면 사무실(두 테마 공용). 자리와 길은 같고 그림만 다르다. floorHtml, mountFloor는 전과 같은 인자를 받는다.
// 좌표는 도트 수. 1200x675 안에서 y는 아래로 커지고, 앞뒤 순서는 발 자리 y로 정한다.
import { extraSeats } from './pose.js';
export const DX = 59, CEIL = 96, W = 1200, H = 675;
// 책상 다섯 개. 두 명씩 앉고 모니터 뒷면이 앞을 본다. y는 손이 놓이는 높이
export const PODS = [
  { room: 'hold', x: 300, y: 356, who: ['gyeol', 'red'] }, { room: 'news', x: 600, y: 356, who: ['rumi', 'yellow'] }, { room: 'study', x: 900, y: 356, who: ['blue', 'jian'] },
  { room: 'paper', x: 450, y: 560, who: ['chaewon', 'sera'] }, { room: 'study', x: 750, y: 560, who: ['serin', 'doyun'] },
];
export const SEAT = Object.fromEntries(PODS.flatMap((p, pod) => p.who.map((w, i) => [w, { pod, side: i ? 1 : -1, x: p.x + (i ? DX : -DX), y: p.y, cx: p.x }])));
// 사람 없는 방: 누르는 자리 [x, y, w, h], 표지판 자리. 가운데 정렬이면 세 번째 값 1
const SPOT = {
  wood: { boss: { zone: [1026, 130, 174, 210], sign: [1113, 346, 1] }, meet: { zone: [0, 130, 190, 210], sign: [92, 346, 1] }, train: { zone: [6, 548, 212, 127], sign: [112, 640, 1] }, lounge: { zone: [1010, 384, 190, 206], sign: [1106, 594, 1] }, info: { zone: [0, 384, 182, 150], sign: [92, 530, 1] } },
  neon: { boss: { zone: [1012, 46, 188, 200], sign: [1106, 46, 1] }, meet: { zone: [0, 46, 190, 200], sign: [84, 46, 1] }, train: { zone: [92, 528, 146, 142], sign: [165, 529, 1] }, lounge: { zone: [1022, 300, 178, 310], sign: [1106, 396, 1] }, info: { zone: [0, 322, 172, 196], sign: [84, 470, 1] } },
};
const BOARD = { boss: [1036, 141, 132, 56, 'dark'], meet: [21, 147, 142, 48, ''], train: [15, 557, 90, 48, 'dark'] }; // 나무 사무실의 칠판과 화면
const SCREEN = [436, 66, 334, 150]; // 네온 벽 큰 화면
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const at = (x, y, z, w, h) => `--x:${x};--y:${y + CEIL}${z ? `;z-index:${z}` : ''}${w ? `;--w:${w};--h:${h}` : ''}`;
const sky3 = (c) => ['day', 'dusk'].find((k) => c?.contains(`sky-${k}`)) ?? 'night';
export const DIR = 'assets/office2/';
function sign(r, [x, y, mid], note, z, c = '') {
  return `<button class="nsign${mid ? ' mid' : ''}${c}" data-room="${r.id}" data-go="${r.chip?.go ?? r.go}" style="${at(x, y, z)}" aria-label="${esc(r.name)}, ${esc(r.sub)}${r.chip?.t ? `, ${esc(r.chip.t)}` : ''}${note && r.id !== 'boss' ? `, ${note}` : ''}"><b>${esc(r.name)}</b>${r.chip?.t ? `<i class="${r.chip.tone ?? ''}">${esc(r.chip.t)}</i>` : ''}</button>`;
}
function make(theme) {
  const neon = theme === 'neon', spot = SPOT[theme];
  function pod(p, i, by, people) {
    const r = by[p.room], rooms = PODS.filter((q) => q.room === p.room), two = rooms.length > 1 && rooms[0] !== p, fr = i > 2 ? ' front' : '';
    return `${p.who.map((w, k) => `<img class="nsit${fr}" src="assets/room/seat/${w}.webp" alt="" data-who="${w}" style="${at(p.x + (k ? DX : -DX) - 64, p.y - 112, p.y + 10)}">${extraSeats(w, at(p.x + (k ? DX : -DX) - 64, p.y - 112, p.y + 10)).replaceAll('class="nsx"', `class="nsx${fr}"`)}`).join('')}<img class="npod${fr}" src="${DIR}pod-${theme}-${i}.webp" width="232" height="112" alt="" style="${at(p.x - 116, p.y - 60, p.y + 40)}">${p.who.map((w, k) => {
      const c = people[w] ?? {}, t = c.chip?.t, x = p.x + (k ? DX : -DX);
      return `<button class="nhit" data-go="${c.go ?? r.go}" data-who="${w}" style="${at(x, p.y, p.y + 41)};--c:${c.color}" aria-label="${esc(c.name)}, ${esc(c.role)} 담당${t ? `, ${esc(c.chip.full ?? t)}` : ''}"><span class="ntag"><b>${esc(c.name)}</b><small>${esc(c.role)}</small></span></button>${t ? `<span class="nchip ${c.chip.tone ?? ''}" data-chip="${w}" style="${at(x, p.y - 108 - (k && people[p.who[0]]?.chip?.t ? 20 : 0), 1000)}">${esc(t)}</span>` : ''}`;
    }).join('')}${sign(two ? { ...r, chip: null } : r, [p.x, p.y + 61, 1], '', p.y + 62, `${fr} pod`)}`;
  }
  function floorHtml(rooms, people, boards, dir, sky = 'night') {
    const by = Object.fromEntries(rooms.map((r) => [r.id, r]));
    const empty = rooms.filter((r) => spot[r.id]).map((r) => { const s = spot[r.id], [x, y, w, h] = s.zone, b = BOARD[r.id];
      return `<button class="ngo" data-zone="${r.id}" data-go="${r.go}" style="${at(x, y, 3, w, h)}" aria-label="${esc(r.name)} 들어가기"></button>${!neon && b && boards[r.id] ? `<span class="nboard ${b[4]}" style="${at(b[0], b[1], 850, b[2], b[3])}">${boards[r.id]}</span>` : ''}${sign(r, s.sign, boards[r.id], s.sign[1] + 24)}`; }).join('');
    const zones = ['hold', 'news', 'paper', 'study'].map((id) => { const p = PODS.find((q) => q.room === id); return `<i data-zone="${id}" style="${at(p.x - 130, p.y - 130, 0, 260, 210)}"></i>`; }).join('');
    const scr = neon ? `<div class="nscreen" style="${at(SCREEN[0], SCREEN[1], 1, SCREEN[2], SCREEN[3])}"><span class="nnote">${[boards.meet, boards.train].filter(Boolean).map((b) => `<small>${b}</small>`).join('')}</span><button class="nret" data-go="${by.boss?.go ?? 'ledger'}">${boards.boss ?? ''}</button></div>` : '';
    return `<div class="nfloor sky-${sky}">${neon ? '<i class="nsky wxsky" aria-hidden="true"></i>' : ''}<img class="nbg" src="${DIR}${neon ? `stage-neon-${sky}` : 'stage-wood'}.webp" width="${neon ? 1200 : 2000}" height="${neon ? 771 : 675}" alt="" decoding="async">${scr}${zones}${PODS.map((p, i) => pod(p, i, by, people)).join('')}${empty}</div>`;
  }
  function mountFloor(scroller, win) {
    const fl = scroller.querySelector('.nfloor'), sky = sky3(win?.classList ?? fl.classList);
    fl.classList.remove('sky-day', 'sky-dusk', 'sky-night'); fl.classList.add(`sky-${sky}`);
    if (neon) {
      const bg = fl.querySelector('.nbg'), src = `${DIR}stage-neon-${sky}.webp`; if (!bg.src.endsWith(src)) bg.src = src;
      fl.style.setProperty('--wide', `url("${new URL(`${DIR}wide-neon-${sky}.webp`, document.baseURI).href}")`); // 큰 화면에서만 받는다
      const scr = fl.querySelector('.nscreen'), bd = win?.querySelector('.oboard'), wx = win?.querySelector('.owx'); if (wx) scr.prepend(wx); if (bd) scr.prepend(bd);
    } else scroller.addEventListener('scroll', () => win?.style.setProperty('--sx', `${Math.round(-scroller.scrollLeft * 0.35)}px`), { passive: true });
    const to = (x, smooth) => scroller.scrollTo({ left: x, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }), mid = () => (scroller.scrollWidth - scroller.clientWidth) / 2;
    to(mid());
    return (id) => { const r = scroller.querySelector(`[data-zone="${id}"]`); to(r ? r.offsetLeft - (scroller.clientWidth - r.offsetWidth) / 2 : mid(), true); };
  }
  return { floorHtml, mountFloor };
}
export const wood = make('wood'), neon = make('neon');
// 시간대가 바뀌면 부른다: 창밖과 네온 바탕 그림을 새 시간대로 바꾼다
export function setSky(office, sky) {
  for (const e of office.querySelectorAll('.owin,.nfloor')) { e.classList.remove('sky-day', 'sky-dusk', 'sky-night'); e.classList.add(`sky-${sky}`); }
  if (office.dataset.theme !== 'neon') return; const fl = office.querySelector('.nfloor');
  fl.querySelector('.nbg').src = `${DIR}stage-neon-${sky}.webp`; fl.style.setProperty('--wide', `url("${new URL(`${DIR}wide-neon-${sky}.webp`, document.baseURI).href}")`);
}
export const WX = ['clear', 'cloud', 'rain', 'snow', 'fog'];
export function setWeather(office, kind) { for (const k of WX) office.classList.toggle(`wx-${k}`, k === (WX.includes(kind) ? kind : 'clear')); office.querySelector('.owin')?.classList.remove('rain'); }
// 서울 시각으로 낮·저녁·밤. 해 뜨는 때와 지는 때(ms)를 알면 그것을 쓰고, 모르면 달마다 어림한 값을 쓴다
const SUN = [[7.7, 17.5], [7.3, 18.1], [6.7, 18.6], [5.9, 19.0], [5.4, 19.5], [5.2, 19.9], [5.4, 19.8], [5.8, 19.3], [6.2, 18.6], [6.7, 17.9], [7.2, 17.4], [7.6, 17.2]];
export function seoulSky(now = Date.now(), rise, set) {
  const d = new Date(now + 9 * 36e5), day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 36e5, [a, b] = SUN[d.getUTCMonth()]; rise ??= day + a * 36e5; set ??= day + b * 36e5;
  return now >= rise + 20 * 6e4 && now < set - 40 * 6e4 ? 'day' : now >= rise - 30 * 6e4 && now < set + 35 * 6e4 ? 'dusk' : 'night';
}
// Open-Meteo weather_code를 그림 이름으로
export const wxOf = (code) => (code == null ? 'clear' : code <= 1 ? 'clear' : code <= 3 ? 'cloud' : code === 45 || code === 48 ? 'fog' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : code >= 51 ? 'rain' : 'cloud');
