// 장부 계산 검사. node --test qa/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { empty, cost, size, positions, trips, stats, order, view, flags, parseCsv, clean } from '../core/ledger.js';

test('비용: 코스피 1,000만 원 매도는 수수료 1,500원, 세금 20,000원', () => {
  assert.deepEqual(cost(10_000_000, 'sell', 'KOSPI'), { fee: 1500, tax: 20000, all: 21500 });
  assert.equal(cost(10_000_000, 'buy').tax, 0);
});
test('포지션 크기: 1,000만 원, 2% 위험, 손절폭 8%면 약 250만 원', () => {
  const s = size({ equity: 10_000_000, riskPct: 2, entry: 10_000, stop: 9_200 });
  assert.equal(s.shares, 250); assert.equal(s.amount, 2_500_000); assert.equal(s.limit, 'risk');
  assert.equal(size({ equity: 10_000_000, riskPct: 2, entry: 10_000, stop: 9_900, maxWeight: 20 }).limit, 'weight');
  assert.equal(size({ equity: 1, riskPct: 2, entry: 100, stop: 120 }), null);
});
test('모의 주문: 근거·손절가·목표가가 없으면 막고, 있으면 현금이 줄어든다', () => {
  let L = empty();
  assert.ok(order(L, { side: 'buy', code: '000001', name: '가나', price: 10000, qty: 10, stop: 9000, target: 12000, score: 10 }, '2026-12-29').err);
  assert.ok(order(L, { side: 'buy', code: '000001', name: '가나', price: 10000, qty: 10, why: '실적 개선', stop: 11000, target: 12000, score: 10 }, '2026-12-29').err);
  const r = order(L, { side: 'buy', code: '000001', name: '가나', price: 10000, qty: 100, why: '실적 개선', stop: 9200, target: 12000, score: 10 }, '2026-12-29');
  assert.ok(!r.err); L = r.L; assert.equal(L.paper.cash, 10_000_000 - 1_000_000 - 150);
  const s = order(L, { side: 'sell', code: '000001', name: '가나', price: 11000, qty: 100 }, '2026-12-30'); assert.ok(!s.err); L = s.L;
  assert.equal(L.paper.cash, 10_000_000 - 1_000_150 + 1_100_000 - 165 - 2200);
  const t = trips(L.journal, true); assert.equal(t.length, 1); assert.equal(Math.round(t[0].r * 100) / 100, 1.25);
  assert.equal(Math.round(t[0].pnl), 100_000 - 150 - 165 - 2200);
  assert.ok(order(L, { side: 'sell', code: '000001', name: '가나', price: 11000, qty: 1 }, '2026-12-30').err);
});
test('평균 단가와 실현 손익', () => {
  const J = [{ id: 'a', n: 0, date: '2026-01-02', code: 'X', name: 'X', side: 'buy', price: 100, qty: 10 }, { id: 'b', n: 1, date: '2026-01-03', code: 'X', name: 'X', side: 'buy', price: 200, qty: 10 }, { id: 'c', n: 2, date: '2026-01-04', code: 'X', name: 'X', side: 'sell', price: 180, qty: 5 }];
  const [p] = positions(J, false); assert.equal(p.avg, 150); assert.equal(p.qty, 15); assert.equal(p.realized, 150);
});
test('집계: 승률, 손익비, 최대 낙폭', () => {
  const s = stats([{ pnl: 200, r: 2, end: '1' }, { pnl: -100, r: -1, end: '2' }, { pnl: -100, r: -1, end: '3' }], 1000);
  assert.equal(Math.round(s.winRate * 100), 33); assert.equal(s.payoff, 2); assert.equal(Math.round(s.expectR * 100), 0); assert.equal(Math.round(s.mdd * 1000), -167);
});
test('규칙 경고: 비중, 손절, 업종', () => {
  const L = { ...empty(), cash: 0, holdings: [{ code: 'A', name: '에이', qty: 100, avg: 10000, sector: '반도체' }, { code: 'B', name: '비', qty: 10, avg: 10000, sector: '반도체' }], prices: { A: { p: 9000, d: '2026-12-29' } } };
  const f = flags(L, view(L)); const k = f.map((x) => x.k);
  assert.ok(k.includes('weight')); assert.ok(k.includes('stop')); assert.ok(k.includes('sector')); assert.ok(k.includes('price'));
});
test('CSV: 열 이름이 달라도 읽고, 필수 열이 없으면 알려 준다', () => {
  const r = parseCsv('\uFEFF종목코드,종목명,보유수량,평균단가,현재가\nA005930,삼성전자,"1,000","55,000",60000\n');
  assert.equal(r.rows[0].code, '005930'); assert.equal(r.rows[0].qty, 1000); assert.equal(r.rows[0].avg, 55000); assert.equal(r.prices['005930'], 60000);
  assert.ok(parseCsv('이름,값\na,1').err);
});
test('예전 저장값을 채워 쓴다', () => { const L = clean({ v: 1, rules: { riskPct: 1 } }); assert.equal(L.rules.riskPct, 1); assert.equal(L.rules.maxWeight, 20); assert.ok(Array.isArray(L.journal)); });
import { pack, unpack, empty as emptyL } from '../core/ledger.js';
test('장부 옮기기: 내보낸 파일을 그대로 불러온다', () => {
  const L = { ...emptyL(), holdings: [{ code: '000009', name: '가상식품', qty: 3, avg: 1000 }] };
  const r = unpack(pack(L, '2025-01-01T00:00:00Z')); assert.equal(r.n.hold, 1); assert.equal(r.L.holdings[0].name, '가상식품');
  assert.ok(unpack('{"kind":"other"}').err); assert.ok(unpack('not json').err);
});
