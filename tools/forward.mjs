// 새 자료 확인(앞으로 쌓이는 시세로 고정한 방법을 판정). node tools/forward.mjs <사이트 폴더> <캐시 폴더>
// 규칙은 data/score_lock.json의 forward에 먼저 적어 두었고 여기서 바꾸지 않는다.
// 주마다(그 주 마지막 자료일) 고정한 방법의 상위 종목과, 무작위 비교에 쓸 후보 범위 전체의 종가를 기록한다.
// 기록이 rule.weeks+1번 쌓이면 판정한다: 고른 종목을 같은 금액으로 다음 기록까지 들고(종가 기준, 비용 빼기 전), 같은 범위에서 무작위로 고른 200번과 견준다.
import fs from 'node:fs';
import { rank, eligible } from '../core/score.js';
import { features } from '../core/advisor.js';

const SITE = process.argv[2] ?? '_site', CACHE = process.argv[3] ?? '.cache', LIVE = 'https://seung000313-oss.github.io/stock-sim/data/forward.json';
const LOCK = JSON.parse(fs.readFileSync(`${SITE}/data/score_lock.json`, 'utf8')), R = LOCK.forward;
const M = JSON.parse(fs.readFileSync(`${SITE}/data/market/latest.json`, 'utf8'));
let F = null;
try { F = JSON.parse(fs.readFileSync(`${CACHE}/forward.json`, 'utf8')); } catch { /* 캐시에 없으면 사이트에 올린 사본으로 잇는다 */ }
if (!F) { try { const r = await fetch(LIVE); if (r.ok) F = await r.json(); } catch { /* 처음 */ } }
if (!F || F.lockedAt !== LOCK.lockedAt) F = { lockedAt: LOCK.lockedAt, stock: LOCK.stock, etf: LOCK.etf, rule: R, log: [] };
const week = (d) => { const t = new Date(`${d}T00:00:00Z`), day = (t.getUTCDay() + 6) % 7; return new Date(t - day * 864e5).toISOString().slice(0, 10); }; // 그 주 월요일
if (!M.sample && M.asof >= R.from && Array.isArray(M.stocks)) {
  const feat = new Map(M.stocks.map((s) => [s.code, features(s, M.asof)])), close = {};
  const pool = M.stocks.filter((s) => s.market !== 'ETF' && eligible(s, feat.get(s.code))).map((s) => s.code), poolEtf = M.stocks.filter((s) => s.market === 'ETF' && eligible(s, feat.get(s.code))).map((s) => s.code);
  for (const s of M.stocks) if (pool.includes(s.code) || poolEtf.includes(s.code)) close[s.code] = s.px.at(-1)[4];
  const row = { asof: M.asof, week: week(M.asof), stock: rank(M, LOCK.stock, { feat, noEtf: true }).slice(0, R.n).map((x) => x.code), etf: LOCK.etf ? rank(M, LOCK.etf, { feat, etfOnly: true }).slice(0, R.nEtf).map((x) => x.code) : [], pool, poolEtf, close };
  const last = F.log.at(-1);
  if (last && last.week === row.week) { if (row.asof >= last.asof) F.log[F.log.length - 1] = row; } else if (!last || row.asof > last.asof) F.log.push(row); // 같은 주면 그 주 마지막 자료로 바꾼다
}
function judge(key, poolKey, n) {
  const L = F.log, weeks = L.length - 1; if (weeks < 1) return { weeks: 0 };
  const wr = (pick, i) => { const a = pick.map((c) => [L[i].close[c], L[i + 1].close[c] ?? L[i].close[c]]).filter(([p]) => p > 0); return a.length ? a.reduce((s, [p, q]) => s + q / p - 1, 0) / a.length : 0; };
  let eq = 1; for (let i = 0; i < weeks; i++) eq *= 1 + wr(L[i][key], i);
  const out = { weeks, ret: +(eq - 1).toFixed(4) };
  if (weeks < R.weeks) return { ...out, status: 'collecting' };
  const rnd = []; for (let s = 1; s <= 200; s++) { let x = s * 7919 >>> 0 || 1; const g = () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; let e = 1; for (let i = 0; i < R.weeks; i++) { const p = [...L[i][poolKey]], o = []; while (o.length < n && p.length) o.push(p.splice(Math.floor(g() * p.length), 1)[0]); e *= 1 + wr(o, i); } rnd.push(e - 1); }
  rnd.sort((a, b) => a - b); const p75 = rnd[Math.floor(0.75 * rnd.length)];
  let e2 = 1; for (let i = 0; i < R.weeks; i++) e2 *= 1 + wr(L[i][key], i); // 판정은 처음 R.weeks주만 본다
  return { ...out, judgedRet: +(e2 - 1).toFixed(4), p50: +rnd[100].toFixed(4), p75: +p75.toFixed(4), status: e2 - 1 > p75 ? 'pass' : 'fail' };
}
F.result = { stock: judge('stock', 'pool', R.n), etf: LOCK.etf ? judge('etf', 'poolEtf', R.nEtf) : { weeks: 0, status: 'none' }, at: M.asof };
fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(`${CACHE}/forward.json`, JSON.stringify(F));
fs.writeFileSync(`${SITE}/data/forward.json`, JSON.stringify(F));
console.log('새 자료 확인 기록', F.log.length, '번', JSON.stringify(F.result));
