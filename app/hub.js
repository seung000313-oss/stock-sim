// 첫 화면: 비스듬히 내려다본 픽셀 연구소 단지. 건물마다 메뉴 하나가 들어 있고, 기록이 쌓이면 건물이 자란다.
// 그림은 작은 캔버스(384x300)에 픽셀 단위로 그리고 CSS로 키운다. 이름표는 또렷한 화면 글꼴로 위에 얹는다.
import { still } from './ui.js';
let cv = null, g = null; const W = 384, H = 300;
const OX = 170, OY = 112, TX = 14, TY = 7; // 격자 한 칸 = 가로 14, 세로 7 픽셀
const P = (x, y, z = 0) => [OX + (x - y) * TX, OY + (x + y) * TY - z];
let B = [];
// 경계가 또렷한 다각형 채우기(행마다 정수 사각형으로 칠한다)
function poly(pts, col) {
  g.fillStyle = col; let y0 = Infinity, y1 = -Infinity;
  for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
    const yc = y + 0.5, xs = [];
    for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + (yc - ay) / (by - ay) * (bx - ax)); }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) { const a = Math.round(xs[i]), b = Math.round(xs[i + 1]); if (b > a) g.fillRect(a, y, b - a, 1); }
  }
}
const px = (x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };

// 상자 하나: 바닥 (x,y), 크기 (w,d), 높이 h 픽셀. 보이는 면은 윗면, 앞왼쪽(y끝), 앞오른쪽(x끝)
function box(x, y, w, d, h, col, z = 0, opt = {}) {
  const top = [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const left = [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)];
  const right = [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)];
  poly(left, shade(col, 0.78)); poly(right, shade(col, 0.6)); if (!opt.noTop) poly(top, opt.top ?? shade(col, 1.08));
  // 외곽선
  g.fillStyle = 'rgba(20,16,30,.55)';
  for (const [a, b] of [[left[0], left[1]], [left[1], right[1]], [left[3], left[0]], [left[1], left[2]]]) line(a, b);
}
function line([ax, ay], [bx, by]) { const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); for (let i = 0; i <= n; i++) g.fillRect(Math.round(ax + (bx - ax) * i / n), Math.round(ay + (by - ay) * i / n), 1, 1); }
// 면 위의 창문: face 'L'(앞왼쪽) 또는 'R'(앞오른쪽), u는 면을 따라, v는 높이
function win(x, y, w, d, face, u, v, ww, wh, col) {
  const q = face === 'L' ? (a, b) => P(x + a, y + d, b) : (a, b) => P(x + w, y + d - a, b);
  poly([q(u, v), q(u + ww, v), q(u + ww, v + wh), q(u, v + wh)], col);
}
function roof(x, y, w, d, h, col, z) { // 맞배지붕
  const a = P(x, y, z), b = P(x + w, y, z), c = P(x + w, y + d, z), e = P(x, y + d, z), mid1 = P(x, y + d / 2, z + h), mid2 = P(x + w, y + d / 2, z + h);
  poly([e, c, mid2, mid1], shade(col, 0.9)); poly([b, c, mid2], shade(col, 0.62)); poly([a, b, mid2, mid1], shade(col, 1.1));
}
function tree(x, y, t) { const [sx, sy] = P(x, y); px(sx - 1, sy - 6, '#6b4a2b', 2, 6); const sway = Math.round(Math.sin(t / 900 + x) * 0.6); for (let i = 0; i < 4; i++) px(sx - 5 + i + sway, sy - 8 - i * 3, i % 2 ? '#3e8f4c' : '#4fa65a', 10 - i * 2, 4); }
function lamp(x, y, on) { const [sx, sy] = P(x, y); px(sx, sy - 14, '#3a3448', 1, 14); px(sx - 1, sy - 16, on ? '#ffe27a' : '#8a8494', 3, 2); if (on) { g.fillStyle = 'rgba(255,226,122,.18)'; g.fillRect(sx - 5, sy - 3, 11, 4); } }
function chibi(x, y, col, t, k) { const [sx, sy] = P(x, y), b = Math.round(Math.abs(Math.sin(t / 200 + k)) * 1); px(sx - 2, sy - 9 - b, '#ffe0c4', 4, 3); px(sx - 2, sy - 10 - b, shade(col, .7), 4, 1); px(sx - 2, sy - 6 - b, col, 4, 4); px(sx - 2, sy - 2, '#2a2433', 1, 2); px(sx + 1, sy - 2, '#2a2433', 1, 2); }

// 하늘: 한국 시간으로 장중, 장 마감, 밤
let mode = 'auto';
function phase() {
  if (mode !== 'auto') return mode;
  const k = new Date(Date.now() + 9 * 3600e3), m = k.getUTCHours() * 60 + k.getUTCMinutes(), wd = k.getUTCDay();
  if (wd === 0 || wd === 6) return m >= 7 * 60 && m < 18 * 60 ? 'day' : 'night';
  return m >= 540 && m < 930 ? 'day' : m >= 930 && m < 1200 ? 'dusk' : 'night';
}
const SKY = { day: ['#8fd3ff', '#cfeeff'], dusk: ['#f39b6d', '#ffd2a1'], night: ['#151b33', '#2c3560'] };

const BASE = [ // 건물: 메뉴 하나씩
  { id: 'lab', name: '복기 연구실', sub: '이야기 · 동료', x: 1, y: 1, w: 3, d: 2, h: 42, col: '#b5563f',
    info: ['오래된 3층 건물. 연구원들이 모이는 곳이에요.', ['메인 이야기와 동료 합류 장면', '동료 정보, 호감도, 특성과 기술', '오늘 함께 일할 동료 고르기']] },
  { id: 'ledger', name: '장부 타워', sub: '내 장부', x: 6, y: 0.5, w: 2, d: 2, h: 92, col: '#2b4c8c',
    info: ['단지에서 가장 높은 건물이 플랫폼의 본체예요. 층마다 장부가 하나씩 있어요.', ['보유 종목: 비중, 평균 단가 대비 손익, 쏠림', '관심 종목: 투자 논리, 매수 검토 조건', '매매일지와 내 규칙(체크리스트, 비중·손절)']] },
  { id: 'arena', name: '훈련장', sub: '게임 · 6개 장', x: 1, y: 5.5, w: 3, d: 3, h: 16, col: '#7b4fc9',
    info: ['둥근 지붕 아래가 게임이에요. 장을 하나 깰 때마다 깃발이 하나 올라가요.', ['기초 훈련과 블라인드 실전 사례', '장 마감 결산과 시장 사건(보스)', '개념 도감']] },
  { id: 'floor', name: '모의 매매소', sub: '가상 1,000만 원', x: 6, y: 5, w: 4, d: 2, h: 22, col: '#e8772e',
    info: ['앞면 전광판에 내 모의 계좌 차트가 흘러가요.', ['가상 현금으로 실제 종목 사고팔기(종가 체결)', '손절가·목표가·근거를 적어야 주문 가능', '실제 장부와 성과를 따로 집계']] },
  { id: 'review', name: '복기실', sub: '매매 복기 · 월간 집계', x: 10.5, y: 1.5, w: 2, d: 2, h: 26, col: '#3d8a5a',
    info: ['청산한 매매를 같은 틀로 되짚는 작은 서재예요. 불이 켜져 있으면 쓸 복기가 남았다는 뜻이에요.', ['복기 카드: 근거, 규칙 준수, 다음에 바꿀 한 가지', '승률, R배수, 최대 낙폭, 벤치마크 대비', '반복된 실수는 오늘의 훈련으로']] },
  { id: 'board', name: '오늘 게시판', sub: '새 공시 · 경고', x: 9, y: 8.6, w: 1, d: 1, h: 14, col: '#4fa3d9',
    info: ['광장 가운데 게시판. 앱을 열면 가장 먼저 보이는 정보예요.', ['관심 종목의 새 공시', '내 규칙을 넘은 종목(비중, 손절가)', '오늘의 훈련 구역 하나']] },
];
const TAGS = { lab: [-14, -4], ledger: [14, -4], arena: [0, -18], floor: [0, -4], review: [6, -22], board: [0, -4] };

let sel = null, alive = false, raf = 0, wrap = null, tagEls = {}, flagsUp = 0;
function draw(t) {
  const ph = phase(), [s1, s2] = SKY[ph], night = ph === 'night';
  for (let y = 0; y < H; y++) { const k = y / 120; g.fillStyle = y < 120 ? mix(s1, s2, k) : s2; g.fillRect(0, y, W, 1); }
  if (night) for (let i = 0; i < 40; i++) px((i * 97) % W, (i * 53) % 90, (Math.floor(t / 600) + i) % 7 ? '#cfd6ff' : '#2c3560');
  else for (let i = 0; i < 4; i++) { const cx = ((t / 120 + i * 110) % (W + 80)) - 40, cy = 16 + i * 13; g.fillStyle = ph === 'dusk' ? '#ffe3c7' : '#ffffff'; g.fillRect(cx, cy, 30, 5); g.fillRect(cx + 6, cy - 3, 16, 3); }
  // 먼 도시
  for (let i = 0; i < 22; i++) { const bx = i * 18, bh = 18 + ((i * 37) % 26); g.fillStyle = night ? '#232a48' : ph === 'dusk' ? '#c9806a' : '#a9c7dd'; g.fillRect(bx, 96 - bh, 14, bh + 20); if (night) for (let j = 0; j < 4; j++) px(bx + 3 + (j % 2) * 6, 96 - bh + 4 + Math.floor(j / 2) * 6, (i + j) % 3 ? '#ffe27a' : '#3a4266', 2, 2); }
  // 땅
  poly([P(-0.5, -0.5), P(13.5, -0.5), P(13.5, 10.5), P(-0.5, 10.5)], night ? '#2f5a3a' : '#6fbf6a');
  poly([P(-0.5, 10.5), P(13.5, 10.5), P(13.5, 10.5, -8), P(-0.5, 10.5, -8)], night ? '#3b2f2a' : '#8a6a48');
  poly([P(13.5, -0.5), P(13.5, 10.5), P(13.5, 10.5, -8), P(13.5, -0.5, -8)], night ? '#2b221e' : '#6e5238');
  // 길(광장과 오솔길)
  const road = night ? '#8a8494' : '#e8dcc0';
  poly([P(4.5, -0.5), P(5.5, -0.5), P(5.5, 10.5), P(4.5, 10.5)], road);
  poly([P(-0.5, 4), P(13.5, 4), P(13.5, 5), P(-0.5, 5)], road);
  poly([P(7.5, 7.6), P(11, 7.6), P(11, 10.6), P(7.5, 10.6)], night ? '#9a94a6' : '#f1e7cf');
  for (let i = 0; i < 13; i++) { const [a, b] = P(i + 0.5, 4.5); px(a - 1, b, night ? '#6f6a7a' : '#d6c8a8', 3, 1); }
  // 나무와 가로등(뒤에서 앞으로)
  const props = [['t', 0, 0], ['t', 12.5, 0], ['t', 0, 4], ['l', 4.2, 3.6], ['l', 9, 3.6], ['t', 13, 6], ['l', 5.8, 7.5], ['t', 0, 9.5], ['t', 4.5, 10], ['t', 12.5, 10]];
  const items = [...B.map((b) => ({ k: b.x + b.w + b.y + b.d, b })), ...props.map((p) => ({ k: p[1] + p[2] + 0.5, p }))].sort((a, b) => a.k - b.k);
  for (const it of items) {
    if (it.p) { it.p[0] === 't' ? tree(it.p[1], it.p[2], t) : lamp(it.p[1], it.p[2], ph !== 'day'); continue; }
    drawB(it.b, t, ph);
  }
  // 동료(임시 실루엣)가 광장을 걷는다
  const walk = [['#2b4c8c', 5, 1 + ((t / 2600) % 9)], ['#e8772e', 1 + ((t / 3100) % 12), 4.5], ['#7b4fc9', 7.8 + Math.sin(t / 1500) * 1.2, 9.2], ['#4fa3d9', 5, 9 - ((t / 3400) % 8)]];
  for (const [c, x, y] of walk) chibi(x, y, c, t, x);
  tags();
  if (alive) raf = requestAnimationFrame(draw);
}
function mix(a, b, k) { const A = parseInt(a.slice(1), 16), C = parseInt(b.slice(1), 16), f = (s) => Math.round(((A >> s) & 255) * (1 - k) + ((C >> s) & 255) * k); return `rgb(${f(16)},${f(8)},${f(0)})`; }
function drawB(b, t, ph) {
  const { x, y, w, d, h, col } = b, lit = ph !== 'day', glow = '#ffe27a', glass = lit ? '#ffd86b' : '#9fd2ff', on = sel === b.id;
  if (on) { poly([P(x - .3, y - .3), P(x + w + .3, y - .3), P(x + w + .3, y + d + .3), P(x - .3, y + d + .3)], 'rgba(255,211,77,.55)'); }
  if (b.id === 'lab') {
    box(x, y, w, d, h, col); roof(x, y, w, d, 12, '#5b3a2e', h);
    for (let f = 0; f < 3; f++) for (let i = 0; i < 4; i++) win(x, y, w, d, 'L', 0.25 + i * 0.7, 6 + f * 12, 0.35, 6, f === 2 && i === 2 ? glow : lit && (i + f) % 3 === 0 ? glow : '#3a2f45');
    for (let f = 0; f < 3; f++) win(x, y, w, d, 'R', 0.6, 6 + f * 12, 0.6, 6, lit && f === 1 ? glow : '#3a2f45');
    win(x, y, w, d, 'L', 1.3, 0, 0.45, 8, '#3a2533'); // 문
  } else if (b.id === 'ledger') {
    box(x, y, w, d, h, col);
    for (let f = 0; f < 10; f++) for (let i = 0; i < 3; i++) { win(x, y, w, d, 'L', 0.2 + i * 0.62, 6 + f * 8, 0.42, 5, lit && (f * 3 + i) % 4 ? glow : glass); win(x, y, w, d, 'R', 0.2 + i * 0.62, 6 + f * 8, 0.42, 5, lit && (f + i) % 3 ? '#e9c25a' : '#7fb3e0'); }
    // 꼭대기 시세 띠: 빨강(오름)과 파랑(내림) 점이 흐른다
    for (let i = 0; i < 16; i++) { const u = (i / 16) * w, c = (Math.floor(t / 180) + i) % 5 < 3 ? '#ff4d4d' : '#4d8cff'; win(x, y, w, d, 'L', u, h - 6, w / 18, 2, c); win(x, y, w, d, 'R', u, h - 6, w / 18, 2, (Math.floor(t / 180) + i + 2) % 5 < 3 ? '#ff4d4d' : '#4d8cff'); }
    box(x + 0.6, y + 0.6, 0.8, 0.8, 8, '#1f3766', h); const [sx, sy] = P(x + 1, y + 1, h + 8); px(sx, sy - 6, '#3a3448', 1, 6); px(sx - 1, sy - 8, (Math.floor(t / 500) % 2) ? '#ff4d4d' : '#ffe27a', 3, 2);
  } else if (b.id === 'arena') {
    box(x, y, w, d, h, col);
    for (let k = 0; k < 5; k++) { const s = 0.25 + k * 0.28; box(x + s, y + s, w - s * 2, d - s * 2, 5, ['#9b77e0', '#a281e4', '#a98ae6', '#b196ea', '#bba3ee'][k], h + k * 5, k === 4 ? { top: '#d2c0f5' } : {}); }
    for (let i = 0; i < Math.min(6, flagsUp); i++) { const [fx, fy] = P(x + 0.15 + i * 0.55, y + d, h); px(fx, fy - 14, '#3a3448', 1, 14); px(fx + 1, fy - 14, ['#ff6b6b', '#ffd34d', '#5fd38a', '#6bb8ff', '#ff9ee0', '#ffffff'][i], 5, 3); }
    for (let i = 0; i < 6; i++) win(x, y, w, d, 'L', 0.2 + i * 0.47, 4, 0.25, 6, lit ? glow : '#5b3f8f');
  } else if (b.id === 'floor') {
    box(x, y, w, d, h, col);
    poly([P(x, y + d, h), P(x + w, y + d, h), P(x + w, y + d, h + 3), P(x, y + d, h + 3)], '#b85a1f');
    win(x, y, w, d, 'L', 0.4, 6, 3.2, 12, '#141824'); // 전광판
    for (let i = 0; i < 12; i++) { const v = 8 + Math.round((Math.sin(i * 1.3 + t / 1400) + 1) * 3), up = Math.sin(i * 1.3 + t / 1400 + 0.6) > Math.sin(i * 1.3 + t / 1400); win(x, y, w, d, 'L', 0.6 + i * 0.24, v, 0.12, 3, up ? '#ff4d4d' : '#4d8cff'); }
    for (let i = 0; i < 3; i++) win(x, y, w, d, 'R', 0.3 + i * 0.55, 6, 0.35, 10, lit ? glow : '#ffd2a8');
    win(x, y, w, d, 'L', 3.65, 0, 0.3, 7, '#3a2533');
  } else if (b.id === 'review') {
    box(x, y, w, d, h, col); roof(x, y, w, d, 10, '#2e5e40', h);
    win(x, y, w, d, 'L', 0.3, 8, 0.6, 9, glow); win(x, y, w, d, 'L', 1.1, 8, 0.6, 9, lit ? glow : '#cfe6d7');
    win(x, y, w, d, 'R', 0.7, 8, 0.6, 9, '#cfe6d7'); win(x, y, w, d, 'L', 0.8, 0, 0.4, 6, '#3a2533');
  } else if (b.id === 'board') {
    box(x, y, w, d, 4, '#5a5368'); box(x + 0.1, y + 0.1, w - 0.2, d - 0.2, h, '#2a2f44', 4);
    win(x + 0.1, y + 0.1, w - 0.2, d - 0.2, 'L', 0.1, 2, 0.6, 9, (Math.floor(t / 700) % 2) ? '#9fe6ff' : '#4fa3d9');
    win(x + 0.1, y + 0.1, w - 0.2, d - 0.2, 'L', 0.18, 8, 0.44, 1, '#ffffff');
    win(x + 0.1, y + 0.1, w - 0.2, d - 0.2, 'L', 0.18, 5, 0.3, 1, '#ff4d4d');
  }
}

const GO = { lab: 'tales', ledger: 'ledger', arena: 'home', floor: 'paper', review: 'review', board: 'today' };
function tags() { if (!wrap) return; const r = wrap.clientWidth / W; for (const b of B) { const [dx, dy] = TAGS[b.id], [sx, sy] = P(b.x + b.w / 2, b.y + b.d / 2, b.h + (b.id === 'lab' || b.id === 'review' ? 10 : 0)); const e = tagEls[b.id]; if (!e) continue; e.style.left = `${(sx + dx) * r}px`; e.style.top = `${(sy + dy) * r}px`; } }
// lv: 건물마다 1~4단계. 높이를 단계에 맞춰 줄이고 늘린다
export function hubHtml(lv = {}, flags = 0) {
  B = BASE.map((b) => ({ ...b, h: Math.round(b.h * (0.55 + 0.15 * (lv[b.id] ?? 1))) })); flagsUp = flags;
  return `<div class="hub" id="hub"><canvas width="${W}" height="${H}" role="img" aria-label="연구소 단지. 건물을 누르면 그 메뉴로 갑니다"></canvas>${B.map((b) => `<button class="htag" data-go="${GO[b.id]}" data-b="${b.id}">${b.name}<small>${b.sub}</small></button>`).join('')}</div>`;
}
export function mountHub(root) {
  stopHub(); wrap = root.querySelector('#hub'); if (!wrap) return; cv = wrap.querySelector('canvas'); g = cv.getContext('2d'); g.imageSmoothingEnabled = false; tagEls = {};
  for (const e of wrap.querySelectorAll('.htag')) tagEls[e.dataset.b] = e;
  cv.addEventListener('click', (e) => { const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * W, my = (e.clientY - r.top) / r.height * H; let best = null, bd = 1e9; for (const b of B) { const [sx, sy] = P(b.x + b.w / 2, b.y + b.d / 2, b.h / 2); const dd = (sx - mx) ** 2 + (sy - my) ** 2; if (dd < bd) { bd = dd; best = b; } } if (best && bd < 1600) tagEls[best.id]?.click(); });
  alive = true; if (still()) { draw(0); alive = false; } else raf = requestAnimationFrame(draw);
  addEventListener('resize', tags);
}
export function stopHub() { alive = false; cancelAnimationFrame(raf); wrap = null; }
export const marketPhase = () => { mode = 'auto'; return phase(); };
