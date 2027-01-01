// 후보 점수 다시 만들기(2027-01-01). 여러 '고르는 법'을 같은 틀로 만들고, tools/score.mjs가 과거 자료로 앞 기간에서 하나를 고른 뒤
// 뒤 기간에서 확인한다. 고른 방법은 data/score_lock.json에 고정하고, 새로 쌓이는 시세로 확인하기 전까지 사이트는 '참고 목록'으로만 보인다.
// 창은 60거래일까지만 쓴다(사이트가 받는 시세가 65거래일이라서). ETF는 재무가 없어 재무를 쓰지 않는 방법에서만 고른다.
import { features } from './advisor.js';

export const ETF_FAMS = ['mom', 'trend', 'lowvol', 'rev']; // 재무 없이 쓸 수 있는 방법(ETF 참고 목록용)
export const FAMILIES = {
  mom: { n: '60일 상승률 높은 순', f: ['r60'], etf: true },
  trend: { n: '흐름(60일 평균 위) 가운데 변동 작은 순', f: ['r60', '-vol20'], need: (x) => x.last > x.ma60 && x.ma20 > x.ma60, etf: true },
  lowvol: { n: '하루 변동 작은 순', f: ['-vol20'], etf: true },
  rev: { n: '20일 동안 많이 내린 순(되돌림)', f: ['-r20'], etf: true },
  value: { n: 'PBR 낮고 ROE 높은 순(흑자만)', f: ['-pbr', 'roe'], need: (x) => x.loss === false, etf: false },
  qmom: { n: 'ROE·60일 상승률 높고 변동 작은 순(흑자만)', f: ['roe', 'r60', '-vol20'], need: (x) => x.loss === false, etf: false },
};
const WORDS = { r60: '60일 상승률', vol20: '하루 변동', r20: '20일 등락', pbr: 'PBR', roe: 'ROE' };
export function isEtf(s) { return s.market === 'ETF'; }
export const CASHLIKE = /채권|국채|국고채|통안채|단기채|회사채|크레딧|전단채|금리|머니마켓|MMF|CD|KOFR|SOFR|달러|엔화|유로|위안|TDF|TRF/i; // 채권·금리·통화·자산배분 ETF
export function eligible(s, f, opts = {}) { // 사고팔기 어려운 것, 구조가 다른 것은 뺀다. opts.keepCash: 채권·금리·통화 ETF도 남김(처음 시험과 같은 범위)
  if (f.short || f.halt || f.warn || !(f.val20 >= 1e9)) return false;
  if (isEtf(s)) return !/인버스|레버리지|2X|곱버스|3X/i.test(s.name) && (opts.keepCash || !CASHLIKE.test(s.name)); // 구조가 다른 ETF와 현금·채권 같은 ETF는 뺀다
  return !/스팩|기업인수목적/.test(s.name) && !/\d?우[A-C]?$/.test(s.name);
}
// market: { asof, stocks: [{ code, name, market, px, ...재무 }] }. 돌려주는 값: 점수(0~100) 높은 순 목록
export function rank(market, fam, opts = {}) {
  const F = FAMILIES[fam]; if (!F) return [];
  const rows = [];
  for (const s of market.stocks ?? []) {
    if (isEtf(s) && !F.etf) continue; if (isEtf(s) && opts.noEtf) continue; if (!isEtf(s) && opts.etfOnly) continue;
    const f = opts.feat?.get(s.code) ?? features(s, market.asof); if (!eligible(s, f, opts)) continue;
    if (F.need && !F.need(f)) continue;
    const v = F.f.map((k) => { const neg = k[0] === '-', key = neg ? k.slice(1) : k, x = f[key]; return x == null || !Number.isFinite(x) ? null : neg ? -x : x; });
    if (v.some((x) => x === null)) continue; rows.push({ s, f, v });
  }
  if (!rows.length) return [];
  const pr = F.f.map((_, j) => { const order = rows.map((r, i) => [r.v[j], i]).sort((a, b) => a[0] - b[0]), out = new Array(rows.length); order.forEach(([, i], k) => { out[i] = rows.length > 1 ? k / (rows.length - 1) : 0.5; }); return out; });
  return rows.map((r, i) => {
    const sc = Math.round(pr.reduce((a, p) => a + p[i], 0) / F.f.length * 100);
    const why = F.f.map((k, j) => { const key = k.replace('-', ''), x = r.f[key], t = key === 'vol20' ? `${(x * 100).toFixed(1)}%` : key === 'pbr' ? `${x.toFixed(2)}배` : key === 'roe' ? `${x}%` : `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`; return `${WORDS[key]} ${t}(상위 ${Math.max(1, Math.round((1 - pr[j][i]) * 100))}%)`; });
    return { code: r.s.code, name: r.s.name, market: r.s.market, sector: r.s.sector ?? null, etf: isEtf(r.s), score: sc, why, f: r.f };
  }).sort((a, b) => b.score - a.score);
}
