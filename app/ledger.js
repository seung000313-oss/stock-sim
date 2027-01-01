// 장부 화면: 보유·관심·일지·규칙, 매수 전 점검, 모의 매매소, 복기실, 오늘 게시판.
// 계산은 core/ledger.js가 하고, 이 파일은 그리기와 입력만 맡는다. 장부는 이 기기의 브라우저에만 저장한다.
import { $, esc, icon, top, toast } from './ui.js';
import * as L from '../core/ledger.js';
import { advise, adviseActs, loadMarket, loadNames, names, stockPx, pxNow, stockNow, market, extra, loadExtra, backtest, loadBacktest } from './advise.js';
import { exits, review as judge, usMatch, regime } from '../core/advisor.js';

const KEY = 'stock-sim:ledger';
let LG = load();
function load() { try { return L.clean(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return L.empty(); } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(LG)); } catch { toast('이 창에서는 저장이 막혀 있어요. 장부가 남지 않을 수 있어요.'); } }
export const ledgerState = () => LG;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const won = L.won, pct = L.pct, val = (id) => $(`#${id}`)?.value?.trim() ?? '';
const tabs = (now) => `<nav class="tabs">${[['advise', '제안'], ['hold', '보유'], ['watch', '관심'], ['log', '일지'], ['rules', '내 규칙']].map(([k, n]) => `<button class="tab${k === now ? ' on' : ''}" data-go="ledger:${k}">${n}</button>`).join('')}</nav>`;
const src = (t) => `<p class="src">${esc(t)}</p>`;
const field = (id, label, v = '', type = 'text', extra = '') => `<label class="fld"><span>${label}</span><input id="${id}" type="${type}" value="${esc(v)}" ${type === 'number' ? 'inputmode="decimal"' : ''} ${extra}></label>`;
const AC = { hname: ['hcode', 'hsector', null, 'hhint'], wname: ['wcode', null, null, 'whint'], jname: ['jcode', null, 'jmkt', 'jhint'], oname: ['ocode', null, 'omkt', 'ohint'] };
const ac = (id, label, v = '') => field(id, label, v, 'text', 'list="stocks" autocomplete="off" enterkeyhint="next"');
const hint = (id) => `<p class="src lhint" id="${id}"></p>`;
export const CREDIT = '시세: 금융위원회 주식시세정보(공공데이터포털, 공공누리 제1유형 출처표시). 공시·재무·업종: 금융감독원 오픈DART.';
function stockList() { // 종목명 자동완성 목록. 화면이 다시 그려져도 남도록 문서 끝에 한 번만 만든다
  const N = names(); if (!N || document.getElementById('stocks')) return; const dl = document.createElement('datalist'); dl.id = 'stocks';
  dl.append(...N.list.map(([c, n, m]) => { const o = document.createElement('option'); o.value = n; o.label = `${c} · ${m}`; return o; })); document.body.append(dl);
}
const byName = (n) => names()?.list.find((x) => x[1] === n || x[1].replace(/\s/g, '') === String(n).replace(/\s/g, '')), byCode = (c) => names()?.list.find((x) => x[0] === c);
const flagList = (f) => (f.length ? `<ul class="flags">${f.map((x) => `<li class="fl-${x.k}">${icon(x.k === 'price' ? 'bulb' : 'flag')}${esc(x.t)}</li>`).join('')}</ul>` : '<p class="ok-line">내 규칙을 넘은 종목이 없어요.</p>');

// 장부 타워
export function ledger(D, S, v = 'advise') {
  top('<h1>장부실</h1>'); return `${ret()}${tabs(v)}${v === 'advise' ? advise(LG) : ({ hold, watch, log, rules })[v]?.() ?? hold()}`;
}
function ret() { // 보유 종목 전체 수익률. 시세가 있는 종목만으로 계산하고 몇 종목 기준인지 적는다
  if (!LG.holdings.length) return ''; const V = L.view(LG), has = V.rows.filter((r) => r.price), cost = has.reduce((a, r) => a + r.avg * r.qty, 0), val = has.reduce((a, r) => a + r.price * r.qty, 0);
  if (!has.length) return `<section class="lret"><small>보유 수익률</small><b>시세를 불러오는 중</b></section>`;
  const r = val / cost - 1, d = [...new Set(has.map((x) => x.asof))].sort().at(-1);
  return `<section class="lret ${r > 0 ? 'up' : r < 0 ? 'dn' : ''}"><small>보유 수익률${has.length < V.rows.length ? ` · ${V.rows.length}종목 중 ${has.length}종목 기준` : ''}</small><b>${pct(r)}</b><span>${val - cost >= 0 ? '+' : ''}${won(Math.round(val - cost))}원 · ${esc(d)} 종가 기준</span></section>`;
}
function below() { // 손절가 아래이거나 목표가를 넘은 보유 종목 안내(평균 단가 기준 제안)
  const n = L.view(LG).rows.map((r) => ({ r, e: r.stop || r.target ? null : exitOf(r) })).filter((x) => x.e && x.e.state !== 'ok');
  return n.length ? `<ul class="aiss">${n.map(({ r, e }) => `<li class="t${e.state === 'below' ? -1 : 1}"><b>${esc(r.name)}</b> ${esc(e.note)} <span class="tag warn">검증 전</span></li>`).join('')}</ul>` : '';
}
// 자동 시세: 보유·관심 종목의 전 거래일 종가를 넣는다. 직접 넣은 시세가 더 최근이면 그대로 둔다
let warmed = false, shotRows = [], shotHTML = '';
const qtyFmt = (q) => (Number.isInteger(q) ? won(q) : Number(q).toLocaleString('ko-KR', { maximumFractionDigits: 6 }));
async function warm(render) {
  const N = await loadNames(); if (!N) return; stockList(); let ch = false;
  const hs = LG.holdings.map((h) => { if (byCode(h.code)) return h; const x = byName(h.name); if (!x) return h; ch = true; return { ...h, code: x[0], sector: h.sector || x[3] || '' }; });
  const prices = { ...LG.prices };
  for (const c of new Set([...hs.map((h) => h.code), ...LG.watch.map((w) => w.code)])) { const x = byCode(c); if (x && x[4] > 0 && (!prices[c] || prices[c].auto || prices[c].d < x[5])) { if (prices[c]?.p !== x[4] || prices[c]?.d !== x[5]) ch = true; prices[c] = { p: x[4], d: x[5], auto: 1 }; } }
  if (ch) { LG = { ...LG, holdings: hs, prices }; save(); }
  await Promise.all([...new Set([...hs.map((h) => h.code), ...LG.watch.map((w) => w.code)])].map((c) => stockPx(c))); warmed = true; if (document.querySelector('.lret,.ltab,.discw')) render();
}
// 보유 종목 평가 카드. 같은 종목이 여러 계좌에 있으면(캡처로 읽은 lots) 계좌마다 따로 평가한다. 장부에 저장하지 않고 볼 때마다 계산한다
function kindOf(r) {
  const x = byCode(r.code); if (x) return { kind: x[2] === 'ETF' ? 'etf' : 'kr' };
  const u = usMatch(r, extra()?.us?.list); if (u) return { kind: u.etf ? 'usetf' : 'us', fin: u.fin ?? null, ticker: u.ticker };
  return { kind: 'other' };
}
const KIND = { kr: '국내 주식', etf: '국내 ETF', us: '미국 주식', usetf: '미국 ETF', other: '종류 확인 필요' };
const TONE = { hold: 'ok', add: 'info', trim: 'warn', exit: 'bad', wait: 'mute' };
function reviewHtml(V) {
  if (!V.rows.length) return '';
  const M = market(), rg = regime(M), cap = LG.profile?.capital ?? 0, cards = [];
  for (const r of V.rows) {
    const k = kindOf(r), lots = r.lots?.length > 1 ? r.lots.map((l, i) => ({ ...r, qty: l.qty, avg: l.avg, lot: `계좌 ${i + 1}` })) : [r];
    for (const h of lots) {
      const w = V.total ? (r.price ?? h.avg) * h.qty / V.total : 0;
      cards.push(judge(h, { price: r.price, asof: r.asof, px: pxNow(r.code), stock: stockNow(r.code), fin: k.fin, kind: k.kind, weight: w, rules: LG.rules, capital: cap, regime: rg, sector: r.sector }));
    }
  }
  const B = backtest(), bt = B?.result ? `지금 규칙의 과거 시험(${B.from}~${B.to}, 가상 1,000만 원): ${pct(B.result.ret)}, 같은 기간 코스피 ${pct(B.result.kospi)}.` : '';
  const li = (t) => `<li>${esc(t)}</li>`;
  return `<section class="lform rvw"><h2 class="sh">보유 종목 평가 <span class="tag warn">검증 전</span></h2>${rg ? `<p class="src">지금 시장: <b>${esc(rg.label)}</b> · ${esc(rg.basis)}</p>` : ''}<ul class="rvcards">${cards.map((c) => `<li class="rvc t-${TONE[c.act]}"><header><b>${esc(c.name)}</b>${c.lot ? `<small>${esc(c.lot)}</small>` : ''}<span class="tag ${TONE[c.act]}">${esc(c.label)}</span></header>
  <p class="rvline">${esc(KIND[c.kind])}${c.pl != null ? ` · 평균 단가 대비 ${pct(c.pl)}` : ''}${c.stop ? ` · 손절 ${won(c.stop)} · 목표 ${won(c.target)}` : ''}${c.asof ? ` · ${esc(c.asof)} 시세` : ''}</p>
  <ul class="rvwhy">${c.why.map(li).join('')}</ul>${c.against.length ? `<p class="rvh">반대 근거</p><ul class="rvcon">${c.against.map(li).join('')}</ul>` : ''}${c.missing.length ? `<p class="src">빠진 자료: ${c.missing.map(esc).join(', ')}</p>` : ''}</li>`).join('')}</ul>
  ${src(`평가는 손절가·목표가·비중·흐름(60일·20일 평균)·재무·공시·시장 상황을 묶은 규칙이에요. 판단을 돕는 정보이고, 사고팔지는 승현 님이 정해요. ${bt} 평가 규칙 자체는 과거 자료로 검증하지 않았어요.`)}</section>`;
}
const exitOf = (r) => exits({ avg: r.avg, qty: r.qty, px: pxNow(r.code), last: r.price, stopPct: LG.rules.stopPct, capital: LG.profile?.capital ?? 0 });
function hold() {
  const V = L.view(LG), f = L.flags(LG, V), dates = [...new Set(V.rows.map((r) => r.asof).filter(Boolean))].sort();
  return `<section class="lsum"><div><small>평가 합계</small><b>${won(V.total)}원</b></div><div><small>현금</small><b>${won(V.cash)}원</b></div><div><small>종목</small><b>${V.rows.length}</b></div></section>
  ${flagList(f)}
  ${reviewHtml(V)}
  ${V.rows.length ? `<div class="scroll"><table class="ltab"><thead><tr><th class="name">종목</th><th>수량</th><th>평균 단가</th><th>시세</th><th>손익</th><th>손절·목표</th><th>비중</th><th></th></tr></thead><tbody>${V.rows.map((r) => `<tr><td class="name"><b>${esc(r.name)}</b><small>${esc(r.code)}${r.sector ? ` · ${esc(r.sector)}` : ''}</small></td><td>${qtyFmt(r.qty)}${r.lots ? `<small>${r.lots.length}개 계좌</small>` : ''}</td><td>${won(r.avg)}</td><td>${r.price ? `${won(r.price)}<small>${esc(r.asof)}${LG.prices[r.code]?.auto ? ' 종가' : LG.prices[r.code]?.cap ? ' 캡처' : ' 직접'}</small>` : '<small>시세 없음</small>'}</td><td class="${r.pl > 0 ? 'up' : r.pl < 0 ? 'dn' : ''}">${pct(r.pl)}</td><td>${(() => { const e = exitOf(r); return r.stop || r.target ? `${won(r.stop)}<small>${won(r.target)}</small>` : e ? `${won(e.stop)}<small>${won(e.target)} · 제안</small>${e.state === 'below' ? '<small class="dn">손절가 아래</small>' : e.state === 'above' ? '<small class="up">목표 넘음</small>' : ''}` : '-'; })()}</td><td>${(r.weight * 100).toFixed(1)}%</td><td><button class="btn sm" data-go="check:${esc(r.code)}">점검</button><button class="btn sm danger" data-act="ldel" data-code="${esc(r.code)}" aria-label="${esc(r.name)} 지우기">${icon('close')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">아직 보유 종목이 없어요. 아래에서 직접 넣거나 CSV를 불러오세요.</p>'}
  ${dates.length ? src(`시세 기준일 ${dates[0]}${dates.length > 1 ? ` ~ ${dates.at(-1)}` : ''}. '종가'는 자동으로 불러온 전 거래일 종가, '캡처'는 캡처 때 평가금액으로 계산한 값(국내 종목 목록에 없는 해외 주식·ETF), '직접'은 직접 넣은 값이에요. 해외 주식의 원화 평균 단가에는 환율이 섞여 있어요.`) : ''}
  ${src('시세는 전 거래일 종가를 자동으로 불러와요. 실시간 가격이 아니에요. ' + CREDIT)}${below()}
  <details class="lform"><summary>시세 직접 넣기(자동 시세가 없을 때)</summary><div class="grid">${ac('pcode', '종목명 또는 코드')}${field('pval', '종가(원)', '', 'number')}${field('pdate', '날짜', today(), 'date')}</div><button class="btn pri" data-act="lprice">시세 저장</button></details>
  <details class="lform"><summary>종목 추가</summary><div class="grid">${ac('hname', '종목명')}${field('hcode', '종목코드')}${field('hqty', '수량', '', 'number')}${field('havg', '평균 단가(원)', '', 'number')}${field('hsector', '업종')}${field('hstop', '손절가(원)', '', 'number')}${field('htarget', '목표가(원)', '', 'number')}${field('hcash', '계좌 현금(원)', LG.cash ?? '', 'number')}</div>${hint('hhint')}<div id="hexit" class="lexit" hidden></div><label class="fld wide"><span>투자 논리 한 줄</span><input id="hthesis"></label><button class="btn pri" data-act="lhold">추가</button></details>
  <details class="lform" id="shotform"${shotHTML ? ' open' : ''}><summary>잔고 화면 캡처로 넣기</summary><p>증권사 앱의 잔고 화면을 캡처해 고르면 종목, 수량, 평균 단가를 읽어요. 캡처와 읽은 글은 이 휴대폰 안에서만 쓰고 어디로도 보내지 않아요. 계좌번호는 읽어도 버려요.</p><label class="btn file">캡처 고르기(여러 장 가능)<input type="file" id="shotin" accept="image/*" multiple hidden></label><div id="shotbox">${shotHTML}</div></details>
  <details class="lform"><summary>CSV 불러오기(스케일2)</summary><p>열 이름에 종목명, 보유수량, 평균단가가 있으면 읽어요. 종목코드, 현재가, 업종 열도 있으면 함께 넣어요. 파일은 이 기기 밖으로 나가지 않아요.</p><input id="csvin" type="file" accept=".csv,text/csv"><p id="csvmsg" class="src"></p></details>`;
}
function watch() {
  return `${LG.watch.length ? `<ul class="cards">${LG.watch.map((w, i) => `<li class="lcard"><h3>${esc(w.name)} <small>${esc(w.code)}</small></h3><p>${esc(w.thesis)}</p>${w.cond ? `<p class="lcond">${icon('flag')}매수 검토 조건: ${esc(w.cond)}</p>` : ''}<p class="src">추가 ${esc(w.added)}</p><div class="row"><button class="btn sm pri" data-go="check:${esc(w.code)}">매수 전 점검</button><button class="btn sm danger" data-act="lwdel" data-i="${i}">빼기</button></div></li>`).join('')}</ul>` : '<p class="empty">관심 종목이 없어요. 사기 전에 이유와 조건을 먼저 적어 두는 곳이에요.</p>'}
  <details class="lform" open><summary>관심 종목 추가</summary><div class="grid">${ac('wname', '종목명')}${field('wcode', '종목코드')}</div>${hint('whint')}<label class="fld wide"><span>투자 논리(왜 관심이 있나)</span><input id="wthesis"></label><label class="fld wide"><span>매수 검토 조건(예: PER 10배 이하, 다음 실적 공시 뒤)</span><input id="wcond"></label><button class="btn pri" data-act="lwatch">추가</button></details>`;
}
function log() {
  const J = [...LG.journal].sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n);
  return `${J.length ? `<ul class="jlist">${J.map((j) => `<li class="${j.side}"><span class="tag ${j.paper ? 'paper' : 'real'}">${j.paper ? '모의' : '실제'}</span><b>${esc(j.date)} ${esc(j.name)} ${j.side === 'buy' ? '매수' : '매도'}</b><span>${won(j.price)}원 × ${won(j.qty)}주 · 비용 ${won((j.fee ?? 0) + (j.tax ?? 0))}원</span>${j.why ? `<small>근거: ${esc(j.why)}</small>` : ''}${j.stop ? `<small>손절 ${won(j.stop)} · 목표 ${won(j.target)}${j.score !== null && j.score !== undefined ? ` · 체크리스트 ${j.score}점` : ''}</small>` : ''}${j.warn?.length ? `<small class="warn">${j.warn.map(esc).join(' / ')}</small>` : ''}</li>`).join('')}</ul>` : '<p class="empty">아직 기록이 없어요.</p>'}
  <details class="lform"><summary>실제 매매 기록하기</summary><div class="grid">${ac('jname', '종목명')}${field('jcode', '종목코드')}<label class="fld"><span>구분</span><select id="jside"><option value="buy">매수</option><option value="sell">매도</option></select></label><label class="fld"><span>시장</span><select id="jmkt"><option>KOSPI</option><option>KOSDAQ</option><option>KONEX</option></select></label>${field('jprice', '체결가(원)', '', 'number')}${field('jqty', '수량', '', 'number')}${field('jdate', '날짜', today(), 'date')}${field('jstop', '손절가(원)', '', 'number')}${field('jtarget', '목표가(원)', '', 'number')}${field('jscore', '체크리스트 점수', '', 'number')}</div>${hint('jhint')}<label class="fld wide"><span>근거</span><input id="jwhy"></label><button class="btn pri" data-act="lrecord">기록</button>${src(`비용은 수수료 ${(LG.rules.fee * 100).toFixed(3)}%와 증권거래세로 계산해요. ${L.TAX_ASOF}`)}</details>`;
}
function rules() {
  const R = LG.rules, num = (k, n, u) => field(`r_${k}`, `${n}${u ? ` (${u})` : ''}`, R[k], 'number', 'step="any"');
  return `<section class="lform"><h2 class="sh">돈을 지키는 숫자</h2><div class="grid">${num('riskPct', '한 번에 잃어도 되는 비율', '계좌 %')}${num('maxWeight', '한 종목 비중 상한', '%')}${num('maxSector', '한 업종 비중 상한', '%')}${num('stopPct', '기본 손절폭', '평균 단가 대비 %')}${num('rebalMonths', '리밸런싱 주기', '개월')}${num('minScore', '체크리스트 최소 점수', '12점 만점')}${field('r_fee', '위탁수수료율(%)', (R.fee * 100).toFixed(4), 'number', 'step="any"')}</div><button class="btn pri" data-act="lrules">규칙 저장</button></section>
  <section class="lform"><h2 class="sh">매수 전 체크리스트</h2><ul class="ck">${R.check.map((c, i) => `<li><label><input type="checkbox" data-rcheck="${i}" ${c.on ? 'checked' : ''}> ${esc(c.t)}</label></li>`).join('')}${R.added.map((c, i) => `<li class="added"><label><input type="checkbox" checked disabled> ${esc(c.t)}</label><small>훈련에서 추가 · ${esc(c.at)}</small><button class="btn sm danger" data-act="lradd" data-i="${i}">빼기</button></li>`).join('')}</ul><p class="src">훈련장에서 자주 놓친 신호를 '내 규칙에 추가'하면 여기에 들어와요.</p></section>
  <section class="lform"><h2 class="sh">장부 옮기기</h2><p>장부는 이 기기에만 저장돼요. 파일로 내보내면 PC 도구나 다른 기기에서 불러올 수 있어요. 불러오면 이 기기의 장부가 파일 내용으로 바뀌어요.</p><div class="row"><button class="btn" data-act="lexport">장부 파일로 내보내기</button><label class="btn file">장부 파일 불러오기<input type="file" id="ledgerin" accept=".json,application/json" hidden></label></div><p class="src" id="ledgermsg"></p></section>
  <section class="lform"><h2 class="sh">포지션 크기 계산기</h2><div class="grid">${field('zeq', '계좌 평가액(원)', Math.round(L.view(LG).total) || '', 'number')}${field('zentry', '매수가(원)', '', 'number')}${field('zstop', '손절가(원)', '', 'number')}</div><button class="btn" data-act="lsize">계산</button><p id="zout" class="calc-out"></p></section>`;
}

// 매수 전 점검: 체크리스트를 채우면 점수가 나오고, 모의 주문이나 실제 기록으로 이어진다
export function check(D, S, code = '') {
  top('<h1>매수 전 점검</h1>'); const w = LG.watch.find((x) => x.code === code) ?? LG.holdings.find((x) => x.code === code), items = [...LG.rules.check.filter((c) => c.on), ...LG.rules.added];
  return `<section class="lcard"><h2>${esc(w?.name ?? code ?? '종목')} <small>${esc(code)}</small></h2>${w?.thesis ? `<p>${esc(w.thesis)}</p>` : ''}</section><ul class="ck big" id="cklist">${items.map((c, i) => `<li><label><input type="checkbox" data-ck="${i}"> ${esc(c.t)}</label>${c.c ? `<button class="btn sm" data-drill="${esc(c.c)}">연습</button>` : ''}</li>`).join('')}</ul><p class="calc-out" id="ckscore">0 / ${items.length}점 · 내 기준 ${LG.rules.minScore}점</p><div class="foot"><button class="btn pri" data-act="ckpaper" data-code="${esc(code)}" data-name="${esc(w?.name ?? '')}">모의 주문으로</button><button class="btn" data-act="ckreal" data-code="${esc(code)}" data-name="${esc(w?.name ?? '')}">실제 매매 기록으로</button></div>${src('항목 옆 연습 단추를 누르면 그 개념의 훈련 판이 열려요.')}`;
}

// 모의 매매소
let pre = {};
export function paper() {
  top('<h1>모의 매매석</h1>'); const V = L.view(LG, 'paper'), T = L.trips(LG.journal, true), st = L.stats(T, LG.paper.start), ret = V.total / LG.paper.start - 1;
  return `<section class="lsum"><div><small>모의 평가액</small><b>${won(V.total)}원</b></div><div><small>현금</small><b>${won(V.cash)}원</b></div><div><small>수익률</small><b class="${ret > 0 ? 'up' : ret < 0 ? 'dn' : ''}">${pct(ret)}</b></div></section>
  ${flagList(L.flags(LG, V))}
  ${V.rows.length ? `<ul class="cards">${V.rows.map((r) => `<li class="lcard"><h3>${esc(r.name)} <small>${esc(r.code)}</small></h3><p>${won(r.qty)}주 · 평균 ${won(r.avg)}원 · 시세 ${r.price ? `${won(r.price)}원(${esc(r.asof)})` : '미입력'} · ${pct(r.pl)}</p><p class="src">손절 ${won(r.stop)} · 목표 ${won(r.target)}</p><div class="row">${field(`sp_${esc(r.code)}`, '매도가(원)', r.price ?? '', 'number')}<button class="btn sm" data-act="psell" data-code="${esc(r.code)}" data-name="${esc(r.name)}" data-qty="${r.qty}">전량 매도</button></div></li>`).join('')}</ul>` : ''}
  <section class="lform"><h2 class="sh">주문</h2><div class="grid">${ac('oname', '종목명', pre.name ?? '')}${field('ocode', '종목코드', pre.code ?? '')}<label class="fld"><span>시장</span><select id="omkt"><option>KOSPI</option><option>KOSDAQ</option><option>KONEX</option></select></label>${field('oprice', '종가(원)', '', 'number')}${field('odate', '종가 날짜', today(), 'date')}${field('ostop', '손절가(원)', '', 'number')}${field('otarget', '목표가(원)', '', 'number')}${field('oqty', '수량', '', 'number')}${field('oscore', '체크리스트 점수', pre.score ?? '', 'number')}</div>${hint('ohint')}<label class="fld wide"><span>매수 근거(틀렸다고 볼 조건까지)</span><input id="owhy"></label><div class="row"><button class="btn" data-act="psize">수량 계산(내 규칙)</button><button class="btn pri" data-act="pbuy">모의 매수</button></div><p id="omsg" class="calc-out"></p>${src(`체결은 입력한 종가로 하고 수수료와 증권거래세를 빼요. ${L.TAX_ASOF}`)}</section>
  ${st ? `<section class="lform"><h2 class="sh">모의 성과</h2>${statRows(st)}</section>` : ''}
  <p class="src">가상 현금 ${won(LG.paper.start)}원으로 시작했어요. <button class="btn sm danger" data-act="preset">모의 계좌 처음부터</button></p>`;
}
const statRows = (s) => `<dl class="nums">${[['매매', `${s.n}번`], ['승률', `${(s.winRate * 100).toFixed(0)}%`], ['손익비', s.payoff ? s.payoff.toFixed(2) : '-'], ['기대값', s.expectR !== null ? `${s.expectR.toFixed(2)}R` : '-'], ['손익', `${won(s.pnl)}원`], ['최대 낙폭', pct(s.mdd)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

// 복기실
export function review() {
  top('<h1>회의실</h1>'); const todo = L.unreviewed(LG), done = [...LG.reviews].reverse(), R = L.stats(L.trips(LG.journal, false)), P = L.stats(L.trips(LG.journal, true), LG.paper.start), miss = [...LG.rules.check, ...LG.rules.added];
  return `${todo.length ? `<h2 class="sh">복기할 매매 ${todo.length}</h2>${todo.map((t) => `<section class="lcard rv"><h3><span class="tag ${t.paper ? 'paper' : 'real'}">${t.paper ? '모의' : '실제'}</span>${esc(t.name)} <small>${esc(t.start)} ~ ${esc(t.end)}</small></h3><p>${won(t.entry)}원 → ${won(t.exit)}원 · ${pct(t.ret)} · ${won(t.pnl)}원${t.r !== null ? ` · ${t.r.toFixed(2)}R` : ''}</p>${t.why ? `<p class="src">처음 근거: ${esc(t.why)}</p>` : ''}
    <div class="grid"><label class="fld"><span>처음 근거가 맞았나</span><select id="rv_th_${t.id}"><option value="1">맞았다</option><option value="0">틀렸다</option><option value="2">아직 모른다</option></select></label><label class="fld"><span>내 규칙을 지켰나</span><select id="rv_ru_${t.id}"><option value="1">지켰다</option><option value="0">어겼다</option></select></label><label class="fld"><span>어디서 끝났나</span><select id="rv_ex_${t.id}"><option value="stop">손절가</option><option value="target">목표가</option><option value="other">그 밖</option></select></label></div>
    <p class="src">다시 보니 놓친 신호</p><ul class="ck">${miss.map((c, i) => `<li><label><input type="checkbox" data-rvm="${t.id}" value="${esc(c.c ?? '')}"> ${esc(c.t)}</label></li>`).join('')}</ul><label class="fld wide"><span>다음에 바꿀 한 가지</span><input id="rv_ch_${t.id}"></label><button class="btn pri" data-act="rvsave" data-id="${t.id}">복기 저장</button></section>`).join('')}` : '<p class="empty">복기할 매매가 없어요. 매매가 끝나면(보유 수량이 0이 되면) 여기에 나와요.</p>'}
  ${R ? `<section class="lform"><h2 class="sh">실제 매매 집계</h2>${statRows(R)}</section>` : ''}${P ? `<section class="lform"><h2 class="sh">모의 매매 집계</h2>${statRows(P)}</section>` : ''}
  ${done.length ? `<h2 class="sh">쓴 복기</h2><ul class="jlist">${done.slice(0, 20).map((r) => `<li><b>${esc(r.date)} ${esc(r.name)}</b><span>근거 ${['틀림', '맞음', '모름'][r.thesis]} · 규칙 ${r.rule ? '지킴' : '어김'} · ${({ stop: '손절가', target: '목표가', other: '그 밖' })[r.exit]}</span>${r.change ? `<small>다음엔: ${esc(r.change)}</small>` : ''}</li>`).join('')}</ul>` : ''}`;
}

// 시장 분위기(빚투·예탁금·선물·옵션)와 내 종목 권리 일정, 미국 기업 재무. 자료는 자동 수집본이고, 없는 날에는 빈칸으로 둔다
const jo = (v) => `${(v / 1e12).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}조 원`, eok = (v) => `${Math.round(v / 1e8).toLocaleString('ko-KR')}억 원`;
const sg = (r, d = 1) => (r == null ? '' : `${r > 0 ? '+' : ''}${(r * 100).toFixed(d)}%`);
const md = (d) => (d ? `${+d.slice(5, 7)}월 ${+d.slice(8, 10)}일` : '');
const usd = (v) => (v == null ? '-' : `${(v / 1e9).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}십억 달러`);
const prevDay = (d) => { const t = new Date(`${d}T00:00:00`); do t.setDate(t.getDate() - 1); while ([0, 6].includes(t.getDay())); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
function moodHtml() {
  const M = market(); if (!M) return '<p class="src mkt-wait">시장 자료를 불러오는 중이에요.</p>';
  const F = M.flow, V = M.deriv, li = [];
  if (F?.credit?.last) li.push(`<li><small>빚으로 산 돈(신용융자 잔고)</small><b>${jo(F.credit.last[1])}${F.credit.chg20 != null ? ` · 20일 ${sg(F.credit.chg20)}` : ''}</b><span>${md(F.credit.last[0])} 기준. 늘수록 값이 떨어질 때 강제로 파는 물량(반대매매)이 커질 수 있어요.</span></li>`);
  if (F?.deposit?.last) li.push(`<li><small>주식 사려고 맡긴 돈(투자자예탁금)</small><b>${jo(F.deposit.last[1])}${F.deposit.chg20 != null ? ` · 20일 ${sg(F.deposit.chg20)}` : ''}</b><span>${F.credit?.last ? `맡긴 돈 대비 빚 ${Math.round(F.credit.last[1] / F.deposit.last[1] * 100)}%. ` : ''}줄면 살 돈이 빠져나간다는 뜻이에요.</span></li>`);
  if (F?.forced?.last) li.push(`<li><small>미수금 반대매매</small><b>${eok(F.forced.last[1])}</b><span>20일 평균 ${eok(F.forced.avg20)}. 평소보다 크면 빚 때문에 팔린 물량이 많았던 날이에요.</span></li>`);
  if (V?.fut) li.push(`<li><small>코스피 200 선물(가까운 달)</small><b>${V.fut.close?.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}${V.fut.chg != null ? ` · ${V.fut.days > 20 ? '20거래일' : `${V.fut.days}거래일`} ${sg(V.fut.chg)}` : ''}</b><span>미결제약정 ${V.fut.oi ? `${V.fut.oi.toLocaleString('ko-KR')}계약${V.fut.oiChg != null ? `(${sg(V.fut.oiChg)})` : ''}` : '자료 없음'}. 값과 미결제약정이 함께 늘면 그 방향에 새로 건 돈이 많다는 뜻이에요. ${md(V.fut.date)} 기준.</span></li>`);
  if (V?.opt) li.push(`<li><small>코스피 200 옵션 풋/콜 비율</small><b>거래량 ${V.opt.pcr ?? '-'} · 20일 ${V.opt.pcr20 ?? '-'}</b><span>미결제약정 기준 ${V.opt.pcrOi ?? '-'}. 1보다 크면 하락에 대비하는 거래가 더 많다는 뜻이에요. 누가(개인·외국인·기관) 샀는지는 이 자료에 없어요.</span></li>`);
  if (!li.length) return '<p>예탁금·신용융자와 선물·옵션 자료가 아직 들어오지 않았어요. 활용 신청 직후에는 하루쯤 걸릴 수 있어요.</p>';
  return `<ul class="mood">${li.join('')}</ul>${[F?.src, V?.src].filter(Boolean).map((t) => src(`출처: ${t}`)).join('')}`;
}
function rightsHtml() {
  const R = extra()?.rights; if (!extra()) return '<p class="src mkt-wait">권리 일정을 불러오는 중이에요.</p>';
  if (!R) return '<p>배당·증자 일정 자료가 아직 들어오지 않았어요.</p>';
  const mine = new Map([...LG.holdings, ...LG.watch, ...L.positions(LG.journal, false), ...L.positions(LG.journal, true)].filter((h) => h.code).map((h) => [h.code, h.name]));
  const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10), rows = [];
  for (const [c, n] of mine) for (const e of R.map[c] ?? []) if (e.a >= from) rows.push({ n, ...e });
  rows.sort((a, b) => (a.a < b.a ? -1 : 1));
  const line = (e) => { const std = e.k.includes('기준'); return `<li class="${e.a < today() ? 'past' : ''}"><b>${esc(e.n)}</b> ${esc(e.r)} ${esc(e.k)} ${md(e.a)}${e.b && e.b !== e.a ? `~${md(e.b)}` : ''}${std ? `<small>${md(prevDay(e.a))}쯤부터 권리가 빠진 값으로 거래돼요. 이날 떨어진 값은 손절 신호가 아닐 수 있어요(휴장일은 따로 확인).</small>` : ''}</li>`; };
  return `${rows.length ? `<ul class="rights">${rows.map(line).join('')}</ul>` : `<p>보유·관심 종목에는 지난 2주와 앞으로 45일 안에 잡힌 권리 일정이 없어요${mine.size ? '' : '(보유·관심 종목을 넣으면 여기서 봐요)'}.</p>`}${src(`전체 ${Object.values(R.map).reduce((a, v) => a + v.length, 0).toLocaleString('ko-KR')}건 중 내 종목 ${rows.length}건 · ${R.asof} 받음${R.cover?.length && R.cover[0] < R.cover[1] ? ` · 날짜 ${R.cover[1]}일 가운데 ${R.cover[0]}일만 받아 빠진 일정이 있을 수 있어요(다음 수집 때 채워요)` : ''} · 출처: ${R.src} · ${R.terms}. 이 사이트는 개인 학습용(비상업)으로만 써요.`)}`;
}
function usHtml() {
  const U = extra()?.us; if (!U?.list?.length) return '';
  const rows = U.list.filter((x) => x.rev || x.ni);
  return `<details class="lform"><summary>미국 큰 회사 재무(${rows.length}곳, SEC)</summary><div class="scroll"><table class="ltab"><thead><tr><th class="name">회사</th><th>매출</th><th>순이익</th><th>부채/자본</th><th>회계연도</th></tr></thead><tbody>${rows.map((x) => `<tr><td class="name"><b>${esc(x.t)}</b><small>${esc(x.n)}</small></td><td>${usd(x.rev)}</td><td>${usd(x.ni)}</td><td>${x.liab != null && x.equity > 0 ? `${Math.round(x.liab / x.equity * 100)}%` : '-'}</td><td>${esc(x.fy ?? '-')}</td></tr>`).join('')}</tbody></table></div>${src(`${U.asof} 받음 · 출처: ${U.src} · 최근 연간 보고서(10-K, 외국 기업은 20-F) 숫자예요.`)}</details>`;
}

function discHtml() { // 최근 30일 공시(오픈DART). 종목별 자료 파일을 받은 뒤에 보인다
  const mine = new Map([...LG.holdings, ...LG.watch].filter((h) => h.code).map((h) => [h.code, h.name]));
  if (!mine.size) return '<p>보유·관심 종목을 넣으면 최근 30일 공시를 여기서 모아 봐요.</p>';
  if (!warmed) return '<p class="src discw">공시를 불러오는 중이에요.</p>';
  const lim = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), rows = [];
  for (const [c, n] of mine) for (const d of stockNow(c)?.disc ?? []) if (d.date >= lim) rows.push({ n, ...d });
  rows.sort((a, b) => (a.date < b.date ? 1 : -1));
  const none = [...mine.keys()].filter((c) => !stockNow(c)).length;
  return `${rows.length ? `<ul class="aiss">${rows.slice(0, 20).map((d) => `<li class="t${d.tone}"><b>${esc(d.n)}</b> ${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a>` : esc(d.title)} <small>${esc(d.date)}</small></li>`).join('')}</ul>` : '<p>최근 30일 안에 눈여겨볼 공시가 없어요.</p>'}${src(`출처: 금융감독원 오픈DART. 유상증자·전환사채·최대주주 변경 같은 공시와 자사주·실적 공시만 골라요.${none ? ` ${none}종목은 국내 종목 자료가 없어 공시를 못 봐요(해외 주식 등).` : ''}`)}`;
}

// 오늘 게시판
export function today_(D, S) {
  top('<h1>오늘 게시판</h1>'); const real = L.flags(LG, L.view(LG)), pap = L.flags(LG, L.view(LG, 'paper')), todo = L.unreviewed(LG), rep = L.repeats(LG), name = (c) => D.zones.flatMap((z) => z.concepts).find((x) => x.id === c)?.name ?? c;
  return `<section class="lform"><h2 class="sh">내 장부</h2>${flagList(real)}<button class="btn sm" data-go="ledger:hold">장부실로</button></section>
  <section class="lform"><h2 class="sh">모의 계좌</h2>${flagList(pap)}<button class="btn sm" data-go="paper">모의 매매석으로</button></section>
  <section class="lform"><h2 class="sh">복기</h2><p>${todo.length ? `복기할 매매가 ${todo.length}개 있어요.` : '밀린 복기가 없어요.'}</p>${todo.length ? '<button class="btn sm" data-go="review">회의실로</button>' : ''}</section>
  <section class="lform"><h2 class="sh">오늘의 훈련</h2>${rep.length ? `<p>복기에서 두 번 이상 놓친 개념이에요.</p><div class="row">${rep.slice(0, 3).map((c) => `<button class="btn sm pri" data-drill="${esc(c)}">${esc(name(c))}</button>`).join('')}</div>` : '<p>반복된 실수가 아직 없어요. 훈련장에서 다음 구역을 이어 가요.</p>'}<button class="btn sm" data-go="home">훈련장으로</button></section>
  <section class="lform"><h2 class="sh">시장 분위기</h2>${moodHtml()}</section>
  <section class="lform"><h2 class="sh">내 종목 배당·증자 일정</h2>${rightsHtml()}</section>
  ${usHtml()}
  <section class="lform"><h2 class="sh">보유·관심 종목 새 공시</h2>${discHtml()}</section>`;
}

// 단추와 입력. main.js의 ACT에 합쳐진다
export function acts({ render, go }) {
  const back = (msg) => { save(); render(); if (msg) toast(msg); };
  loadMarket().then((ok) => { if (ok && document.querySelector('.adv-wait,.mkt-wait')) render(); }); loadExtra().then(() => { if (document.querySelector('.mkt-wait,.rvw')) render(); }); loadBacktest().then(() => { if (document.querySelector('.rvw')) render(); }); warm(render);
  const find = (k) => LG.holdings.find((h) => h.code === k || h.name === k) ?? (byName(k) || byCode(k) ? { code: (byName(k) || byCode(k))[0], name: (byName(k) || byCode(k))[1] } : null) ?? LG.watch.find((h) => h.code === k || h.name === k) ?? L.positions(LG.journal, true).find((h) => h.code === k || h.name === k);
  return {
    ...adviseActs({ get: () => LG, set: (x) => { LG = x; }, back, today }),
    lprice() { const k = val('pcode'), p = Number(val('pval')), d = val('pdate') || today(), h = find(k); if (!k || !(p > 0)) return toast('종목과 종가를 넣어 주세요.'); const code = h?.code ?? k; LG = { ...LG, prices: { ...LG.prices, [code]: { p, d } } }; back(`${h?.name ?? k} 시세 ${won(p)}원(${d}) 저장`); },
    lhold() { const name = val('hname'), qty = Number(val('hqty')), avg = Number(val('havg')); if (val('hcash')) LG = { ...LG, cash: Number(val('hcash')) }; if (!name || !(qty > 0) || !(avg > 0)) { if (val('hcash')) return back('현금 저장'); return toast('종목명, 수량, 평균 단가를 넣어 주세요.'); } const code = val('hcode') || byName(name)?.[0] || name; LG = { ...LG, holdings: [...LG.holdings.filter((h) => h.code !== code), { code, name, qty, avg, sector: val('hsector') || byCode(code)?.[3] || '', stop: Number(val('hstop')) || null, target: Number(val('htarget')) || null, thesis: val('hthesis'), date: today() }] }; back(`${name} 추가`); warm(render); },
    lexit() { const e = exits({ avg: Number(val('havg')), qty: Number(val('hqty')), px: pxNow(val('hcode')), last: byCode(val('hcode'))?.[4], stopPct: LG.rules.stopPct, capital: LG.profile?.capital ?? 0 }); if (!e) return toast('평균 단가를 먼저 넣어 주세요.'); $('#hstop').value = e.state === 'below' ? e.reStop : e.stop; $('#htarget').value = e.target; toast('제안한 손절가와 목표가를 넣었어요. 고쳐도 돼요'); },
    lshot() {
      const rows = [...document.querySelectorAll('[data-srow]')].map((li) => ({ i: Number(li.dataset.srow), on: li.querySelector('[data-s=on]').checked, name: li.querySelector('[data-s=name]').value.trim(), qty: Number(li.querySelector('[data-s=qty]').value), avg: Number(li.querySelector('[data-s=avg]').value.replace(/[,\s원]/g, '')) })).filter((r) => r.on);
      const bad = rows.find((r) => !r.name || !(r.qty > 0) || !(r.avg > 0)); if (bad) return toast(`${bad.name || '이름 없는 줄'}: 이름, 수량, 평균 단가를 확인해 주세요.`); if (!rows.length) return toast('넣을 종목을 골라 주세요.');
      const d = today(), groups = new Map(); // 같은 종목(다른 계좌)은 수량을 더하고 평균 단가는 수량으로 가중 평균한다
      for (const r of rows) { const x = byName(r.name), code = x?.[0] ?? r.name, src = shotRows[r.i] ?? {}, g = groups.get(code) ?? { code, name: x?.[1] ?? r.name, sector: x?.[3] ?? '', lots: [], value: 0, known: !!x }; g.lots.push({ qty: r.qty, avg: r.avg }); g.value += src.value && src.qty === r.qty ? src.value : 0; groups.set(code, g); }
      let hs = [...LG.holdings]; const prices = { ...LG.prices };
      if ($('#shotdrop')?.checked) hs = hs.filter((h) => groups.has(h.code));
      for (const g of groups.values()) {
        const qty = Math.round(g.lots.reduce((a, l) => a + l.qty, 0) * 1e6) / 1e6, avg = Math.round(g.lots.reduce((a, l) => a + l.qty * l.avg, 0) / qty * 100) / 100, old = hs.find((h) => h.code === g.code);
        hs = [...hs.filter((h) => h.code !== g.code), { ...(old ?? {}), code: g.code, name: g.name, qty, avg, sector: old?.sector || g.sector, date: d, thesis: old?.thesis ?? '', lots: g.lots.length > 1 ? g.lots : undefined, ...(old && old.avg === avg ? { stop: old.stop ?? null, target: old.target ?? null } : { stop: null, target: null }) }];
        if (!g.known && g.value > 0 && !prices[g.code]?.auto) prices[g.code] = { p: Math.round(g.value / qty * 100) / 100, d, cap: 1 }; // 자동 시세가 없는 종목은 캡처 때 평가금액으로 시세를 둔다
      }
      LG = { ...LG, holdings: hs, prices }; warmed = false; shotHTML = ''; shotRows = []; back(`${groups.size}종목을 보유 종목에 넣었어요`); warm(render);
    },
    lexport() { const blob = new Blob([L.pack(LG)], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `투자복기실_장부_${today().replaceAll('-', '')}.json`; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); toast('장부 파일을 만들었어요. 받은 파일을 PC로 옮겨 주세요.'); },
    ldel(b) { const c = b.dataset.code; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('sure'); return toast('한 번 더 누르면 지워요.'); } LG = { ...LG, holdings: LG.holdings.filter((h) => h.code !== c) }; back('지웠어요'); },
    lwatch() { const name = val('wname'); if (!name) return toast('종목명을 넣어 주세요.'); LG = { ...LG, watch: [...LG.watch, { code: val('wcode') || byName(name)?.[0] || name, name, thesis: val('wthesis'), cond: val('wcond'), added: today() }] }; back(`${name} 관심 종목 추가`); },
    lwdel(b) { LG = { ...LG, watch: LG.watch.filter((_, i) => i !== Number(b.dataset.i)) }; back('뺐어요'); },
    lrecord() { const r = L.record(LG, { name: val('jname'), code: val('jcode') || val('jname'), side: val('jside'), market: val('jmkt'), price: val('jprice'), qty: val('jqty'), date: val('jdate'), stop: val('jstop'), target: val('jtarget'), score: val('jscore'), why: val('jwhy') }, today()); if (r.err) return toast(r.err); LG = r.L; back('기록했어요'); },
    lrules() { const R = { ...LG.rules }; for (const k of ['riskPct', 'maxWeight', 'maxSector', 'stopPct', 'rebalMonths', 'minScore']) { const v = Number(val(`r_${k}`)); if (Number.isFinite(v) && v >= 0) R[k] = v; } const f = Number(val('r_fee')); if (f >= 0 && f < 1) R.fee = f / 100; R.check = R.check.map((c, i) => ({ ...c, on: !!$(`[data-rcheck="${i}"]`)?.checked })); LG = { ...LG, rules: R }; back('규칙을 저장했어요'); },
    lradd(b) { LG = { ...LG, rules: { ...LG.rules, added: LG.rules.added.filter((_, i) => i !== Number(b.dataset.i)) } }; back('뺐어요'); },
    lsize() { const s = L.size({ equity: Number(val('zeq')), riskPct: LG.rules.riskPct, entry: Number(val('zentry')), stop: Number(val('zstop')), maxWeight: LG.rules.maxWeight }); $('#zout').textContent = s ? `${won(s.shares)}주, ${won(s.amount)}원. 손절하면 ${won(s.risk)}원(계좌의 ${LG.rules.riskPct}% 이내)을 잃어요.${s.limit === 'weight' ? ` 비중 상한 ${LG.rules.maxWeight}%에 걸려 줄였어요.` : ''}` : '매수가보다 낮은 손절가와 계좌 평가액을 넣어 주세요.'; },
    ckpaper(b) { pre = { code: b.dataset.code, name: b.dataset.name, score: score() }; go('paper'); },
    ckreal(b) { go('ledger:log'); setTimeout(() => { const s = score(); if ($('#jcode')) { $('#jcode').value = b.dataset.code; $('#jname').value = b.dataset.name; $('#jscore').value = s; $('details.lform').open = true; } }, 0); },
    psize() { const eq = L.paperEquity(LG), s = L.size({ equity: eq, riskPct: LG.rules.riskPct, entry: Number(val('oprice')), stop: Number(val('ostop')), maxWeight: LG.rules.maxWeight }); if (!s) return void ($('#omsg').textContent = '종가와 그보다 낮은 손절가를 먼저 넣어 주세요.'); $('#oqty').value = s.shares; $('#omsg').textContent = `내 규칙(위험 ${LG.rules.riskPct}%, 비중 ${LG.rules.maxWeight}%)으로 ${won(s.shares)}주, ${won(s.amount)}원이에요.`; },
    pbuy() { const o = { side: 'buy', name: val('oname'), code: val('ocode') || val('oname'), market: val('omkt'), price: val('oprice'), date: val('odate'), qty: val('oqty'), stop: val('ostop'), target: val('otarget'), why: val('owhy'), score: val('oscore') }, r = L.order(LG, o, today()); if (r.err) return void ($('#omsg').textContent = r.err); LG = { ...r.L, prices: { ...r.L.prices, [o.code]: { p: Number(o.price), d: o.date || today() } } }; pre = {}; back(r.j.warn.length ? `모의 매수 완료. ${r.j.warn.join(' / ')}` : '모의 매수 완료'); },
    psell(b) { const c = b.dataset.code, p = Number(val(`sp_${c}`)), r = L.order(LG, { side: 'sell', code: c, name: b.dataset.name, price: p, qty: b.dataset.qty }, today()); if (r.err) return toast(r.err); LG = { ...r.L, prices: { ...r.L.prices, [c]: { p, d: today() } } }; back('모의 매도 완료. 회의실에 복기할 매매가 생겼어요'); },
    preset(b) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 모의 기록이 모두 지워져요'; return; } LG = { ...LG, journal: LG.journal.filter((j) => !j.paper), reviews: LG.reviews.filter((r) => !r.paper), paper: { start: 10_000_000, cash: 10_000_000 } }; back('모의 계좌를 처음으로 돌렸어요'); },
    rvsave(b) { const id = b.dataset.id, t = L.unreviewed(LG).find((x) => x.id === id); if (!t) return; const miss = [...document.querySelectorAll(`[data-rvm="${id}"]:checked`)].map((e) => e.value).filter(Boolean); LG = { ...LG, reviews: [...LG.reviews, { id, name: t.name, paper: t.paper, date: today(), thesis: Number(val(`rv_th_${id}`)), rule: val(`rv_ru_${id}`) === '1', exit: val(`rv_ex_${id}`), miss, change: val(`rv_ch_${id}`) }] }; back('복기를 저장했어요'); },
  };
}
const score = () => document.querySelectorAll('#cklist [data-ck]:checked').length;
const MK = { KOSPI: '코스피', KOSDAQ: '코스닥', KONEX: '코넥스' };
function fillFrom(id) { // 이름이나 코드를 넣으면 짝이 되는 칸을 채운다
  const nameId = AC[id] ? id : Object.keys(AC).find((k) => AC[k][0] === id); if (!nameId) return; const [cId, sId, mId, hId] = AC[nameId];
  const x = id === nameId ? byName(val(nameId)) : byCode(val(cId)); const h = $(`#${hId}`);
  if (!x) { if (h) h.textContent = names() && val(nameId).length >= 2 ? '목록에 없는 이름이에요. 코드는 직접 넣어 주세요.' : ''; return; }
  if (id === nameId) $(`#${cId}`).value = x[0]; else $(`#${nameId}`).value = x[1];
  if (sId) { $(`#${sId}`).value = x[3] ?? ''; $(`#${sId}`).placeholder = x[3] ? '' : '업종 자료 아직 없음'; }
  if (mId && $(`#${mId}`) && [...$(`#${mId}`).options].some((o) => o.value === x[2])) $(`#${mId}`).value = x[2];
  if (h) h.textContent = `${x[0]} · ${MK[x[2]] ?? x[2]} · 업종 ${x[3] ?? '자료 아직 없음'} · ${x[5]} 종가 ${won(x[4])}원`;
  if (nameId === 'hname') stockPx(x[0]).then(() => preview());
}
function preview() { // 수량·평균 단가를 넣으면 손절가·목표가를 바로 제안한다
  const box = $('#hexit'); if (!box) return; const avg = Number(val('havg')), code = val('hcode'), x = byCode(code);
  const e = exits({ avg, qty: Number(val('hqty')), px: pxNow(code), last: x?.[4], stopPct: LG.rules.stopPct, capital: LG.profile?.capital ?? 0 });
  if (!e) { box.hidden = true; return; } box.hidden = false;
  box.innerHTML = `<p><b>제안 손절가 ${won(e.stop)}원</b>(평균 단가 대비 -${e.pct}%) · <b>목표가 ${won(e.target)}원</b>(손절폭의 2배) <span class="tag warn">검증 전</span></p><p class="src">${esc(e.basis)}${e.loss ? ` · 손절하면 약 ${won(e.loss)}원 손실${e.lossPct ? `(총 투자금의 ${e.lossPct}%)` : ''}` : ''}</p>${e.note ? `<p class="${e.state === 'below' ? 'dn' : 'up'}">${esc(e.note)}</p>` : ''}<button class="btn sm" data-act="lexit">이 값으로 채우기</button>`;
}
export function onInput(e) { // 체크리스트 점수를 바로 보여 준다
  const id = e.target.id; if (AC[id] || Object.values(AC).some((a) => a[0] === id)) fillFrom(id); if (['hqty', 'havg', 'hcode', 'hname'].includes(id)) preview();
  if (e.target.matches('#cklist [data-ck]')) { const n = score(), all = document.querySelectorAll('#cklist [data-ck]').length; $('#ckscore').textContent = `${n} / ${all}점 · 내 기준 ${LG.rules.minScore}점${n < LG.rules.minScore ? ' 미달' : ''}`; }
}
export async function onFile(e, render) { // CSV 불러오기, 잔고 캡처 읽기
  if (e.target.id === 'shotin' && e.target.files?.length) {
    const fs = [...e.target.files]; e.target.value = ''; const put = (h) => { shotHTML = h; const b = $('#shotbox'); if (b) b.innerHTML = h; }, step = (t) => put(`<p class="src">${esc(t)}</p>`); // 읽는 동안 화면이 다시 그려져도 내용이 남게 따로 들고 있는다
    try {
      const N = await loadNames(), { readMany } = await import('./shot.js'), rows = await readMany(fs, N?.list ?? [], step); shotRows = rows;
      put(rows.length ? `<p>${fs.length}장에서 ${rows.length}줄을 읽었어요. 확인하고 틀린 곳은 고쳐 주세요. 넣기 전에는 아무것도 저장하지 않아요.${rows.some((x) => !x.code) ? ` 종목 목록에 없는 ${rows.filter((x) => !x.code).length}줄은 건너뛰게 해 뒀어요. 이름을 고치고 '넣기'를 고르면 함께 넣어요.` : ''}</p><ul class="srows">${rows.map((x, i) => `<li data-srow="${i}" class="${x.code ? '' : 'snone'}"><label class="son"><input type="checkbox" data-s="on"${x.code ? ' checked' : ''}> 넣기 <small>${fs.length > 1 ? `${x.shot + 1}번째 캡처` : ''}</small></label><label class="fld wide"><span>종목명 <small>${esc(x.code ?? '목록에 없음')}</small></span><input data-s="name" list="stocks" value="${esc(x.name)}"></label><div class="grid"><label class="fld"><span>수량</span><input data-s="qty" inputmode="decimal" value="${x.qty ?? ''}"></label><label class="fld"><span>평균 단가(원)${x.value ? ' · 계산값' : ''}</span><input data-s="avg" inputmode="decimal" value="${x.avg ?? ''}"></label></div>${x.value ? `<p class="src">평가금액 ${won(x.value)}원 · 손익 ${x.pl > 0 ? '+' : ''}${won(x.pl)}원${x.pct != null ? `(${x.pct}%)` : ''} → 평균 단가 = (평가금액 - 손익) ÷ 수량${x.checked ? ' · 수익률로 검산함' : ''}</p>` : ''}${x.group ? `<p class="src">같은 종목이 ${x.group.n}줄 있어요(다른 계좌로 보여요). 넣을 때 합쳐서 ${qtyFmt(x.group.qty)}주, 가중 평균 단가 ${won(x.group.avg)}원으로 넣어요.</p>` : ''}${x.sure.length ? `<p class="amiss">${esc(x.sure.join(' / '))}</p>` : ''}</li>`).join('')}</ul><label class="son"><input type="checkbox" id="shotdrop"> 캡처에 없는 기존 보유 종목은 지우기</label><button class="btn pri" data-act="lshot">확인한 종목 넣기</button><p class="src">글자 읽기는 틀릴 수 있어요. 특히 이름과 수량을 한 번 더 봐 주세요.</p>` : '<p>캡처에서 종목을 찾지 못했어요. 종목명, 수량, 평가금액이 한 화면에 보이게 다시 캡처해 주세요.</p>');
      stockList();
    } catch (err) { step(`읽지 못했어요. ${err?.message ?? ''}`); }
    return true;
  }
  if (e.target.id === 'ledgerin' && e.target.files?.[0]) {
    const r = L.unpack(await e.target.files[0].text()); e.target.value = ''; const m = $('#ledgermsg');
    if (r.err) { if (m) m.textContent = r.err; return true; }
    if (!confirm(`보유 ${r.n.hold}종목, 관심 ${r.n.watch}종목, 일지 ${r.n.journal}건으로 이 기기의 장부를 바꿀까요?`)) return true;
    LG = r.L; save(); render(); toast('장부를 불러왔어요'); return true;
  }
  if (e.target.id !== 'csvin' || !e.target.files?.[0]) return false; const r = L.parseCsv(await e.target.files[0].text());
  if (r.err) { $('#csvmsg').textContent = `${r.err}${r.head ? ` (찾은 열: ${r.head.join(', ')})` : ''}`; return true; }
  const d = today(), prices = { ...LG.prices }; for (const [c, p] of Object.entries(r.prices)) prices[c] = { p, d };
  LG = { ...LG, holdings: r.rows.map((h) => ({ ...h, date: d, ...(LG.holdings.find((x) => x.code === h.code) ? { thesis: LG.holdings.find((x) => x.code === h.code).thesis, stop: LG.holdings.find((x) => x.code === h.code).stop } : {}) })), prices }; save(); render(); toast(`${r.rows.length}종목을 불러왔어요. 시세 날짜는 오늘(${d})로 넣었어요`); return true;
}
// 훈련에서 놓친 신호를 내 규칙으로
export function addRule(t, c) { if (LG.rules.added.some((x) => x.t === t)) return false; LG = { ...LG, rules: { ...LG.rules, added: [...LG.rules.added, { t, c, at: today() }] } }; save(); return true; }
// 건물 단계(1~4)
export function levels(S) {
  const st = (n, a) => 1 + a.filter((v) => n >= v).length;
  const stars = Object.entries(S.star).filter(([k]) => !k.startsWith('b')).reduce((a, [, v]) => a + v, 0), bond = Object.values(S.bond).reduce((a, v) => a + v, 0);
  return { lab: st(bond, [60, 240, 600]), ledger: st(LG.holdings.length + LG.watch.length + LG.journal.filter((j) => !j.paper).length, [3, 10, 30]), arena: st(stars, [12, 36, 72]), floor: st(L.trips(LG.journal, true).length, [1, 5, 20]), review: st(LG.reviews.length, [1, 5, 20]), board: 2 };
}
export const flagCount = () => L.flags(LG, L.view(LG)).filter((f) => f.k !== 'price').length + L.flags(LG, L.view(LG, 'paper')).filter((f) => f.k !== 'price').length + L.unreviewed(LG).length;
