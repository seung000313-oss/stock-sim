// 가상 자동매매와 과거 자료 검증(백테스트)이 함께 쓰는 규칙과 손익 계산. 진짜 돈과 진짜 주문은 없다.
// 규칙은 사이트의 매매 계획(advisor.plan)과 같다: 손절가는 14일 평균 진폭의 2배(4~15%), 목표가는 손절폭의 2배,
// 종가가 손절가 이하면 다음 날 시가에 전부 팔고, 목표가에 닿으면 절반을 팔고, 나머지는 종가가 20일 평균 아래로 내려가면 다음 날 시가에 판다.
// 보유 기간이 규칙의 최대 거래일(60일)을 넘으면 다음 날 시가에 판다. 시가가 계획가보다 3% 넘게 높게 시작하면 그날은 사지 않는다.
// 비용: 수수료(살 때·팔 때), 증권거래세(팔 때), 미끄러짐(사고팔 때 불리한 쪽으로 0.1%). 숫자는 core/ledger.js와 같은 값을 쓴다.
import { screen, plan, tick } from './advisor.js';
import { cost, FEE } from './ledger.js';

export const VERSION = 1;
export const SLIP = 0.001; // 미끄러짐 0.1%(확인 필요: 거래대금이 작은 종목은 더 클 수 있음)
export const GAP_SKIP = 0.03, NEAR = 0.01;
const up = (p) => Math.ceil(p / tick(p)) * tick(p), dn = (p) => Math.floor(p / tick(p)) * tick(p);
export const fillBuy = (p, slip = SLIP) => up(p * (1 + slip)), fillSell = (p, slip = SLIP) => dn(p * (1 - slip));

export function book(start = 10_000_000) { return { v: VERSION, start, cash: start, pos: {}, trades: [], equity: [], pending: [], skipped: [] }; }

// 가진 돈과 시세로 계좌 평가액
export function equity(b, price = (code) => b.pos[code]?.last) { return b.cash + Object.values(b.pos).reduce((a, p) => a + p.qty * (price(p.code) ?? p.last ?? p.avg), 0); }

// 사기: 수량은 계획대로, 현금이 모자라면 살 수 있는 만큼. 비용과 미끄러짐을 넣는다
export function buy(b, o, opt = {}) {
  const fee = opt.fee ?? FEE, px = fillBuy(o.price, opt.slip ?? SLIP);
  let qty = Math.floor(o.qty); while (qty > 0 && qty * px + cost(qty * px, 'buy', o.market, fee).all > b.cash) qty--;
  if (!(qty > 0)) return { b, err: '현금 부족' };
  const c = cost(qty * px, 'buy', o.market, fee), old = b.pos[o.code];
  const p = old ? { ...old, avg: (old.avg * old.qty + px * qty) / (old.qty + qty), qty: old.qty + qty } : { code: o.code, name: o.name, market: o.market ?? 'KOSPI', qty, avg: px, stop: o.stop, target: o.target, half: false, open: o.date, days: 0, last: px, cost: 0, why: o.why ?? [] };
  p.cost += c.all;
  const t = { date: o.date, code: o.code, name: o.name, side: 'buy', price: px, qty, fee: c.fee, tax: 0, why: o.why ?? [], note: o.note ?? '계획대로 매수' };
  return { b: { ...b, cash: b.cash - qty * px - c.all, pos: { ...b.pos, [o.code]: p }, trades: [...b.trades, t] }, t };
}

// 팔기: 실현 손익은 평균 단가 기준, 사고팔 때 든 비용을 모두 뺀다
export function sell(b, code, qty, price, reason, date, opt = {}) {
  const p = b.pos[code]; if (!p) return { b, err: '보유 없음' };
  const q = Math.min(Math.floor(qty), p.qty); if (!(q > 0)) return { b, err: '수량 없음' };
  const fee = opt.fee ?? FEE, px = fillSell(price, opt.slip ?? SLIP), c = cost(q * px, 'sell', p.market, fee);
  const buyCost = p.cost * (q / p.qty), pnl = (px - p.avg) * q - c.all - buyCost;
  const rest = p.qty - q, pos = { ...b.pos }; if (rest > 0) pos[code] = { ...p, qty: rest, cost: p.cost - buyCost }; else delete pos[code];
  const t = { date, code, name: p.name, side: 'sell', price: px, qty: q, fee: c.fee, tax: c.tax, pnl: Math.round(pnl), ret: +(px / p.avg - 1).toFixed(4), held: p.days, reason };
  return { b: { ...b, cash: b.cash + q * px - c.all, pos, trades: [...b.trades, t] }, t };
}

// 하루 끝(종가 확정 뒤): 보유 종목마다 다음 날 시가에 팔 것을 정한다. bars: 코드별 [날짜, 시가, 고가, 저가, 종가, 거래량] 배열(오늘까지)
export function endOfDay(b, bars, rules, date) {
  const pending = [], pos = {};
  for (const p0 of Object.values(b.pos)) {
    const p = { ...p0 }; pos[p.code] = p; const px = bars(p.code); if (!px?.length) continue; const close = px.at(-1)[4], ma20 = px.length >= 20 ? px.slice(-20).reduce((a, r) => a + r[4], 0) / 20 : null;
    p.last = close; p.days += 1;
    if (close <= p.stop) pending.push({ code: p.code, qty: p.qty, reason: `종가 ${close.toLocaleString('ko-KR')}원이 손절가 ${p.stop.toLocaleString('ko-KR')}원 이하` });
    else if (p.half && ma20 && close < ma20) pending.push({ code: p.code, qty: p.qty, reason: '목표가 절반 매도 뒤 종가가 20일 평균 아래' });
    else if (p.days >= rules.holdDays) pending.push({ code: p.code, qty: p.qty, reason: `보유 ${rules.holdDays}거래일이 지나 정리` });
  }
  const nb = { ...b, pos, pending }; return { ...nb, equity: [...b.equity.filter((e) => e[0] !== date), [date, Math.round(equity(nb)), null]] };
}

// 장중 가격 하나(실시간 체결가 또는 일봉의 고가)로 목표가 절반 매도를 확인한다
export function onPrice(b, code, price, date, opt = {}) {
  if (!b.pos[code]) return { b }; const p = { ...b.pos[code], last: price }; b = { ...b, pos: { ...b.pos, [code]: p } };
  if (!p.half && price >= p.target) { const half = Math.floor(p.qty / 2) || p.qty; const r = sell(b, code, half, price, `목표가 ${p.target.toLocaleString('ko-KR')}원 도달, 절반 매도`, date, opt); if (r.b.pos[code]) r.b.pos[code] = { ...r.b.pos[code], half: true }; return r; }
  return { b };
}

// 장 시작: 전날 정한 매도를 시가에 처리한다. open(code)는 오늘 시가(실시간이면 첫 체결가)
export function atOpen(b, open, date, opt = {}) {
  let x = b; const done = [];
  for (const o of b.pending) { const px = open(o.code); if (!(px > 0)) continue; const r = sell(x, o.code, o.qty, px, o.reason, date, opt); if (r.t) { x = r.b; done.push(r.t); } }
  return { b: { ...x, pending: [] }, done };
}

// 새로 살 후보: 사이트 제안과 같은 점수·계획. 이미 가진 종목과 최대 종목 수를 넘는 것은 뺀다
export function picks(b, market, rules, capital, n = 3, minScore = 60) {
  const s = screen(market, rules), held = Object.keys(b.pos), room = Math.max(0, (rules.maxPositions ?? 6) - held.length);
  return s.list.filter((c) => c.score >= minScore && !held.includes(c.code) && !c.thin).slice(0, Math.min(n, room)).map((c) => ({ c, p: plan(c, rules, capital, 0) })).filter((x) => x.p?.qty > 0);
}

// 계획대로 살지: 오늘 가격이 계획가보다 3% 넘게 높거나, 이미 손절가 이하면 건너뛴다
export function entryOk(p, price) { return price > 0 && price <= p.entry * (1 + GAP_SKIP) && !(p.stop && price <= p.stop); }

// 성적: 계좌 수익률과 코스피 수익률, 승률, 평균 손익, 가장 크게 빠진 폭
export function report(b, kospi = []) {
  const eq = b.equity.map((e) => e[1]), sells = b.trades.filter((t) => t.side === 'sell'), wins = sells.filter((t) => t.pnl > 0);
  let peak = -Infinity, mdd = 0; for (const v of eq) { peak = Math.max(peak, v); mdd = Math.min(mdd, v / peak - 1); }
  const last = eq.at(-1) ?? b.start, k0 = kospi[0]?.[1], k1 = kospi.at(-1)?.[1];
  return { start: b.start, end: last, ret: last / b.start - 1, kospi: kospi.length > 1 && k0 && k1 ? k1 / k0 - 1 : null, trades: sells.length, win: sells.length ? wins.length / sells.length : null, avgPnl: sells.length ? Math.round(sells.reduce((a, t) => a + t.pnl, 0) / sells.length) : null, mdd, costs: b.trades.reduce((a, t) => a + (t.fee ?? 0) + (t.tax ?? 0), 0) };
}
