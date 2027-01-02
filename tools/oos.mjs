// 아직 보지 않은 과거 구간에서 고정한 방법 한 번 시험. node tools/oos.mjs [캐시 폴더] [결과 파일]
// 기간·범위·판정 기준은 data/score_lock.json의 oos에 결과를 보기 전에 적어 두었고, 여기서 바꾸지 않는다.
// 사는 법과 비용, 종목 범위는 tools/score.mjs와 같다(주 마지막 거래일에 고르고 다음 거래일 시가에 사서 다음 주 같은 때 시가에 바꿈, 바뀐 몫에 왕복 0.25%).
// 사이트 화면과 '추천' 조건은 이 결과로 바뀌지 않는다. OOS_FROM·OOS_TO를 주면 이미 본 기간을 같은 방식으로 다시 재는 참고용(새 시험 아님)이다.
import fs from 'node:fs';
import { features } from '../core/advisor.js';
import { FAMILIES, rank, eligible } from '../core/score.js';

const DIR = process.argv[2] ?? '.cache/bt_old', OUT = process.argv[3] ?? 'data/score_oos.json';
const LOCK = JSON.parse(fs.readFileSync('data/score_lock.json', 'utf8')), P = LOCK.oos;
if (!P) { console.log('score_lock.json에 oos 계획이 없어 멈춰요'); process.exit(1); }
const N = P.n, NE = P.nEtf, COST = P.cost, SEEDS = P.seeds, LOOK = 70, UNI = P.universe.stocks, UNI_ETF = P.universe.etfs, FROM = process.env.OOS_FROM ?? P.from, TO = process.env.OOS_TO ?? P.to, PASS_PCT = P.passPct;
const t0 = Date.now(), log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}초]`, ...a);
const files = fs.readdirSync(`${DIR}/px`).filter((f) => /^\d{8}\.json$/.test(f)).sort(), days = [], ser = new Map(), meta = new Map();
const etfDir = fs.existsSync(`${DIR}/etf`) ? `${DIR}/etf` : null; let etfDays = 0, firstEtf = null;
for (const f of files) {
  const rows = JSON.parse(fs.readFileSync(`${DIR}/px/${f}`, 'utf8')); if (!rows.length) continue; const d = `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`; days.push(d);
  const put = (c, n, m, o, h, l, cl, v, sh) => {
    if (!(cl > 0)) return; let a = ser.get(c); if (!a) { a = []; ser.set(c, a); } const prev = a.at(-1), pm = meta.get(c);
    if (prev && pm?.sh && sh) { const r = cl / prev[4]; if ((r > 1.31 || r < 0.69) && Math.abs(pm.sh / sh - 1) > 0.05) { const k = pm.sh / sh; for (const row of a) { row[1] *= k; row[2] *= k; row[3] *= k; row[4] *= k; row[5] /= k; } } }
    a.push([d, o > 0 ? o : cl, h > 0 ? h : cl, l > 0 ? l : cl, cl, v ?? 0]); meta.set(c, { n, m, sh: sh ?? pm?.sh });
  };
  for (const r of rows) put(...r);
  if (etfDir && fs.existsSync(`${etfDir}/${f}`)) { const e = JSON.parse(fs.readFileSync(`${etfDir}/${f}`, 'utf8')); if (e.length) { etfDays++; firstEtf ??= d; } for (const [c, n, o, h, l, cl, v] of e) put(c, n, 'ETF', o, h, l, cl, v, null); }
}
log('거래일', days.length, days[0], days.at(-1), 'ETF 있는 날', etfDays, '종목', ser.size);
const kospi = fs.existsSync(`${DIR}/kospi.json`) ? JSON.parse(fs.readFileSync(`${DIR}/kospi.json`, 'utf8')) : {};
const fin = fs.existsSync(`${DIR}/fin.json`) ? JSON.parse(fs.readFileSync(`${DIR}/fin.json`, 'utf8')) : {};
const idx = new Map([...ser].map(([c, a]) => [c, new Map(a.map((r, i) => [r[0], i]))]));
const upTo = (c, d) => { const a = ser.get(c), i = idx.get(c)?.get(d); return i == null ? null : a.slice(Math.max(0, i + 1 - LOOK), i + 1); };
const bar = (c, d) => { const i = idx.get(c)?.get(d); return i == null ? null : ser.get(c)[i]; };
const finYear = (d) => { const y = Number(d.slice(0, 4)); return d.slice(5) >= '04-01' ? y - 1 : y - 2; }; // y년 사업보고서는 y+1년 4월 1일부터만 쓴다
function finOf(c, d) { const f = fin[`${c}:${finYear(d)}`] ?? {}, cs = f.c ?? {}, o = f.o ?? {}, pos = [cs.ni, o.ni].filter((x) => x > 0); return { ni: cs.ni ?? o.ni ?? null, niO: o.ni ?? null, equity: cs.equity ?? o.equity ?? null, equityO: o.equity ?? null, liab: cs.liab ?? o.liab ?? null, cons: false, ...(pos.length === 2 ? { ni: Math.min(...pos) } : {}) }; }
const weekEnd = (i) => i === days.length - 1 || new Date(days[i + 1]).getUTCDay() <= new Date(days[i]).getUTCDay();
const kDays = days.filter((d) => kospi[d]);
const lastDay = new Map([...ser].map(([c, a]) => [c, a.at(-1)[0]]));

const weeks = [], seen = { stock: new Set(), gone: new Set(), finHas: 0, finAll: 0, goneFinHas: 0, goneFinAll: 0 };
for (let i = 61; i < days.length - 1; i++) {
  if (!weekEnd(i) || days[i] < FROM || days[i] > TO) continue; const d = days[i], st = [], et = [];
  for (const [c, m] of meta) { const px = upTo(c, d); if (!px || px.length < 61 || px.at(-1)[0] !== d) continue; const val = px.slice(-20).reduce((a, r) => a + r[4] * r[5], 0) / 20; (m.m === 'ETF' ? et : st).push({ c, m, px, val }); }
  st.sort((a, b) => b.val - a.val); et.sort((a, b) => b.val - a.val);
  const M = { asof: d, discKnown: false, stocks: [...st.slice(0, UNI).map(({ c, m, px }) => ({ code: c, name: m.n, market: m.m, px, shares: m.sh, ...finOf(c, d) })), ...et.slice(0, UNI_ETF).map(({ c, m, px }) => ({ code: c, name: m.n, market: 'ETF', px }))] };
  const feat = new Map(M.stocks.map((s) => [s.code, features(s, d)]));
  const stock = rank(M, LOCK.stock, { feat, noEtf: true }).slice(0, N).map((x) => x.code), etf = rank(M, LOCK.etf, { feat, etfOnly: true }).slice(0, NE).map((x) => x.code);
  const ok = (s) => eligible(s, feat.get(s.code)), pool = M.stocks.filter((s) => s.market !== 'ETF' && ok(s)).map((s) => s.code), poolEtf = M.stocks.filter((s) => s.market === 'ETF' && ok(s)).map((s) => s.code);
  for (const s of M.stocks) if (s.market !== 'ETF' && pool.includes(s.code)) { const has = fin[`${s.code}:${finYear(d)}`] && Object.keys(fin[`${s.code}:${finYear(d)}`]).length > 0, gone = lastDay.get(s.code) < days.at(-1); seen.finAll++; seen.finHas += !!has; if (gone) { seen.gone.add(s.code); seen.goneFinAll++; seen.goneFinHas += !!has; } seen.stock.add(s.code); }
  weeks.push({ d, next: days[i + 1], stock, etf, pool, poolEtf });
}
const WI = new Map(weeks.map((w, i) => [w.d, i]));
log('주 수', weeks.length, weeks[0]?.d, weeks.at(-1)?.d);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function run(choose, cost = COST, from = FROM, to = TO) {
  let eq = 1, peak = 1, mdd = 0, held = [], n = 0, picked = new Set();
  const W = weeks.filter((w) => w.d >= from && w.d <= to);
  for (const w of W) {
    const end = weeks[WI.get(w.d) + 1]?.next ?? days.find((x) => x > w.next && weekEnd(days.indexOf(x) - 1)) ?? days.at(-1); let pick = choose(w);
    const enter = pick.map((c) => [c, bar(c, w.next)?.[1]]).filter(([, p]) => p > 0); pick = enter.map(([c]) => c); pick.forEach((c) => picked.add(c));
    const changed = pick.filter((c) => !held.includes(c)).length + held.filter((c) => !pick.includes(c)).length;
    const turn = (pick.length || held.length) ? changed / (2 * Math.max(pick.length, held.length, 1)) : 0;
    let r = 0; for (const [c, p] of enter) { const b = bar(c, end); const q = b?.[1] > 0 ? b[1] : (ser.get(c)?.filter((x) => x[0] <= end).at(-1)?.[4] ?? p); r += q / p - 1; }
    r = enter.length ? r / enter.length : 0; eq *= (1 + r) * (1 - cost * turn); peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); held = pick; n++;
  }
  return { ret: +(eq - 1).toFixed(4), mdd: +mdd.toFixed(4), weeks: n, picked };
}
const randomRuns = (poolKey, n) => { const out = []; for (let s = 1; s <= SEEDS; s++) { const g = rng(s * 7919); out.push(run((w) => { const p = [...w[poolKey]], o = []; while (o.length < n && p.length) o.push(p.splice(Math.floor(g() * p.length), 1)[0]); return o; }, 0).ret); } return out.sort((a, b) => a - b); };
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
const kRet = (a, b) => { const k = kDays.filter((d) => d >= a && d <= b); return k.length > 1 ? +(kospi[k.at(-1)] / kospi[k[0]] - 1).toFixed(4) : null; };
// 코스피는 첫 주에 사는 날(다음 거래일) 종가부터 마지막 주를 파는 날 종가까지(지수 시가가 없어 종가로 잰다)
const buyDay = weeks[0]?.next, sellDay = (() => { const w = weeks.at(-1); return w ? (days.find((x, i) => x > w.next && weekEnd(i - 1)) ?? days.at(-1)) : null; })();
const kMdd = (() => { let pk = 0, m = 0; for (const d of kDays.filter((x) => x >= buyDay && x <= sellDay)) { pk = Math.max(pk, kospi[d]); m = Math.min(m, kospi[d] / pk - 1); } return +m.toFixed(4); })();
function one(key, poolKey, n) {
  const net = run((w) => w[key]), gross = run((w) => w[key], 0), rnd = randomRuns(poolKey, n);
  const years = {}; for (const y of [...new Set(weeks.map((w) => w.d.slice(0, 4)))]) years[y] = run((w) => w[key], 0, `${y}-01-01`, `${y}-12-31`).ret;
  const gonePicked = [...gross.picked].filter((c) => lastDay.get(c) < days.at(-1)).length;
  return { method: LOCK[key], name: FAMILIES[LOCK[key]]?.n, net: { ret: net.ret, mdd: net.mdd }, gross: { ret: gross.ret, mdd: gross.mdd }, weeks: gross.weeks, random: { p25: q(rnd, 0.25), p50: q(rnd, 0.5), p75: q(rnd, 0.75) }, beat: +(rnd.filter((x) => x < gross.ret).length / rnd.length).toFixed(3), pass: gross.ret > q(rnd, PASS_PCT), gonePicked, pickedCount: gross.picked.size, years };
}
const stock = one('stock', 'pool', N), etf = one('etf', 'poolEtf', NE);
const emptyEtfWeeks = weeks.filter((w) => !w.etf.length).length;
const out = {
  ranAt: new Date().toISOString().slice(0, 10), reference: !!process.env.OOS_FROM, from: FROM, to: TO, plan: process.env.OOS_FROM ? undefined : P, lock: { lockedAt: LOCK.lockedAt, stock: LOCK.stock, etf: LOCK.etf },
  data: { first: days[0], last: days.at(-1), tradingDays: days.length, firstEtf, etfDays, weeks: weeks.length, firstWeek: weeks[0]?.d, lastWeek: weeks.at(-1)?.d, buyDay, sellDay, emptyEtfWeeks },
  kospi: { ret: kRet(buyDay, sellDay), mdd: kMdd },
  stock, etf,
  checks: {
    finYearRule: 'y년 사업보고서 숫자는 y+1년 4월 1일부터만 씀(그 전에는 y-1년 숫자)',
    finCoverage: seen.finAll ? +(seen.finHas / seen.finAll).toFixed(3) : null,
    goneInPool: seen.gone.size, stocksInPool: seen.stock.size,
    goneFinCoverage: seen.goneFinAll ? +(seen.goneFinHas / seen.goneFinAll).toFixed(3) : null,
  },
};
for (const k of ['stock', 'etf']) { delete out[k].picked; }
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
log('주식', JSON.stringify({ net: stock.net, gross: stock.gross, beat: stock.beat, p75: stock.random.p75, pass: stock.pass }));
log('ETF', JSON.stringify({ net: etf.net, gross: etf.gross, beat: etf.beat, p75: etf.random.p75, pass: etf.pass }));
log('코스피', JSON.stringify(out.kospi), '점검', JSON.stringify(out.checks));
