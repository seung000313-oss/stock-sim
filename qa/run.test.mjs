// 1스테이지 소단원마다 판 하나를 끝까지 돌려 본다. 채점은 모두 맞힌 것으로 바꿔 흐름과 문제 공급만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { index } from '../core/parts.js';
import { crisis, spots } from '../core/crisis.js';
import { areas, findSub } from '../core/stage.js';
import { GAMES, makeRound } from '../core/games.js';
import { newRun, choose, answer, advance } from '../core/run.js';

const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), 'utf8'));
const B = { ...load('balance'), stages: load('stages'), story: load('story'), meet: load('meet'), ...crisis(load('crisis')) };
const bank = index(load('bank'), {}); bank.area = { ...areas(B), ...spots(B) };

function play(sub, right) {
  const u = findSub(B, sub), team = u.team > 1 ? ['blue', 'red'].slice(0, u.team) : null;
  let s = newRun(bank, B, {}, 0, { seed: 7, mate: 'blue', team, sub }), log = {}, tick = 0, asked = 0;
  for (let i = 0; i < 200 && s.phase !== 'end'; i++) {
    if (s.phase === 'route') { const k = s.opts.findIndex((o) => o.kind !== 'rest'); s = choose(bank, B, log, tick, s, Math.max(0, k)); continue; }
    if (s.phase === 'play') { assert.ok(makeRound(bank, s.q.game, s.q.id, s.q.seed, s.q.lv), `${sub} ${s.q.game} ${s.q.id} 판 만들기`); const r = answer(bank, B, log, tick, s, right(asked++)); s = r.s; log = r.log; tick = r.tick; continue; }
    s = advance(bank, B, log, tick, s);
  }
  return { s, asked };
}

const keep = Object.fromEntries(Object.entries(GAMES).map(([k, g]) => [k, g.grade]));
test('1스테이지를 모두 맞히면 판이 끝나고 통과한다', () => {
  for (const g of Object.values(GAMES)) g.grade = () => 1;
  try { for (const st of B.stages.filter((x) => x.id === 1)) for (const u of st.subs) { const { s, asked } = play(u.id, () => null); assert.equal(s.phase, 'end', u.id); assert.equal(s.clear, true, u.id); assert.ok(asked >= B.steps * st.q, `${u.id} 문제 ${asked}`); } }
  finally { for (const [k, f] of Object.entries(keep)) GAMES[k].grade = f; }
});
test('모두 틀리면 시드가 0이 되어 기준 미달로 끝난다', () => {
  for (const g of Object.values(GAMES)) g.grade = () => 0;
  try { const { s } = play('1-1', () => null); assert.equal(s.phase, 'end'); assert.equal(s.clear, false); assert.equal(s.hp, 0); }
  finally { for (const [k, f] of Object.entries(keep)) GAMES[k].grade = f; }
});
