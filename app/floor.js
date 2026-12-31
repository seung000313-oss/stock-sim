// 첫 화면 사무실 한 층. office.js의 방 카드 대신 floorHtml(...)을 넣고 mountFloor(...)를 부르면 된다.
// 그림 바꾸기: 같은 이름의 webp를 덮어쓰고, 크기나 자리가 다르면 layout.js 숫자만 고친다.
import { LAYOUT } from './floor-layout.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pos = (x, y) => `--x:${x};--y:${y}`;
// r: ROOMS 항목, people: {id: {name, role, color, chip:{t,tone}, go, away}}, board: 방 안 칠판·화면에 띄울 HTML, dir: 그림 폴더
export function roomArt(r, people = {}, board = '', dir = 'assets/room/') {
  const m = LAYOUT.rooms[r.id], [w, h] = m.size;
  const img = (f, c = '') => `<img class="${c}" src="${dir}${f}.webp" width="${w}" height="${h}" alt="" decoding="async">`;
  const seats = m.seats.map((s) => { const p = people[s.who] ?? {}; return `<img class="rsit" src="${dir}seat/${s.who}.webp" alt="" style="${pos(...s.img)};--crop:${s.crop}">`; }).join('');
  // 이웃 자리에도 머리 위 표시가 있으면 한 칸 위로 올려 겹치지 않게 한다
  const hit = m.seats.map((s, i) => { const p = people[s.who] ?? {}, up = i % 2 === 1 && people[m.seats[i - 1].who]?.chip?.t ? 20 : 0; return `<button class="rhit" data-go="${p.go ?? r.go}" data-who="${s.who}" style="${pos(s.x, s.tag[1])};--c:${p.color}" aria-label="${esc(p.name)}, ${esc(p.role)} 담당${p.chip?.t ? `, ${esc(p.chip.full ?? p.chip.t)}` : ''}"><span class="rtag"><b>${esc(p.name)}</b><small>${esc(p.role)}</small></span></button>${p.chip?.t ? `<span class="rchip ${p.chip.tone ?? ''}" style="${pos(s.chip[0], s.chip[1] - up)}">${esc(p.chip.t)}</span>` : ''}`; }).join('');
  const b = m.board && board ? `<span class="rboard ${m.board.tone}" style="${pos(m.board.rect[0], m.board.rect[1])};--w:${m.board.rect[2]};--h:${m.board.rect[3]}">${board}</span>` : '';
  const body = `<span class="rin">${m.extra ? img(`room-${r.id}-extra`, 'rextra') : ''}${img(`room-${r.id}`)}${seats}${m.front ? img(`room-${r.id}-front`, 'rfront') : ''}${b}${m.seats.length ? hit : ''}</span>`;
  const sub = r.sub ? `<small>${esc(r.sub)}</small>` : '', st = r.chip?.t ? `<i class="${r.chip.tone ?? ''}">${esc(r.chip.t)}</i>` : '';
  const sign = `<button class="rsign" data-go="${r.chip?.go ?? r.go}" aria-label="${esc(r.name)}, ${esc(r.sub)}${r.chip?.t ? `, ${esc(r.chip.t)}` : ''}"><b>${esc(r.name)}</b>${sub}${st}</button>`;
  return `<section class="rart ${w > 400 ? 'wide' : 'small'} r-${r.id}" data-zone="${r.id}">${m.seats.length ? `<div class="rclip">${body}</div>` : `<button class="rgo" data-go="${r.go}" aria-label="${esc(r.name)} 들어가기">${body}</button>`}${sign}</section>`;
}
// 한 층 전체: 벽과 바닥은 층이 함께 쓰고, 방은 가구와 러그로만 나눈다. '|' 유리 칸막이, '#' 앞쪽으로 나가는 길
export const PLAN = [['boss', '|', 'hold', 'study', '|', 'meet'], ['lounge', 'news', '#', 'paper', 'train', 'info']];
export function floorHtml(rooms, people, boards, dir) {
  const by = Object.fromEntries(rooms.map((r) => [r.id, r]));
  const row = (list, c) => `<div class="rrow ${c}">${list.map((k) => (k === '|' ? '<i class="rglass"></i>' : k === '#' ? '<i class="rpass"></i>' : roomArt(by[k], people, boards[k], dir))).join('')}</div>`;
  return `<div class="rfloor">${row(PLAN[0], 'up')}<i class="rhall" aria-hidden="true"></i>${row(PLAN[1], 'down')}</div>`;
}
// 옆으로 밀 때 창밖이 조금 느리게 따라온다. 구역 단추는 그 방을 가운데로 옮긴다
export function mountFloor(scroller, win) {
  scroller.addEventListener('scroll', () => win?.style.setProperty('--sx', `${Math.round(-scroller.scrollLeft * 0.35)}px`), { passive: true });
  return (id) => { const r = scroller.querySelector(`[data-zone="${id}"]`); scroller.scrollTo({ left: r ? r.offsetLeft - (scroller.clientWidth - r.offsetWidth) / 2 : 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
}
