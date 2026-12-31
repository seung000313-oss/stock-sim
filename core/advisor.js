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
  const S = market.stocks ?? [], cnt = (f) => S.filter(f).length, out = { checked: ['추세(20일·60일 이동평균)', '변동성(20일 표준편차, 14일 평균 진폭)', '거래대금(유동성)', '52주(자료 기간) 고가 대비 위치', 'AI·알고리즘 매매 쏠림 추정치(대리 지표)'], unchecked: [...UNCHECKED] };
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
    const ev = earnings(s, asof); if (!ev.notice && ev.left <= 14) out.push({ code: s.code, name: s.name, date: f.date, kind: 'earn', tone: 0, t: `${ev.what} 제출 기한 ${ev.due}(12월 결산 기준, ${ev.left}일 남음)` });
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
