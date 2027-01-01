// 사이트가 먼저 제안하는 장부: 규칙 제안, 후보 고르기, 매매 계획, 체결과 계획 비교.
// 입력은 시장 자료(data/market/*.json)와 승현만 아는 두 값(총 투자금, 감당할 수 있는 최대 손실)뿐이다.
// 모든 제안은 과거 자료로 검증하기 전이므로 verified: false를 달고, 화면은 이를 '검증 전'으로 보인다.

export const VERSION = 1;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
const sd = (a) => { const m = avg(a); return Math.sqrt(avg(a.map((x) => (x - m) ** 2))); };
export function tick(p) { for (const [lim, t] of [[2000, 1], [5000, 5], [20000, 10], [50000, 50], [200000, 100], [500000, 500]]) if (p < lim) return t; return 1000; } // 2023-01-25부터 코스피·코스닥 같은 호가 단위
const down = (p) => Math.floor(p / tick(p)) * tick(p), near = (p) => Math.round(p / tick(p)) * tick(p);

// 실적 발표 일정: 12월 결산법인의 정기보고서 제출 기한(분기 45일, 사업보고서 90일)과 최근 30일 안의 실적 예고·IR 개최 공시.
// 결산월이 12월이 아닌 회사는 기한이 다르다(확인 필요). 기한은 늦어도 이날까지라는 뜻이고, 잠정실적은 보통 더 일찍 나온다
export const DEADLINES = [['03-31', '사업보고서'], ['05-15', '1분기 보고서'], ['08-14', '반기 보고서'], ['11-14', '3분기 보고서']];
export function earnings(s, asof) {
  const y = Number(asof.slice(0, 4)), md = asof.slice(5), next = DEADLINES.find(([d]) => d >= md) ?? DEADLINES[0], year = DEADLINES.some(([d]) => d >= md) ? y : y + 1, due = `${year}-${next[0]}`;
  const notice = (s.disc ?? []).find((d) => days(d.date, asof) <= 30 && /결산실적공시예고|기업설명회|잠정\)?실적|영업\(잠정\)실적/.test(d.title.replace(/\s/g, ''))) ?? null;
  return { due, what: next[1], left: days(asof, due), notice };
}

// 점검하는 변수와 점검하지 못하는 변수. 화면에 둘 다 보인다
export const UNCHECKED = ['뉴스와 소문', '업황 전망', '경영진의 능력과 평판', '외국인·기관 수급', '공매도 잔고', '장중 호가와 체결 강도', '해외 시장과 시간외 거래', '세금·수수료 외 개인 사정'];

// 1. 규칙 제안. capital: 총 투자금(원), maxLoss: 감당할 수 있는 최대 손실(원)
export function suggestRules({ capital, maxLoss }, market = null) {
  if (!(capital > 0) || !(maxLoss > 0)) return null;
  const tol = Math.min(1, maxLoss / capital), riskPct = +Math.max(0.1, Math.min(2, tol * 10)).toFixed(2), per = capital * riskPct / 100, streak = Math.floor(maxLoss / per + 1e-9); // 손절이 몇 번 이어지면 감당 손실에 닿는지
  const maxWeight = tol < 0.1 ? 15 : capital < 10_000_000 ? 25 : 20, maxPositions = Math.ceil(100 / maxWeight) + 1, sectorKnown = !market || (market.stocks ?? []).some((x) => x.sector);
  return {
    riskPct, streak, maxWeight, maxSector: Math.min(40, maxWeight * 2), sectorKnown, maxPositions, atrMult: 2, stopMin: 4, stopMax: 15, holdDays: 60, review: 20, verified: false,
    why: [
      streak >= 10 ? `한 번 손절할 때 잃는 돈을 총 투자금의 ${riskPct}%(${won(per)}원)로 둡니다. 연속으로 열 번 손절해도 감당할 수 있다고 한 ${won(maxLoss)}원 안에 듭니다.` : `한 번 손절할 때 잃는 돈을 이 계산의 최소값인 총 투자금의 ${riskPct}%(${won(per)}원)로 둡니다. 감당할 수 있다고 한 ${won(maxLoss)}원이 작아서 연속 ${streak}번 손절하면 닿아요. 감당 손실을 다시 정하거나 투자금을 줄이는 편이 안전해요.`,
      sectorKnown ? `종목당 비중은 ${maxWeight}%까지, 업종당 ${Math.min(40, maxWeight * 2)}%까지. 한 종목이 크게 빠져도 계좌 전체가 크게 흔들리지 않게 합니다.` : `종목당 비중은 ${maxWeight}%까지. 업종 자료가 없어 업종당 비중은 지금 점검하지 못해요.`,
      `손절가는 종목마다 14일 평균 진폭의 2배 아래로 잡되, 매수가의 4~15% 사이로 묶습니다. 조용한 종목은 좁게, 출렁이는 종목은 넓게 잡고 수량을 줄입니다.`,
      '보유 기간은 최대 60거래일, 20거래일마다 처음 근거가 아직 맞는지 다시 봅니다.',
    ],
  };
}

// 실제로 받은 자료에 따라 점검한 변수와 못 한 변수를 나눈다
export function coverage(market) {
  const S = (market.stocks ?? []).filter((x) => x.market !== 'ETF'), cnt = (f) => S.filter(f).length, out = { checked: ['추세(20일·60일 이동평균)', '변동성(20일 표준편차, 14일 평균 진폭)', '거래대금(유동성)', '52주(자료 기간) 고가 대비 위치', 'AI·알고리즘 매매 쏠림 추정치(대리 지표)'], unchecked: [...UNCHECKED] };
  const add = (n, t) => { // n: 자료가 있는 종목 수. 일부만 있으면 몇 곳인지 함께 적는다
    if (typeof n === 'boolean') return (n ? out.checked : out.unchecked).push(t);
    if (!n) return out.unchecked.push(t);
    out.checked.push(n < S.length * 0.9 ? `${t} (${S.length}종목 중 ${n}종목만, 나머지는 다음 수집에서 채움)` : t);
  };
  const has = cnt; out.checked.push('실적 발표 일정(12월 결산 기준 정기보고서 제출 기한, 최근 30일 실적 예고·IR 공시)');
  add(has((x) => x.eps != null || x.ni != null || x.bps != null || x.equity != null), 'PER·PBR'); add(has((x) => x.roe != null || (x.ni != null && x.equity)), 'ROE'); add(has((x) => x.debt != null || (x.liab != null && x.equity)), '부채비율');
  add(has((x) => x.div != null || x.dps != null), '배당수익률(최근 사업보고서 주당 배당금 ÷ 최근 종가)'); add(has((x) => x.major != null), '지배구조(최대주주와 특수관계인 지분율)'); add(has((x) => (x.peers ?? []).length) && !!market.sectors, '경쟁사(같은 업종 회사의 PER·PBR·ROE 중앙값과 견주기)'); add(has((x) => x.fxb), '환율 민감도(원/달러 1% 변화에 대한 주가 반응, 최근 120거래일)'); add(has((x) => x.rateb), '금리 민감도(국고채 3년 금리 변화에 대한 주가 반응, 최근 120거래일)'); add(!!market.index, '시장 지수(코스피·코스닥·코스피 200)'); add(!!market.us, '미국 금리(실효 연방기금금리, 국채 2년·10년)'); add(has((x) => x.sector), '업종'); add(has((x) => (x.disc ?? []).length) > 0, '최근 공시의 성격(증자·전환사채·자사주·계약·실적)'); add(market.haltKnown !== false, market.warnFrom ? `거래정지·관리종목(관리종목은 ${market.warnFrom} 이후 지정 공시로 확인, 그 전 지정분은 빠질 수 있음)` : '거래정지·관리종목');
  return out;
}

// 2. 종목 지표
export function features(s, asof) {
  const px = s.px ?? [], c = px.map((r) => r[4]), v = px.map((r) => r[5]), n = c.length, last = c[n - 1];
  if (n < 61 || !(last > 0)) return { code: s.code, name: s.name, short: true };
  const ma = (k) => avg(c.slice(-k)), ret = (k) => last / c[n - 1 - k] - 1, rets = c.slice(1).map((x, i) => x / c[i] - 1);
  const tr = px.slice(-15).map((r, i, a) => (i ? Math.max(r[2] - r[3], Math.abs(r[2] - a[i - 1][4]), Math.abs(r[3] - a[i - 1][4])) : r[2] - r[3])).slice(1);
  const val20 = avg(px.slice(-20).map((r) => r[4] * r[5])), vol20 = sd(rets.slice(-20)), atr = avg(tr), hi = Math.max(...px.slice(-250).map((r) => r[2]));
  const cap = s.shares > 0 ? last * s.shares : null, pos = (a) => a.filter((x) => x > 0), ni = s.ni ?? null, eq = s.equity ?? null;
  const niP = pos([s.ni, s.niO]), eqP = pos([s.equity, s.equityO]), niLow = niP.length ? Math.min(...niP) : null, eqLow = eqP.length ? Math.min(...eqP) : null; // 지주회사는 연결 이익에 자회사 몫이 섞여 PER이 낮아 보이므로 작은 쪽을 쓴다
  const loss = s.eps != null ? s.eps <= 0 : ni != null ? ni <= 0 : null; // null이면 자료 없음
  // PER: 연결 재무제표가 있으면 지배주주 순이익(niOwn)으로만 계산한다. 못 구한 회사는 '확인 필요'로 두고 점수에서 뺀다
  const perNeed = !!s.cons && !(s.niOwn != null) && !(s.eps > 0), perBase = s.cons ? s.niOwn : ni;
  const per = s.eps > 0 ? last / s.eps : perNeed ? null : perBase > 0 && cap ? cap / perBase : null, pbr = s.bps > 0 ? last / s.bps : eqLow && cap ? cap / eqLow : null;
  const roe = s.roe ?? (ni != null && eq > 0 ? +(ni / eq * 100).toFixed(1) : null), debt = s.debt ?? (s.liab != null && eq > 0 ? Math.round(s.liab / eq * 100) : null);
  const recent = (s.disc ?? []).filter((d) => days(d.date, asof) <= 20), spike = v[n - 1] / avg(v.slice(-21, -1));
  const div = s.dps != null ? +(s.dps / last * 100).toFixed(2) : s.div ?? null;
  return { perNeed, major: s.major ?? null, fxb: s.fxb ?? null, rateb: s.rateb ?? null, peers: s.peers ?? [], code: s.code, name: s.name, market: s.market, sector: s.sector, last, ma20: ma(20), ma60: ma(60), r20: ret(20), r60: ret(60), vol20, atr, atrPct: atr / last, val20, hiGap: last / hi - 1, per, pbr, loss, roe, debt, div, fin: s.fin ?? null, recent, spike, ai: aiProxy(s, asof), halt: !!s.halt || v[n - 1] === 0, warn: !!s.warn, date: px[n - 1][0] };
}
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// AI·알고리즘 매매 쏠림 대리 지표(추정). 국내에는 AI 매매 비중을 종목별로 알려 주는 공개 통계가 없어
// 일별 시세로 두 가지를 잰다. 과거 자료로 효과를 검증하기 전까지 점수에는 작게만 넣는다.
// speed: 최근 공시 뒤 5일 가격 변화 가운데 공시 당일에 끝난 몫(빠를수록 자동 매매가 먼저 반영했을 가능성)
// burst: 최근 5일 거래량이 60일 평균의 몇 배인지(같은 신호로 몰렸을 가능성)
export function aiProxy(s, asof) {
  const px = s.px ?? [], n = px.length; if (n < 61) return null;
  const vol60 = avg(px.slice(-61, -1).map((r) => r[5])), burst = avg(px.slice(-5).map((r) => r[5])) / vol60;
  const d = (s.disc ?? []).filter((x) => days(x.date, asof) <= 30).sort((a, b) => b.date.localeCompare(a.date))[0]; let speed = null;
  if (d) { const i = px.findIndex((r) => r[0] >= d.date); if (i > 0) { const end = Math.min(n - 1, i + 5), all = Math.abs(px[end][4] / px[i - 1][4] - 1), first = Math.abs(px[i][4] / px[i - 1][4] - 1); speed = all > 0.005 ? clamp(first / all, 0, 1) : null; } }
  const level = (burst > 2.5 ? 1 : 0) + (speed !== null && speed > 0.7 ? 1 : 0);
  return { burst: +burst.toFixed(2), speed: speed === null ? null : +speed.toFixed(2), level, estimate: true };
}

// 3. 후보 고르기. 점수 100점: 추세 25, 가치 20, 수익성 20, 안정 15, 공시 10, 유동성 10. AI 쏠림은 최대 5점 깎는다
export function screen(market, rules) {
  const asof = market.asof, out = [];
  for (const s of market.stocks ?? []) {
    if (s.market === 'ETF') continue; // ETF는 재무가 없어 이 점수로 견주지 않는다(core/score.js가 따로 고름)
    const f = features(s, asof), pro = [], con = [], miss = []; if (f.short) continue;
    if (/스팩|기업인수목적/.test(s.name) || /\d?우[A-C]?$/.test(s.name)) continue; // 우선주와 스팩은 후보에서 뺀다
    if (f.halt || f.warn) continue; if (f.val20 < 1e9) continue; // 거래정지(마지막 날 거래량 0 포함)와 관리종목은 후보에서 뺀다 // 거래대금 하루 10억 원 미만은 사고팔기 어렵다
    let tr = 0; if (f.last > f.ma60) { tr += 10; pro.push('가격이 60일 평균 위'); } else con.push('가격이 60일 평균 아래'); if (f.ma20 > f.ma60) { tr += 10; pro.push('20일 평균이 60일 평균 위'); } if (f.r60 > 0 && f.r60 < 0.6) tr += 5; else if (f.r60 >= 0.6) con.push(`60일 동안 ${(f.r60 * 100).toFixed(0)}% 올라 과열 가능성`);
    const na = []; let va = 0, vaMax = 20;
    const sec = market.sectors?.[f.sector], notes = []; // 같은 업종 다섯 곳 이상일 때만 업종 안에서 견준다
    const relPer = sec?.per && f.per && f.per >= 2 && f.loss !== true ? f.per / sec.per : null;
    if (f.loss === true) { con.push(f.roe != null ? `적자(ROE ${f.roe}%)` : '최근 연간 적자'); } else if (relPer !== null) { if (relPer < 0.7) { va += 12; pro.push(`PER ${f.per.toFixed(1)}배, 같은 업종(${sec.n}곳) 중앙값 ${sec.per.toFixed(1)}배보다 낮음`); } else if (relPer < 1) va += 8; else if (relPer > 1.5) con.push(`PER ${f.per.toFixed(1)}배, 같은 업종 중앙값 ${sec.per.toFixed(1)}배보다 높음`); else va += 3; } else if (f.perNeed) { miss.push('PER 확인 필요(지배주주 순이익을 아직 못 받음)'); vaMax -= 12; } else if (f.per === null) { miss.push('PER 계산에 필요한 이익 자료 없음'); vaMax -= 12; } else if (f.per < 2) { vaMax -= 12; miss.push(`PER ${f.per.toFixed(1)}배는 일회성 이익이나 자회사 이익이 섞였을 수 있어 점수에서 뺌`); } else if (f.per < 8) { va += 12; pro.push(`PER ${f.per.toFixed(1)}배로 낮음`); } else if (f.per < 15) va += 8; else if (f.per > 30) con.push(`PER ${f.per.toFixed(1)}배로 높음`);
    if (f.pbr === null) { miss.push('PBR 계산에 필요한 자본 자료 없음'); vaMax -= 8; } else if (f.pbr < 1) { va += 8; pro.push(`PBR ${f.pbr.toFixed(2)}배`); } else if (f.pbr < 2) va += 4;
    if (f.div !== null) { if (f.div >= 3) { va += 3; pro.push(`배당수익률 ${f.div}%`); } else if (f.div >= 1.5) va += 1; } va = Math.min(va, vaMax);
    if (f.major !== null) { if (f.major < 15) con.push(`최대주주 지분 ${f.major}%로 낮아 경영권 분쟁이나 지분 변동이 생길 수 있어요`); else if (f.major > 75) con.push(`최대주주 지분 ${f.major}%로 높아 시장에서 거래되는 주식이 적어요`); }
    if (sec?.roe != null && f.roe != null) notes.push(`ROE ${f.roe}% · 같은 업종 중앙값 ${sec.roe.toFixed(1)}%`);
    if (f.peers.length) notes.push(`같은 업종 큰 회사: ${f.peers.map((x) => x[1]).join(', ')}`);
    const ev = earnings(s, asof); if (ev.notice) notes.push(`실적 관련 공시: ${ev.notice.title}(${ev.notice.date})`); else if (ev.left <= 21) notes.push(`${ev.what} 제출 기한 ${ev.due}(12월 결산 기준, ${ev.left}일 남음). 실적 발표 전후로 가격이 크게 움직일 수 있어요`);
    const fx = f.fxb, rt = f.rateb; if (fx && Math.abs(fx[0]) >= 0.3 && Math.abs(fx[1]) >= 0.2) notes.push(`원/달러가 1% 오를 때 주가가 평균 ${fx[0] > 0 ? '+' : ''}${fx[0].toFixed(2)}% 움직였어요(상관 ${fx[1]}, 최근 ${fx[2]}거래일)`);
    if (rt && Math.abs(rt[1]) >= 0.2) notes.push(`국고채 3년 금리가 0.1%p 오를 때 주가가 평균 ${rt[0] > 0 ? '+' : ''}${(rt[0] * 10).toFixed(2)}% 움직였어요(상관 ${rt[1]})`);
    let pf = 0, pfMax = 20; if (f.roe === null) { miss.push('ROE 자료 없음'); pfMax = 0; } else if (f.roe >= 12) { pf += 20; pro.push(`ROE ${f.roe}%`); } else if (f.roe >= 8) pf += 12; else if (f.roe < 0) { if (f.loss !== true) con.push(`ROE ${f.roe}%(적자)`); } else pf += 5;
    let st = 0, stMax = 15; if (f.vol20 < 0.015) st += 8; else if (f.vol20 < 0.025) st += 5; else con.push(`하루 변동이 커요(표준편차 ${(f.vol20 * 100).toFixed(1)}%)`); const fin = /금융|보험|지주/.test(f.sector ?? ''); if (f.debt === null) { miss.push('부채비율 자료 없음'); stMax -= 7; } else if (fin || (!f.sector && f.debt > 500)) { st += 3; miss.push(fin ? '금융·지주회사라 부채비율 대신 중간 점수(7점 중 3점)' : `부채비율 ${f.debt}%(금융회사일 수 있어 중간 점수 7점 중 3점)`); } else if (f.debt < 100) st += 7; else if (f.debt > 200) con.push(`부채비율 ${f.debt}%`); else st += 3;
    let ds = 5, dsMax = 10; const dk = market.discKnown !== false; if (!dk) { dsMax = 0; ds = 0; miss.push('공시 자료 없음'); } for (const d of f.recent) { if (d.tone > 0) { ds += 3; pro.push(`공시: ${d.title}(${d.date})`); } else if (d.tone < 0) { ds -= 5; con.push(`공시: ${d.title}(${d.date})`); } } ds = clamp(ds, 0, dsMax);
    const lq = f.val20 > 2e10 ? 10 : f.val20 > 5e9 ? 7 : 4;
    if (!vaMax) na.push('가치'); if (!pfMax) na.push('수익성'); if (!dsMax) na.push('공시');
    const aiCut = f.ai ? f.ai.level * 2.5 : 0; if (f.ai?.level) con.push(`AI·자동 매매 쏠림 추정 ${f.ai.level}단계(거래량 ${f.ai.burst}배${f.ai.speed !== null ? `, 공시 당일 반영 ${Math.round(f.ai.speed * 100)}%` : ''}). 늦게 따라 사면 불리할 수 있어요`);
    const max = 25 + vaMax + pfMax + stMax + dsMax + 10, raw = tr + va + pf + st + ds + lq;
    const score = Math.round(clamp(raw / max * 100 - aiCut, 0, 100)); // 확인하지 못한 항목은 만점에서 빼고 100점으로 다시 맞춘다
    out.push({ ...f, score, max, na, parts: { 추세: tr, 가치: vaMax ? va : null, 수익성: pfMax ? pf : null, 안정: st, 공시: dsMax ? ds : null, 유동성: lq, 'AI 쏠림': -aiCut }, pro, con, miss, notes, verified: false, thin: max < 70 });
  }
  const crowd = out.filter((x) => x.score >= 60).length / Math.max(1, out.length); // 같은 조건에 걸린 종목이 많으면 신호가 흔하다는 뜻
  return { asof, sample: !!market.sample, source: market.source ?? '', crowd: +crowd.toFixed(2), list: out.sort((a, b) => b.score - a.score) };
}

// 4. 매매 계획. 후보 하나와 규칙, 총 투자금으로 진입 조건·수량·손절가·매도 조건을 낸다
export function plan(c, rules, capital, held = 0) {
  if (!c || !rules || !(capital > 0)) return null;
  const stopPct = clamp(c.atrPct * rules.atrMult * 100, rules.stopMin, rules.stopMax) / 100, entry = near(c.last), stop = down(entry * (1 - stopPct));
  const per = entry - stop, byRisk = Math.floor(capital * rules.riskPct / 100 / per), byWeight = Math.floor((capital * rules.maxWeight / 100 - held) / entry), qty = Math.max(0, Math.min(byRisk, byWeight));
  const target = near(entry + per * 2);
  return {
    code: c.code, name: c.name, entry, stop, target, qty, amount: qty * entry, risk: qty * per, stopPct: +(stopPct * 100).toFixed(1), limitBy: byRisk <= byWeight ? '손절 시 손실 한도' : '종목당 비중 한도', verified: false,
    enter: `다음 거래일에 ${won(entry)}원 근처(±1%)에서 사고, 시가가 ${won(near(entry * 1.03))}원보다 높게 시작하면 그날은 사지 않습니다.`,
    exit: [`종가가 ${won(stop)}원 이하면 다음 날 손절(매수가 대비 -${(stopPct * 100).toFixed(1)}%)`, `${won(target)}원(손절폭의 2배)에 절반 매도, 나머지는 종가가 20일 평균 아래로 내려가면 매도`, `${rules.holdDays}거래일이 지나면 근거를 다시 보고 정리`, '부정 공시(유상증자, 전환사채, 최대주주 변경)가 나오면 바로 다시 판단'],
    why: c.pro.slice(0, 3), against: c.con.slice(0, 3), missing: c.miss,
  };
}

// 5. 실제 체결과 계획 비교
export function compare(p, fill) {
  if (!p || !fill) return null; const price = +fill.price, qty = +fill.qty, out = [];
  if (fill.side === 'buy') {
    const gap = price / p.entry - 1; if (Math.abs(gap) > 0.01) out.push(`계획한 ${won(p.entry)}원보다 ${(gap * 100).toFixed(1)}% ${gap > 0 ? '비싸게' : '싸게'} 샀어요`);
    if (qty > p.qty) out.push(`계획(${p.qty}주)보다 ${qty - p.qty}주 더 샀어요. 손절하면 손실이 ${won((qty - p.qty) * (p.entry - p.stop))}원 커져요`); else if (qty < p.qty) out.push(`계획보다 ${p.qty - qty}주 적게 샀어요`);
    if (price <= p.stop) out.push('손절가 아래에서 샀어요. 계획을 다시 세워야 해요');
  } else {
    if (price <= p.stop) out.push('손절 규칙대로 팔았어요'); else if (price >= p.target) out.push('목표가에 닿아 팔았어요'); else out.push('손절가와 목표가 사이에서 팔았어요. 복기에서 이유를 남겨 주세요');
  }
  return out.length ? out : ['계획대로 체결했어요'];
}

// 6. 보유·관심 종목의 이슈 카드: 최근 공시와 가격 이상
export function issues(market, codes) {
  const asof = market.asof, out = [];
  for (const s of market.stocks ?? []) {
    if (!codes.includes(s.code)) continue; const f = features(s, asof); if (f.short) continue;
    for (const d of s.disc ?? []) if (days(d.date, asof) <= 30) out.push({ code: s.code, name: s.name, date: d.date, kind: 'disc', tone: d.tone, t: d.title, url: d.url });
    if (f.halt) out.push({ code: s.code, name: s.name, date: f.date, kind: 'price', tone: -1, t: '마지막 거래일 거래량 0, 거래정지일 수 있어요' });
    if (f.warn) out.push({ code: s.code, name: s.name, date: f.date, kind: 'disc', tone: -1, t: '관리종목 지정 공시가 있어요' });
    const ev = s.market === 'ETF' ? { notice: true } : earnings(s, asof); if (!ev.notice && ev.left <= 14) out.push({ code: s.code, name: s.name, date: f.date, kind: 'earn', tone: 0, t: `${ev.what} 제출 기한 ${ev.due}(12월 결산 기준, ${ev.left}일 남음)` });
    if (f.spike > 3) out.push({ code: s.code, name: s.name, date: f.date, kind: 'price', tone: 0, t: `거래량이 20일 평균의 ${f.spike.toFixed(1)}배` });
    if (f.hiGap > -0.02) out.push({ code: s.code, name: s.name, date: f.date, kind: 'price', tone: 0, t: '52주(자료 기간) 최고가 근처' });
    const prev = s.px.at(-2)[4], ch = f.last / prev - 1; if (Math.abs(ch) >= 0.08) out.push({ code: s.code, name: s.name, date: f.date, kind: 'price', tone: ch > 0 ? 1 : -1, t: `하루 ${(ch * 100).toFixed(1)}% ${ch > 0 ? '상승' : '하락'}` });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
function won(v) { return Number.isFinite(v) ? Math.round(v).toLocaleString('ko-KR') : '-'; }

// 5. 보유 종목의 손절가·목표가. 평균 단가 기준으로 14일 평균 진폭의 2배(4~15%)를 손절폭으로 잡고, 목표는 손절폭의 2배 위.
// px: 종목별 시세 [날짜, 시가, 고가, 저가, 종가, 거래량] (없으면 기본 손절률), last: 최근 종가(없어도 됨)
export function exits({ avg, qty = 0, px = null, last = null, stopPct = 8, capital = 0 }) {
  if (!(avg > 0)) return null;
  let atrPct = null;
  if (px && px.length >= 15) { const tr = []; for (let i = px.length - 14; i < px.length; i++) { const [, , h, l] = px[i], c0 = px[i - 1][4]; tr.push(Math.max(h - l, Math.abs(h - c0), Math.abs(l - c0))); } atrPct = tr.reduce((a, b) => a + b, 0) / tr.length / px[px.length - 1][4]; }
  const pct = atrPct !== null ? clamp(atrPct * 2 * 100, 4, 15) : clamp(stopPct, 4, 15), stop = down(avg * (1 - pct / 100)), target = near(avg + (avg - stop) * 2);
  const loss = qty > 0 ? Math.round((avg - stop) * qty) : null, out = { stop, target, pct: +pct.toFixed(1), basis: atrPct !== null ? `최근 14거래일 평균 진폭 ${(atrPct * 100).toFixed(1)}%의 2배` : `자료가 부족해 내 규칙의 손절률 ${pct}%`, loss, lossPct: loss && capital > 0 ? +(loss / capital * 100).toFixed(1) : null, state: 'ok', note: '', verified: false };
  if (last > 0 && last <= stop) {
    const re = down(last * (1 - pct / 100));
    Object.assign(out, { state: 'below', reStop: re, note: `지금 종가 ${won(last)}원이 이미 손절가 ${won(stop)}원 아래예요(평균 단가 대비 ${((last / avg - 1) * 100).toFixed(1)}%). 규칙대로라면 정리를 검토할 때예요. 계속 들고 간다면 지금 가격 기준 새 손절가는 ${won(re)}원이고, 그 경우 손실이 더 커질 수 있다는 걸 알고 정해야 해요.` });
  } else if (last > 0 && last >= target) {
    Object.assign(out, { state: 'above', note: `지금 종가 ${won(last)}원이 이미 목표가 ${won(target)}원을 넘었어요. 절반을 팔거나, 손절가를 평균 단가(${won(avg)}원) 위로 올려 이익을 지키는 방법이 있어요.` });
  }
  return out;
}

// 7. 보유 종목 평가. 한 종목(두 계좌에 있으면 계좌마다)을 보유 유지·추가 매수·일부 매도·정리·판단 보류 가운데 하나로 묶고,
// 고른 이유, 반대 근거, 빠진 자료를 함께 낸다. 과거 자료로 검증하기 전이라 verified: false. 사고팔지는 승현이 정한다.
// kind: 'kr'(국내 주식) | 'etf'(국내 ETF) | 'us'(미국 주식, SEC 재무) | 'usetf'(미국 ETF) | 'other'(어느 목록에도 없음)
export const ACTS = { hold: '보유 유지', add: '추가 매수 검토', trim: '일부 매도 검토', exit: '정리 검토', wait: '판단 보류' };
export const US_KO = { 애플: 'AAPL', 마이크로소프트: 'MSFT', 엔비디아: 'NVDA', 아마존닷컴: 'AMZN', 아마존: 'AMZN', '알파벳 A': 'GOOGL', '알파벳 C': 'GOOG', 알파벳: 'GOOGL', '메타 플랫폼스': 'META', 메타: 'META', 테슬라: 'TSLA', 브로드컴: 'AVGO', '버크셔 해서웨이 B': 'BRK-B', '일라이 릴리': 'LLY', 'JP모건 체이스': 'JPM', 비자: 'V', 월마트: 'WMT', '엑슨 모빌': 'XOM', 유나이티드헬스: 'UNH', 마스터카드: 'MA', 존슨앤드존슨: 'JNJ', '프록터 앤드 갬블': 'PG', 홈디포: 'HD', 코스트코: 'COST', 넷플릭스: 'NFLX', 오라클: 'ORCL', AMD: 'AMD', 어도비: 'ADBE', 세일즈포스: 'CRM', 코카콜라: 'KO', 펩시코: 'PEP', 인텔: 'INTC', 퀄컴: 'QCOM', '마이크론 테크놀로지': 'MU', 팔란티어: 'PLTR', '월트 디즈니': 'DIS', 디즈니: 'DIS', 나이키: 'NKE', 스타벅스: 'SBUX', 맥도날드: 'MCD', 보잉: 'BA', '뱅크 오브 아메리카': 'BAC', 시스코: 'CSCO', IBM: 'IBM', '텍사스 인스트루먼트': 'TXN', 아이온큐: 'IONQ', 코인베이스: 'COIN', 우버: 'UBER' };
export const US_ETF = ['SPY', 'QQQ', 'VOO', 'IVV', 'VTI', 'SCHD', 'TQQQ', 'SQQQ', 'SOXL', 'SOXX', 'SMH', 'JEPI', 'JEPQ', 'DIA', 'IWM', 'TLT', 'GLD', 'VIXY', 'QLD', 'SPLG', 'QQQM', 'VT', 'VEA', 'VWO', 'ARKK', 'XLK', 'XLF', 'XLE', 'BND', 'AGG'];
const NORM = (s) => String(s ?? '').replace(/\s|\(.*?\)|주식회사|\.|,|INC|CORP|CO$/gi, '').toUpperCase();
export function usMatch(h, list) { // 보유 종목을 SEC 회사 목록과 잇는다. 티커를 코드로 넣었거나, 흔한 한국어 이름이면 찾는다
  const t = [h.code, h.name].map((x) => String(x ?? '').trim().toUpperCase()).find((x) => /^[A-Z]{1,5}(-[A-Z])?$/.test(x)) ?? US_KO[String(h.name ?? '').trim()] ?? US_KO[String(h.name ?? '').replace(/\s/g, '')] ?? null;
  if (t && US_ETF.includes(t)) return { ticker: t, etf: true };
  const hit = (list ?? []).find((x) => x.t === t) ?? (list ?? []).find((x) => NORM(x.n) && NORM(x.n) === NORM(h.name));
  return hit ? { ticker: hit.t, fin: hit } : t ? { ticker: t, fin: null } : null;
}
export function review(h, c) {
  const { price = null, asof = null, px = null, stock = null, fin = null, kind = 'kr', weight = 0, rules = {}, capital = 0, regime: rg = null, sector = null } = c;
  const maxW = rules.maxWeight ?? 20, pos = [], neg = [], miss = [], exitWhy = [], trimWhy = [], out = { code: h.code, name: h.name, lot: h.lot ?? null, kind, asof, verified: false };
  if (!(price > 0)) return { ...out, act: 'wait', label: ACTS.wait, why: ['시세가 없어 평가를 미뤄요. 시세를 넣거나 캡처를 다시 읽으면 평가해요.'], against: [], missing: ['시세'] };
  const e = exits({ avg: h.avg, qty: h.qty, px, last: price, stopPct: rules.stopPct ?? 8, capital }); out.stop = e?.stop ?? null; out.target = e?.target ?? null; out.pl = price / h.avg - 1;
  if (e?.state === 'below') exitWhy.push(`지금 가격 ${won(price)}원이 손절가 ${won(e.stop)}원 아래예요(평균 단가 대비 ${((price / h.avg - 1) * 100).toFixed(1)}%)`);
  if (e?.state === 'above') trimWhy.push(`지금 가격이 목표가 ${won(e.target)}원을 넘었어요. 절반을 팔거나 손절가를 평균 단가 위로 올리는 때예요`);
  if (weight * 100 > maxW + 0.05) trimWhy.push(`이 종목 비중이 ${(weight * 100).toFixed(1)}%로 내 규칙 상한 ${maxW}%를 넘었어요`);
  let f = null;
  if (px && px.length >= 61) f = features({ ...(stock ?? {}), code: h.code, name: h.name, px }, asof ?? px.at(-1)[0]);
  if (f && !f.short) {
    if (f.last > f.ma60 && f.ma20 > f.ma60) pos.push('가격이 60일 평균 위이고 20일 평균도 60일 평균 위예요(오르는 흐름)');
    else if (f.last < f.ma60 && f.ma20 < f.ma60) neg.push('가격이 60일 평균 아래이고 20일 평균도 60일 평균 아래예요(내리는 흐름)');
    if (f.vol20 > 0.035) neg.push(`하루 변동이 커요(표준편차 ${(f.vol20 * 100).toFixed(1)}%)`);
    if (f.halt) exitWhy.push('마지막 거래일 거래량이 0이라 거래정지일 수 있어요');
  } else miss.push(kind === 'us' || kind === 'usetf' ? '일별 시세(미국 종목은 사이트에 일별 시세가 없어 흐름을 못 봐요)' : '최근 61거래일 시세(흐름 판단)');
  if (kind === 'kr') {
    if (stock?.warn) exitWhy.push('관리종목 지정 공시가 있어요');
    const recent = (stock?.disc ?? []).filter((d) => d.tone < 0 && days(d.date, asof ?? d.date) <= 20), sub = (d) => /종속회사|자회사/.test(d.title ?? '');
    const bad = recent.filter((d) => !sub(d)), subBad = recent.filter(sub); // 자회사 공시는 이 회사 자체의 일이 아니라 매도 근거로 세지 않고 참고로만 적는다
    if (bad.length) trimWhy.push(`최근 부정 공시: ${bad[0].title}(${bad[0].date})`);
    if (subBad.length) neg.push(`자회사 공시: ${subBad[0].title}(${subBad[0].date})`);
    if (f && !f.short) {
      if (f.loss === true) neg.push('최근 연간 적자예요'); else if (f.roe != null && f.roe >= 8) pos.push(`ROE ${f.roe}%`); else if (f.roe == null) miss.push('ROE');
      const fin_ = /금융|보험|지주/.test(sector ?? f.sector ?? '');
      if (f.debt != null && !fin_ && f.debt > 200) neg.push(`부채비율 ${f.debt}%`); else if (f.debt == null) miss.push('부채비율');
      if (f.per == null) miss.push('PER');
    } else if (!stock) miss.push('재무(종목 자료 파일 없음)');
  } else if (kind === 'us') {
    if (fin) {
      if (fin.ni != null && fin.ni < 0) neg.push(`최근 연간 순손실(${fin.fy ?? '회계연도 확인 필요'} 기준)`);
      else if (fin.ni > 0 && fin.equity > 0 && fin.ni / fin.equity >= 0.12) pos.push(`ROE 약 ${Math.round(fin.ni / fin.equity * 100)}%(SEC ${fin.fy ?? ''} 연간 보고서)`);
      if (fin.liab != null && fin.equity > 0 && fin.liab / fin.equity > 3) neg.push(`부채가 자본의 ${(fin.liab / fin.equity).toFixed(1)}배`);
      if (fin.equity != null && fin.equity <= 0) neg.push('자본이 0 이하예요');
    } else miss.push('SEC 재무(미국 큰 회사 145곳 목록에 없거나 티커를 못 찾음)');
  } else if (kind === 'etf' || kind === 'usetf') miss.push('ETF는 재무 대신 가격 흐름만 봐요');
  else miss.push('종목 종류(국내·미국 목록에 없음)');
  const thin = !(f && !f.short) && !pos.length && !neg.length;
  if (rg?.mode === 'bear') neg.push(`지금은 하락장으로 봐서 새로 사지 않는 전략이에요(${rg.basis})`);
  let act;
  if (exitWhy.length) act = 'exit'; else if (trimWhy.length) act = 'trim'; else if (thin) act = 'wait';
  else { const s = pos.length - neg.filter((x) => !x.startsWith('자회사 공시')).length; act = s >= 2 && rg?.mode !== 'bear' && weight * 100 < maxW * (rg?.mode === 'side' ? 0.5 : 0.75) ? 'add' : s <= -2 ? 'trim' : 'hold'; }
  const why = act === 'exit' ? exitWhy : act === 'trim' ? (trimWhy.length ? trimWhy : neg) : act === 'wait' ? ['흐름과 재무를 볼 자료가 모자라 평가를 미뤄요'] : act === 'add' ? pos : (pos.length ? pos : ['뚜렷하게 사거나 팔 신호가 없어요']);
  const against = act === 'exit' || act === 'trim' ? pos : [...neg, ...(act === 'add' ? [`사면 이 종목 비중이 늘어요(지금 ${(weight * 100).toFixed(1)}%, 상한 ${maxW}%)`] : [])];
  return { ...out, act, label: ACTS[act], why, against, missing: [...new Set(miss)] };
}

// 8. 시장 상황. 코스피 종가와 20일·60일 평균으로 나눈다. 과거 시험(2023-03~2026-12)에서 손실은 거의 다
// 코스피가 60일 평균 아래일 때 산 매매에서 나왔다(83건 -227만 원, 그 밖 142건 +5만 원). 그래서 그 선을 하락장의 기준으로 쓴다.
export const MODES = { bull: '상승장', side: '횡보장', bear: '하락장' };
export const STRAT = { // 상황별 전략. 하락장 쉬기만 과거 시험에서 나아졌고(-20.3% → +9.4%), 나머지 숫자는 검증 전이다
  bull: { buy: true, cash: 20, weightMul: 1, atrMult: 2, holdDays: 60, tested: false, t: ['새로 사요. 점수와 매매 계획대로 종목당 비중 상한까지', '현금은 20% 이상 남겨요', '손절은 14일 평균 진폭의 2배, 보유는 최대 60거래일'] },
  side: { buy: true, cash: 40, weightMul: 0.5, atrMult: 1.5, holdDays: 20, tested: false, t: ['새로 살 때 종목당 비중을 상한의 절반으로 줄여요', '현금은 40% 이상 남겨요', '손절은 진폭의 1.5배로 좁히고, 보유는 20거래일 안에 다시 봐요'] },
  bear: { buy: false, cash: 60, weightMul: 0, atrMult: 1.5, holdDays: 20, tested: true, t: ['새로 사지 않아요. 후보는 참고로만 봐요', '현금을 60% 이상으로 늘려요(손절가 아래 종목부터 정리)', '가진 종목은 손절가를 지키고, 목표가에 닿으면 절반을 팔아요'] },
};
export function regime(market) {
  const k = market?.index?.list?.find((x) => x.n === '코스피'); if (!k?.last || !k.ma60 || !k.ma20) return null;
  const c = k.last[1], mode = c < k.ma60 ? 'bear' : k.ma20 > k.ma60 ? 'bull' : 'side', f = (v) => v.toLocaleString('ko-KR', { maximumFractionDigits: 0 });
  const basis = mode === 'bear' ? `코스피 종가(${f(c)})가 60일 평균(${f(k.ma60)})보다 낮아요` : mode === 'bull' ? `코스피 종가(${f(c)})가 60일 평균(${f(k.ma60)})보다 높고, 20일 평균(${f(k.ma20)})도 60일 평균보다 높아요` : `코스피 종가(${f(c)})는 60일 평균(${f(k.ma60)})보다 높지만 20일 평균(${f(k.ma20)})이 60일 평균보다 낮아 방향이 엇갈려요`;
  return { mode, label: MODES[mode], basis, date: k.last[0], strat: STRAT[mode] };
}
