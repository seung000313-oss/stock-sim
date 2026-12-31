import test from 'node:test'; import assert from 'node:assert/strict';
import { parseHoldings } from '../core/shot.js';
import { exits } from '../core/advisor.js';
const names = [['005930', '삼성전자', 'KOSPI', '전자부품', 181100, '2026-12-29'], ['000660', 'SK하이닉스', 'KOSPI', '전자부품', 1157000, '2026-12-29'], ['000270', '기아', 'KOSPI', '자동차', 109100, '2026-12-29'], ['259960', '크래프톤', 'KOSPI', null, 206500, '2026-12-29']];
test('카드 모양 잔고: 계좌번호는 버리고 수량·평균 단가를 읽는다', () => {
  const r = parseHoldings(['종합계좌 123-45-678901 김**', '삼성전자', '보유수량 32주ㆍ평균단가 71,250원', '현재가 78,600원 +10.39%'], names);
  assert.deepEqual(r.rows.map((x) => [x.code, x.qty, x.avg, x.price]), [['005930', 32, 71250, 78600]]);
});
test('표 모양 잔고: 영문 이름을 잘못 읽어도 가장 가까운 이름으로, 음수 금액은 계좌번호로 보지 않는다', () => {
  const r = parseHoldings(['종목명  보유수량 매입단가 현재가 평가손익 수익률', '5하이닉스      7 612,000 655,000 301,000 7.03%', '크래프톤   3 301,500 287,000 -43,500 -4.81%'], names);
  assert.deepEqual(r.rows.map((x) => [x.code, x.qty, x.avg, x.price]), [['000660', 7, 612000, 655000], ['259960', 3, 301500, 287000]]);
  assert.ok(r.rows[0].sure.some((t) => t.includes('추정')));
});
test("'원'을 숫자로 잘못 읽은 꼬리는 세 자리 묶음까지만", () => {
  const r = parseHoldings(['기아', '104,600원 ㆍ내 평균 99,0001', '10주 +5.6%'], names);
  assert.equal(r.rows[0].avg, 99000); assert.equal(r.rows[0].qty, 10);
});
test('손절가·목표가: 평균 단가 기준, 이미 손절가 아래면 따로 알린다', () => {
  const e = exits({ avg: 70000, qty: 10, last: 62000, capital: 10_000_000 });
  assert.equal(e.state, 'below'); assert.ok(e.stop < 70000 && e.target > 70000 && e.reStop < 62000); assert.equal(e.verified, false);
  assert.equal(exits({ avg: 70000, last: 71000 }).state, 'ok'); assert.equal(exits({ avg: 0 }), null);
});
