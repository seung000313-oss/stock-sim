// 후보 점수 다시 만들기 시험. node tools/score.mjs [캐시 폴더] [결과 파일]
// 규칙(결과를 보기 전에 정함): 주 마지막 거래일에 고르는 법마다 상위 10곳을 고르고, 다음 거래일 시가에 같은 금액씩 사서
// 다음 주 같은 때 시가에 바꾼다. 바뀐 몫에 왕복 비용 0.25%를 뺀다. 앞 기간(2023-04~2024-12) 수익률로 하나를 고르고,
// 뒤 기간(2025-01~)은 고른 방법과 지금 사이트 점수만 한 번 돌린다. 같은 종목 범위에서 무작위로 10곳을 고르는 것을 200번 돌려 견준다.
// 고른 방법의 뒤 기간 수익률(비용 빼기 전)이 무작위 200번(비용 빼기 전)의 75% 위치보다 높을 때만 '추천'으로 보인다. 아니면 '참고 목록'.
import fs from 'node:fs';
import { suggestRules, screen, features } from '../core/advisor.js';
import { FAMILIES, ETF_FAMS, rank, eligible } from '../core/score.js';

const DIR = process.argv[2] ?? '.cache/bt', OUT = process.argv[3] ?? 'data/score.json';
const NE = 5, N = 10, COST = 0.0025, SEEDS = 200, LOOK = 70, UNI = 500, UNI_ETF = 100, TRAIN = ['2023-04-01', '2024-12-31'], TEST = ['2025-01-01', '9999'], PASS_PCT = 0.75;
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
if (Object.keys(kospi).length < 200) { console.log('코스피 자료가 모자라 결과를 쓰지 않아요(예전 결과를 그대로 둠)'); process.exit(0); }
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
  const pickRaw = {}, pickEtf = {};
  for (const k of Object.keys(FAMILIES)) { pick[k] = rank(M, k, { feat }).slice(0, N).map((x) => x.code); pickRaw[k] = rank(M, k, { feat, keepCash: true }).slice(0, N).map((x) => x.code); }
  for (const k of ETF_FAMS) pickEtf[k] = rank(M, k, { feat, etfOnly: true }).slice(0, NE).map((x) => x.code);
  pick.site = pickRaw.site = screen({ ...M, stocks: M.stocks.filter((s) => s.market !== 'ETF') }, R).list.filter((c) => !c.thin && c.score >= 60).slice(0, N).map((c) => c.code);
  const ok = (s, o) => eligible(s, feat.get(s.code), o), pool = M.stocks.filter((s) => ok(s)).map((s) => s.code);
  const poolRaw = M.stocks.filter((s) => ok(s, { keepCash: true })).map((s) => s.code), poolEtf = M.stocks.filter((s) => s.market === 'ETF' && ok(s)).map((s) => s.code);
  weeks.push({ i, d, next: days[i + 1], pick, pickRaw, pickEtf, pool, poolRaw, poolEtf, weak: weak(d) });
  if (weeks.length % 40 === 0) log('주', weeks.length, d, '후보 범위', pool.length);
}
const WI = new Map(weeks.map((w, i) => [w.d, i])); // 주 → 전체 목록 안의 순서. 기간 마지막 주도 다음 주 시가에 판다(기간 끝에서 마지막 날까지 들고 가지 않게)
log('주 수', weeks.length);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// 한 기간 돌리기. choose(w) → 종목 목록. 주마다 다음 거래일 시가 → 다음 주 다음 거래일 시가
function run(from, to, choose, skipWeak = false, cost = COST) {
  let eq = 1, peak = 1, mdd = 0, held = [], n = 0, lastPx = new Map();
  const W = weeks.filter((w) => w.d >= from && w.d <= to);
  for (let k = 0; k < W.length; k++) {
    const w = W[k], end = weeks[WI.get(w.d) + 1]?.next ?? days.at(-1); let pick = skipWeak && w.weak ? [] : choose(w);
    const enter = pick.map((c) => [c, bar(c, w.next)?.[1]]).filter(([, p]) => p > 0); pick = enter.map(([c]) => c);
    const changed = pick.filter((c) => !held.includes(c)).length + held.filter((c) => !pick.includes(c)).length;
    const turn = (pick.length || held.length) ? changed / (2 * Math.max(pick.length, held.length, 1)) : 0;
    let r = 0; for (const [c, p] of enter) { const b = bar(c, end); const q = b?.[1] > 0 ? b[1] : (ser.get(c)?.filter((x) => x[0] <= end).at(-1)?.[4] ?? p); r += q / p - 1; }
    r = enter.length ? r / enter.length : 0; eq *= (1 + r) * (1 - cost * turn); peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); held = pick; n++;
  }
  return { ret: +(eq - 1).toFixed(4), mdd: +mdd.toFixed(4), weeks: n };
}
const kRet = (from, to) => { const k = kDays.filter((d) => d >= from && d <= to); return k.length > 1 ? +(kospi[k.at(-1)] / kospi[k[0]] - 1).toFixed(4) : null; };
// 무작위는 주마다 거의 다 바뀌어 비용이 크게 붙으므로, 고르는 솜씨만 견주려고 비용 없이 돌린다
const randomRuns = (from, to, skip, poolKey = 'pool', n = N) => { const out = []; for (let s = 1; s <= SEEDS; s++) { const g = rng(s * 7919); out.push(run(from, to, (w) => { const p = [...w[poolKey]], o = []; while (o.length < n && p.length) o.push(p.splice(Math.floor(g() * p.length), 1)[0]); return o; }, skip, 0).ret); } return out.sort((a, b) => a - b); };
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
const rq = (a) => ({ p25: q(a, 0.25), p50: q(a, 0.5), p75: q(a, 0.75) });
const span = (a, b) => { const W = weeks.filter((w) => w.d >= a && w.d <= b); return [W[0]?.next, W.at(-1) ? days.at(-1) > b ? W.at(-1).d : days.at(-1) : null]; };
// 고정한 방법(data/score_lock.json). 있으면 앞 기간 1등이 바뀌어도 이 방법으로 적는다
const LOCK = fs.existsSync('data/score_lock.json') ? JSON.parse(fs.readFileSync('data/score_lock.json', 'utf8')) : {};
// 실험 하나: 앞 기간에서 방법들을 견주고, 고른(또는 고정한) 방법을 뒤 기간에서 무작위와 견준다
function experiment(fams, pk, poolKey, n, locked) {
  const trainFam = {}; for (const k of fams) trainFam[k] = run(...TRAIN, (w) => w[pk][k]);
  const byTrain = Object.entries(trainFam).sort((a, b) => b[1].ret - a[1].ret)[0][0], chosen = locked && fams.includes(locked) ? locked : byTrain;
  const rTrain = randomRuns(...TRAIN, false, poolKey, n), rTest = randomRuns(...TEST, false, poolKey, n);
  const test = run(...TEST, (w) => w[pk][chosen]), gross = run(...TEST, (w) => w[pk][chosen], false, 0), bear = run(...TEST, (w) => w[pk][chosen], true);
  return { fam: Object.fromEntries(Object.entries(trainFam).map(([k, v]) => [k, { n: FAMILIES[k]?.n ?? '예전 사이트 점수(60점 이상)', ...v }])), byTrain, chosen, chosenName: FAMILIES[chosen]?.n ?? '예전 사이트 점수', randomTrain: rq(rTrain), test, gross, bearSkip: bear, randomTest: rq(rTest), beat: +(rTest.filter((x) => x < gross.ret).length / rTest.length).toFixed(3), passByRule: gross.ret > q(rTest, PASS_PCT), n };
}
const SF = [...Object.keys(FAMILIES), 'site'];
const main = experiment(SF, 'pick', 'pool', N, LOCK.stock), alt = experiment(SF, 'pickRaw', 'poolRaw', N, null), etf = experiment(ETF_FAMS, 'pickEtf', 'poolEtf', NE, LOCK.etf);
const testSite = run(...TEST, (w) => w.pick.site);
log('주식', main.chosen, JSON.stringify(main.gross), main.beat, '처음 범위', alt.chosen, alt.beat, 'ETF', etf.chosen, JSON.stringify(etf.gross), etf.beat);
const out = {
  asof: days.at(-1), verified: true, engine: 'core/score.js', etfDays,
  status: 'unconfirmed', // 이 시험은 결과를 본 뒤 한 번 고쳐 다시 돌렸다. 새로 쌓이는 시세로 판정(forward)하기 전에는 사이트가 '추천'으로 보이지 않는다. 이 파일은 이 값을 바꾸지 않는다
  universe: `주마다 20일 평균 거래대금 상위 주식 ${UNI}곳 + ETF ${UNI_ETF}곳(우선주·스팩·관리종목·거래정지 종목과 레버리지·인버스·채권·금리·통화 ETF 제외)`,
  rule: `주마다 상위 ${N}곳(ETF 목록은 ${NE}곳)을 같은 금액으로 사서 한 주 들고, 바뀐 몫에 왕복 비용 ${COST * 100}%. 앞 기간 수익률로 하나를 골랐고, 뒤 기간 수익률(비용 빼기 전)을 같은 범위에서 무작위로 고른 ${SEEDS}번(비용 빼기 전)과 견준다. 뒤 기간 결과를 본 뒤 계산 오류를 고치고 채권·금리·통화 ETF를 빼고 다시 돌렸으므로, 이 성적은 새 자료로 확인한 것이 아니다.`,
  lock: LOCK, train: { span: span(...TRAIN), kospi: kRet(...TRAIN) }, testSpan: span(...TEST), kospiTest: kRet(...TEST), siteTest: testSite,
  stock: main, alt: { desc: '계산 오류만 고치고 ETF 범위는 처음 그대로(채권·금리·통화 ETF 포함)', ...alt }, etf,
  // 예전 화면이 읽던 이름(바뀐 화면이 배포되기 전까지 쓰임)
  chosen: main.chosen, chosenName: main.chosenName, test: { span: span(...TEST), chosen: main.test, chosenGross: main.gross, site: testSite, chosenBearSkip: main.bearSkip, random: main.randomTest, beat: main.beat, kospi: kRet(...TEST) }, pass: false,
};
fs.writeFileSync(OUT, JSON.stringify(out, null, 1)); log('결과 씀', out.status);
