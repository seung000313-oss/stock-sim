import test from 'node:test'; import assert from 'node:assert/strict';
import { market, line, headline, usOffset } from '../core/markets.js';
const at = (s) => Date.parse(s);
test('서머타임 경계', () => {
  assert.equal(usOffset(at('2027-03-14T06:59:00Z')), -300); assert.equal(usOffset(at('2027-03-14T07:00:00Z')), -240);
  assert.equal(usOffset(at('2027-11-07T05:59:00Z')), -240); assert.equal(usOffset(at('2027-11-07T06:00:00Z')), -300);
});
test('한국 연말 휴장과 새해 10시 개장', () => {
  const n = at('2026-12-31T06:00:00Z'), m = market('kr', n);
  assert.equal(m.state, 'off'); assert.equal(line(m, n), '한국 장 휴장 · 1월 4일(월) 10:00 개장');
  assert.equal(market('kr', at('2027-01-04T00:30:00Z')).state, 'pre'); assert.equal(market('kr', at('2027-01-04T01:00:00Z')).state, 'open');
});
test('미국 장 한국 시간 개장·마감(겨울 23:30, 여름 22:30)', () => {
  assert.equal(headline(at('2026-12-31T06:00:00Z')).at, '23:30');
  const n = at('2027-06-01T14:00:00Z'); assert.equal(line(market('us', n), n), '미국 장 열림 · 내일 05:00 마감');
  const e = at('2027-11-26T17:30:00Z'); assert.match(line(market('us', e), e), /03:00 마감\(조기 폐장\)/);
});
test('설 연휴 뒤 첫 거래일, 목록 밖 날짜는 확인 필요', () => {
  const n = at('2027-02-05T07:00:00Z'); assert.equal(line(market('kr', n), n), '한국 장 마감 · 2월 10일(수) 09:00 개장');
  const f = at('2028-01-03T02:00:00Z'); assert.match(line(market('kr', f), f), /확인 필요/);
});
