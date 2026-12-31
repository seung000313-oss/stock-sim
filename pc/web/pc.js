// PC 도구 화면: 보유·관심 종목 실시간 시세, 손절가·목표가 알림, 가상 자동매매(가짜 돈).
// 계산은 사이트와 같은 코드(core/ledger.js, core/advisor.js, core/sim.js)를 쓴다. 시세와 장부는 이 PC 안에서만 쓴다.
import * as L from '/core/ledger.js';
import { exits, suggestRules } from '/core/advisor.js';
import * as S from '/core/sim.js';

const $ = (s) => document.querySelector(s), esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), won = L.won, pct = L.pct;
const api = async (p, o) => { const r = await fetch(p, o); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(j?.error ?? `오류 ${r.status}`); return j; };
const put = (n, v) => api(`/api/store/${n}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
const kst = () => { const d = new Date(Date.now() + 9 * 36e5); return { date: d.toISOString().slice(0, 10), hm: d.getUTCHours() * 100 + d.getUTCMinutes() }; };

let LG = null, M = null, book = null, alerts = { log: [], sent: {} }, cal = null;
const live = {}; // 코드별 오늘 가격 { o, h, l, c, at }
const state = (t, bad = false) => { const e = $('#state'); e.textContent = t; e.classList.toggle('bad', bad); };

async function boot() {
  const st = await api('/api/status').catch(() => null);
  if (st && st.key !== '찾음') state(st.key, true); else state(st?.fake ? '시험 모드(지어낸 시세)' : '시세 연결 중');
  [LG, book, alerts] = await Promise.all([api('/api/store/ledger'), api('/api/store/paper'), api('/api/store/alerts')]);
  LG = LG ? L.clean(LG) : null; book ??= S.book(10_000_000); alerts ??= { log: [], sent: {} };
  M = await api('/api/market').catch(() => ({ stocks: [] })); cal = await api('/api/calendar').catch(() => null);
  drawLedger(); drawAlerts(); drawPaper(); await prices(); watch(); listen(); setInterval(cycle, 30_000); cycle();
}

// ── 장부와 시세 ──
const rows = () => (LG ? L.view(LG).rows : []);
const pxOf = (code) => M?.stocks?.find((s) => s.code === code)?.px ?? null;
function levels(r) { if (r.stop || r.target) return { stop: r.stop ?? null, target: r.target ?? null, by: '내가 정한 값' }; const e = exits({ avg: r.avg, qty: r.qty, px: pxOf(r.code), last: r.price, stopPct: LG.rules.stopPct }); return e ? { stop: e.stop, target: e.target, by: '제안 값(검증 전)' } : { stop: null, target: null, by: '' }; }
function codes() { return [...new Set([...rows().map((r) => r.code), ...(LG?.watch ?? []).map((w) => w.code), ...Object.keys(book?.pos ?? {}), ...pickCodes])].filter((c) => /^[A-Za-z0-9.\-]{1,12}$/.test(c)); }
let pickCodes = [];
async function prices() {
  const cs = codes(); if (!cs.length) return;
  try { const j = await api(`/api/prices?symbols=${cs.join(',')}`); for (const x of j.result ?? []) tick(x.symbol, Number(x.lastPrice), false); state('시세 연결됨'); }
  catch (e) { state(e.message, true); }
}
function watch() { api('/api/watch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codes: codes() }) }).catch(() => {}); }
function listen() {
  const es = new EventSource('/api/events');
  es.onmessage = (m) => { const e = JSON.parse(m.data); if (e.type === 'tick') tick(e.code, e.price, true); else if (e.type === 'state') state(e.error || `실시간 ${e.ws}`, !!e.error); };
  es.onerror = () => state('도구 창이 꺼진 것 같아요. 투자복기실_PC를 다시 켜 주세요.', true);
}
function tick(code, p, rt) {
  if (!(p > 0)) return; const d = kst().date, x = live[code]?.d === d ? live[code] : { d, o: p, h: p, l: p, c: p }; x.h = Math.max(x.h, p); x.l = Math.min(x.l, p); x.c = p; x.at = Date.now(); live[code] = x;
  const td = document.querySelector(`[data-px="${code}"]`); if (td) { td.textContent = won(p); if (rt) { td.classList.remove('flash'); void td.offsetWidth; td.classList.add('flash'); } }
  check(code, p); if (rt && book?.pos[code] && open()) { const r = S.onPrice(book, code, p, d); if (r.t) { book = r.b; saveBook(); drawPaper(); } }
}

function drawLedger() {
  const box = $('#quotes'); if (!LG) { box.innerHTML = '<p>휴대폰 사이트의 장부 타워 > 내 규칙 > 장부 옮기기에서 장부 파일을 내보낸 뒤, 그 파일을 위 단추로 불러와 주세요.</p>'; return; }
  const rs = rows(); $('#ledgermsg').textContent = `보유 ${LG.holdings.length}종목, 관심 ${LG.watch.length}종목`;
  box.innerHTML = rs.length ? `<table><thead><tr><th>종목</th><th>수량</th><th>평균 단가</th><th>지금</th><th>손절가</th><th>목표가</th></tr></thead><tbody>${rs.map((r) => { const v = levels(r); return `<tr><td>${esc(r.name)}<br><small class="src">${esc(r.code)} · ${esc(v.by)}</small></td><td>${won(r.qty)}</td><td>${won(r.avg)}</td><td data-px="${esc(r.code)}">${live[r.code] ? won(live[r.code].c) : '-'}</td><td>${v.stop ? won(v.stop) : '-'}</td><td>${v.target ? won(v.target) : '-'}</td></tr>`; }).join('')}</tbody></table>` : '<p>보유 종목이 없어요.</p>';
}

// ── 알림 ──
function check(code, p) {
  const r = rows().find((x) => x.code === code); if (!r) return; const v = levels(r), d = kst().date;
  const fire = (k, t) => { const key = `${d}:${code}:${k}`; if (alerts.sent[key]) return; alerts.sent[key] = 1; alerts.log = [{ at: new Date().toLocaleString('ko-KR'), t }, ...alerts.log].slice(0, 200); put('alerts', alerts); drawAlerts();
    api('/api/alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: `투자 복기실: ${r.name}`, body: t }) }).catch(() => {});
    if ('Notification' in window && Notification.permission === 'granted') new Notification(`투자 복기실: ${r.name}`, { body: t }); };
  if (v.stop && p <= v.stop) fire('stop', `${r.name} ${won(p)}원, 손절가 ${won(v.stop)}원 이하예요. 계획대로라면 정리를 검토할 때예요.`);
  if (v.target && p >= v.target) fire('target', `${r.name} ${won(p)}원, 목표가 ${won(v.target)}원에 닿았어요. 계획대로라면 절반 매도를 검토할 때예요.`);
}
function drawAlerts() { $('#alog').innerHTML = alerts.log.length ? alerts.log.map((a) => `<li><small class="src">${esc(a.at)}</small> ${esc(a.t)}</li>`).join('') : '<li>아직 알림이 없어요.</li>'; }

// ── 가상 자동매매: 장 시작 뒤 한 번 사고(전날 정한 매도 먼저), 장중 목표가 절반 매도, 장 마감 뒤 하루 정리 ──
const reg = () => cal?.result?.today?.integrated?.regularMarket;
const open = () => { const r = reg(); if (!r) return false; const now = Date.now(); return now >= Date.parse(r.startTime) && now < Date.parse(r.endTime); };
const closed = () => { const r = reg(); return !!r && Date.now() >= Date.parse(r.endTime) + 60_000; };
const saveBook = () => put('paper', book);
const rules = () => suggestRules(LG?.profile?.capital > 0 && LG?.profile?.maxLoss > 0 ? LG.profile : { capital: 10_000_000, maxLoss: 1_000_000 }, M);
async function cycle() {
  const { date } = kst(); if (!reg() || cal.result.today.date !== date) cal = await api('/api/calendar').catch(() => cal);
  if (!reg() || !book) return; const R = rules(); if (!R) return;
  if (M?.sample && !M.fakeOk) { $('#pstat').insertAdjacentHTML('afterbegin', '<p class="src">사이트의 시장 자료를 받지 못해 오늘은 가상 매매를 쉬어요. 인터넷 연결을 확인해 주세요.</p>'); return; }
  if (open() && book.openDone !== date && Date.now() >= Date.parse(reg().startTime) + 60_000) {
    await prices(); const o = S.atOpen(book, (c) => live[c]?.o, date); book = o.b;
    const ps = S.picks(book, M, R, S.equity(book, (c) => live[c]?.c), 3); pickCodes = ps.map((x) => x.p.code); watch(); await prices();
    for (const { c, p } of ps) { const now = live[p.code]?.c; if (!S.entryOk(p, now)) { book.skipped = [...(book.skipped ?? []), { date, code: p.code, name: p.name, why: !now ? '지금 가격을 못 받아 건너뜀' : now <= p.stop ? `지금 가격 ${won(now)}원이 이미 손절가 ${won(p.stop)}원 이하라 건너뜀` : `지금 가격 ${won(now)}원이 계획가 ${won(p.entry)}원보다 3% 넘게 높아 건너뜀` }].slice(-100); continue; }
      const r = S.buy(book, { code: p.code, name: p.name, market: c.market, price: now, qty: p.qty, stop: p.stop, target: p.target, date, why: [`점수 ${c.score}점`, ...p.why] }); if (r.t) book = r.b; }
    book.openDone = date; saveBook(); drawPaper();
  }
  if (closed() && book.closeDone !== date) {
    const bars = (code) => { const h = (pxOf(code) ?? []).filter((r) => r[0] < date), x = live[code]; return x?.d === date ? [...h, [date, x.o, x.h, x.l, x.c, 0]] : h; };
    book = S.endOfDay(book, bars, R, date); const k = await api('/api/index').catch(() => null), kv = Number(k?.result?.find((x) => x.symbol === 'KOSPI')?.lastPrice) || null;
    book.equity = book.equity.map((e) => (e[0] === date ? [e[0], e[1], kv] : e)); book.closeDone = date; saveBook(); drawPaper();
  }
}
function drawPaper() {
  const k = book.equity.filter((e) => e[2]).map((e) => [e[0], e[2]]), r = S.report(book, k), eq = S.equity(book, (c) => live[c]?.c);
  $('#pstat').innerHTML = `<div class="stat"><div><small>가상 평가액</small><b>${won(eq)}원</b></div><div><small>가상 수익률</small><b class="${eq > book.start ? 'up' : eq < book.start ? 'dn' : ''}">${pct(eq / book.start - 1)}</b></div><div><small>같은 기간 코스피</small><b>${r.kospi == null ? '기록 쌓는 중' : pct(r.kospi)}</b></div><div><small>끝난 매매</small><b>${r.trades}건</b></div><div><small>이긴 비율</small><b>${r.win == null ? '-' : pct(r.win, 0).replace('+', '')}</b></div><div><small>가장 크게 빠진 폭</small><b>${pct(r.mdd)}</b></div></div>
  <p class="src">보유 ${Object.keys(book.pos).length}종목 · 현금 ${won(book.cash)}원 · 쓴 비용 ${won(r.costs)}원${book.pending.length ? ` · 내일 시가에 팔 것 ${book.pending.length}건` : ''}</p>`;
  const t = [...book.trades].reverse().slice(0, 50);
  $('#ptrades').innerHTML = t.length ? `<table><thead><tr><th>날짜·종목</th><th>구분</th><th>가격</th><th>수량</th><th>손익</th></tr></thead><tbody>${t.map((x) => `<tr><td>${esc(x.date)} ${esc(x.name)}<br><small class="src">${esc(x.side === 'buy' ? (x.why ?? []).join(' · ') : x.reason)}</small></td><td>${x.side === 'buy' ? '삼' : '팖'}</td><td>${won(x.price)}</td><td>${won(x.qty)}</td><td class="${x.pnl > 0 ? 'up' : x.pnl < 0 ? 'dn' : ''}">${x.pnl == null ? '' : won(x.pnl)}</td></tr>`).join('')}</tbody></table>` : '<p class="src">아직 가상 매매가 없어요. 다음 거래일 장이 열리고 1분 뒤 첫 매매를 해요.</p>';
}

// ── 단추 ──
$('#ledgerin').addEventListener('change', async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const r = L.unpack(await f.text()); if (r.err) { $('#ledgermsg').textContent = r.err; return; } LG = r.L; await put('ledger', LG); drawLedger(); await prices(); watch(); if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); });
$('#toss').addEventListener('click', async () => { try { const j = await api('/api/holdings'); $('#ledgermsg').textContent = j.items.length ? `토스 계좌 보유: ${j.items.map((i) => `${i.name} ${won(Number(i.quantity))}주(평균 ${won(Number(i.averagePurchasePrice))}원)`).join(', ')}` : '토스 계좌에 보유 종목이 없어요.'; } catch (e) { $('#ledgermsg').textContent = e.message; } });
$('#preset').addEventListener('click', async (e) => { const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 가상 기록이 모두 지워져요'; return; } book = S.book(10_000_000); await saveBook(); b.dataset.sure = ''; b.textContent = '가상 계좌 처음부터'; drawPaper(); });
boot();
