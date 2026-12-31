// 테마 '네온 관제실'. floor.js와 같은 인자를 받는 floorHtml, mountFloor. 그림 한 장 위에 인물과 단추를 얹는다.
import { NEON } from './floor-neon-layout.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pos = (x, y, w, h) => `--x:${x};--y:${y + NEON.ceil}${w ? `;--w:${w};--h:${h}` : ''}`;
function room(r, people, note) {
  const m = NEON.rooms[r.id], [zx, zy] = m.zone, rel = (x, y) => `--x:${x - zx};--y:${y - zy}`;
  const hit = m.seats.map((s, i) => {
    const p = people[s.who] ?? {}, up = i % 2 === 1 && people[m.seats[i - 1].who]?.chip?.t ? 20 : 0;
    return `<button class="nhit" data-go="${p.go ?? r.go}" data-who="${s.who}" style="${rel(s.x, s.y)};--c:${p.color}" aria-label="${esc(p.name)}, ${esc(p.role)} 담당${p.chip?.t ? `, ${esc(p.chip.full ?? p.chip.t)}` : ''}"><span class="ntag"><b>${esc(p.name)}</b><small>${esc(p.role)}</small></span></button>${p.chip?.t ? `<span class="nchip ${p.chip.tone ?? ''}" style="${rel(s.x, s.y - 105 + s.top - up)}">${esc(p.chip.t)}</span>` : ''}`;
  }).join('');
  const st = r.chip?.t ? `<i class="${r.chip.tone ?? ''}">${esc(r.chip.t)}</i>` : '';
  const go = m.seats.length ? '' : `<button class="ngo" data-go="${r.go}" aria-label="${esc(r.name)} 들어가기"></button>`;
  return `<section class="nroom n-${r.id}" data-zone="${r.id}" style="${pos(...m.zone)}">${go}${hit}<button class="nsign" data-go="${r.chip?.go ?? r.go}" style="${rel(...m.sign)}" aria-label="${esc(r.name)}, ${esc(r.sub)}${r.chip?.t ? `, ${esc(r.chip.t)}` : ''}${note && r.id !== 'boss' ? `, ${note}` : ''}"><b>${esc(r.name)}</b>${st}</button></section>`;
}
export function floorHtml(rooms, people, boards, dir, sky = 'night') { // sky를 미리 받으면 낮에도 그림을 한 번만 받는다
  const [w, h] = NEON.size, seats = Object.values(NEON.rooms).flatMap((m) => m.seats), boss = rooms.find((r) => r.id === 'boss');
  const img = (c, f) => `<img class="${c}" src="${dir}${f}.webp" width="${w}" height="${h}" alt="" decoding="async">`;
  return `<div class="nfloor" data-dir="${dir}">${img('nbg', `office-${sky}`)}${seats.map((s) => `<img class="nsit" src="${dir}seat/${s.who}.webp" alt="" data-who="${s.who}" style="${pos(s.x - 64, s.y - 110)}">`).join('')}${img('nfront', `office-front-${sky}`)}${img('npods', `office-pods-${sky}`)}
  <div class="nscreen" style="${pos(...NEON.screen)}"><span class="nnote">${[boards.meet, boards.train].filter(Boolean).map((b) => `<small>${b}</small>`).join('')}</span><button class="nret" data-go="${boss?.go ?? 'ledger'}">${boards.boss ?? ''}</button></div>${rooms.map((r) => room(r, people, boards[r.id])).join('')}</div>`;
}
// 전광판(.oboard)과 날씨를 벽 큰 화면으로 옮기고, 창밖 시간대(.owin의 sky-*)에 맞는 그림을 고른다
export function mountFloor(scroller, win) {
  const fl = scroller.querySelector('.nfloor'), sky = ['day', 'dusk'].find((k) => win?.classList.contains(`sky-${k}`)) ?? 'night', dir = fl.dataset.dir;
  const bg = fl.querySelector('.nbg'), src = `${dir}office-${sky}.webp`; if (!bg.src.endsWith(src)) { bg.src = src; fl.querySelector('.nfront').src = `${dir}office-front-${sky}.webp`; fl.querySelector('.npods').src = `${dir}office-pods-${sky}.webp`; }
  fl.style.backgroundImage = `url("${new URL(`${dir}side-${sky}.webp`, document.baseURI).href}")`;
  const scr = fl.querySelector('.nscreen'), bd = win?.querySelector('.oboard'), wx = win?.querySelector('.owx'); if (wx) scr.prepend(wx); if (bd) scr.prepend(bd);
  const to = (x, smooth) => scroller.scrollTo({ left: x, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }), mid = () => (scroller.scrollWidth - scroller.clientWidth) / 2;
  to(mid()); // 처음에는 큰 화면이 가운데 보인다
  return (id) => { const r = scroller.querySelector(`[data-zone="${id}"]`); to(r ? r.offsetLeft - (scroller.clientWidth - r.offsetWidth) / 2 : mid(), true); };
}
