// 과거 자료 검증(백테스트): 가상 자동매매와 같은 규칙·손익 코드(core/sim.js)를 과거 일봉에 돌린다.
// node tools/backtest.mjs [캐시 폴더] [결과 파일]. 자료는 tools/history.py가 받은 .cache/bt를 쓴다.
// 하루 순서: 시가에 전날 정한 매도 → 시가에 전날 고른 매수(시가가 계획가보다 3% 넘게 높거나 손절가 이하면 건너뜀)
// → 고가가 목표가 이상이면 절반 매도(시가가 이미 목표가 위면 시가) → 종가로 손절·20일 평균·보유 기간 판단 → 주 마지막 거래일에 다음 주 후보 고르기.
// 재무는 y년 사업보고서를 y+1년 4월 1일부터만 쓴다(그 전에는 몰랐던 자료를 쓰지 않으려고).
import fs from 'node:fs';
import { suggestRules } from '../core/advisor.js';
import * as S from '../core/sim.js';
import { FEE } from '../core/ledger.js';

const DIR = process.argv[2] ?? '.cache/bt', OUT = process.argv[3] ?? 'data/backtest.json';
const CAP = 10_000_000, LOSS = 1_000_000, UNIVERSE = 500, PICKS = 3, LOOK = 250;
const files = fs.readdirSync(`${DIR}/px`).filter((f) => /^\d{8}\.json$/.test(f)).sort();
const days = [], byDay = new Map();
for (const f of files) { const rows = JSON.parse(fs.readFileSync(`${DIR}/px/${f}`, 'utf8')); if (!rows.length) continue; const d = `${f.slice(0, 4)}-${f.slice(4, 6)}-${f.slice(6, 8)}`; days.push(d); byDay.set(d, rows); }
const kospi = fs.existsSync(`${DIR}/kospi.json`) ? JSON.parse(fs.readFileSync(`${DIR}/kospi.json`, 'utf8')) : {};
const fin = fs.existsSync(`${DIR}/fin.json`) ? JSON.parse(fs.readFileSync(`${DIR}/fin.json`, 'utf8')) : {};

// 종목별 일봉 [날짜, 시가, 고가, 저가, 종가, 거래량]. 비수정주가라 가격제한폭(±30%)을 넘는 하루 변동은 분할·병합으로 보고 앞쪽 가격을 고친다
const ser = new Map(), meta = new Map();
for (const d of days) for (const [c, n, m, o, h, l, cl, v, sh] of byDay.get(d)) {
  if (!(cl > 0)) continue; let a = ser.get(c); if (!a) { a = []; ser.set(c, a); }
  const prev = a.at(-1), pm = meta.get(c);
  if (prev && pm?.sh && sh) { const r = cl / prev[4]; if ((r > 1.31 || r < 0.69) && Math.abs(pm.sh / sh - 1) > 0.05) { const k = pm.sh / sh; for (const row of a) { row[1] *= k; row[2] *= k; row[3] *= k; row[4] *= k; row[5] /= k; } } }
  a.push([d, o > 0 ? o : cl, h > 0 ? h : cl, l > 0 ? l : cl, cl, v ?? 0]); meta.set(c, { n, m, sh: sh ?? pm?.sh });
}
const idx = new Map([...ser].map(([c, a]) => [c, new Map(a.map((r, i) => [r[0], i]))]));
const upTo = (c, d) => { const a = ser.get(c), i = idx.get(c)?.get(d); return i == null ? null : a.slice(Math.max(0, i + 1 - LOOK), i + 1); };
const bar = (c, d) => { const i = idx.get(c)?.get(d); return i == null ? null : ser.get(c)[i]; };

function finOf(c, d) { // d 시점에 알 수 있었던 가장 최근 사업보고서
  const y = Number(d.slice(0, 4)), ok = d.slice(5) >= '04-01' ? y - 1 : y - 2, f = fin[`${c}:${ok}`] ?? {};
  const cs = f.c ?? {}, o = f.o ?? {}, pos = [cs.ni, o.ni].filter((x) => x > 0);
  return { ni: cs.ni ?? o.ni ?? null, niO: o.ni ?? null, equity: cs.equity ?? o.equity ?? null, equityO: o.equity ?? null, liab: cs.liab ?? o.liab ?? null, cons: false, ...(pos.length === 2 ? { ni: Math.min(...pos) } : {}) };
}
function marketAt(d) { // 그날까지의 자료로 만든 시장 자료. 거래대금 상위 500곳, 업종·공시는 없음
  const cand = [];
  for (const [c, m] of meta) { const px = upTo(c, d); if (!px || px.length < 61 || px.at(-1)[0] !== d) continue; const val = px.slice(-20).reduce((a, r) => a + r[4] * r[5], 0) / 20; cand.push({ c, m, px, val }); }
  cand.sort((a, b) => b.val - a.val);
  return { asof: d, discKnown: false, stocks: cand.slice(0, UNIVERSE).map(({ c, m, px }) => ({ code: c, name: m.n, market: m.m, px, shares: m.sh, ...finOf(c, d) })) };
}

const R = suggestRules({ capital: CAP, maxLoss: LOSS }), weekEnd = (i) => i === days.length - 1 || new Date(days[i + 1]).getUTCDay() <= new Date(days[i]).getUTCDay();
let b = S.book(CAP), plans = [], first = days.findIndex((d, i) => i >= 61), gone = {};
const kRows = [], skip = { gap: 0, stop: 0, nobar: 0 };
for (let i = first; i < days.length; i++) {
  const d = days[i];
  b = S.atOpen(b, (c) => bar(c, d)?.[1], d).b;
  for (const p of plans) { const t = bar(p.code, d); if (!t) { skip.nobar++; continue; } if (!S.entryOk(p, t[1])) { skip[t[1] <= p.stop ? 'stop' : 'gap']++; continue; } const r = S.buy(b, { code: p.code, name: p.name, market: p.market, price: t[1], qty: p.qty, stop: p.stop, target: p.target, date: d, why: p.why }); if (r.t) b = r.b; }
  plans = [];
  for (const c of Object.keys(b.pos)) { const t = bar(c, d); if (!t) { gone[c] = (gone[c] ?? 0) + 1; if (gone[c] >= 20) { const p = b.pos[c]; b = S.sell(b, c, p.qty, p.last ?? p.avg, '20거래일 넘게 시세가 없어 마지막 가격으로 정리(상장폐지·거래정지 가능성)', d).b; } continue; } gone[c] = 0; const p = b.pos[c]; if (!p.half && t[2] >= p.target) b = S.onPrice(b, c, Math.max(p.target, t[1]), d).b; }
  b = S.endOfDay(b, (c) => upTo(c, d), R, d); const k = kospi[d] ?? null; b.equity[b.equity.length - 1][2] = k; if (k) kRows.push([d, k]);
  if (weekEnd(i) && i + 1 < days.length) { const M = marketAt(d); plans = S.picks(b, M, R, S.equity(b), PICKS).map(({ c, p }) => ({ ...p, market: c.market, why: [`점수 ${c.score}점`, ...p.why] })); }
  if (i % 50 === 0) console.log(d, '평가액', Math.round(S.equity(b)).toLocaleString('ko-KR'), '보유', Object.keys(b.pos).length);
}

const rep = S.report(b, kRows), sells = b.trades.filter((t) => t.side === 'sell'), why = {};
for (const t of sells) { const k = t.reason.includes('손절') ? '손절' : t.reason.includes('목표가') ? '목표가 절반' : t.reason.includes('20일 평균') ? '20일 평균 이탈' : t.reason.includes('거래일이 지나') ? '보유 기간 끝' : '기타'; why[k] = why[k] ?? { n: 0, pnl: 0 }; why[k].n++; why[k].pnl += t.pnl; }
const years = {}; for (const [d, v, k] of b.equity) { const y = d.slice(0, 4); years[y] ??= { s: v, ks: k }; Object.assign(years[y], { e: v, ke: k ?? years[y].ke }); if (years[y].ks == null && k) years[y].ks = k; }
const out = {
  asof: days.at(-1), from: days[first], to: days.at(-1), verified: false, engine: `core/sim.js v${S.VERSION}`,
  setup: { capital: CAP, maxLoss: LOSS, universe: `날마다 20일 평균 거래대금 상위 ${UNIVERSE}곳(우선주·스팩·관리종목·거래정지 제외는 사이트 규칙과 같음)`, picks: `주 마지막 거래일에 점수 60점 이상 상위 ${PICKS}곳`, costs: `수수료 ${+(FEE * 100).toFixed(3)}% 사고팔 때마다, 거래세 매도 시(코스피·코스닥 0.20%), 미끄러짐 ${S.SLIP * 100}%`, rules: { riskPct: R.riskPct, maxWeight: R.maxWeight, holdDays: R.holdDays, maxPositions: R.maxPositions } },
  result: { ...rep, ret: +rep.ret.toFixed(4), kospi: rep.kospi == null ? null : +rep.kospi.toFixed(4), win: rep.win == null ? null : +rep.win.toFixed(3), mdd: +rep.mdd.toFixed(4) },
  byReason: why, skipped: skip,
  years: Object.fromEntries(Object.entries(years).map(([y, v]) => [y, { ret: +(v.e / v.s - 1).toFixed(4), kospi: v.ks && v.ke ? +(v.ke / v.ks - 1).toFixed(4) : null }])),
  curve: b.equity.filter((_, i) => i % 5 === 0 || i === b.equity.length - 1).map(([d, v, k]) => [d, v, k]),
  limits: ['업종·공시 점수는 과거 자료가 없어 빼고 계산했어요(사이트 점수와 다를 수 있음).', '재무는 사업보고서 주요 계정만 썼고, 연결과 별도 중 작은 순이익으로 PER을 계산했어요(지배주주 순이익 아님).', '상장폐지·장기 거래정지 종목은 마지막 가격으로 정리했어요. 실제로는 더 크게 잃었을 수 있어요.', '시가에 원하는 수량을 다 살 수 있다고 봤어요. 거래가 적은 종목은 실제 체결이 더 불리할 수 있어요.', '세율은 기간 내내 2026년 기준(0.20%)으로 계산했어요. 2023~2025년 실제 세율과 달라요(확인 필요).'],
};
fs.writeFileSync(OUT, JSON.stringify(out)); console.log('결과', JSON.stringify(out.result), JSON.stringify(out.byReason));
