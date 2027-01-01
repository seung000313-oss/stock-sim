// 보유 종목 평가와 시장 상황: 지어낸 값으로 모양만 확인한다
import test from 'node:test';
import assert from 'node:assert/strict';
import { review, regime, usMatch } from '../core/advisor.js';
const up = []; let p = 10000; for (let i = 0; i < 80; i++) { p *= 1.002; up.push([`d${i}`, p, p * 1.01, p * 0.99, p, 1e6]); }
const last = p;
test('시세가 없으면 판단 보류', () => { assert.equal(review({ code: 'X', name: '가', qty: 1, avg: 100 }, {}).act, 'wait'); });
test('손절가 아래면 정리 검토', () => { assert.equal(review({ code: 'X', name: '가', qty: 10, avg: last * 1.5 }, { price: last, px: up, asof: 'd79', kind: 'kr' }).act, 'exit'); });
test('비중 초과면 일부 매도 검토', () => { assert.equal(review({ code: 'X', name: '가', qty: 10, avg: last }, { price: last, kind: 'etf', weight: 0.4, rules: { maxWeight: 20 } }).act, 'trim'); });
test('흐름과 수익성이 좋으면 추가 매수 검토, 하락장이면 보유 유지', () => {
  const c = { price: last, px: up, asof: 'd79', kind: 'kr', stock: { ni: 1, equity: 10, liab: 5 }, weight: 0.05, rules: { maxWeight: 20 } };
  const h = { code: 'X', name: '가', qty: 10, avg: last * 0.98 };
  assert.equal(review(h, c).act, 'add');
  const bear = regime({ index: { list: [{ n: '코스피', last: ['d', 90], ma20: 95, ma60: 100 }] } });
  assert.equal(bear.mode, 'bear'); assert.equal(review(h, { ...c, regime: bear }).act, 'hold');
});
test('자료가 모자란 해외 종목은 판단 보류', () => { assert.equal(review({ code: 'Q', name: '모름', qty: 1, avg: 1 }, { price: 1, kind: 'other' }).act, 'wait'); });
test('미국 종목 찾기', () => {
  assert.equal(usMatch({ name: '애플' }, [{ t: 'AAPL', n: 'Apple Inc.' }]).ticker, 'AAPL');
  assert.equal(usMatch({ code: 'QQQ', name: 'QQQ' }, []).etf, true);
  assert.equal(usMatch({ code: '000001', name: '가상전자' }, []), null);
});
test('시장 상황 세 가지', () => {
  const r = (c, a, b) => regime({ index: { list: [{ n: '코스피', last: ['d', c], ma20: a, ma60: b }] } }).mode;
  assert.equal(r(110, 105, 100), 'bull'); assert.equal(r(101, 99, 100), 'side'); assert.equal(r(99, 105, 100), 'bear');
  assert.equal(regime({}), null);
});

test('자회사 공시는 매도 근거로 세지 않고 참고로만 적는다', async () => {
  const { review } = await import('../core/advisor.js');
  const day = (i) => new Date(Date.UTC(2026, 8, 1) + i * 864e5).toISOString().slice(0, 10);
  const px = Array.from({ length: 65 }, (_, i) => [day(i), 10000, 10100, 9900, 10000, 100000]);
  const stock = { code: 'Z1', name: '지어낸지주', market: 'KOSPI', px, disc: [{ date: day(60), tone: -1, title: '유상증자결정(종속회사의주요경영사항)' }] };
  const r = review({ code: 'Z1', name: '지어낸지주', qty: 1, avg: 10000 }, { kind: 'kr', stock, px, price: 10000, asof: day(64), rules: { maxWeight: 20 }, weight: 0.05, regime: null });
  assert.notEqual(r.act, 'trim');
  assert.ok([...(r.against ?? []), ...(r.why ?? [])].some((t) => t.includes('자회사 공시')) || JSON.stringify(r).includes('자회사 공시'));
});
