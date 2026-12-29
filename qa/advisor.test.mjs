import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from '../core/advisor.js';
const M = JSON.parse(readFileSync(new URL('../data/market/sample.json', import.meta.url), 'utf8'));

test('규칙 제안: 연속 열 번 손절해도 감당 손실 안', () => {
  const r = A.suggestRules({ capital: 20_000_000, maxLoss: 3_000_000 });
  assert.equal(r.riskPct, 1.5); assert.ok(20_000_000 * r.riskPct / 100 * 10 <= 3_000_000); assert.equal(r.maxWeight, 20); assert.equal(r.verified, false);
  assert.equal(A.suggestRules({ capital: 0, maxLoss: 1 }), null);
  assert.equal(A.suggestRules({ capital: 10_000_000, maxLoss: 500_000 }).maxWeight, 15);
});
test('호가 단위', () => { assert.equal(A.tick(1999), 1); assert.equal(A.tick(4990), 5); assert.equal(A.tick(49_950), 50); assert.equal(A.tick(199_900), 100); assert.equal(A.tick(600_000), 1000); });
test('후보: 점수 순, 근거·반대·빠진 자료, 검증 전', () => {
  const s = A.screen(M, A.suggestRules({ capital: 20_000_000, maxLoss: 3_000_000 }));
  assert.equal(s.sample, true); assert.ok(s.list.length >= 8);
  for (let i = 1; i < s.list.length; i++) assert.ok(s.list[i - 1].score >= s.list[i].score);
  for (const c of s.list) { assert.ok(c.score >= 0 && c.score <= 100); assert.equal(c.verified, false); assert.ok(Array.isArray(c.pro) && Array.isArray(c.con) && Array.isArray(c.miss)); }
  assert.ok(s.list.find((c) => c.code === 'X0002').miss.some((m) => m.includes('PER')));
});
test('계획: 손실 한도와 비중 한도를 넘지 않는다', () => {
  const R = A.suggestRules({ capital: 20_000_000, maxLoss: 3_000_000 }), s = A.screen(M, R);
  for (const c of s.list) {
    const p = A.plan(c, R, 20_000_000); assert.ok(p.stop < p.entry && p.target > p.entry);
    assert.ok(p.risk <= 20_000_000 * R.riskPct / 100 + 1, `${c.name} 손실 ${p.risk}`); assert.ok(p.amount <= 20_000_000 * R.maxWeight / 100 + 1);
    assert.equal(p.stop % A.tick(p.stop), 0); assert.ok(p.stopPct >= R.stopMin && p.stopPct <= R.stopMax);
  }
});
test('체결 비교와 이슈 카드', () => {
  const p = { entry: 10000, stop: 9200, target: 11600, qty: 100 };
  assert.deepEqual(A.compare(p, { side: 'buy', price: 10000, qty: 100 }), ['계획대로 체결했어요']);
  assert.ok(A.compare(p, { side: 'buy', price: 10300, qty: 120 }).length === 2);
  assert.ok(A.compare(p, { side: 'sell', price: 9100, qty: 100 })[0].includes('손절'));
  const is = A.issues(M, ['X0002', 'X0009']); assert.ok(is.some((x) => x.t.includes('유상증자')));
});
