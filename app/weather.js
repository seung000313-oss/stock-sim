// 창밖: 서울 시간과 서울 날씨. 기기 시간대와 상관없이 서울 기준. 그림 바꾸기는 floor2.js(setSky, setWeather)가 한다.
import { seoulSky, wxOf, setSky, setWeather, DIR } from './floor2.js';
// 날씨는 Open-Meteo(키 없음, CC BY 4.0, 15분 간격 갱신). 못 받으면 시간만 따른다.
const API = 'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=weather_code,temperature_2m&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
const KEY = 'stock-sim:wx', FRESH = 15 * 6e4, STALE = 3 * 36e5, WAIT = 6000;
export const CREDIT_URL = 'https://open-meteo.com/';

// WMO 날씨 코드 → 창밖 그림 이름(floor2.js의 wxOf: 맑음·구름·안개·비·눈)과 글자
export function kindOf(c) { return c == null || !Number.isFinite(+c) || +c < 0 ? null : wxOf(+c); }
export function textOf(c) {
  c = +c;
  return c <= 1 ? '맑음' : c === 2 ? '구름 조금' : c === 3 ? '흐림' : c === 45 || c === 48 ? '안개' : c >= 51 && c <= 57 ? '이슬비' : c >= 71 && c <= 77 || c === 85 || c === 86 ? '눈' : c >= 95 ? '뇌우' : '비';
}

const seoul = (now) => new Date(now + 9 * 36e5); // getUTC*가 서울 시각
const dayOf = (now) => seoul(now).toISOString().slice(0, 10);
const mins = (iso) => { const m = /T(\d\d):(\d\d)/.exec(iso ?? ''); return m ? +m[1] * 60 + +m[2] : null; };

// 해 뜨고 지는 시각(서울, 분)을 알면 그에 맞추고, 모르면 floor2.js가 달마다 어림한 값으로
export function skyAt(now, sun) {
  if (!sun || sun.rise == null || sun.set == null) return seoulSky(now);
  const d = seoul(now), day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 36e5;
  return seoulSky(now, day + sun.rise * 6e4, day + sun.set * 6e4);
}

// 받은 응답 → 저장할 모양. 모양이 틀리면 null
export function parse(j, now = Date.now()) {
  const c = j?.current?.weather_code, kind = kindOf(c);
  if (!kind) return null;
  const t = j.current.temperature_2m, d = j.daily ?? {};
  return { at: now, kind, text: textOf(c), temp: Number.isFinite(t) ? Math.round(t) : null, day: d.time?.[0] ?? dayOf(now), rise: mins(d.sunrise?.[0]), set: mins(d.sunset?.[0]) };
}

let mem = null;
const read = () => { if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)) } catch { mem = null } return mem; };
const save = (w) => { mem = w; try { localStorage.setItem(KEY, JSON.stringify(w)) } catch {} };

// 지금 보여 줄 날씨. 3시간보다 오래된 것은 버린다
export function wxNow(now = Date.now()) { const w = read(); return w && now - w.at < STALE && now >= w.at - 6e4 ? w : null; }
export function skyNow(now = Date.now()) { const w = read(), sun = w && w.day === dayOf(now) ? w : null; return skyAt(now, sun); }

let busy = false;
export async function loadWx(now = Date.now()) {
  const w = read(); if (busy || (w && now - w.at < FRESH && now >= w.at)) return false;
  busy = true; const ac = typeof AbortController === 'function' ? new AbortController() : null, t = setTimeout(() => ac?.abort(), WAIT);
  try {
    const r = await fetch(API, { signal: ac?.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) return false;
    const p = parse(await r.json()); if (!p) return false;
    save(p); return true;
  } catch { return false } finally { clearTimeout(t); busy = false; }
}

// 그리기: 첫 화면(#office)과 방 안 화면(.rscene)에 시간대, 날씨, 벽시계, 출처를 입힌다
const credit = (w) => `서울 ${w.text}${w.temp != null ? ` ${w.temp}°` : ''} · 날씨 <a href="${CREDIT_URL}" target="_blank" rel="noopener">Open-Meteo.com</a>`;
const SKIES = ['sky-day', 'sky-dusk', 'sky-night'];
function label(host, w) {
  if (!host) return; let el = host.querySelector(':scope > .owx');
  if (!w) { el?.remove(); return; }
  if (!el) { el = document.createElement('span'); el.className = 'owx'; const bd = host.querySelector(':scope > .oboard'); if (bd && host.classList.contains('nscreen')) bd.after(el); else host.append(el); }
  const h = credit(w); if (el.innerHTML !== h) el.innerHTML = h;
}
const clock = (now) => { const k = seoul(now); return `${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`; };
function skyOfEl(el, sky) { // 바뀐 곳만 고친다(그림을 다시 받지 않게)
  const cur = el.querySelector('.owin,.nfloor'); return !cur || !cur.classList.contains(`sky-${sky}`);
}
// 나무 사무실 그림(stage-wood, 2000×675)의 벽시계 두 개: 그려진 바늘을 판 색으로 덮고 서울 시각 바늘을 다시 그린다
const CLOCKS = [[850, 124], [1150, 124]], FACE = [255, 250, 240], HAND = [24, 18, 30], PIN = [184, 24, 42];
function hands(cv, now) {
  const g = cv.getContext('2d'), d = g.createImageData(15, 15), px = (x, y, c) => { if (x < 0 || y < 0 || x > 14 || y > 14) return; const i = (y * 15 + x) * 4; d.data.set([...c, 255], i); };
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) if ((x - 7) ** 2 + (y - 7) ** 2 <= 40) px(x, y, FACE);
  const line = (deg, len) => { const r = (deg - 90) * Math.PI / 180, x1 = Math.round(7 + Math.cos(r) * len), y1 = Math.round(7 + Math.sin(r) * len); let x = 7, y = 7; const dx = Math.abs(x1 - x), dy = -Math.abs(y1 - y), sx = x < x1 ? 1 : -1, sy = y < y1 ? 1 : -1; let e = dx + dy; for (;;) { px(x, y, HAND); if (x === x1 && y === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x += sx; } if (e2 <= dx) { e += dx; y += sy; } } };
  const k = seoul(now), h = k.getUTCHours() % 12, m = k.getUTCMinutes();
  line(m * 6, 5); line(h * 30 + m / 2, 3.4); px(7, 7, PIN);
  g.putImageData(d, 0, 0);
}
function wallClocks(fl, now) {
  if (!fl.querySelector(':scope > .nbg')?.src.includes('stage-wood')) return;
  let cs = fl.querySelectorAll(':scope > .wclk');
  if (!cs.length) cs = CLOCKS.map(([x, y]) => { const c = document.createElement('canvas'); c.className = 'wclk'; c.width = c.height = 15; c.setAttribute('aria-hidden', 'true'); c.style.cssText = `--cx:${x};--cy:${y}`; fl.querySelector(':scope > .nbg').after(c); return c; });
  const key = clock(now); cs.forEach((c) => { if (c.dataset.t !== key) { hands(c, now); c.dataset.t = key; } });
}
export function paintSky(root = document, now = Date.now()) {
  const sky = skyNow(now), w = wxNow(now), kind = w?.kind ?? 'clear';
  root.querySelectorAll('#office').forEach((o) => {
    if (skyOfEl(o, sky)) setSky(o, sky);
    setWeather(o, kind);
    const c = o.querySelector('.oclk'), t = clock(now); if (c && c.textContent !== t) c.textContent = t;
    label(o.dataset.theme === 'neon' ? o.querySelector('.nscreen') : o.querySelector('.owin'), w);
  });
  root.querySelectorAll('.th-wood .nfloor').forEach((f) => wallClocks(f, now));
  root.querySelectorAll('.rscene').forEach((r) => { // 방 안 화면의 풍경 띠·기둥
    const win = r.querySelector('.owin'); if (win && !win.querySelector('.owx0')) { const i = document.createElement('i'); i.className = 'owx0'; i.setAttribute('aria-hidden', 'true'); win.prepend(i); }
    if (skyOfEl(r, sky)) { r.querySelectorAll('.owin,.nfloor').forEach((e) => { e.classList.remove(...SKIES); e.classList.add(`sky-${sky}`); }); const bg = r.querySelector('.th-neon .nbg, .rs-neon .nbg'); if (bg) bg.src = `${DIR}stage-neon-${sky}.webp`; }
    setWeather(r, kind); label(r.querySelector('.nscreen'), w); // 나무 방 화면은 창이 바닥 그림에 가려 날씨가 안 보이므로 출처도 붙이지 않는다
  });
  return { sky, wx: w?.kind ?? null };
}

// 화면이 새로 그려질 때, 1분마다, 다시 볼 때 칠하고, 15분이 지났으면 날씨를 새로 받는다
export function watchSky(app) {
  let queued = 0;
  const paint = () => { queued = 0; paintSky(app); };
  const soon = () => { if (!queued) queued = requestAnimationFrame(paint); };
  const pull = () => { if (document.hidden) return; loadWx().then((ok) => { if (ok) paint(); }); };
  new MutationObserver(soon).observe(app, { childList: true });
  const each = () => { if (!document.hidden) { paint(); pull(); } };
  setTimeout(() => { each(); setInterval(each, 6e4); }, 6e4 - (Date.now() % 6e4) + 200); // 벽시계가 분이 바뀔 때 같이 바뀌게 분 경계에 맞춘다
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { paint(); pull(); } });
  paint(); pull();
}
