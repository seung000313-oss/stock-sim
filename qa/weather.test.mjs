import test from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, textOf, skyAt, parse, skyNow, wxNow } from '../app/weather.js';

const at = (iso) => Date.parse(iso); // 서울 시각을 UTC로 적는다: 서울 12:00 = 03:00Z

test('날씨 코드를 네 가지로 줄인다', () => {
  assert.deepEqual([0, 1, 2, 3, 45, 48, 51, 61, 65, 80, 95, 99, 71, 75, 77, 85].map(kindOf),
    ['clear', 'clear', 'cloud', 'cloud', 'cloud', 'cloud', 'rain', 'rain', 'rain', 'rain', 'rain', 'rain', 'snow', 'snow', 'snow', 'snow']);
  assert.equal(kindOf(undefined), null); assert.equal(kindOf('x'), null); assert.equal(kindOf(30), null);
  assert.equal(textOf(3), '흐림'); assert.equal(textOf(95), '뇌우');
});

test('시간대는 기기와 상관없이 서울 기준', () => {
  assert.equal(skyAt(at('2027-01-01T03:00Z')), 'day');   // 서울 12:00
  assert.equal(skyAt(at('2027-01-01T08:30Z')), 'dusk');  // 서울 17:30
  assert.equal(skyAt(at('2027-01-01T13:00Z')), 'night'); // 서울 22:00
});

test('해 뜨고 지는 시각을 받으면 그에 맞춘다', () => {
  const sun = { rise: 7 * 60 + 46, set: 17 * 60 + 23 };
  assert.equal(skyAt(at('2027-01-01T06:00Z'), sun), 'day');   // 15:00
  assert.equal(skyAt(at('2027-01-01T08:00Z'), sun), 'dusk');  // 17:00
  assert.equal(skyAt(at('2027-01-01T09:30Z'), sun), 'night'); // 18:30
  assert.equal(skyAt(at('2026-12-31T22:50Z'), sun), 'dusk');  // 07:50 해 뜰 무렵
  assert.equal(skyAt(at('2026-12-31T21:00Z'), sun), 'night'); // 06:00
});

test('응답 모양이 틀리면 버리고, 맞으면 필요한 것만 남긴다', () => {
  assert.equal(parse(null), null); assert.equal(parse({}), null); assert.equal(parse({ current: { weather_code: 'x' } }), null);
  const p = parse({ current: { weather_code: 63, temperature_2m: 3.6 }, daily: { time: ['2027-01-01'], sunrise: ['2027-01-01T07:46'], sunset: ['2027-01-01T17:23'] } }, 5);
  assert.deepEqual(p, { at: 5, kind: 'rain', text: '비', temp: 4, day: '2027-01-01', rise: 466, set: 1043 });
});

test('저장소를 못 써도 시간만으로 돈다', () => {
  assert.equal(wxNow(), null);
  assert.ok(['day', 'dusk', 'night'].includes(skyNow()));
});
