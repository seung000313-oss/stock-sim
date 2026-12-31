// 가상 자동매매·과거 자료 검증 공용 엔진: 지어낸 가격으로 비용·손절·목표·20일 평균 규칙을 확인한다
import test from 'node:test'; import assert from 'node:assert/strict';
import * as S from '../core/sim.js';
const rules = { holdDays: 60 };
test('사고팔 때 수수료·세금·미끄러짐이 손익에 들어간다', () => {
  let b = S.book(1_000_000); const r = S.buy(b, { code: '000001', name: '가상전자', market: 'KOSPI', price: 10000, qty: 10, stop: 9200, target: 11600, date: '2025-01-02' });
  assert.equal(r.t.price, 10010); // 0.1% 위, 호가 단위 10원으로 올림
  b = r.b; assert.ok(b.cash < 1_000_000 - 100100);
  const s = S.sell(b, '000001', 10, 10000, '시험', '2025-01-03');
  assert.equal(s.t.price, 9990); assert.ok(s.t.pnl < -200 && s.t.tax === Math.floor(99900 * 0.002));
  assert.equal(Object.keys(s.b.pos).length, 0);
});
test('종가가 손절가 이하면 다음 날 시가에 전부 판다', () => {
  let b = S.buy(S.book(1_000_000), { code: '000002', name: '가상화학', price: 10000, qty: 20, stop: 9200, target: 11600, date: 'd0' }).b;
  const px = [['d1', 9800, 9900, 9100, 9150, 1]]; b = S.endOfDay(b, () => px, rules, 'd1');
  assert.equal(b.pending.length, 1); assert.match(b.pending[0].reason, /손절가/);
  const o = S.atOpen(b, () => 9000, 'd2'); assert.equal(o.done[0].qty, 20); assert.equal(Object.keys(o.b.pos).length, 0);
});
test('목표가에 닿으면 절반, 그 뒤 종가가 20일 평균 아래면 나머지', () => {
  let b = S.buy(S.book(2_000_000), { code: '000003', name: '가상바이오', price: 10000, qty: 20, stop: 9200, target: 11600, date: 'd0' }).b;
  const r = S.onPrice(b, '000003', 11650, 'd1'); assert.equal(r.t.qty, 10); b = r.b; assert.equal(b.pos['000003'].half, true);
  const px = Array.from({ length: 20 }, (_, i) => [`x${i}`, 0, 0, 0, i < 19 ? 12000 : 11000, 1]);
  b = S.endOfDay(b, () => px, rules, 'd2'); assert.match(b.pending[0].reason, /20일 평균/);
});
test('보유 기간이 규칙의 거래일을 넘으면 정리, 시가가 3% 넘게 높으면 사지 않음', () => {
  let b = S.buy(S.book(1_000_000), { code: '000004', name: '가상건설', price: 10000, qty: 10, stop: 9200, target: 11600, date: 'd0' }).b;
  for (let i = 0; i < 3; i++) b = S.endOfDay(b, () => [['d', 0, 0, 0, 10100, 1]], { holdDays: 3 }, `d${i}`);
  assert.match(b.pending[0].reason, /3거래일/);
  assert.equal(S.entryOk({ entry: 10000, stop: 9200 }, 10300), true); assert.equal(S.entryOk({ entry: 10000, stop: 9200 }, 10310), false); assert.equal(S.entryOk({ entry: 10000, stop: 9200 }, 9150), false);
});
test('성적표: 수익률, 코스피 대비, 최대 낙폭', () => {
  const b = { ...S.book(100), equity: [['a', 100], ['b', 120], ['c', 90], ['d', 110]], trades: [] };
  const r = S.report(b, [['a', 2000], ['d', 2100]]); assert.ok(Math.abs(r.ret - 0.1) < 1e-9 && Math.abs(r.kospi - 0.05) < 1e-9 && Math.abs(r.mdd + 0.25) < 1e-9);
});
import { readFileSync } from 'node:fs';
test('PC 도구는 조회 주소만 부르고 주문 코드가 없다', () => {
  const py = readFileSync(new URL('../pc/server.py', import.meta.url), 'utf8'), js = readFileSync(new URL('../pc/web/pc.js', import.meta.url), 'utf8');
  const allowed = [...py.match(/ALLOWED = \{([^}]*)\}/)[1].matchAll(/\('(GET|POST)', '([^']+)'\)/g)].map((m) => m.slice(1).join(' '));
  assert.deepEqual(allowed.filter((a) => a.startsWith('POST')), ['POST /oauth2/token']);
  for (const src of [py, js]) assert.ok(!/\/api\/v1\/(orders|conditional-orders)|clientOrderId/.test(src));
  assert.match(py, /ThreadingHTTPServer\(\('127\.0\.0\.1'/);
});
