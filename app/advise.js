// 장부 타워의 '제안' 탭: 사이트가 규칙, 관심 종목 후보, 매매 계획을 먼저 내고, 승현은 실제 체결만 넣는다.
// 계산은 core/advisor.js. 시장 자료는 data/market/latest.json(자동 수집), 없으면 지어낸 sample.json을 쓴다.
import { $, esc, icon } from './ui.js';
import * as A from '../core/advisor.js';
import * as L from '../core/ledger.js';

let M = null, tried = false, redraw = null;
const asked = new Set();
async function loadCodes(codes) { // 보유·관심 종목 가운데 후보 파일에 없는 종목은 종목별 파일을 받는다
  const need = codes.filter((c) => !asked.has(c) && !M.stocks.some((s) => s.code === c)); if (!need.length || M.sample) return; need.forEach((c) => asked.add(c));
  const got = await Promise.all(need.map((c) => fetch(`data/market/s/${encodeURIComponent(c)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  const add = got.filter(Boolean).map((x) => ({ ...x.stock, extra: true })); if (add.length) { M = { ...M, stocks: [...M.stocks, ...add] }; redraw?.(); }
}
// 종목명 자동완성과 보유 종목 시세: data/market/names.json(전 종목 [코드, 이름, 시장, 업종, 종가, 날짜]). 없으면 후보 파일로 대신한다
let N = null, nTried = null;
export function loadNames() {
  if (N) return Promise.resolve(N); if (nTried) return nTried;
  nTried = (async () => {
    try { const r = await fetch('data/market/names.json', { cache: 'no-cache' }); if (r.ok) N = await r.json(); } catch { /* 후보 파일로 */ }
    if (!N && await loadMarket()) N = { asof: M.asof, sample: !!M.sample, list: M.stocks.map((s) => [s.code, s.name, s.market, s.sector ?? null, s.px.at(-1)[4], s.px.at(-1)[0]]) };
    if (N && M?.sample) N.sample = true; return N;
  })();
  return nTried;
}
export const names = () => N;
// 손절가 계산에 쓸 종목별 시세(최근 130거래일)
const pxs = new Map(), sdat = new Map();
export async function stockPx(code) {
  if (pxs.has(code)) return pxs.get(code); await loadMarket(); const inM = M?.stocks.find((s) => s.code === code);
  let px = inM?.px ?? null; sdat.set(code, inM ?? null); if (!inM && M && !M.sample) { try { const r = await fetch(`data/market/s/${encodeURIComponent(code)}.json`); if (r.ok) { const st = (await r.json()).stock ?? null; px = st?.px ?? null; sdat.set(code, st); } } catch { /* 없음 */ } }
  pxs.set(code, px); return px;
}
export const pxNow = (code) => pxs.get(code);
export const stockNow = (code) => sdat.get(code) ?? null; // 보유 평가에 쓰는 종목 자료(재무·공시·관리종목). 받기 전이면 null
let BT = null; // 지금 규칙의 과거 시험 성적(data/backtest.json)
export const backtest = () => BT;
export function loadBacktest() { return BT ? Promise.resolve(BT) : fetch('data/backtest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => (BT = j)).catch(() => null); }
export const market = () => M;
// 권리 일정(data/market/rights.json)과 미국 기업 재무(data/market/us.json). 수집이 안 된 날에는 파일이 없어 빈 값으로 둔다
let X = null, xLoading = null;
export const extra = () => X;
export function loadExtra() {
  if (X) return Promise.resolve(X);
  xLoading ??= Promise.all(['rights', 'us'].map((f) => fetch(`data/market/${f}.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null))).then(([rights, us]) => (X = { rights, us }));
  return xLoading;
}
let loading = null; // 받는 중에 다시 불러도 같은 약속을 돌려준다
export function loadMarket() {
  if (M) return Promise.resolve(true); if (tried) return loading; tried = true;
  loading = (async () => { for (const f of ['data/market/latest.json', 'data/market/sample.json']) { try { const r = await fetch(f, { cache: 'no-cache' }); if (r.ok) { M = await r.json(); return true; } } catch { /* 다음 파일 */ } } return false; })();
  return loading;
}
const won = L.won, val = (id) => $(`#${id}`)?.value?.trim() ?? '', num = (id) => Number(val(id).replace(/[,\s원]/g, ''));
const fld = (id, label, v = '') => `<label class="fld"><span>${label}</span><input id="${id}" type="text" inputmode="numeric" value="${esc(v)}"></label>`;
const badge = (t, k = '') => `<span class="tag ${k}">${t}</span>`;

export function advise(LG) {
  if (!M) { loadMarket(); return '<p class="adv-wait src">시장 자료를 불러오는 중이에요.</p>'; }
  const P = LG.profile, head = `<section class="adv-head">${M.sample ? `<p class="adv-sample">${icon('flag')}지금 보이는 종목은 모두 지어낸 예시예요. 실제 추천이 아니에요. 공시·시세 인증키를 저장소에 넣으면 실제 시장 자료로 바뀌어요.</p>` : ''}<p class="src">자료 기준일 ${esc(M.asof)} · ${esc(M.source ?? '')}${M.us ? ` · 미국 금리: ${esc(M.us.src)}. ${esc(M.us.notice)}` : ''} · 모든 제안은 과거 자료로 검증하기 전이라 틀릴 수 있어요. 사고팔지는 승현 님이 정해요.</p></section>`;
  const form = `<details class="lform"${P ? '' : ' open'}><summary>내 돈 상황(이 기기에만 저장)</summary><p>이 두 값은 승현 님만 알 수 있어서 직접 넣어요.</p><div class="grid">${fld('apcap', '총 투자금(원)', P?.capital ?? '')}${fld('aploss', '감당할 수 있는 최대 손실(원)', P?.maxLoss ?? '')}</div><button class="btn pri" data-act="apsave">저장하고 제안 받기</button></details>`;
  if (!P) return head + form + vars();
  const R = A.suggestRules(P, M), S = A.screen(base(), R), mine = new Set([...LG.holdings.map((h) => h.code), ...LG.watch.map((w) => w.code), ...L.positions(LG.journal, false).map((p) => p.code)]);
  loadCodes([...mine]); const iss = A.issues(M, [...mine]), top5 = S.list.filter((c) => c.score >= 55).slice(0, 5);
  return `${head}
  <section class="adv-rules"><h2 class="sh">제안 규칙 ${badge('검증 전', 'warn')}</h2><ul class="afields"><li><small>한 번 손절할 때 손실</small><b>${R.riskPct}% · ${won(P.capital * R.riskPct / 100)}원</b></li><li><small>종목당 비중</small><b>${R.maxWeight}%까지</b></li><li><small>업종당 비중</small><b>${R.sectorKnown ? `${R.maxSector}%까지` : '업종 자료 없어 점검 못 함'}</b></li><li><small>보유 기간</small><b>${R.holdDays}거래일, ${R.review}일마다 점검</b></li></ul><ul class="awhy">${R.why.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><button class="btn" data-act="apuse">이 규칙을 내 규칙에 넣기</button></section>
  ${iss.length ? `<section><h2 class="sh">내 종목 이슈</h2><ul class="aiss">${iss.map((x) => `<li class="t${x.tone}">${badge(x.kind === 'disc' ? '공시' : x.kind === 'earn' ? '실적' : '가격')}<b>${esc(x.name)}</b> ${esc(x.t)} <small>${esc(x.date)}</small></li>`).join('')}</ul></section>` : ''}
  <section><h2 class="sh">이번 주 후보 ${badge('검증 전', 'warn')}</h2><p class="src">같은 조건을 통과한 종목이 전체의 ${Math.round(S.crowd * 100)}%예요.${S.crowd > 0.4 ? ' 신호가 흔한 시기라 다른 사람과 자동 매매도 같은 종목을 볼 가능성이 커요.' : ''}</p>
  ${top5.length ? `<ol class="acands">${top5.map((c) => card(c, A.plan(c, R, P.capital, heldValue(LG, c.code)), mine.has(c.code))).join('')}</ol>` : '<p>오늘은 기준을 넘은 후보가 없어요. 사지 않는 것도 계획이에요.</p>'}</section>
  ${fills(LG)}${form}${vars()}`;
}
const base = () => ({ ...M, stocks: M.stocks.filter((s) => !s.extra) });
const heldValue = (LG, code) => { const p = L.positions(LG.journal, false).find((x) => x.code === code); return p ? p.qty * p.avg : 0; };
function card(c, p, has) {
  const parts = Object.entries(c.parts).map(([k, v]) => `<span>${k} ${v === null ? '확인 못 함' : `${v > 0 ? '+' : ''}${v}`}</span>`).join('');
  return `<li class="acand"><header><b>${esc(c.name)}</b><small>${esc(c.code)} · ${esc(c.sector ?? '')}${M.sample ? ' · 예시' : ''}</small><em class="asc">${c.score}점</em></header>${c.thin ? `<p class="amiss">자료가 모자라 ${c.max}점 만점으로 매긴 뒤 100점으로 환산했어요. 확인 못 한 항목: ${c.na.join(', ') || '재무 일부'}</p>` : ''}<p class="aparts">${parts}</p>
  ${c.pro.length ? `<p class="apro">고른 이유: ${c.pro.map(esc).join(', ')}</p>` : ''}${c.con.length ? `<p class="acon">반대 근거: ${c.con.map(esc).join(', ')}</p>` : ''}${c.miss.length ? `<p class="amiss">빠진 자료: ${c.miss.map(esc).join(', ')}</p>` : ''}${c.notes?.length ? `<p class="src">참고: ${c.notes.map(esc).join(' · ')}</p>` : ''}
  ${p && p.qty > 0 ? `<div class="aplan"><h3>매매 계획</h3><ul class="afields"><li><small>매수</small><b>${won(p.entry)}원 × ${won(p.qty)}주</b></li><li><small>금액</small><b>${won(p.amount)}원</b></li><li><small>손절가</small><b>${won(p.stop)}원(-${p.stopPct}%)</b></li><li><small>1차 목표</small><b>${won(p.target)}원</b></li></ul><p>${esc(p.enter)}</p><ul class="awhy">${p.exit.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="src">수량은 ${esc(p.limitBy)}에 맞췄어요. 손절하면 약 ${won(p.risk)}원 손실.</p></div>` : '<p class="src">비중 한도가 이미 찼거나 손절폭이 커서 살 수량이 없어요.</p>'}
  <div class="row">${has ? '' : `<button class="btn sm" data-act="apwatch" data-code="${esc(c.code)}">관심에 넣기</button>`}${p && p.qty > 0 ? `<button class="btn sm pri" data-act="apfill" data-code="${esc(c.code)}">체결 넣기</button>` : ''}</div>
  <div class="fillbox" id="fb_${esc(c.code)}" hidden></div></li>`;
}
function fills(LG) {
  const rows = (LG.plans ?? []).slice(-8).reverse(); if (!rows.length) return '';
  return `<section><h2 class="sh">계획과 실제 체결</h2><ul class="jlist">${rows.map((x) => `<li class="${x.side}"><b>${esc(x.date)} ${esc(x.name)} ${x.side === 'buy' ? '매수' : '매도'} ${won(x.price)}원 × ${won(x.qty)}주</b><small>계획 ${won(x.plan.entry)}원 × ${won(x.plan.qty)}주, 손절 ${won(x.plan.stop)}원</small>${x.notes.map((t) => `<small>${esc(t)}</small>`).join('')}</li>`).join('')}</ul></section>`;
}
function vars() {
  return `<details class="lform"><summary>점검한 것과 점검하지 못한 것</summary><h3>점검한 변수</h3><ul class="awhy">${A.coverage(M).checked.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><h3>점검하지 못한 변수</h3><ul class="awhy">${A.coverage(M).unchecked.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="src">시세는 공공데이터포털 자료라 거래일 다음 영업일 오후 1시 이후에 들어오고, 액면분할 같은 변화는 상장주식수 변화로 추정해 고쳐요. AI·자동 매매 쏠림은 종목별 공개 통계가 없어 거래량 급증과 공시 당일 반영 속도로 추정해요. 과거 자료로 효과를 확인하기 전까지 점수에서 최대 5점만 깎아요.</p></details>`;
}

export function adviseActs({ get, set, back, today }) {
  redraw = () => { if (document.querySelector('.adv-head')) back(); };
  const cand = (code) => { const LG = get(), R = A.suggestRules(LG.profile, M), c = A.screen(base(), R).list.find((x) => x.code === code); return { c, p: c && A.plan(c, R, LG.profile.capital, heldValue(LG, code)) }; };
  return {
    apsave() { const capital = num('apcap'), maxLoss = num('aploss'); if (!(capital > 0) || !(maxLoss > 0)) return back('두 값을 숫자로 넣어 주세요.'); if (maxLoss > capital) return back('감당할 손실은 총 투자금보다 작게 넣어 주세요.'); set({ ...get(), profile: { capital, maxLoss }, cash: get().cash ?? capital }); back('저장했어요. 제안을 다시 계산했어요.'); },
    apuse() { const LG = get(), R = A.suggestRules(LG.profile, M); set({ ...LG, rules: { ...LG.rules, riskPct: R.riskPct, maxWeight: R.maxWeight, maxSector: R.maxSector, stopPct: 8 } }); back('제안 규칙을 내 규칙에 넣었어요. 내 규칙 탭에서 고칠 수 있어요.'); },
    apwatch(b) { const { c } = cand(b.dataset.code); if (!c) return; const LG = get(); set({ ...LG, watch: [...LG.watch, { code: c.code, name: c.name, thesis: `사이트 제안 ${c.score}점: ${c.pro.slice(0, 3).join(', ')}`, cond: '제안 탭의 매매 계획', added: today() }] }); back(`${c.name}을 관심 종목에 넣었어요`); },
    apfill(b) { const code = b.dataset.code, { p } = cand(code), box = $(`#fb_${code}`); if (!p || !box) return; box.hidden = false; box.innerHTML = `<div class="grid"><label class="fld"><span>구분</span><select id="af_side"><option value="buy">매수</option><option value="sell">매도</option></select></label>${fld('af_price', '체결가(원)', p.entry)}${fld('af_qty', '수량', p.qty)}<label class="fld"><span>날짜</span><input id="af_date" type="date" value="${today()}"></label></div><button class="btn pri" data-act="apsend" data-code="${esc(code)}">체결 저장</button>`; },
    apsend(b) {
      const code = b.dataset.code, { c, p } = cand(code); if (!p) return; const LG = get(), side = val('af_side') || 'buy', fill = { side, price: num('af_price'), qty: num('af_qty'), date: val('af_date') || today() };
      const r = L.record(LG, { name: c.name, code, side, market: c.market, price: fill.price, qty: fill.qty, date: fill.date, stop: side === 'buy' ? p.stop : undefined, target: side === 'buy' ? p.target : undefined, why: `사이트 제안 ${c.score}점: ${p.why.join(', ')}` }, today()); if (r.err) return back(r.err);
      const notes = A.compare(p, fill); set({ ...r.L, plans: [...(r.L.plans ?? []), { ...fill, code, name: c.name, plan: { entry: p.entry, qty: p.qty, stop: p.stop, target: p.target }, notes }] }); back(notes[0]);
    },
  };
}
