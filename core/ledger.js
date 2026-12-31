// 내 장부. 보유 종목, 관심 종목, 매매일지, 내 규칙, 모의 계좌, 복기를 다룬다.
// 화면과 저장은 app/ledger.js가 맡고, 여기는 계산만 한다. 값은 모두 JSON으로 저장할 수 있다.

export const FEE = 0.00015; // 위탁수수료 기본값(증권사마다 다르므로 규칙에서 바꾼다)
export const TAX = { KOSPI: 0.002, KOSDAQ: 0.002, KONEX: 0.001 }; // 2026-01-01 양도분부터. 코스피는 거래세 0.05% + 농특세 0.15%
export const TAX_ASOF = '2026-12 기준(기획재정부 2025-12-01 발표 세법개정)';

export const CHECK = [ // 매수 전 체크리스트 기본 12문항. 개념 코드는 약할 때 돌아갈 훈련 구역
  { id: 'biz', t: '이 회사가 무엇으로 돈을 버는지 한 줄로 쓸 수 있다', c: 'fs.is' },
  { id: 'trend', t: '최근 4분기 매출과 영업이익 흐름을 확인했다', c: 'fs.profit' },
  { id: 'cash', t: '영업활동 현금흐름이 영업이익을 따라가는지 봤다', c: 'fs.cash' },
  { id: 'debt', t: '부채비율과 유동비율을 확인했다', c: 'fs.ratio' },
  { id: 'audit', t: '최근 감사의견이 적정이다', c: 'fs.audit' },
  { id: 'val', t: 'PER·PBR·ROE를 같은 업종과 비교했다', c: 'val.per' },
  { id: 'dilute', t: '최근 1년 유상증자·전환사채 공시를 확인했다', c: 'disc.cb' },
  { id: 'owner', t: '최대주주 지분 변동과 자사주 공시를 확인했다', c: 'disc.owner' },
  { id: 'why', t: '매수 근거 세 줄과 틀렸다고 볼 조건을 적었다', c: 'bias.confirm' },
  { id: 'stop', t: '손절가를 정했고 그 손실이 계좌 허용 범위 안이다', c: 'port.stop' },
  { id: 'size', t: '한 종목 비중이 내 상한 안이다', c: 'port.size' },
  { id: 'macro', t: '금리·환율이 이 업종에 주는 영향을 생각했다', c: 'macro.cycle' },
];

export const empty = () => ({
  v: 1, holdings: [], watch: [], journal: [], reviews: [], prices: {},
  rules: { riskPct: 2, maxWeight: 20, maxSector: 40, stopPct: 8, rebalMonths: 3, fee: FEE, minScore: 9, check: CHECK.map((c) => ({ ...c, on: true })), added: [] },
  paper: { start: 10_000_000, cash: 10_000_000 },
  profile: null, plans: [], // 사이트 제안: 총 투자금·감당 손실, 받아들인 매매 계획
});
export function clean(x) { // 저장된 값이 예전 모양이어도 빈칸을 채워 쓴다
  const e = empty(); if (!x || x.v !== 1) return e;
  return { ...e, ...x, rules: { ...e.rules, ...x.rules }, paper: { ...e.paper, ...x.paper } };
}

const num = (v) => { const n = Number(String(v ?? '').replace(/[,\s원주%]/g, '')); return Number.isFinite(n) ? n : NaN; };
export const won = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('ko-KR') : '-');
export const pct = (v, d = 1) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}%` : '-');

// 비용. 살 때는 수수료, 팔 때는 수수료와 세금
export function cost(amount, side, market = 'KOSPI', fee = FEE) {
  const fl = (x) => Math.floor(x + 1e-6), f = fl(amount * fee), t = side === 'sell' ? fl(amount * (TAX[market] ?? TAX.KOSPI)) : 0; // 부동소수 오차를 없애고 원 아래는 버린다
  return { fee: f, tax: t, all: f + t };
}

// 포지션 크기: 계좌에서 한 번에 잃어도 되는 금액 ÷ 1주당 손실폭
export function size({ equity, riskPct, entry, stop, maxWeight = 100 }) {
  if (!(equity > 0 && entry > 0 && stop > 0 && stop < entry)) return null;
  const risk = equity * riskPct / 100, per = entry - stop, byRisk = Math.floor(risk / per), byCap = Math.floor(equity * maxWeight / 100 / entry), shares = Math.max(0, Math.min(byRisk, byCap));
  return { shares, amount: shares * entry, risk: shares * per, limit: byCap < byRisk ? 'weight' : 'risk', stopPct: per / entry };
}

// 매매일지에서 종목별 포지션을 만든다. 평균 단가는 산 것만으로 다시 계산하고, 판 것은 실현 손익이 된다
export function positions(journal, paper) {
  const out = new Map();
  for (const j of journal.filter((x) => !!x.paper === !!paper).sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n)) {
    const p = out.get(j.code) ?? { code: j.code, name: j.name, market: j.market, qty: 0, avg: 0, realized: 0, costs: 0, open: null, stop: null, target: null };
    if (j.side === 'buy') { p.avg = (p.avg * p.qty + j.price * j.qty) / (p.qty + j.qty); p.qty += j.qty; p.open ??= j.date; if (j.stop) p.stop = j.stop; if (j.target) p.target = j.target; }
    else { const q = Math.min(j.qty, p.qty); p.realized += (j.price - p.avg) * q; p.qty -= q; if (!p.qty) { p.avg = 0; p.open = null; } }
    p.costs += (j.fee ?? 0) + (j.tax ?? 0); p.name = j.name || p.name; out.set(j.code, p);
  }
  return [...out.values()];
}

// 끝난 매매(포지션이 0이 된 한 번의 왕복). 복기와 집계의 단위다
export function trips(journal, paper) {
  const L = journal.filter((x) => !!x.paper === !!paper).sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n), open = new Map(), done = [];
  for (const j of L) {
    const t = open.get(j.code) ?? { code: j.code, name: j.name, paper: !!paper, ids: [], qty: 0, buyAmt: 0, buyQty: 0, sellAmt: 0, sellQty: 0, costs: 0, stop: null, start: j.date, why: '' };
    t.ids.push(j.id); t.costs += (j.fee ?? 0) + (j.tax ?? 0);
    if (j.side === 'buy') { t.qty += j.qty; t.buyAmt += j.price * j.qty; t.buyQty += j.qty; t.stop ??= j.stop ?? null; t.why ||= j.why ?? ''; }
    else { const q = Math.min(j.qty, t.qty); t.qty -= q; t.sellAmt += j.price * q; t.sellQty += q; }
    if (t.qty === 0 && t.sellQty) {
      const entry = t.buyAmt / t.buyQty, exit = t.sellAmt / t.sellQty, pnl = t.sellAmt - entry * t.sellQty - t.costs, r = t.stop && t.stop < entry ? (exit - entry) / (entry - t.stop) : null;
      done.push({ id: t.ids[0], code: t.code, name: t.name, paper: t.paper, ids: t.ids, start: t.start, end: j.date, entry, exit, qty: t.sellQty, pnl, ret: exit / entry - 1, r, stop: t.stop, why: t.why });
      open.delete(j.code);
    } else open.set(j.code, t);
  }
  return done;
}

// 집계: 승률, 평균 수익 ÷ 평균 손실, 기대값(R), 최대 낙폭
export function stats(list, start = 10_000_000) {
  const n = list.length; if (!n) return null;
  const win = list.filter((t) => t.pnl > 0), loss = list.filter((t) => t.pnl <= 0), avg = (a, f) => (a.length ? a.reduce((s, t) => s + f(t), 0) / a.length : 0);
  const rs = list.filter((t) => t.r !== null), aw = avg(win, (t) => t.pnl), al = Math.abs(avg(loss, (t) => t.pnl));
  let eq = start, peak = start, mdd = 0; for (const t of [...list].sort((a, b) => a.end.localeCompare(b.end))) { eq += t.pnl; peak = Math.max(peak, eq); mdd = Math.min(mdd, eq / peak - 1); }
  return { n, winRate: win.length / n, avgWin: aw, avgLoss: al, payoff: al ? aw / al : null, expectR: rs.length ? avg(rs, (t) => t.r) : null, pnl: list.reduce((s, t) => s + t.pnl, 0), mdd };
}

// 보유 종목 보기. 시세는 사용자가 넣은 값(날짜와 함께)만 쓴다
export function view(L, mode = 'real') {
  const rows = mode === 'paper' ? positions(L.journal, true).filter((p) => p.qty > 0).map((p) => ({ ...p })) : L.holdings.map((h) => ({ ...h }));
  for (const r of rows) { const pr = L.prices[r.code]; r.price = pr?.p ?? null; r.asof = pr?.d ?? null; r.value = (r.price ?? r.avg) * r.qty; r.pl = r.price ? r.price / r.avg - 1 : null; }
  const cash = mode === 'paper' ? L.paper.cash : Number(L.cash ?? 0) || 0, total = rows.reduce((s, r) => s + r.value, 0) + cash;
  for (const r of rows) r.weight = total ? r.value / total : 0;
  return { rows, cash, total };
}

// 내 규칙을 넘은 것. 장부와 오늘 게시판이 같은 목록을 쓴다
export function flags(L, v) {
  const R = L.rules, out = [], sec = new Map();
  for (const r of v.rows) {
    if (r.weight * 100 > R.maxWeight + 0.05) out.push({ code: r.code, k: 'weight', t: `${r.name} 비중 ${(r.weight * 100).toFixed(1)}%가 상한 ${R.maxWeight}%를 넘었어요` });
    const stop = r.stop ?? (R.stopPct ? r.avg * (1 - R.stopPct / 100) : null);
    if (r.price && stop && r.price <= stop) out.push({ code: r.code, k: 'stop', t: `${r.name} 가격 ${won(r.price)}원이 손절 기준 ${won(stop)}원 아래예요` });
    if (r.price && r.target && r.price >= r.target) out.push({ code: r.code, k: 'target', t: `${r.name} 가격이 목표가 ${won(r.target)}원에 닿았어요` });
    if (!r.price) out.push({ code: r.code, k: 'price', t: `${r.name} 시세를 아직 넣지 않았어요` });
    if (r.sector) sec.set(r.sector, (sec.get(r.sector) ?? 0) + r.weight);
  }
  for (const [s, w] of sec) if (w * 100 > R.maxSector + 0.05) out.push({ code: null, k: 'sector', t: `${s} 업종 비중 ${(w * 100).toFixed(1)}%가 상한 ${R.maxSector}%를 넘었어요` });
  return out;
}

// 모의 주문. 근거, 손절가, 목표가, 체크리스트 점수가 비면 받지 않는다
export function order(L, o, today) {
  const R = L.rules, qty = Math.floor(num(o.qty)), price = num(o.price), market = o.market || 'KOSPI';
  if (!o.code || !o.name) return { err: '종목 이름과 코드를 넣어 주세요.' };
  if (!(qty > 0) || !(price > 0)) return { err: '가격과 수량을 넣어 주세요.' };
  const amt = qty * price, c = cost(amt, o.side, market, R.fee), pos = positions(L.journal, true).find((p) => p.code === o.code);
  const base = { id: `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, n: L.journal.length, paper: true, date: o.date || today, code: o.code, name: o.name, market, side: o.side, price, qty, fee: c.fee, tax: c.tax };
  if (o.side === 'buy') {
    const stop = num(o.stop), target = num(o.target), why = String(o.why ?? '').trim(), score = Math.floor(num(o.score));
    if (!why) return { err: '매수 근거를 적어야 주문할 수 있어요.' };
    if (!(stop > 0 && stop < price)) return { err: '손절가는 매수가보다 낮게 넣어 주세요.' };
    if (!(target > price)) return { err: '목표가는 매수가보다 높게 넣어 주세요.' };
    if (!(score >= 0)) return { err: '체크리스트를 먼저 채워 주세요.' };
    if (amt + c.all > L.paper.cash) return { err: `모의 현금이 모자라요. 남은 현금 ${won(L.paper.cash)}원` };
    const warn = []; if (score < R.minScore) warn.push(`체크리스트 ${score}점이 내 기준 ${R.minScore}점보다 낮아요`);
    const eq = paperEquity(L); if ((amt + (pos?.qty ?? 0) * price) / eq * 100 > R.maxWeight) warn.push(`이 주문 뒤 비중이 상한 ${R.maxWeight}%를 넘어요`);
    if ((price - stop) * qty / eq * 100 > R.riskPct) warn.push(`손절 시 손실이 계좌의 ${R.riskPct}%를 넘어요`);
    const j = { ...base, stop, target, why, score, warn };
    return { L: { ...L, journal: [...L.journal, j], paper: { ...L.paper, cash: L.paper.cash - amt - c.all } }, j };
  }
  if (!pos || pos.qty < qty) return { err: `팔 수 있는 수량은 ${pos?.qty ?? 0}주예요.` };
  const j = { ...base, why: String(o.why ?? '').trim() };
  return { L: { ...L, journal: [...L.journal, j], paper: { ...L.paper, cash: L.paper.cash + amt - c.all } }, j };
}
export const paperEquity = (L) => view(L, 'paper').total;

// 실제 매매 기록. 모의와 같은 모양이고 현금은 계산하지 않는다
export function record(L, o, today) {
  const qty = Math.floor(num(o.qty)), price = num(o.price), market = o.market || 'KOSPI';
  if (!o.code || !o.name || !(qty > 0) || !(price > 0)) return { err: '종목, 가격, 수량을 넣어 주세요.' };
  const c = cost(qty * price, o.side, market, L.rules.fee), j = { id: `r${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, n: L.journal.length, paper: false, date: o.date || today, code: o.code, name: o.name, market, side: o.side, price, qty, fee: c.fee, tax: c.tax, why: String(o.why ?? '').trim(), stop: num(o.stop) || null, target: num(o.target) || null, score: Number.isFinite(num(o.score)) ? num(o.score) : null };
  return { L: { ...L, journal: [...L.journal, j] }, j };
}

// 보유 종목 CSV. 열 이름이 조금 달라도 찾는다(스케일2의 실제 열 이름은 파일을 받아서 맞춘다)
const COLS = { code: ['종목코드', '코드', 'code', 'ticker', '단축코드'], name: ['종목명', '종목', '이름', 'name'], qty: ['보유수량', '수량', '잔고수량', 'qty', 'quantity'], avg: ['평균단가', '평단', '매입단가', '매입가', '평균매입가', 'avg', 'avgprice'], price: ['현재가', '종가', '시세', 'price', 'close'], sector: ['업종', '섹터', 'sector'], market: ['시장', 'market'] };
export function parseCsv(text) {
  const rows = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map(split);
  if (rows.length < 2) return { err: '행이 두 줄 이상 있어야 해요(제목 줄 + 종목).' };
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s/g, '')), at = {};
  for (const [k, names] of Object.entries(COLS)) at[k] = head.findIndex((h) => names.some((n) => h === n.toLowerCase()));
  const miss = ['name', 'qty', 'avg'].filter((k) => at[k] < 0); if (miss.length) return { err: `열을 찾지 못했어요: ${miss.map((k) => COLS[k][0]).join(', ')}`, head: rows[0] };
  const out = [], prices = {};
  for (const r of rows.slice(1)) {
    const name = r[at.name]?.trim(), qty = num(r[at.qty]), avg = num(r[at.avg]); if (!name || !(qty > 0) || !(avg > 0)) continue;
    const code = (at.code >= 0 ? r[at.code]?.trim().replace(/^A/, '') : '') || name;
    out.push({ code, name, qty, avg, sector: at.sector >= 0 ? r[at.sector]?.trim() || '' : '', market: at.market >= 0 ? r[at.market]?.trim().toUpperCase() || 'KOSPI' : 'KOSPI' });
    const p = at.price >= 0 ? num(r[at.price]) : NaN; if (p > 0) prices[code] = p;
  }
  return out.length ? { rows: out, prices } : { err: '읽을 수 있는 종목 행이 없어요.' };
}
function split(line) { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }

// 복기가 남은 매매
export const unreviewed = (L) => [...trips(L.journal, false), ...trips(L.journal, true)].filter((t) => !L.reviews.some((r) => r.id === t.id));

// 같은 실수가 두 번 나온 개념. 훈련장의 '오늘의 구역'으로 올린다
export function repeats(L) {
  const n = new Map(); for (const r of L.reviews) for (const c of r.miss ?? []) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].filter(([, v]) => v >= 2).sort((a, b) => b[1] - a[1]).map(([c]) => c);
}

// 장부 옮기기: 휴대폰 장부를 파일 하나로 내보내고, PC 도구나 다른 기기에서 그대로 불러온다
export const PACK = 'stock-sim-ledger';
export function pack(L, at = new Date().toISOString()) { return JSON.stringify({ kind: PACK, v: 1, at, ledger: L }); }
export function unpack(text) {
  let o; try { o = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return { err: '장부 파일을 읽지 못했어요. 투자 복기실에서 내보낸 파일인지 확인해 주세요.' }; }
  if (o?.kind !== PACK || !o.ledger) return { err: '투자 복기실 장부 파일이 아니에요.' };
  const L = clean(o.ledger); return { L, at: o.at ?? '', n: { hold: L.holdings.length, watch: L.watch.length, journal: L.journal.length } };
}

