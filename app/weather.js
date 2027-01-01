// 창밖: 서울 시간과 서울 날씨. 기기 시간대와 상관없이 서울 기준.
// 날씨는 Open-Meteo(키 없음, CC BY 4.0, 15분 간격 갱신). 못 받으면 시간만 따른다.
const API = 'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=weather_code,temperature_2m&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1';
const KEY = 'stock-sim:wx', FRESH = 15 * 6e4, STALE = 3 * 36e5, WAIT = 6000;
export const CREDIT_URL = 'https://open-meteo.com/';

// WMO 날씨 코드 → 창밖 네 가지와 글자
export function kindOf(c) {
  if (c == null || !Number.isFinite(+c)) return null;
  c = +c;
  if (c <= 1) return 'clear';
  if (c <= 3 || c === 45 || c === 48) return 'cloud';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95) return 'rain';
  return null;
}
export function textOf(c) {
  c = +c;
  return c <= 1 ? '맑음' : c === 2 ? '구름 조금' : c === 3 ? '흐림' : c === 45 || c === 48 ? '안개' : c >= 51 && c <= 57 ? '이슬비' : c >= 71 && c <= 77 || c === 85 || c === 86 ? '눈' : c >= 95 ? '뇌우' : '비';
}

const seoul = (now) => new Date(now + 9 * 36e5); // getUTC*가 서울 시각
const dayOf = (now) => seoul(now).toISOString().slice(0, 10);
const mins = (iso) => { const m = /T(\d\d):(\d\d)/.exec(iso ?? ''); return m ? +m[1] * 60 + +m[2] : null; };

// 해 뜨고 지는 시각을 알면 그에 맞추고, 모르면 7시~17시 낮, 17시~19시 저녁
export function skyAt(now, sun) {
  const k = seoul(now), m = k.getUTCHours() * 60 + k.getUTCMinutes();
  if (sun && sun.rise != null && sun.set != null) {
    if (m >= sun.rise + 30 && m < sun.set - 30) return 'day';
    if ((m >= sun.set - 30 && m < sun.set + 40) || (m >= sun.rise - 30 && m < sun.rise + 30)) return 'dusk';
    return 'night';
  }
  const h = k.getUTCHours();
  return h >= 7 && h < 17 ? 'day' : h >= 17 && h < 19 ? 'dusk' : 'night';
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

// 그리기: #app 안의 모든 창(.owin)과 네온 바닥(.nfloor)에 시간과 날씨를 입힌다
const SKIES = ['day', 'dusk', 'night'];
const NEON_WIN = [[190, 150, 132, 184], [880, 150, 132, 184]]; // 네온 관제실 그림의 두 창 (1200×771 기준)
const credit = (w) => `서울 ${w.text}${w.temp != null ? ` ${w.temp}°` : ''} · 날씨 <a href="${CREDIT_URL}" target="_blank" rel="noopener">Open-Meteo.com</a>`;

function label(host, w) {
  let el = host.querySelector(':scope > .owx');
  if (!w) { el?.remove(); return; }
  if (!el) { el = document.createElement('span'); el.className = 'owx'; const bd = host.querySelector(':scope > .oboard'); if (bd && host.classList.contains('nscreen')) bd.after(el); else host.append(el); }
  const h = credit(w); if (el.innerHTML !== h) el.innerHTML = h;
}
function neon(fl, sky, w) {
  const dir = fl.dataset.dir, bg = fl.querySelector('.nbg');
  if (bg && dir && !bg.src.endsWith(`${dir}office-${sky}.webp`)) {
    bg.src = `${dir}office-${sky}.webp`;
    const f = fl.querySelector('.nfront'), p = fl.querySelector('.npods');
    if (f) f.src = `${dir}office-front-${sky}.webp`; if (p) p.src = `${dir}office-pods-${sky}.webp`;
    fl.style.backgroundImage = `url("${new URL(`${dir}side-${sky}.webp`, document.baseURI).href}")`;
  }
  if (bg && !fl.querySelector(':scope > .nwx')) { // 창 위 날씨 층: 옆 벽 창 띠는 그림 아래, 가운데 두 창은 그림 위
    const side = document.createElement('i'); side.className = 'nwx nwx-side'; side.setAttribute('aria-hidden', 'true'); fl.prepend(side);
    bg.after(...NEON_WIN.map(([x, y, ww, h]) => { const e = document.createElement('i'); e.className = 'nwx'; e.setAttribute('aria-hidden', 'true'); e.style.cssText = `--x:${x};--y:${y};--w:${ww};--h:${h}`; return e; }));
  }
  fl.dataset.sky = sky; if (w) fl.dataset.wx = w.kind; else delete fl.dataset.wx;
  const scr = fl.querySelector('.nscreen'); if (scr) label(scr, w);
}
export function paintSky(root = document, now = Date.now()) {
  const sky = skyNow(now), w = wxNow(now);
  root.querySelectorAll('.owin').forEach((o) => {
    if (!o.classList.contains(`sky-${sky}`)) { o.classList.remove(...SKIES.map((s) => `sky-${s}`), 'rain'); o.classList.add(`sky-${sky}`); }
    if (w) o.dataset.wx = w.kind; else delete o.dataset.wx;
    if (!o.closest('.th-neon')) label(o, w);
  });
  root.querySelectorAll('.nfloor').forEach((f) => neon(f, sky, w));
  return { sky, wx: w?.kind ?? null };
}

// 화면이 새로 그려질 때, 1분마다, 다시 볼 때 칠하고, 15분이 지났으면 날씨를 새로 받는다
export function watchSky(app) {
  let queued = 0;
  const paint = () => { queued = 0; paintSky(app); };
  const soon = () => { if (!queued) queued = requestAnimationFrame(paint); };
  const pull = () => { if (document.hidden) return; loadWx().then((ok) => { if (ok) paint(); }); };
  new MutationObserver(soon).observe(app, { childList: true });
  setInterval(() => { if (!document.hidden) { paint(); pull(); } }, 6e4);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { paint(); pull(); } });
  paint(); pull();
}
