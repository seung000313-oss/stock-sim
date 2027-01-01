// 첫 화면: 위에서 내려다본 투자 사무실 한 층. 방과 책상마다 기존 메뉴가 하나씩 들어 있다.
// 상태 표시는 실제 상태(새 공시, 손절가 근접, 복습할 문제 등)가 있을 때만 붙인다. 숫자가 없으면 아무것도 붙이지 않는다.
import { headline, line } from '../core/markets.js';
import * as L from '../core/ledger.js';
import { themeOf } from './themes.js';
import { seatMotion } from './seatmotion.js';
import { mountLife } from './life.js';
import { WX } from './floor2.js';
import { skyNow, wxNow, paintSky } from './weather.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// 방: 이름, 들어 있는 메뉴, 이동할 곳. 책상 방에는 담당 동료가 앉는다
export const ROOMS = [
  { id: 'boss', name: '대표실', sub: '내 수익률 · 오늘 할 일', go: 'today' },
  { id: 'hold', name: '장부실', sub: '보유 · 일지 · 내 규칙', go: 'ledger:hold', desks: ['gyeol', 'red'] },
  { id: 'study', name: '분석실', sub: '제안 · 관심 종목', go: 'ledger', desks: ['blue', 'jian', 'serin', 'doyun'] },
  { id: 'meet', name: '회의실', sub: '매매 복기', go: 'review' },
  { id: 'news', name: '시황실', sub: '공시 · 환율 · 금리', go: 'today', desks: ['rumi', 'yellow'] },
  { id: 'paper', name: '모의 매매석', sub: '가상 1,000만 원', go: 'paper', desks: ['chaewon', 'sera'] },
  { id: 'train', name: '훈련실', sub: '게임 · 6개 장', go: 'home' },
  { id: 'lounge', name: '휴게실', sub: '이야기 · 동료', go: 'tales' },
  { id: 'info', name: '안내 데스크', sub: '개념 도감', go: 'guide' },
];
const SHORT = { blue: '재무제표', red: '매매', yellow: '거시경제', chaewon: '주문·호가', jian: '감사·현금', serin: '가치·배당', doyun: '금리·채권', rumi: '공시', gyeol: '리스크', sera: '차트' };
// 첫 화면 혼잣말: 실제 시장 소식이나 승현의 거래로 들릴 말은 빼고 바꾼다(이야기·문제 화면의 대사는 cast.json 그대로)
const CALM = {
  yellow: ['큰 그림부터 그려 볼까요?', '환율 공부는 커피랑 같이요.', '경제 기사 읽는 법 알려 드릴게요.'],
  rumi: ['딩동이가 울면 진짜 중요한 거야.', '유상증자랑 무상증자, 헷갈리지 마!', '공시는 제목보다 본문이야!'],
  doyun: ['만기를 먼저 보십시오.', '채권은 약속입니다.', '표는 천천히 읽으십시오.'],
  jian: ['주석부터 읽으세요.', '감사의견이 한정이면 거기서 멈춥니다.', '현금흐름표도 같이 보세요.'],
  chaewon: ['주문 유형부터 확인해 드릴게요.', '주문 화면은 천천히 보세요.', '수수료와 세금은 따로 계산해요.'],
  sera: ['이번엔 내가 이겨.', '기다리는 건 취향 아니야.', '차트 그리기 내기할래?'],
};
const chip = (s) => (s?.t ? `<span class="ochip ${s.tone ?? ''}">${esc(s.t)}</span>` : '');
const first = (n) => (n.length > 2 ? n.slice(1) : n); // 이름표는 짧게(성 빼기)

// 첫 화면에는 10명이 모두 앉는다(승현 요청 12-31). 이미 만난 동료인지는 휴게실과 인물 화면에서만 구분한다
function desk(id, C, st, go) {
  const c = C[id], who = esc(c.name); go = st?.go ?? go; // 머리 위 표시를 누르면 그 알림이 있는 곳으로
  return `<button class="odesk" data-go="${go}" data-who="${id}" style="--c:${c.color};--t:${c.tint}" aria-label="${who}, ${SHORT[id]} 담당${st?.t ? `, ${esc(st.t)}` : ''}">
  ${chip(st)}<span class="osit"><img src="assets/cast/${id}-3.webp" alt="" loading="lazy" decoding="async"></span>
  <span class="otable"><i class="mon l"></i><i class="mon r"></i></span><span class="oname"><b>${esc(first(c.name))}</b><small>${SHORT[id]}</small></span></button>`;
}
function room(r, C, S) {
  const body = r.desks ? `<div class="odesks n${r.desks.length}">${r.desks.map((d) => desk(d, C, S.who[d], r.go)).join('')}</div>` : furniture(r, S);
  const rc = S.room[r.id];
  return `<section class="oroom r-${r.id}" data-zone="${r.id}" style="grid-area:${r.id}"><button class="ohead" data-go="${rc?.go ?? r.go}"><b>${r.name}</b><small>${r.sub}</small>${chip(rc)}</button>${body}</section>`;
}
// 한 층 사무실 그림(3차 디자인). 칠판·화면 글은 실제 상태(S.note, 대표실 수익률)만 쓰고, 없으면 비운다
function floor2(C, S, T, sky) {
  const people = Object.fromEntries(Object.keys(SHORT).filter((d) => C[d]).map((d) => [d, { name: first(C[d].name), role: SHORT[d], color: C[d].color, chip: S.who[d], go: S.who[d]?.go }])), B = S.boss ?? {};
  talk = Object.fromEntries(Object.keys(people).filter((d) => !people[d].chip?.t).map((d) => [d, (CALM[d] ?? C[d].hi ?? []).filter((t) => t.length <= 28)])); // 말풍선: 머리 위 표시가 없는 사람의 짧은 인사말
  const boards = { ...S.note, boss: `<small>보유 수익률</small><b class="${B.ret > 0 ? 'up' : B.ret < 0 ? 'dn' : ''}">${esc(B.retText ?? '-')}</b>${B.short ? `<small>${esc(B.short)}</small>` : ''}` };
  for (const k of Object.keys(boards)) if (k !== 'boss') boards[k] = boards[k] ? esc(boards[k]) : '';
  return T.floorHtml(ROOMS.map((r) => ({ ...r, chip: S.room[r.id] })), people, boards, T.dir, sky);
}
const skyOf = (now) => skyNow(now); // 서울 시간. 해 뜨고 지는 시각을 받았으면 그 기준(weather.js)
function furniture(r, S) { // 사람 없는 방은 가구 그림과 한 줄 요약
  const b = S.boss ?? {};
  if (r.id === 'boss') return `<button class="ofurn boss" data-go="ledger:hold"><i class="bdesk"></i><span class="bnum"><small>보유 수익률</small><b class="${b.ret > 0 ? 'up' : b.ret < 0 ? 'dn' : ''}">${b.retText ?? '-'}</b><small>${esc(b.note ?? '')}</small></span></button>`;
  const n = S.note?.[r.id]; return `<button class="ofurn f-${r.id}" data-go="${r.go}" aria-label="${r.name} 들어가기"><i></i><i></i><i></i>${n ? `<span class="onote">${esc(n)}</span>` : ''}</button>`;
}
export function officeHtml(C, S = {}, now = Date.now(), theme = 'wood') {
  const T = themeOf(theme), sky = S.sky ?? skyOf(now);
  S = { who: {}, room: {}, ...S };
  const h = headline(now), ids = ROOMS.flatMap((r) => r.desks ?? []).filter((id) => C[id]), tick = [...(S.tick ?? []).map((t) => `<b>${esc(t.k)}</b><em>${esc(t.v)}</em><i>${esc(t.d)}</i>`), `<b>${h.big}</b><em>${h.at} ${h.big.includes('열림') ? '마감' : '개장'}</em>`], k = new Date(now + 9 * 36e5), clock = `${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
  return `<div class="office th-${T.id} wx-${WX.includes(S.weather ?? wxNow(now)?.kind) ? S.weather ?? wxNow(now).kind : 'clear'}" id="office" data-theme="${T.id}">
  <div class="owin sky-${sky}"><i class="owx0" aria-hidden="true"></i><canvas class="ocity" width="240" height="60" aria-hidden="true"></canvas>
    <div class="oboard" role="status"><span class="otick">${tick[0]}</span><span class="oclk">${clock}</span><small>${esc(line(h.kr, now))}</small><small>${esc(line(h.us, now))}</small>${S.asof ? `<small class="asof">국내 자료는 ${esc(S.asof)} 종가 기준</small>` : ''}<template class="oticks">${tick.slice(1).map((t) => `<span>${t}</span>`).join('')}</template></div></div>
  <div class="obody"><aside class="oroster" aria-label="동료">${ids.map((id) => `<button class="oface" data-go="${S.who[id]?.go ?? ROOMS.find((r) => r.desks?.includes(id))?.go ?? 'tales'}" data-who="${id}" style="--c:${C[id].color}"><img src="assets/cast/${id}-3.webp" alt=""><b>${esc(first(C[id].name))}</b>${chip(S.who[id])}</button>`).join('')}</aside>
    <div class="ofloorw"><div class="ofloor" id="ofloor">${floor2(C, S, T, sky)}</div></div></div>
  <nav class="ozones" aria-label="구역">${[['all', '전체'], ...ROOMS.map((r) => [r.id, r.name])].map(([id, n]) => `<button data-zone-go="${id}"${id === 'all' ? ' class="on"' : ''}>${n}</button>`).join('')}</nav></div>`;
}

// 창밖: 강과 도시. 한국 시간으로 낮, 저녁, 밤 색을 바꾼다
const SKY = { day: ['#a9d3f0', '#d7ecfa', '#8fb3d1', '#6fa6cf'], dusk: ['#f0ab8c', '#ffd9b8', '#c98f84', '#d99a86'], night: ['#27305e', '#3a4478', '#1f2647', '#2e3a6e'] };
function city(cv, now, mood) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, hr = new Date(now + 9 * 36e5).getUTCHours(), ph = hr >= 7 && hr < 17 ? 'day' : hr >= 17 && hr < 19 ? 'dusk' : 'night', [s1, s2, bld, river] = SKY[ph];
  for (let y = 0; y < H; y++) { g.fillStyle = y < 22 ? s1 : s2; g.fillRect(0, y, W, 1); }
  if (ph === 'night') for (let i = 0; i < 24; i++) { g.fillStyle = '#e8ecff'; g.fillRect((i * 37) % W, (i * 11) % 20, 1, 1); }
  if (mood === 'up' && ph !== 'night') { g.fillStyle = '#ffd400'; g.fillRect(212, 5, 12, 12); g.fillStyle = '#fff1a0'; g.fillRect(208, 10, 20, 2); g.fillRect(217, 1, 2, 20); } // 오른 종목이 많은 날은 해
  if (mood === 'down' || ph === 'night') {} else for (let i = 0; i < 3; i++) { g.fillStyle = '#ffffff'; const x = 20 + i * 80; g.fillRect(x, 6 + i * 4, 22, 3); g.fillRect(x + 5, 4 + i * 4, 10, 2); }
  if (mood === 'down') for (let i = 0; i < 5; i++) { g.fillStyle = ph === 'night' ? '#4a5380' : '#b9c4d2'; const x = i * 52 - 8; g.fillRect(x, 4 + (i % 2) * 5, 44, 6); g.fillRect(x + 8, 1 + (i % 2) * 5, 24, 4); } // 내린 종목이 많은 날은 구름
  for (let i = 0; i < 40; i++) { const x = i * 6, h = 8 + ((i * 53) % 19) + (i % 7 === 3 ? 10 : 0); g.fillStyle = bld; g.fillRect(x, 40 - h, 5, h); for (let j = 0; j < 3; j++) { g.fillStyle = ph === 'night' ? ((i + j) % 3 ? '#ffd400' : '#3a4478') : '#c4dcee'; g.fillRect(x + 1 + (j % 2) * 2, 42 - h + j * 4, 1, 2); } }
  g.fillStyle = ph === 'night' ? '#5b6696' : '#5e7f99'; g.fillRect(178, 12, 2, 28); g.fillRect(176, 10, 6, 4); // 탑 하나
  g.fillStyle = river; g.fillRect(0, 40, W, 12); g.fillStyle = ph === 'night' ? '#4a5a96' : '#a9d3f0'; for (let i = 0; i < 14; i++) g.fillRect((i * 29) % W, 43 + (i % 3) * 3, 8, 1);
  g.fillStyle = '#1b1a3a'; g.fillRect(0, 39, W, 1); for (let x = 30; x < W; x += 60) g.fillRect(x, 40, 1, 2); // 다리
  g.fillStyle = ph === 'night' ? '#2c3a2e' : '#7cbf72'; g.fillRect(0, 52, W, 8);
}
let wrap = null, timer = 0, still = () => {}, stopWalk = () => {}, talk = {};
export function stopOffice() { clearInterval(timer); stopWalk(); stopWalk = () => {}; still(); still = () => {}; wrap = null; }
export function mountOffice(root, now = Date.now(), mood = '') {
  stopOffice(); wrap = root.querySelector('#office'); if (!wrap) return; const cv = wrap.querySelector('.ocity'); city(cv, now, mood);
  const tk = wrap.querySelector('.otick'), list = [tk.innerHTML, ...[...wrap.querySelector('.oticks').content.children].map((e) => e.innerHTML)]; let i = 0;
  if (list.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => { if (!tk.isConnected) return stopOffice(); i = (i + 1) % list.length; tk.innerHTML = list[i]; }, 4000); // 전광판은 4초마다 다음 지표
  const floor = wrap.querySelector('#ofloor'), fw = wrap.querySelector('.ofloorw'), toRoom = themeOf(wrap.dataset.theme).mountFloor(fw, wrap.querySelector('.owin')); stopWalk = mountLife(floor, wrap.dataset.theme); still = seatMotion(floor, talk); paintSky(wrap);
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-zone-go]'); if (!b) return;
    for (const x of wrap.querySelectorAll('[data-zone-go]')) x.classList.toggle('on', x === b);
    for (const x of wrap.querySelectorAll('.oroom')) x.classList.toggle('here', x.dataset.zone === b.dataset.zoneGo);
    const z = b.dataset.zoneGo, r = floor.querySelector(`[data-zone="${z}"]`);
    if (matchMedia('(min-width: 900px)').matches) { // 넓은 화면은 그 방으로 확대
      if (z === 'all' || !r) { floor.style.transform = ''; return; }
      const k = Math.min(2.2, fw.clientWidth / r.offsetWidth * 0.9, fw.clientHeight / r.offsetHeight * 0.9), cx = r.offsetLeft + r.offsetWidth / 2, cy = r.offsetTop + r.offsetHeight / 2;
      const clampv = (v, box, all) => Math.min(0, Math.max(box - all * k, v)); floor.style.transform = `translate(${clampv(fw.clientWidth / 2 - cx * k, fw.clientWidth, floor.offsetWidth)}px, ${clampv(fw.clientHeight / 2 - cy * k, fw.clientHeight, floor.offsetHeight)}px) scale(${k})`;
    } else toRoom(z);
  });
}

// 실제 상태 모으기: 장부(LG), 수집 자료(M), 훈련 기록(log), 합류한 동료, 다음 훈련 구역. 셀 수 있는 것이 0이면 표시하지 않는다
const md = (d) => String(d ?? '').slice(5).replace('-', '.');
export function officeState({ LG, M, log = {}, joined = [], next = '', fresh = 0 }) {
  const who = {}, room = {}, note = {}, V = L.view(LG), F = L.flags(LG, V), n = (k) => F.filter((f) => f.k === k).length;
  const near = V.rows.filter((r) => { const s = r.stop ?? (LG.rules.stopPct ? r.avg * (1 - LG.rules.stopPct / 100) : null); return r.price && s && r.price > s && r.price <= s * 1.03; }).length;
  if (n('stop')) who.gyeol = { t: `손절 기준 아래 ${n('stop')}`, tone: 'risk', go: 'ledger:hold' }; else if (near) who.gyeol = { t: `손절가 근접 ${near}`, tone: 'risk', go: 'ledger:hold' };
  if (n('target')) who.red = { t: `목표가 도달 ${n('target')}`, go: 'ledger:hold' };
  if (n('price')) who.chaewon = { t: `시세 없음 ${n('price')}`, tone: 'mute', go: 'ledger:hold' };
  if (n('weight') + n('sector')) room.hold = { t: `비중 초과 ${n('weight') + n('sector')}`, tone: 'risk' };
  const mine = new Set([...LG.holdings, ...LG.watch].map((h) => h.code)), S = M?.stocks ?? [];
  if (M && !M.sample) {
    const from = new Date(Date.parse(M.asof) - 6 * 864e5).toISOString().slice(0, 10), disc = S.filter((s) => mine.has(s.code)).reduce((a, s) => a + (s.disc ?? []).filter((d) => d.date >= from).length, 0);
    if (disc) who.rumi = { t: `새 공시 ${disc}`, tone: 'info', go: 'today' };
    const bad = S.filter((s) => mine.has(s.code) && (s.warn || s.halt)).length; if (bad) who.jian = { t: `관리·정지 ${bad}`, tone: 'risk', go: 'ledger:hold' };
    if (M.fx?.chg20 != null) { const v = `${M.fx.chg20 > 0 ? '+' : ''}${(M.fx.chg20 * 100).toFixed(1)}%`; who.yellow = { t: `환율 ${v}`, full: `원/달러 환율 20일 ${v}`, go: 'today' }; } // 머리 위 표시는 짧게, 읽어 주는 글은 길게
    const us10 = M.us?.list?.find((x) => x.id === 'DGS10');
    if (!M.rate && !us10) who.doyun = { t: '금리 자료 없음', tone: 'mute' };
    else if (M.rate?.chg20 != null) { const v = `${M.rate.chg20 > 0 ? '+' : ''}${M.rate.chg20.toFixed(2)}%p`; who.doyun = { t: `국고채 ${v}`, full: `국고채 3년 금리 20일 ${v}`, go: 'today' }; }
  }
  const paper = V && L.view(LG, 'paper').rows.length; if (paper) who.sera = { t: `모의 보유 ${paper}`, go: 'paper' };
  const rv = L.unreviewed(LG).length; if (rv) { room.meet = { t: `쓸 복기 ${rv}` }; note.meet = `복기할 매매 ${rv}건`; }
  const wrong = Object.values(log).filter((x) => x[1] < x[0] && !x[3]).length; if (wrong) room.train = { t: `복습 ${wrong}문제` };
  if (next) note.train = `다음 구역: ${next.replace(/^(\d+)-(\d+)$/, '$1장 $2구역')}`;
  if (fresh) room.lounge = { t: '새 이야기' };
  note.lounge = `함께하는 동료 ${joined.length}명`;
  const fl = F.filter((f) => f.k !== 'price').length + L.flags(LG, L.view(LG, 'paper')).filter((f) => f.k !== 'price').length + rv; if (fl) room.boss = { t: `오늘 확인 ${fl}`, tone: 'risk' };
  const has = V.rows.filter((r) => r.price), cost = has.reduce((a, r) => a + r.avg * r.qty, 0), val = has.reduce((a, r) => a + r.price * r.qty, 0), ret = cost ? val / cost - 1 : null;
  const kospi = M?.index?.list?.find((x) => x.n === '코스피'), kx = kospi?.chg20 != null ? ` · 코스피 20일 ${L.pct(kospi.chg20)}` : '';
  const boss = ret == null ? { retText: LG.holdings.length ? '시세 대기' : '-', note: LG.holdings.length ? '시세를 불러오는 중이에요' : '보유 종목을 넣으면 보여요', short: LG.holdings.length ? '시세 불러오는 중' : '보유 종목 없음' } : { ret, retText: L.pct(ret), note: `${V.rows.length}종목 중 ${has.length}종목 시세 기준${kx}`, short: `${V.rows.length}종목 중 ${has.length}종목 기준` };
  const tick = [], st = S.filter((s) => !s.extra && s.px?.length > 1);
  if (M?.fx?.last) tick.push({ k: '원/달러', v: `${M.fx.last[1].toLocaleString('ko-KR', { maximumFractionDigits: 1 })}원`, d: md(M.fx.last[0]) });
  const up = st.filter((s) => s.px.at(-1)[4] > s.px.at(-2)[4]).length, dn = st.filter((s) => s.px.at(-1)[4] < s.px.at(-2)[4]).length;
  if (st.length && !M.sample) tick.push({ k: '큰 회사', v: `오름 ${up} · 내림 ${dn}`, d: md(M.asof) }); // 몇 곳 기준인지는 장부 타워 제안 탭에 있다
  for (const x of M?.index?.list ?? []) tick.push({ k: x.n, v: `${x.last[1].toLocaleString('ko-KR', { maximumFractionDigits: 2 })}${x.chg1 != null ? ` (${L.pct(x.chg1)})` : ''}`, d: md(x.last[0]) });
  if (M?.rate?.last) tick.push({ k: '국고채 3년', v: `${M.rate.last[1].toFixed(2)}%`, d: md(M.rate.last[0]) });
  for (const x of (M?.us?.list ?? []).filter((y) => y.id !== 'DFF')) tick.push({ k: x.n, v: `${x.last[1].toFixed(2)}%`, d: `${md(x.last[0])} FRED` });
  const mood = !st.length || M.sample ? '' : up / st.length > 0.6 ? 'up' : dn / st.length > 0.6 ? 'down' : '';
  return { who, room, note, boss, tick, mood, joined, asof: M && !M.sample ? md(M.asof) : '' };
}
// 방 안 화면 틀(roomframe.js)이 쓰는 인물 표와 지금 시간대
export const peopleOf = (C = {}) => Object.fromEntries(Object.keys(SHORT).filter((d) => C[d]).map((d) => [d, { name: first(C[d].name), role: SHORT[d], color: C[d].color }]));
export { skyNow };
