// 첫 화면에 앉은 인물의 움직임. 두 테마가 같이 쓴다.
// 그림 형식: assets/room/seat/<인물>.webp 한 장에 128x192 칸 네 개를 옆으로(512x192).
// 칸 순서: 0 타자(기본), 1 인물별 동작, 2 말하기, 3 눈 감음(0과 같은 자세). 칸이 하나(128x192)뿐인 그림은 움직이지 않는다.
import { has, pose } from './pose.js';
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const span = (a, b) => a + Math.random() * (b - a);
export function seatMotion(root, say = {}) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const seats = [...root.querySelectorAll('img.rsit, img.nsit')].map((img) => ({ img, who: img.src.match(/seat\/([a-z]+)\.webp/)?.[1], busy: 0, blink: performance.now() + span(1500, 6000), key: 0, run: 0, rest: performance.now() + span(300, 2500), typing: false }));
  const ready = (s) => s.img.naturalWidth >= s.img.naturalHeight * 2; // 네 칸 그림만
  seats.forEach((s) => { const on = () => { if (ready(s)) s.img.classList.add('smo'); }; if (s.img.complete) on(); else s.img.addEventListener('load', on, { once: true }); });
  const set = (s, f) => { if (s.typing) { s.typing = false; pose(root, s.who); } s.img.style.setProperty('--f', f); };
  // 타자: 그림이 있는 사람은 몇 초 두드리고, 손을 올린 채 잠깐 멈췄다가 다시 두드린다. 서너 번에 한 번은 고개를 들고 쉰다. 한 칸은 약 0.12초
  const type = (s, now) => {
    if (!has('type', s.who) || s.busy || now < s.rest) return;
    if (!s.typing) { s.typing = true; s.sets = 2 + Math.floor(Math.random() * 3); s.run = now + span(1500, 3200); s.hold = 0; }
    if (s.hold) { if (now < s.hold) return; s.hold = 0; s.run = now + span(1500, 3200); }
    if (now > s.run) { if (--s.sets <= 0) { set(s, 0); s.rest = now + span(1500, 3500); return; } s.hold = now + span(350, 900); pose(root, s.who, 'type', 1); return; }
    if (!pose(root, s.who, 'type', s.key++ % 4)) s.typing = false;
  };
  const hit = (who) => root.querySelector(`[data-who="${who}"]:not(img)`); // 자리 그림(img)에도 data-who가 있어 말풍선이 그림 안에 들어가지 않게
  let nextAct = performance.now() + span(4000, 9000), nextTalk = performance.now() + span(6000, 11000);
  const tick = () => {
    if (!root.isConnected) return stop();
    if (document.hidden) return;
    const now = performance.now(), live = seats.filter((s) => s.img.classList.contains('smo') && !s.img.dataset.away); // 걷느라 자리를 비운 사람은 건너뛴다
    for (const s of live) {
      if (s.busy && now > s.busy) { s.busy = 0; set(s, 0); hit(s.who)?.querySelector('.ssay')?.remove(); }
      if (!s.busy && !s.typing && now > s.blink) { set(s, 3); s.busy = now + 160; s.blink = now + span(2500, 6500); }
    }
    for (const s of seats) if (s.img.dataset.away) { s.typing = false; s.busy = 0; } // 이야기 중이거나 자리를 비우면 life.js가 자세를 맡는다
    live.forEach((s) => type(s, now));
    const free = live.filter((s) => !s.busy);
    if (free.length && now > nextAct) { const s = pick(free); set(s, 1); s.busy = now + span(2200, 3200); nextAct = now + span(5000, 11000); }
    const talkers = free.filter((s) => !s.busy && say[s.who]?.length); // say에는 머리 위 표시가 없는 사람만 넣는다
    if (talkers.length && now > nextTalk) {
      const s = pick(talkers), h = hit(s.who); set(s, 2); s.busy = now + 3200; nextTalk = now + span(7000, 13000);
      if (h && !h.querySelector('.ssay')) { const b = document.createElement('span'); b.className = 'ssay'; b.setAttribute('aria-hidden', 'true'); b.textContent = pick(say[s.who]); h.append(b); }
    }
  };
  const id = setInterval(tick, 120);
  function stop() { clearInterval(id); seats.forEach((s) => set(s, 0)); root.querySelectorAll('.ssay').forEach((e) => e.remove()); }
  return stop;
}
