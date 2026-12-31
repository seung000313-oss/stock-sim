// 첫 화면 걷기. 한 번에 한 명이 자리에서 일어나 다른 방에 갔다가 돌아온다. 두 테마가 같이 쓴다.
// 그림: assets/walk/<인물>.webp, 112x160 칸 4열 3행(앞, 뒤, 오른쪽 옆). 왼쪽 옆모습은 뒤집어 쓰므로, 한쪽에만 있는 물건이 없는 인물만 걷는다.
const CW = 112, CH = 160, SPEED = 92, STEP = { side: 15, up: 11 };
const wait = (s, dir = 'front') => ({ wait: s, dir });
// 좌표는 도트 수. 나무: 방 그림(320 높이) 안의 자리, 네온: 배경 그림(천장 96칸 뺀 값). at은 앞뒤 순서를 정하는 자리
const TRIPS = {
  wood: [
    { who: 'jian', say: '커피 한 잔 하고 올게요.', from: ['study', 360], path: [['study', 'back', 544, 262], ['study', 'back', 544, 294], ['top', '', 'study', 544, 'hall'], ['top', '', 'lounge', 270, 'hall'], ['top', '', 'lounge', 270, 'in'], ['lounge', 'back', 270, 246], ['lounge', 'front', 258, 264], wait(2.6, 'back')] },
    { who: 'doyun', say: '머리 좀 식히고 오죠.', from: ['news', 472], path: [['news', 'back', 556, 262], ['top', '', 'news', 556, 'hall'], ['top', '', 'train', 271, 'hall'], ['top', '', 'train', 271, 'in'], ['train', 'back', 271, 252], ['train', 'front', 252, 268], wait(2.8, 'back')] },
  ],
  neon: [
    { who: 'jian', say: '커피 한 잔 하고 올게요.', from: ['study', 811], path: [['back', 1008, 394], ['mid', 1002, 402], ['top', 986, 424], ['top', 986, 482], ['top', 1026, 540], wait(2.6, 'side')] },
    { who: 'doyun', say: '머리 좀 식히고 오죠.', from: ['news', 581], path: [['back', 708, 579], ['mid', 708, 598], ['top', 708, 668], ['top', 200, 668], wait(2.8, 'back')] },
  ],
};
export function mountWalk(floor, theme, { dir = 'assets/walk/', gap = [16, 30], auto = true } = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const neon = theme === 'neon', trips = TRIPS[theme] ?? [], base = floor.querySelector(neon ? '.nfloor' : '.rfloor'); if (!base) return () => {};
  const k = () => (neon ? parseFloat(getComputedStyle(floor).getPropertyValue('--k')) || 1 : 1);
  const rectIn = (e, box) => { const a = e.getBoundingClientRect(), b = box.getBoundingClientRect(), z = b.width / box.offsetWidth || 1; return [(a.left - b.left) / z, (a.top - b.top) / z]; };
  const rin = (id) => floor.querySelector(`.r-${id} .rin`);
  // 한 점을 바탕(층 전체)의 화면 좌표와 들어갈 자리로 바꾼다
  function spot(p) {
    const f = k();
    if (neon) { const [x0, y0] = rectIn(base.querySelector('.nbg'), base); return { x: x0 + p[1] * f, y: y0 + (p[2] + 96) * f, lay: p[0] }; }
    const top = p[0] === 'top', id = top ? p[2] : p[0], [x, y] = top ? p.slice(3) : p.slice(2), [x0, y0] = rectIn(rin(id), base); const h = base.querySelector('.rhall'), hy = rectIn(h, base)[1], Y = y === 'hall' ? hy + 28 : y === 'in' ? hy + h.offsetHeight + 156 : y0 + y; return { x: x0 + x, y: Y, lay: top ? 'top' : `${id}:${p[1]}` };
  }
  function place(el, lay) {
    if (el.dataset.lay === lay) return; el.dataset.lay = lay;
    if (neon) { const ref = { back: base.querySelector('.nsit'), mid: base.querySelector('.npods'), top: base.querySelector('.nscreen') }[lay]; ref.before(el); return; }
    if (lay === 'top') { base.append(el); return; }
    const [id, d] = lay.split(':'), r = rin(id); if (d === 'back') { const s = r.querySelector('.rsit') ?? r.querySelector('img:not(.rextra)'); s.before(el); } else r.append(el);
  }
  // 나무 사무실에서는 복도를 지날 때 이름표와 알림이 가려지지 않게 똑같은 것을 위에 하나 더 얹는다
  let labels = []; const cover = (on) => {
    labels.forEach((e) => e.remove()); labels = []; if (!on || neon) return;
    for (const e of base.querySelectorAll('.rtag,.rchip,.rsign,.rboard')) { const c = e.cloneNode(true), [x, y] = rectIn(e, base); c.classList.add('wlabel'); [...e.children].forEach((m, i) => { if (getComputedStyle(m).display === 'none') c.children[i].style.display = 'none'; }); c.setAttribute('aria-hidden', 'true'); c.tabIndex = -1; c.style.cssText = `left:${x}px;top:${y}px;width:${e.offsetWidth}px;height:${e.offsetHeight}px;--c:${getComputedStyle(e).getPropertyValue('--c')}`; base.append(c); labels.push(c); }
  };
  let run = null, stopAll = false, next = 0, turn = 0;
  function start(trip) {
    const seat = [...floor.querySelectorAll('.rsit,.nsit')].find((i) => i.src.includes(`/${trip.who}.webp`)); if (!seat) return;
    const s0 = neon ? spot(['back', trip.from[1], trip.from[0] === 'study' ? 394 : 579]) : spot([trip.from[0], 'back', trip.from[1], 262]);
    const go = trip.path.map((p) => (Array.isArray(p) ? spot(p) : p)), pts = go.filter((p) => !p.wait), stay = go.find((p) => p.wait), legs = [], f = k(), add = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) / f; legs.push({ a, b, len, t: len / SPEED, dir: Math.abs(dx) > Math.abs(dy) * 1.1 ? 'side' : dy < 0 ? 'back' : 'front', flip: dx < 0 }); };
    legs.push({ a: s0, b: s0, t: 0.7, dir: 'front' }); let c = s0; for (const p of pts) { add(c, p); c = p; } legs.push({ a: c, b: c, t: stay.wait, dir: stay.dir }); for (const p of [...pts].reverse().slice(1)) { const q = { ...p, lay: c.lay }; add(c, p); legs.at(-1).lay = c.lay === 'top' || p.lay === 'top' ? 'top' : c.lay; c = p; } add(c, s0); legs.push({ a: s0, b: s0, t: 0.5, dir: 'front' });
    // 갈 때는 도착할 자리, 올 때는 떠나는 자리의 앞뒤 순서를 쓴다
    const mid = pts.length + 1; legs.forEach((l, i) => { l.lay = i <= mid ? l.b.lay : l.a.lay; });
    const el = document.createElement('i'); el.className = 'walker'; el.setAttribute('aria-hidden', 'true'); el.style.backgroundImage = `url("${new URL(`${dir}${trip.who}.webp`, document.baseURI).href}")`;
    seat.dataset.away = '1'; seat.style.visibility = 'hidden'; cover(true); if (!neon) base.classList.add('walking');
    const set = document.createElement('i'); set.className = 'whead'; set.setAttribute('aria-hidden', 'true'); place(set, neon ? 'mid' : 'top'); set.style.left = `${s0.x - 14 * f}px`; set.style.top = `${s0.y - (neon ? 38 : 42) * f}px`;
    const say = document.createElement('span'); say.className = 'wsay'; say.setAttribute('aria-hidden', 'true'); say.textContent = trip.say; base.append(say); say.style.left = `${s0.x}px`; say.style.top = `${s0.y - (CH + 6) * f}px`;
    run = { el, set, say, seat, legs, t: 0, dist: 0 }; draw(0);
  }
  function end() { if (!run) return; run.el.remove(); run.set.remove(); run.say.remove(); run.seat.style.visibility = ''; delete run.seat.dataset.away; cover(false); base.classList.remove('walking'); run = null; }
  function draw(dt) {
    run.t += dt; let t = run.t, i = 0; while (i < run.legs.length && t >= run.legs[i].t) t -= run.legs[i++].t; if (i >= run.legs.length) return end();
    const l = run.legs[i], q = l.t ? t / l.t : 1, f = k(), x = l.a.x + (l.b.x - l.a.x) * q, y = l.a.y + (l.b.y - l.a.y) * q, moving = l.len > 0.5, step = l.dir === 'side' ? STEP.side : STEP.up, n = moving ? Math.floor((l.len * q) / step) % 4 : 1, row = { front: 0, back: 1, side: 2 }[l.dir];
    place(run.el, l.lay); let bx = 0, by = 0; if (run.el.parentElement !== base) [bx, by] = rectIn(run.el.parentElement, base);
    run.el.style.left = `${Math.round((x - bx) / f - CW / 2) * f}px`; run.el.style.top = `${Math.round((y - by) / f - CH + 2) * f}px`; run.el.style.backgroundPosition = `${(n * 100) / 3}% ${row * 50}%`; run.el.style.transform = l.flip && l.dir === 'side' ? 'scaleX(-1)' : ''; run.say.hidden = run.t > 2.2; run.pos = { x, y };
  }
  let last = performance.now(), id = 0; next = last + 5000;
  const loop = (now) => { if (stopAll || !floor.isConnected) return stop(); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!document.hidden) { if (run) { draw(dt); if (!run) next = now + (gap[0] + Math.random() * (gap[1] - gap[0])) * 1000; } else if (now > next && trips.length) start(trips[turn++ % trips.length]); } id = requestAnimationFrame(loop); };
  if (auto) id = requestAnimationFrame(loop); const onSize = () => { end(); next = performance.now() + 8000; }; addEventListener('resize', onSize); // 크기가 바뀌면 자리에 돌려놓는다
  function stop() { stopAll = true; cancelAnimationFrame(id); removeEventListener('resize', onSize); end(); }
  stop.test = { start: (n) => start(trips[n]), step: (dt) => run && draw(dt), get pos() { return run?.pos; }, get on() { return !!run; } }; return stop;
}
