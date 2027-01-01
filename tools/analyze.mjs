// 후보 점수 다시 만들기 시험. node tools/score.mjs [캐시 폴더] [결과 파일]
// 규칙(결과를 보기 전에 정함): 주 마지막 거래일에 고르는 법마다 상위 10곳을 고르고, 다음 거래일 시가에 같은 금액씩 사서
// 다음 주 같은 때 시가에 바꾼다. 바뀐 몫에 왕복 비용 0.25%를 뺀다. 앞 기간(2023-04~2024-12) 수익률로 하나를 고르고,
// 뒤 기간(2025-01~)은 고른 방법과 지금 사이트 점수만 한 번 돌린다. 같은 종목 범위에서 무작위로 10곳을 고르는 것을 200번 돌려 견준다.
// 고른 방법의 뒤 기간 수익률(비용 빼기 전)이 무작위 200번(비용 빼기 전)의 75% 위치보다 높을 때만 '추천'으로 보인다. 아니면 '참고 목록'.
import fs from 'node:fs';
import { suggestRules, screen, features } from '../core/advisor.js';
import { FAMILIES, rank, eligible } from '../core/score.js';

const DIR = process.argv[2] ?? '.cache/bt', OUT = process.argv[3] ?? 'data/score.json';
const N = 10, COST = 0.0025, SEEDS = 200, LOOK = 70, UNI = 500, UNI_ETF = 100, TRAIN = ['2023-04-01', '2024-12-31'], TEST = ['2025-01-01', '9999'], PASS_PCT = 0.75;
const t0 = Date.now(), log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}초]`, ...a);
const files = fs.readdirSync(`${DIR}/px`).filter((f) => /^\d{8}\.json$/.test(f)).sort(), days = [], ser = new Map(), meta = new Map();
const etfDir = fs.existsSync(`${DIR}/etf`) ? `${DIR}/etf` : null; let etfDays = 0;
for (const f of files) {
  const rows = JSON.parse(fs.readFileSync(`${DIR}/px/${f}`, 'utf8')); if (!rows.length) continue; const d = `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`; days.push(d);
  const put = (c, n, m, o, h, l, cl, v, sh) => {
    if (!(cl > 0)) return; let a = ser.get(c); if (!a) { a = []; ser.set(c, a); } const prev = a.at(-1), pm = meta.get(c);
    if (prev && pm?.sh && sh) { const r = cl / prev[4]; if ((r > 1.31 || r < 0.69) && Math.abs(pm.sh / sh - 1) > 0.05) { const k = pm.sh / sh; for (const row of a) { row[1] *= k; row[2] *= k; row[3] *= k; row[4] *= k; row[5] /= k; } } }
    a.push([d, o > 0 ? o : cl, h > 0 ? h : cl, l > 0 ? l : cl, cl, v ?? 0]); meta.set(c, { n, m, sh: sh ?? pm?.sh });
  };
  for (const r of rows) put(...r);
  if (etfDir && fs.existsSync(`${etfDir}/${f}`)) { etfDays++; for (const [c, n, o, h, l, cl, v] of JSON.parse(fs.readFileSync(`${etfDir}/${f}`, 'utf8'))) put(c, n, 'ETF', o, h, l, cl, v, null); }
}
log('거래일', days.length, 'ETF 있는 날', etfDays, '종목', ser.size);
const kospi = fs.existsSync(`${DIR}/kospi.json`) ? JSON.parse(fs.readFileSync(`${DIR}/kospi.json`, 'utf8')) : {};
const fin = fs.existsSync(`${DIR}/fin.json`) ? JSON.parse(fs.readFileSync(`${DIR}/fin.json`, 'utf8')) : {};
const idx = new Map([...ser].map(([c, a]) => [c, new Map(a.map((r, i) => [r[0], i]))]));
const upTo = (c, d) => { const a = ser.get(c), i = idx.get(c)?.get(d); return i == null ? null : a.slice(Math.max(0, i + 1 - LOOK), i + 1); };
const bar = (c, d) => { const i = idx.get(c)?.get(d); return i == null ? null : ser.get(c)[i]; };
function finOf(c, d) { const y = Number(d.slice(0, 4)), ok = d.slice(5) >= '04-01' ? y - 1 : y - 2, f = fin[`${c}:${ok}`] ?? {}, cs = f.c ?? {}, o = f.o ?? {}, pos = [cs.ni, o.ni].filter((x) => x > 0); return { ni: cs.ni ?? o.ni ?? null, niO: o.ni ?? null, equity: cs.equity ?? o.equity ?? null, equityO: o.equity ?? null, liab: cs.liab ?? o.liab ?? null, cons: false, ...(pos.length === 2 ? { ni: Math.min(...pos) } : {}) }; }
const weekEnd = (i) => i === days.length - 1 || new Date(days[i + 1]).getUTCDay() <= new Date(days[i]).getUTCDay();
const kDays = days.filter((d) => kospi[d]), kMA = new Map(); kDays.forEach((d, i) => { if (i >= 59) kMA.set(d, kDays.slice(i - 59, i + 1).reduce((a, x) => a + kospi[x], 0) / 60); });
const weak = (d) => kMA.has(d) && kospi[d] < kMA.get(d);
const R = suggestRules({ capital: 10_000_000, maxLoss: 1_000_000 });

// 주마다 고르기 목록을 한 번만 만든다
const weeks = [];
for (let i = 61; i < days.length - 1; i++) {
  if (!weekEnd(i)) continue; const d = days[i], st = [], et = [];
  for (const [c, m] of meta) { const px = upTo(c, d); if (!px || px.length < 61 || px.at(-1)[0] !== d) continue; const val = px.slice(-20).reduce((a, r) => a + r[4] * r[5], 0) / 20; (m.m === 'ETF' ? et : st).push({ c, m, px, val }); }
  st.sort((a, b) => b.val - a.val); et.sort((a, b) => b.val - a.val);
  const M = { asof: d, discKnown: false, stocks: [...st.slice(0, UNI).map(({ c, m, px }) => ({ code: c, name: m.n, market: m.m, px, shares: m.sh, ...finOf(c, d) })), ...et.slice(0, UNI_ETF).map(({ c, m, px }) => ({ code: c, name: m.n, market: 'ETF', px }))] };
  const feat = new Map(M.stocks.map((s) => [s.code, features(s, d)])), pick = {};
  for (const k of Object.keys(FAMILIES)) pick[k] = rank(M, k, { feat }).slice(0, N).map((x) => x.code);
  pick.site = screen({ ...M, stocks: M.stocks.filter((s) => s.market !== 'ETF') }, R).list.filter((c) => !c.thin && c.score >= 60).slice(0, N).map((c) => c.code);
  const pool = M.stocks.filter((s) => eligible(s, feat.get(s.code))).map((s) => s.code);
  weeks.push({ i, d, next: days[i + 1], pick, pool, weak: weak(d) });
  if (weeks.length % 40 === 0) log('주', weeks.length, d, '후보 범위', pool.length);
}
const WI = new Map(weeks.map((w, i) => [w.d, i])); // 주 → 전체 목록 안의 순서. 기간 마지막 주도 다음 주 시가에 판다(기간 끝에서 마지막 날까지 들고 가지 않게)
log('주 수', weeks.length);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// 한 기간 돌리기. choose(w) → 종목 목록. 주마다 다음 거래일 시가 → 다음 주 다음 거래일 시가
let TRACE = null;
function run(from, to, choose, skipWeak = false, cost = COST) {
  let eq = 1, peak = 1, mdd = 0, held = [], n = 0, lastPx = new Map();
  const W = weeks.filter((w) => w.d >= from && w.d <= to);
  for (let k = 0; k < W.length; k++) {
    const w = W[k], end = weeks[WI.get(w.d) + 1]?.next ?? days.at(-1); let pick = skipWeak && w.weak ? [] : choose(w);
    const enter = pick.map((c) => [c, bar(c, w.next)?.[1]]).filter(([, p]) => p > 0); pick = enter.map(([c]) => c);
    const changed = pick.filter((c) => !held.includes(c)).length + held.filter((c) => !pick.includes(c)).length;
    const turn = (pick.length || held.length) ? changed / (2 * Math.max(pick.length, held.length, 1)) : 0;
    let r = 0; for (const [c, p] of enter) { const b = bar(c, end); const q = b?.[1] > 0 ? b[1] : (ser.get(c)?.filter((x) => x[0] <= end).at(-1)?.[4] ?? p); r += q / p - 1; if (TRACE) TRACE.push([w.d, end, c, meta.get(c)?.n, meta.get(c)?.m, p, q, +(q / p - 1).toFixed(4), b ? 'open' : 'fallback']); }
    r = enter.length ? r / enter.length : 0; eq *= (1 + r) * (1 - cost * turn); peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); held = pick; n++;
  }
  return { ret: +(eq - 1).toFixed(4), mdd: +mdd.toFixed(4), weeks: n };
}
const kRet = (from, to) => { const k = kDays.filter((d) => d >= from && d <= to); return k.length > 1 ? +(kospi[k.at(-1)] / kospi[k[0]] - 1).toFixed(4) : null; };
// 무작위는 주마다 거의 다 바뀌어 비용이 크게 붙으므로, 고르는 솜씨만 견주려고 비용 없이 돌린다
const randomRuns = (from, to, skip) => { const out = []; for (let s = 1; s <= SEEDS; s++) { const g = rng(s * 7919); out.push(run(from, to, (w) => { const p = [...w.pool], o = []; while (o.length < N && p.length) o.push(p.splice(Math.floor(g() * p.length), 1)[0]); return o; }, skip, 0).ret); } return out.sort((a, b) => a - b); };
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
// 1. 앞 기간에서 고르기
const trainFam = {}; for (const k of [...Object.keys(FAMILIES), 'site']) trainFam[k] = run(...TRAIN, (w) => w.pick[k]);
const chosen = Object.entries(trainFam).sort((a, b) => b[1].ret - a[1].ret)[0][0];
const rTrain = randomRuns(...TRAIN);
log('앞 기간', JSON.stringify(trainFam), '고른 방법', chosen, '무작위 가운데', q(rTrain, 0.5));
// 2. 뒤 기간은 고른 방법과 지금 사이트 점수만 한 번
const test = run(...TEST, (w) => w.pick[chosen]), testGross = run(...TEST, (w) => w.pick[chosen], false, 0), testSite = run(...TEST, (w) => w.pick.site), testWeak = run(...TEST, (w) => w.pick[chosen], true), rTest = randomRuns(...TEST);
const pct = rTest.filter((x) => x < testGross.ret).length / rTest.length, pass = testGross.ret > q(rTest, PASS_PCT);
const span = (a, b) => { const W = weeks.filter((w) => w.d >= a && w.d <= b); return [W[0]?.next, W.at(-1) ? days.at(-1) > b ? W.at(-1).d : days.at(-1) : null]; };
const out = {
  asof: days.at(-1), verified: true, engine: 'core/score.js', etfDays, universe: `주마다 20일 평균 거래대금 상위 주식 ${UNI}곳 + ETF ${UNI_ETF}곳(우선주·스팩·관리종목·거래정지 종목과 레버리지·인버스·채권·금리·통화 ETF 제외)`,
  rule: `주마다 상위 ${N}곳을 같은 금액으로 사서 한 주 들고, 바뀐 몫에 왕복 비용 ${COST * 100}%. 앞 기간 수익률로 하나를 고르고 뒤 기간은 한 번만 확인. 뒤 기간 수익률(비용 빼기 전)이 같은 범위에서 무작위로 고른 ${SEEDS}번(비용 빼기 전)의 ${PASS_PCT * 100}% 위치보다 높아야 '추천'.`,
  train: { span: span(...TRAIN), fam: Object.fromEntries(Object.entries(trainFam).map(([k, v]) => [k, { n: FAMILIES[k]?.n ?? '지금 사이트 점수(60점 이상)', ...v }])), random: { p25: q(rTrain, 0.25), p50: q(rTrain, 0.5), p75: q(rTrain, 0.75) }, kospi: kRet(...TRAIN) },
  chosen, chosenName: FAMILIES[chosen]?.n ?? '지금 사이트 점수',
  test: { span: span(...TEST), chosen: test, chosenGross: testGross, site: testSite, chosenBearSkip: testWeak, random: { p25: q(rTest, 0.25), p50: q(rTest, 0.5), p75: q(rTest, 0.75) }, beat: +pct.toFixed(3), kospi: kRet(...TEST) },
  pass,
};
const diag = {};
for (const k of ['mom', 'rev', 'qmom']) {
  TRACE = []; const r = run(...TRAIN, (w) => w.pick[k], false, 0); const tr = TRACE; TRACE = null;
  const sorted = [...tr].sort((x, y) => x[7] - y[7]); const span = tr.map((t) => Math.round((Date.parse(t[1]) - Date.parse(t[0])) / 864e5));
  diag[k] = { gross: r, n: tr.length, maxSpanDays: Math.max(...span), mean: +(tr.reduce((a, t) => a + t[7], 0) / tr.length).toFixed(5), median: [...tr].map((t) => t[7]).sort((a, b) => a - b)[tr.length >> 1], worst: sorted.slice(0, 10), best: sorted.slice(-5), over30: tr.filter((t) => Math.abs(t[7]) > 0.3).length };
}
// 지수 대비 점검: 같은 기간 코스피와 무작위 한 번의 주간 평균
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/analysis.json', JSON.stringify({ diag, random: out.train.random, kospi: out.train.kospi })); log('점검 끝');
