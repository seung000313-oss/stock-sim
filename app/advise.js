// 장부 타워의 '제안' 탭: 사이트가 규칙, 관심 종목 후보, 매매 계획을 먼저 내고, 승현은 실제 체결만 넣는다.
// 계산은 core/advisor.js. 시장 자료는 data/market/latest.json(자동 수집), 없으면 지어낸 sample.json을 쓴다.
import { $, esc, icon } from './ui.js';
import * as A from '../core/advisor.js';
import * as L from '../core/ledger.js';
import * as SC from '../core/score.js';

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
let SR = null, LK = null, FW = null, srTried = false; // 후보 고르는 법 시험 결과(data/score.json), 고정한 방법(data/score_lock.json), 새 자료 확인 기록(data/forward.json)
export const scoreTest = () => SR;
export function loadScore() {
  if (srTried) return Promise.resolve(SR); srTried = true;
  const get = (f) => fetch(f, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return Promise.all([get('data/score.json'), get('data/score_lock.json'), get('data/forward.json')]).then(([a, b, c]) => { SR = a?.verified ? a : null; LK = b; FW = c?.lockedAt && c.lockedAt === b?.lockedAt ? c : null; if (SR || LK) redraw?.(); return SR; });
}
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
  const rg = A.regime(M), R = rules(P), S = A.screen(base(), R), mine = new Set([...LG.holdings.map((h) => h.code), ...LG.watch.map((w) => w.code), ...L.positions(LG.journal, false).map((p) => p.code)]);
  loadCodes([...mine]); loadScore(); const iss = A.issues(M, [...mine]), top5 = pick(S, R).slice(0, 5), rec = ok('stock') && rg?.mode !== 'bear';
  return `${head}
  <section class="adv-rules"><h2 class="sh">제안 규칙 ${badge('검증 전', 'warn')}</h2><ul class="afields"><li><small>한 번 손절할 때 손실</small><b>${R.riskPct}% · ${won(P.capital * R.riskPct / 100)}원</b></li><li><small>종목당 비중</small><b>${R.maxWeight}%까지</b></li><li><small>업종당 비중</small><b>${R.sectorKnown ? `${R.maxSector}%까지` : '업종 자료 없어 점검 못 함'}</b></li><li><small>보유 기간</small><b>${R.holdDays}거래일, ${R.review}일마다 점검</b></li></ul><ul class="awhy">${R.why.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><button class="btn" data-act="apuse">이 규칙을 내 규칙에 넣기</button></section>
  ${iss.length ? `<section><h2 class="sh">내 종목 이슈</h2><ul class="aiss">${iss.map((x) => `<li class="t${x.tone}">${badge(x.kind === 'disc' ? '공시' : x.kind === 'earn' ? '실적' : '가격')}<b>${esc(x.name)}</b> ${esc(x.t)} <small>${esc(x.date)}</small></li>`).join('')}</ul></section>` : ''}
  ${stratHtml(rg)}
  <section><h2 class="sh">${rg?.mode === 'bear' ? '참고 목록(하락장이라 새로 사지 않아요)' : rec ? '이번 주 추천' : '참고 목록'} ${stateBadge('stock')}</h2>${testHtml(rg)}<p class="src"${famStock() !== 'site' && SR ? ' hidden' : ''}>같은 조건을 통과한 종목이 전체의 ${Math.round(S.crowd * 100)}%예요.${S.crowd > 0.4 ? ' 신호가 흔한 시기라 다른 사람과 자동 매매도 같은 종목을 볼 가능성이 커요.' : ''}</p>
  ${top5.length ? `<ol class="acands">${top5.map((c) => card(c, rg?.mode === 'bear' ? null : A.plan(c, R, P.capital, heldValue(LG, c.code)), mine.has(c.code), rg)).join('')}</ol>` : '<p>오늘은 기준을 넘은 후보가 없어요. 사지 않는 것도 계획이에요.</p>'}</section>
  ${etfHtml(LG, mine, rg)}
  ${fills(LG)}${form}${vars()}`;
}
const base = () => ({ ...M, stocks: M.stocks.filter((s) => !s.extra) });
// 후보 목록: 고정한 방법(score_lock.json, 없으면 시험에서 고른 방법)으로 줄 세운다. '지금 점수'가 뽑혔거나 결과가 없으면 예전 점수로 고른다
function norm() { // 새 결과 파일과 예전 결과 파일을 같은 모양으로 읽는다
  if (!SR) return null;
  if (SR.stock) return { st: SR.stock, etf: SR.etf, alt: SR.alt, span: SR.train.span, tspan: SR.testSpan, kospi: SR.kospiTest, site: SR.siteTest, rule: SR.rule, universe: SR.universe, asof: SR.asof };
  const T = SR.test; return { st: { chosen: SR.chosen, chosenName: SR.chosenName, fam: SR.train.fam, test: T.chosen, gross: T.chosenGross, bearSkip: T.chosenBearSkip, randomTest: T.random, beat: T.beat, passByRule: SR.pass }, etf: null, alt: null, span: SR.train.span, tspan: T.span, kospi: T.kospi, site: T.site, rule: SR.rule, universe: SR.universe, asof: SR.asof };
}
const famStock = () => LK?.stock ?? norm()?.st.chosen ?? 'site', famEtf = () => LK?.etf ?? norm()?.etf?.chosen ?? null;
const ok = (k) => FW?.result?.[k]?.status === 'pass'; // 새 자료로 확인됐을 때만 '추천'. 시험을 다시 돌려도 이 값은 바뀌지 않는다
const stateBadge = (k) => (ok(k) ? badge('새 자료로 확인됨', '') : FW?.result?.[k]?.status === 'fail' ? badge('새 자료 확인에서 못 넘음', 'warn') : badge('새 자료로 확인 전', 'warn'));
const asCard = (x) => ({ ...x.f, code: x.code, name: x.name, sector: x.etf ? 'ETF' : x.sector, score: x.score, max: 100, parts: {}, pro: x.why, con: [], miss: x.etf ? ['재무(ETF라 보지 않음)'] : [], notes: [], thin: false });
function pick(S, R) {
  const fam = famStock(); if (!SR || fam === 'site' || !SC.FAMILIES[fam]) return S.list.filter((c) => c.score >= 55);
  return SC.rank(base(), fam, { noEtf: true }).map(asCard);
}
const etfPick = () => { const f = famEtf(); return f && SC.FAMILIES[f] ? SC.rank(base(), f, { etfOnly: true }).map(asCard) : []; };
const pct = (x) => (x == null ? '확인 못 함' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`);
function fwdHtml(k) { // 새 자료 판정 규칙과 지금까지 쌓인 주 수
  const F = LK?.forward; if (!F) return '';
  const r = FW?.result?.[k], w = r?.weeks ?? 0;
  const now = r?.status === 'pass' || r?.status === 'fail' ? `판정: 처음 ${F.weeks}주 ${pct(r.judgedRet)}, 무작위 75% 위치 ${pct(r.p75)}로 ${r.status === 'pass' ? '넘었어요' : '못 넘었어요'}.` : `지금 ${w}주째 쌓는 중이에요(판정은 ${esc(F.judgeAfter)}쯤).`;
  return `<p>방법을 ${esc(LK.lockedAt)}에 고정했어요. ${esc(F.rule)} ${now}</p>`;
}
function testHtml(rg) {
  const us = '<p class="src">미국 주식은 날마다 시세를 받지 못해(재무만 받아요) 후보에 넣지 않아요. 보유 평가에서만 재무로 살펴요.</p>', X = norm();
  if (!X) return `<div class="atest"><p>새 고르기 시험 결과를 아직 받지 못해 예전 점수로 골랐어요. 참고 목록으로만 보여요.</p></div>${us}`;
  const T = X.st, fams = Object.keys(T.fam).length, A2 = X.alt, hist = LK?.history ?? [];
  const mode = ok('stock') ? (rg?.mode === 'bear' ? ' 새 자료로 확인됐지만 지금은 하락장이라 새로 사지 않는 전략에 따라 참고 목록으로 보여요.' : '') : ' 새 자료로 확인하기 전까지는 시장 상황과 관계없이 참고 목록으로 보여요.';
  return `<div class="atest"><p>고르는 법: <b>${esc(SC.FAMILIES[famStock()]?.n ?? T.chosenName)}</b>. ${esc(X.span.join('~'))} 자료로 ${fams - 1}가지 방법과 예전 점수를 견줘 가장 나은 것을 골랐어요.</p>
  <p><b>이 성적은 새 자료로 확인한 것이 아니에요.</b> ${esc(X.tspan.join('~'))} 결과를 처음 본 뒤 계산 오류를 고치고 채권·금리·통화 ETF를 대상에서 빼고 다시 돌렸어요.</p>${hist.length ? `<ul class="awhy">${hist.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  <ul class="afields"><li><small>다시 돌린 확인 기간(비용 뺀 뒤)</small><b>${pct(T.test.ret)}</b></li><li><small>비용 빼기 전</small><b>${pct(T.gross?.ret)}</b></li><li><small>무작위 200번 가운데</small><b>${Math.round(T.beat * 100)}%보다 나음</b></li><li><small>무작위 75% 위치</small><b>${pct(T.randomTest.p75)}</b></li><li><small>코스피</small><b>${pct(X.kospi)}</b></li><li><small>예전 점수</small><b>${pct(X.site?.ret)}</b></li></ul>
  ${A2 ? `<p>계산 오류만 고치고 ETF 범위를 처음 그대로 뒀다면 앞 기간 1등은 '${esc(A2.chosenName)}'이고, 확인 기간 비용 빼기 전 ${pct(A2.gross.ret)}, 무작위 200번 가운데 ${Math.round(A2.beat * 100)}%보다 나아 ${A2.passByRule ? '기준(75% 위치)을 넘어요' : '기준(75% 위치)을 못 넘어요'}.</p>` : ''}
  <p>같은 기간 코스피(${pct(X.kospi)})보다는 크게 낮았어요.${T.bearSkip ? ` 하락장에 새로 사지 않았다면 ${pct(T.bearSkip.ret)}였어요.` : ''}${mode}</p>${fwdHtml('stock')}<p class="src">${esc(X.universe ?? '')}. ${esc(X.rule ?? '')} 기준일 ${esc(X.asof ?? '')}</p></div>${us}`;
}
function etfHtml(LG, mine, rg) {
  const X = norm(), E = X?.etf; if (!E) return '';
  const list = etfPick().slice(0, 5);
  return `<section><h2 class="sh">ETF 참고 목록 ${stateBadge('etf')}</h2><div class="atest"><p>고르는 법: <b>${esc(SC.FAMILIES[famEtf()]?.n ?? E.chosenName)}</b>(재무 없이 시세만 봐요). ETF끼리만 ${Object.keys(E.fam).length}가지 방법을 ${esc(X.span.join('~'))} 자료로 견줘 골랐고, 주마다 ${E.n}곳을 같은 금액으로 든다고 보고 ${esc(X.tspan.join('~'))}에서 확인했어요.</p>
  <ul class="afields"><li><small>확인 기간(비용 뺀 뒤)</small><b>${pct(E.test.ret)}</b></li><li><small>비용 빼기 전</small><b>${pct(E.gross.ret)}</b></li><li><small>무작위 200번 가운데</small><b>${Math.round(E.beat * 100)}%보다 나음</b></li><li><small>무작위 75% 위치</small><b>${pct(E.randomTest.p75)}</b></li></ul>
  <p>이 ETF 시험은 주식 시험 결과를 본 뒤 만든 것이라, 기준을 넘었더라도 새 자료로 확인하기 전에는 추천이라고 부르지 않아요.</p>${fwdHtml('etf')}</div>
  ${list.length ? `<ol class="acands">${list.map((c) => card(c, null, mine.has(c.code), rg)).join('')}</ol>` : '<p>ETF 시세가 아직 61거래일 쌓이지 않아 목록을 만들지 못했어요. 날마다 쌓는 중이에요.</p>'}</section>`;
}
// 시장 상황에 맞춘 규칙: 횡보장은 종목당 비중을 절반으로, 손절을 좁게, 보유를 짧게. 하락장은 새로 사지 않는다(매매 계획을 내지 않음)
function rules(P) {
  const R = A.suggestRules(P, M), rg = A.regime(M); if (!R || !rg) return R;
  if (rg.mode !== 'side') return { ...R, mode: rg.mode }; // 상승장은 기본 규칙 그대로, 하락장은 새로 사지 않아 계획을 내지 않는다
  const w = R.maxWeight * rg.strat.weightMul;
  return { ...R, maxWeight: w, atrMult: rg.strat.atrMult, holdDays: rg.strat.holdDays, mode: rg.mode, why: [...R.why.filter((t) => !t.startsWith('보유 기간은')), `지금은 횡보장이라 종목당 비중을 ${w}%로, 손절을 진폭의 ${rg.strat.atrMult}배로 좁히고, 보유는 ${rg.strat.holdDays}거래일 안에 다시 봅니다.`] };
}
function stratHtml(rg) {
  if (!rg) return `<section class="astrat"><h2 class="sh">지금 시장과 전략</h2><p>코스피 20일·60일 평균 자료가 아직 없어 시장 상황을 나누지 못했어요. 다음 수집 뒤에 보여요.</p></section>`;
  const all = Object.entries(A.STRAT).map(([k, v]) => `<li class="${k === rg.mode ? 'on' : ''}"><b>${A.MODES[k]}</b>${v.t.map((t) => `<span>${esc(t)}</span>`).join('')}${v.tested ? badge('과거 시험으로 확인', '') : badge('검증 전', 'warn')}</li>`).join('');
  return `<section class="astrat"><h2 class="sh">지금 시장: ${esc(rg.label)}</h2><p>${esc(rg.basis)}(${esc(rg.date)} 기준).</p><ul class="astl">${all}</ul><p class="src">나누는 기준: 코스피 종가가 60일 평균 아래면 하락장, 위이면서 20일 평균도 60일 평균 위면 상승장, 그 밖은 횡보장이에요. 과거 시험(2023-03~2026-12, 가상 1,000만 원)에서 하락장에 새로 사지 않게만 바꿨을 때 -20.3%가 +9.4%로 나아졌지만, 같은 기간 코스피 +111.5%에는 못 미쳤어요. 상승장·횡보장의 숫자는 아직 검증하지 않았어요. 사고팔지는 승현 님이 정해요.</p></section>`;
}
const heldValue = (LG, code) => { const p = L.positions(LG.journal, false).find((x) => x.code === code); return p ? p.qty * p.avg : 0; };
function card(c, p, has, rg = null) {
  const parts = Object.entries(c.parts).map(([k, v]) => `<span>${k} ${v === null ? '확인 못 함' : `${v > 0 ? '+' : ''}${v}`}</span>`).join('');
  return `<li class="acand"><header><b>${esc(c.name)}</b><small>${esc(c.code)} · ${esc(c.sector ?? '')}${M.sample ? ' · 예시' : ''}</small><em class="asc">${c.score}점</em></header>${c.thin ? `<p class="amiss">자료가 모자라 ${c.max}점 만점으로 매긴 뒤 100점으로 환산했어요. 확인 못 한 항목: ${c.na.join(', ') || '재무 일부'}</p>` : ''}<p class="aparts">${parts}</p>
  ${c.pro.length ? `<p class="apro">고른 이유: ${c.pro.map(esc).join(', ')}</p>` : ''}${c.con.length ? `<p class="acon">반대 근거: ${c.con.map(esc).join(', ')}</p>` : ''}${c.miss.length ? `<p class="amiss">빠진 자료: ${c.miss.map(esc).join(', ')}</p>` : ''}${c.notes?.length ? `<p class="src">참고: ${c.notes.map(esc).join(' · ')}</p>` : ''}
  ${p && p.qty > 0 ? `<div class="aplan"><h3>매매 계획</h3><ul class="afields"><li><small>매수</small><b>${won(p.entry)}원 × ${won(p.qty)}주</b></li><li><small>금액</small><b>${won(p.amount)}원</b></li><li><small>손절가</small><b>${won(p.stop)}원(-${p.stopPct}%)</b></li><li><small>1차 목표</small><b>${won(p.target)}원</b></li></ul><p>${esc(p.enter)}</p><ul class="awhy">${p.exit.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><p class="src">수량은 ${esc(p.limitBy)}에 맞췄어요. 손절하면 약 ${won(p.risk)}원 손실.</p></div>` : (rg?.mode === 'bear' ? '<p class="src">하락장이라 매매 계획을 내지 않아요. 상황이 바뀌면 다시 계산해요.</p>' : '<p class="src">비중 한도가 이미 찼거나 손절폭이 커서 살 수량이 없어요.</p>')}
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
  const cand = (code) => { const LG = get(), R = rules(LG.profile), c = pick(A.screen(base(), R), R).find((x) => x.code === code) ?? etfPick().find((x) => x.code === code); return { c, p: c && A.plan(c, R, LG.profile.capital, heldValue(LG, code)) }; };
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
