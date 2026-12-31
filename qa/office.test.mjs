// 첫 화면: 합류 순서와 상관없이 10명이 모두 자리에 앉는다(빈자리 표시 없음)
import test from 'node:test'; import assert from 'node:assert/strict';
import { officeHtml, ROOMS } from '../app/office.js';
const ids = ['blue', 'jian', 'serin', 'doyun', 'yellow', 'rumi', 'red', 'gyeol', 'chaewon', 'sera'];
const C = Object.fromEntries(ids.map((id, i) => [id, { name: `가상${i}이름`, color: '#123456', tint: '#abcdef' }]));
test('합류 전 동료도 첫 화면 책상에 앉는다', () => {
  const html = officeHtml(C, { joined: ['red'] }, Date.parse('2026-01-05T01:00:00Z'));
  assert.ok(!html.includes('빈자리') && !html.includes('합류 전'));
  for (const id of ids) assert.ok(html.includes(`class="odesk" data-go`) && html.includes(`data-who="${id}"`), id);
  assert.equal(ROOMS.flatMap((r) => r.desks ?? []).length, 10);
  assert.equal((html.match(/class="odesk"/g) ?? []).length, 10);
});
