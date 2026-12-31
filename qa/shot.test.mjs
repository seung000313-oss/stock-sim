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
import { parsePL, signCheck, mergeShots, fuse } from '../core/shotread.js';
import { snapName, nameIndex } from '../core/shot.js';
test('토스 손익 글줄: 원 있음·없음, 쉼표를 점으로 읽은 경우, 괄호 안 부호 없음', () => {
  assert.deepEqual([parsePL('-1,234,500원 (-12.3%)').amt, parsePL('-1,234,500원 (-12.3%)').pct, parsePL('-1,234,500원 (-12.3%)').sign], [1234500, 12.3, -1]);
  const p = parsePL('-45.678 (31.2%)'); assert.equal(p.amt, 45678); assert.equal(p.pct, 31.2);
  assert.ok(parsePL('-99.420원(-4199)').pcts.includes(4.1), "'%'를 9로 읽어도 4.1% 후보가 있다");
});
test('부호: 글자 색을 먼저 믿고 수익률로 숫자를 확인한다', () => {
  assert.deepEqual(signCheck(1_000_000, 250_000, 33.3, 1), { s: 1, ok: true }); // 이익 25만 원, 원금 75만 원
  assert.deepEqual(signCheck(1_000_000, 250_000, 20.0, -1), { s: -1, ok: true }); // 손실 25만 원, 원금 125만 원
  assert.equal(signCheck(1_000_000, 250_000, 20.0, null).s, -1); assert.equal(signCheck(1_000_000, 250_000, 50, -1).ok, false);
});
test('여러 장: 겹쳐 찍힌 같은 칸만 하나로, 다른 계좌 보유는 따로 두고 합계·가중 평균을 붙인다', () => {
  const a = { name: '가상전자', code: 'X1', qty: 10, value: 100000, pl: -10000, avg: 11000 }, b = { name: '가상전자', code: 'X1', qty: 10, value: 100000, pl: 5000, avg: 9500 };
  const r = mergeShots([[a], [a, b]]); assert.equal(r.length, 2); assert.deepEqual(r[0].group, { n: 2, qty: 20, avg: 10250 });
});
test('이름: 한글을 깨뜨린 영문 설정 글자와 한글 설정 글자를 이어 붙이고, 목록 이름에만 맞춘다', () => {
  assert.equal(fuse('TIGER O|=S&P900', '668 미국5890900'), 'TIGER 미국S&P900');
  const ix = nameIndex([['X1', '쎄가상렉아이', 'KOSDAQ', null, 1000, 'd'], ['X2', '이닉스가', 'KOSDAQ', null, 1000, 'd']]);
  assert.equal(snapName(['쓰가상렉아이'], ix).x?.code, 'X1'); assert.equal(snapName(['완전히다른이름회사'], ix).x, null);
});
