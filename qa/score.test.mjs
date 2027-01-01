// 후보 고르는 법(core/score.js). 모두 지어낸 종목과 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rank, FAMILIES } from '../core/score.js';

const day = (i) => new Date(Date.UTC(2026, 8, 1) + i * 864e5).toISOString().slice(0, 10);
const px = (f) => Array.from({ length: 65 }, (_, i) => { const c = f(i); return [day(i), c, c * 1.01, c * 0.99, c, 100000]; });
const M = { asof: day(64), discKnown: false, stocks: [
  { code: 'T1', name: '가상상승', market: 'KOSPI', px: px((i) => 10000 * (1 + i * 0.01)), shares: 1e7, ni: 1e9, equity: 1e10, liab: 1e9 },
  { code: 'T2', name: '가상하락', market: 'KOSPI', px: px((i) => 10000 * (1 - i * 0.005)), shares: 1e7, ni: -1e9, equity: 1e10, liab: 1e9 },
  { code: 'E1', name: '예시지수ETF', market: 'ETF', px: px((i) => 10000 + i * 20) },
  { code: 'E2', name: '예시레버리지ETF', market: 'ETF', px: px((i) => 10000 + i * 80) },
  { code: 'E3', name: '예시 단기채권 ETF', market: 'ETF', px: px((i) => 10000 + i) },
  { code: 'E4', name: '예시 KOFR금리액티브', market: 'ETF', px: px((i) => 10000 + i) },
] };

test('모든 방법이 점수 높은 순으로 돌려준다', () => {
  for (const k of Object.keys(FAMILIES)) { const r = rank(M, k); for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].score >= r[i].score, k); }
});
test('레버리지·인버스 ETF는 빼고, 재무를 쓰는 방법에는 ETF를 넣지 않는다', () => {
  assert.ok(!rank(M, 'mom').some((x) => x.code === 'E2'));
  assert.ok(rank(M, 'mom').some((x) => x.code === 'E1'));
  assert.ok(!rank(M, 'value').some((x) => x.etf));
  assert.ok(!rank(M, 'lowvol').some((x) => ['E3', 'E4'].includes(x.code))); // 채권·금리 ETF는 뺀다
  assert.ok(!rank(M, 'qmom').some((x) => x.code === 'T2')); // 적자는 뺀다
});
test('상승률 순서와 근거 문장', () => {
  const r = rank(M, 'mom'); assert.equal(r[0].code, 'T1'); assert.match(r[0].why[0], /60일 상승률/);
});

test('ETF 참고 목록은 ETF만, 처음 범위(keepCash)는 채권·금리 ETF도 남긴다', () => {
  const e = rank(M, 'mom', { etfOnly: true }); assert.ok(e.length > 0 && e.every((x) => x.etf));
  assert.ok(rank(M, 'lowvol', { keepCash: true }).some((x) => ['E3', 'E4'].includes(x.code)));
  assert.ok(!rank(M, 'qmom', { noEtf: true }).some((x) => x.etf));
});
