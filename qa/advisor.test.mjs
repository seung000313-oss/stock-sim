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
  const bio = s.list.find((c) => c.code === 'X0002'); assert.ok(bio.con.some((m) => m.includes('적자'))); assert.ok(!bio.miss.some((m) => m.includes('PER')));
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

test('감당 손실이 작으면 연속 손절 횟수를 사실대로 말한다', () => {
  const a = A.suggestRules({ capital: 10_000_000, maxLoss: 100_000 }); assert.equal(a.riskPct, 0.1); assert.equal(a.streak, 10); assert.ok(a.why[0].includes('열 번'));
  const b = A.suggestRules({ capital: 10_000_000, maxLoss: 50_000 }); assert.equal(b.riskPct, 0.1); assert.equal(b.streak, 5); assert.ok(b.why[0].includes('5번') && !b.why[0].includes('열 번'));
});
test('재무 자료가 빈 실제 형식: 0점이 아니라 빼고 확인 못 함으로', () => {
  const R = { ...M, sample: false, discKnown: true, haltKnown: true, stocks: M.stocks.map((x) => ({ ...x, eps: null, bps: null, roe: null, debt: null, div: null, sector: null })) };
  const rules = A.suggestRules({ capital: 20_000_000, maxLoss: 3_000_000 }, R); assert.equal(rules.sectorKnown, false); assert.ok(rules.why[1].includes('업종 자료가 없어'));
  const s = A.screen(R, rules); assert.ok(s.list.length >= 8);
  for (const c of s.list) {
    assert.equal(c.parts.가치, null); assert.equal(c.parts.수익성, null); assert.ok(c.na.includes('가치') && c.na.includes('수익성')); assert.ok(c.max < 100 && c.thin);
    assert.ok(c.score >= 0 && c.score <= 100); assert.ok(c.miss.some((m) => m.includes('자료 없음'))); assert.ok(!c.con.some((m) => m.includes('적자')));
  }
  assert.ok(s.list[0].score >= 50, '자료가 빠져도 좋은 추세 종목이 0점 근처로 떨어지지 않는다');
  const cv = A.coverage(R); for (const k of ['PER·PBR', 'ROE', '부채비율', '배당수익률', '업종']) { assert.ok(cv.unchecked.some((t) => t.startsWith(k)), k); assert.ok(!cv.checked.some((t) => t.startsWith(k))); }
  const cs = A.coverage(M); assert.ok(cs.checked.includes('PER·PBR') && cs.checked.includes('업종'));
});
test('재무 원자료(순이익·자본·부채)로 PER·PBR·ROE·부채비율을 계산하고 적자와 거래정지를 가린다', () => {
  const base = M.stocks[0], last = base.px.at(-1)[4];
  const one = { ...base, eps: null, bps: null, roe: null, debt: null, shares: 1_000_000, ni: last * 1_000_000 / 10, equity: last * 1_000_000 / 2, liab: last * 1_000_000 / 4 };
  const f = A.features(one, M.asof); assert.ok(Math.abs(f.per - 10) < 1e-6); assert.ok(Math.abs(f.pbr - 2) < 1e-6); assert.equal(f.roe, 20); assert.equal(f.debt, 50); assert.equal(f.loss, false);
  assert.equal(A.features({ ...one, ni: -5 }, M.asof).loss, true); assert.equal(A.features({ ...one, ni: null }, M.asof).loss, null);
  const halted = { ...base, px: [...base.px.slice(0, -1), [...base.px.at(-1).slice(0, 5), 0]] };
  const s = A.screen({ ...M, stocks: [halted] }, A.suggestRules({ capital: 1e7, maxLoss: 1e6 })); assert.equal(s.list.length, 0);
  assert.ok(A.issues({ ...M, stocks: [halted] }, [base.code]).some((x) => x.t.includes('거래정지')));
});
test('2단계 변수: 같은 업종 PER 비교, 배당, 최대주주, 환율 민감도', () => {
  const R = A.suggestRules({ capital: 20_000_000, maxLoss: 3_000_000 }), base = A.screen(M, R).list[0], s0 = M.stocks.find((x) => x.code === base.code);
  const f = A.features(s0, M.asof), sec = { [s0.sector]: { n: 8, per: f.per * 2, pbr: 1, roe: 5, debt: 80, r20: 0 } };
  const s1 = { ...s0, dps: Math.round(f.last * 0.04), major: 10, fxb: [0.8, 0.5, 120], peers: [['X9999', '예시회사']] };
  const c = A.screen({ ...M, sectors: sec, stocks: [s1] }, R).list[0];
  assert.ok(c.pro.some((t) => t.includes('같은 업종')) || f.per < 2, '같은 업종 중앙값보다 낮은 PER'); assert.ok(c.pro.some((t) => t.includes('배당수익률')));
  assert.ok(c.con.some((t) => t.includes('최대주주'))); assert.ok(c.notes.some((t) => t.includes('원/달러'))); assert.ok(c.notes.some((t) => t.includes('예시회사')));
  const cv = A.coverage({ ...M, sectors: sec, stocks: [s1] }); assert.ok(cv.checked.some((t) => t.startsWith('환율 민감도'))); assert.ok(cv.unchecked.some((t) => t.startsWith('금리 민감도')));
});
import { earnings } from '../core/advisor.js';
test('실적 발표 일정: 다음 정기보고서 기한과 최근 예고 공시', () => {
  assert.deepEqual(earnings({ disc: [] }, '2026-12-31').due, '2027-03-31');
  assert.equal(earnings({}, '2026-04-01').what, '1분기 보고서');
  assert.equal(earnings({ disc: [{ date: '2026-12-20', title: '결산실적공시예고' }] }, '2026-12-31').notice.title, '결산실적공시예고');
  assert.equal(earnings({ disc: [{ date: '2026-10-01', title: '결산실적공시예고' }] }, '2026-12-31').notice, null);
});
