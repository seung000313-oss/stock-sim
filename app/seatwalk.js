// 첫 화면에서 한두 명이 가끔 자리에서 일어나 복도로 다른 방에 다녀오는 움직임. 두 테마가 같이 쓴다.
// 그림 형식: assets/walk/<인물>.webp 한 장에 4열 3줄. 줄 0 아래로(앞모습), 줄 1 위로(뒷모습), 줄 2 오른쪽(왼쪽은 좌우 반전). 열은 걸음 네 칸.
// 길: 테마 모듈의 walkRoute(floor, who, to)가 [x, y] 점 목록(층 요소 왼쪽 위 기준 px, 발 위치)을 준다. 없으면 걷지 않는다.
// 걷는 동안 이름표와 머리 위 표시(.rhit, .nhit)는 자리에 남아 그대로 누를 수 있다.
const span = (a, b) => a + Math.random() * (b - a);
const SPEED = 46, STEP = 125; // 초당 px(배율 1 기준), 걸음 칸 바뀌는 간격(ms)
export function seatWalk(floor, { route, rooms = [], max = matchMedia('(max-width: 899px)').matches ? 1 : 2, dir = 'assets/walk/' } = {}) {
  if (!route || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const sits = [...floor.querySelectorAll('img.rsit, img.nsit')].map((img) => ({ img, who: img.src.match(/seat\/([a-z]+)\.webp/)?.[1] })).filter((s) => s.who);
  const walking = new Map(); let next = performance.now() + span(9000, 16000), raf = 0, last = 0, stopped = false;
  const k = () => Number(getComputedStyle(floor).getPropertyValue('--k')) || 1;
  function start(s) {
    const to = rooms.filter((r) => !s.img.closest(`[data-zone="${r}"]`))[Math.floor(Math.random() * Math.max(1, rooms.length - 1))];
    const go = route(floor, s.who, to); if (!go?.length) return;
    const path = [...go, ...go.slice(0, -1).reverse()];
    const el = document.createElement('span'); el.className = 'swalk'; el.setAttribute('aria-hidden', 'true'); // 누르기는 자리의 이름표와 머리 위 표시가 맡는다(걷는 사람은 누르기를 가리지 않게 통과시킨다)
    el.style.backgroundImage = `url("${dir}${s.who}.webp")`; floor.append(el);
    const img = new Image(); img.src = `${dir}${s.who}.webp`;
    img.decode().then(() => { if (stopped) return el.remove(); el.style.setProperty('--cw', img.naturalWidth / 4); el.style.setProperty('--ch', img.naturalHeight / 3); s.img.classList.add('away'); walking.set(s.who, { s, el, path, i: 0, t: 0, pause: span(1800, 3200), f: 0, ft: 0 }); }).catch(() => el.remove());
  }
  function done(w) { w.el.remove(); w.s.img.classList.remove('away'); walking.delete(w.s.who); }
  function frame(now) {
    raf = requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
    const dt = Math.min(64, now - (last || now)); last = now; const kk = k();
    if (walking.size < max && now > next) { next = now + span(14000, 26000); const free = sits.filter((s) => !walking.has(s.who) && !s.img.classList.contains('away')); if (free.length) start(free[Math.floor(Math.random() * free.length)]); }
    for (const w of walking.values()) {
      const a = w.path[w.i], b = w.path[w.i + 1]; if (!b) { done(w); continue; }
      if (w.i === Math.floor(w.path.length / 2) - 1 && w.t === 0 && w.pause > 0) { w.pause -= dt; w.f = 0; place(w, a, b, true); continue; } // 다른 방 앞에서 잠깐 선다
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; w.t += (SPEED * kk * dt / 1000) / len; if (w.t >= 1) { w.i++; w.t = 0; }
      w.ft += dt; if (w.ft > STEP) { w.ft = 0; w.f = (w.f + 1) % 4; } place(w, a, b, false);
    }
  }
  function place(w, a, b, still) {
    const x = a[0] + (b[0] - a[0]) * w.t, y = a[1] + (b[1] - a[1]) * w.t, dx = b[0] - a[0], dy = b[1] - a[1];
    const row = Math.abs(dx) > Math.abs(dy) ? 2 : dy > 0 ? 0 : 1, flip = row === 2 && dx < 0;
    w.el.style.cssText += `;--x:${x}px;--y:${y}px;--row:${row};--col:${still ? 1 : w.f};--flip:${flip ? -1 : 1}`;
  }
  raf = requestAnimationFrame(frame);
  return () => { stopped = true; cancelAnimationFrame(raf); for (const w of [...walking.values()]) done(w); };
}
// 나무 사무실 길: 자리 아래 → 복도 가운데 → 가고 싶은 방 앞까지 복도를 따라 → 그 방 쪽으로 반 걸음
export function woodRoute(floor, who, to) {
  const f = floor.getBoundingClientRect(), hall = floor.querySelector('.rhall')?.getBoundingClientRect(), sit = floor.querySelector(`img.rsit[src*="seat/${who}.webp"]`)?.getBoundingClientRect(), room = floor.querySelector(`[data-zone="${to}"]`)?.getBoundingClientRect();
  if (!hall || !sit || !room) return null;
  const sx = sit.left + sit.width / 2 - f.left, hy = hall.top + hall.height / 2 - f.top, up = sit.top + sit.height / 2 < hall.top, tx = room.left + room.width / 2 - f.left, toUp = room.bottom <= hall.top + 1;
  const sy = up ? hall.top - f.top - 4 : sit.top - f.top + sit.height * 0.55; // 위 줄은 책상 앞(복도 바로 위), 아래 줄은 책상 옆에서 일어난다
  return [[sx, sy], [sx, hy], [tx, hy], [tx, hy + (toUp ? -18 : 18)]];
}
