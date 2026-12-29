// 장부 화면: 보유·관심·일지·규칙, 매수 전 점검, 모의 매매소, 복기실, 오늘 게시판.
// 계산은 core/ledger.js가 하고, 이 파일은 그리기와 입력만 맡는다. 장부는 이 기기의 브라우저에만 저장한다.
import { $, esc, icon, top, toast } from './ui.js';
import * as L from '../core/ledger.js';
import { advise, adviseActs, loadMarket } from './advise.js';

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
const flagList = (f) => (f.length ? `<ul class="flags">${f.map((x) => `<li class="fl-${x.k}">${icon(x.k === 'price' ? 'bulb' : 'flag')}${esc(x.t)}</li>`).join('')}</ul>` : '<p class="ok-line">내 규칙을 넘은 종목이 없어요.</p>');

// 장부 타워
export function ledger(D, S, v = 'advise') {
  top('<h1>장부 타워</h1>'); return `${tabs(v)}${v === 'advise' ? advise(LG) : ({ hold, watch, log, rules })[v]?.() ?? hold()}`;
}
function hold() {
  const V = L.view(LG), f = L.flags(LG, V), dates = [...new Set(V.rows.map((r) => r.asof).filter(Boolean))].sort();
  return `<section class="lsum"><div><small>평가 합계</small><b>${won(V.total)}원</b></div><div><small>현금</small><b>${won(V.cash)}원</b></div><div><small>종목</small><b>${V.rows.length}</b></div></section>
  ${flagList(f)}
  ${V.rows.length ? `<div class="scroll"><table class="ltab"><thead><tr><th class="name">종목</th><th>수량</th><th>평균 단가</th><th>시세</th><th>손익</th><th>비중</th><th></th></tr></thead><tbody>${V.rows.map((r) => `<tr><td class="name"><b>${esc(r.name)}</b><small>${esc(r.code)}${r.sector ? ` · ${esc(r.sector)}` : ''}</small></td><td>${won(r.qty)}</td><td>${won(r.avg)}</td><td>${r.price ? `${won(r.price)}<small>${esc(r.asof)}</small>` : '<small>미입력</small>'}</td><td class="${r.pl > 0 ? 'up' : r.pl < 0 ? 'dn' : ''}">${pct(r.pl)}</td><td>${(r.weight * 100).toFixed(1)}%</td><td><button class="btn sm" data-go="check:${esc(r.code)}">점검</button><button class="btn sm danger" data-act="ldel" data-code="${esc(r.code)}" aria-label="${esc(r.name)} 지우기">${icon('close')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">아직 보유 종목이 없어요. 아래에서 직접 넣거나 CSV를 불러오세요.</p>'}
  ${dates.length ? src(`시세: 직접 입력한 종가(${dates[0]}${dates.length > 1 ? ` ~ ${dates.at(-1)}` : ''})`) : ''}
  <details class="lform" open><summary>시세 넣기</summary><div class="grid">${field('pcode', '종목코드 또는 이름')}${field('pval', '종가(원)', '', 'number')}${field('pdate', '날짜', today(), 'date')}</div><button class="btn pri" data-act="lprice">시세 저장</button></details>
  <details class="lform"><summary>종목 추가</summary><div class="grid">${field('hname', '종목명')}${field('hcode', '종목코드')}${field('hqty', '수량', '', 'number')}${field('havg', '평균 단가(원)', '', 'number')}${field('hsector', '업종')}${field('hstop', '손절가(원)', '', 'number')}${field('htarget', '목표가(원)', '', 'number')}${field('hcash', '계좌 현금(원)', LG.cash ?? '', 'number')}</div><label class="fld wide"><span>투자 논리 한 줄</span><input id="hthesis"></label><button class="btn pri" data-act="lhold">추가</button></details>
  <details class="lform"><summary>CSV 불러오기(스케일2)</summary><p>열 이름에 종목명, 보유수량, 평균단가가 있으면 읽어요. 종목코드, 현재가, 업종 열도 있으면 함께 넣어요. 파일은 이 기기 밖으로 나가지 않아요.</p><input id="csvin" type="file" accept=".csv,text/csv"><p id="csvmsg" class="src"></p></details>`;
}
function watch() {
  return `${LG.watch.length ? `<ul class="cards">${LG.watch.map((w, i) => `<li class="lcard"><h3>${esc(w.name)} <small>${esc(w.code)}</small></h3><p>${esc(w.thesis)}</p>${w.cond ? `<p class="lcond">${icon('flag')}매수 검토 조건: ${esc(w.cond)}</p>` : ''}<p class="src">추가 ${esc(w.added)}</p><div class="row"><button class="btn sm pri" data-go="check:${esc(w.code)}">매수 전 점검</button><button class="btn sm danger" data-act="lwdel" data-i="${i}">빼기</button></div></li>`).join('')}</ul>` : '<p class="empty">관심 종목이 없어요. 사기 전에 이유와 조건을 먼저 적어 두는 곳이에요.</p>'}
  <details class="lform" open><summary>관심 종목 추가</summary><div class="grid">${field('wname', '종목명')}${field('wcode', '종목코드')}</div><label class="fld wide"><span>투자 논리(왜 관심이 있나)</span><input id="wthesis"></label><label class="fld wide"><span>매수 검토 조건(예: PER 10배 이하, 다음 실적 공시 뒤)</span><input id="wcond"></label><button class="btn pri" data-act="lwatch">추가</button></details>`;
}
function log() {
  const J = [...LG.journal].sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n);
  return `${J.length ? `<ul class="jlist">${J.map((j) => `<li class="${j.side}"><span class="tag ${j.paper ? 'paper' : 'real'}">${j.paper ? '모의' : '실제'}</span><b>${esc(j.date)} ${esc(j.name)} ${j.side === 'buy' ? '매수' : '매도'}</b><span>${won(j.price)}원 × ${won(j.qty)}주 · 비용 ${won((j.fee ?? 0) + (j.tax ?? 0))}원</span>${j.why ? `<small>근거: ${esc(j.why)}</small>` : ''}${j.stop ? `<small>손절 ${won(j.stop)} · 목표 ${won(j.target)}${j.score !== null && j.score !== undefined ? ` · 체크리스트 ${j.score}점` : ''}</small>` : ''}${j.warn?.length ? `<small class="warn">${j.warn.map(esc).join(' / ')}</small>` : ''}</li>`).join('')}</ul>` : '<p class="empty">아직 기록이 없어요.</p>'}
  <details class="lform"><summary>실제 매매 기록하기</summary><div class="grid">${field('jname', '종목명')}${field('jcode', '종목코드')}<label class="fld"><span>구분</span><select id="jside"><option value="buy">매수</option><option value="sell">매도</option></select></label><label class="fld"><span>시장</span><select id="jmkt"><option>KOSPI</option><option>KOSDAQ</option><option>KONEX</option></select></label>${field('jprice', '체결가(원)', '', 'number')}${field('jqty', '수량', '', 'number')}${field('jdate', '날짜', today(), 'date')}${field('jstop', '손절가(원)', '', 'number')}${field('jtarget', '목표가(원)', '', 'number')}${field('jscore', '체크리스트 점수', '', 'number')}</div><label class="fld wide"><span>근거</span><input id="jwhy"></label><button class="btn pri" data-act="lrecord">기록</button>${src(`비용은 수수료 ${(LG.rules.fee * 100).toFixed(3)}%와 증권거래세로 계산해요. ${L.TAX_ASOF}`)}</details>`;
}
function rules() {
  const R = LG.rules, num = (k, n, u) => field(`r_${k}`, `${n}${u ? ` (${u})` : ''}`, R[k], 'number', 'step="any"');
  return `<section class="lform"><h2 class="sh">돈을 지키는 숫자</h2><div class="grid">${num('riskPct', '한 번에 잃어도 되는 비율', '계좌 %')}${num('maxWeight', '한 종목 비중 상한', '%')}${num('maxSector', '한 업종 비중 상한', '%')}${num('stopPct', '기본 손절폭', '평균 단가 대비 %')}${num('rebalMonths', '리밸런싱 주기', '개월')}${num('minScore', '체크리스트 최소 점수', '12점 만점')}${field('r_fee', '위탁수수료율(%)', (R.fee * 100).toFixed(4), 'number', 'step="any"')}</div><button class="btn pri" data-act="lrules">규칙 저장</button></section>
  <section class="lform"><h2 class="sh">매수 전 체크리스트</h2><ul class="ck">${R.check.map((c, i) => `<li><label><input type="checkbox" data-rcheck="${i}" ${c.on ? 'checked' : ''}> ${esc(c.t)}</label></li>`).join('')}${R.added.map((c, i) => `<li class="added"><label><input type="checkbox" checked disabled> ${esc(c.t)}</label><small>훈련에서 추가 · ${esc(c.at)}</small><button class="btn sm danger" data-act="lradd" data-i="${i}">빼기</button></li>`).join('')}</ul><p class="src">훈련장에서 자주 놓친 신호를 '내 규칙에 추가'하면 여기에 들어와요.</p></section>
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
  top('<h1>모의 매매소</h1>'); const V = L.view(LG, 'paper'), T = L.trips(LG.journal, true), st = L.stats(T, LG.paper.start), ret = V.total / LG.paper.start - 1;
  return `<section class="lsum"><div><small>모의 평가액</small><b>${won(V.total)}원</b></div><div><small>현금</small><b>${won(V.cash)}원</b></div><div><small>수익률</small><b class="${ret > 0 ? 'up' : ret < 0 ? 'dn' : ''}">${pct(ret)}</b></div></section>
  ${flagList(L.flags(LG, V))}
  ${V.rows.length ? `<ul class="cards">${V.rows.map((r) => `<li class="lcard"><h3>${esc(r.name)} <small>${esc(r.code)}</small></h3><p>${won(r.qty)}주 · 평균 ${won(r.avg)}원 · 시세 ${r.price ? `${won(r.price)}원(${esc(r.asof)})` : '미입력'} · ${pct(r.pl)}</p><p class="src">손절 ${won(r.stop)} · 목표 ${won(r.target)}</p><div class="row">${field(`sp_${esc(r.code)}`, '매도가(원)', r.price ?? '', 'number')}<button class="btn sm" data-act="psell" data-code="${esc(r.code)}" data-name="${esc(r.name)}" data-qty="${r.qty}">전량 매도</button></div></li>`).join('')}</ul>` : ''}
  <section class="lform"><h2 class="sh">주문</h2><div class="grid">${field('oname', '종목명', pre.name ?? '')}${field('ocode', '종목코드', pre.code ?? '')}<label class="fld"><span>시장</span><select id="omkt"><option>KOSPI</option><option>KOSDAQ</option><option>KONEX</option></select></label>${field('oprice', '종가(원)', '', 'number')}${field('odate', '종가 날짜', today(), 'date')}${field('ostop', '손절가(원)', '', 'number')}${field('otarget', '목표가(원)', '', 'number')}${field('oqty', '수량', '', 'number')}${field('oscore', '체크리스트 점수', pre.score ?? '', 'number')}</div><label class="fld wide"><span>매수 근거(틀렸다고 볼 조건까지)</span><input id="owhy"></label><div class="row"><button class="btn" data-act="psize">수량 계산(내 규칙)</button><button class="btn pri" data-act="pbuy">모의 매수</button></div><p id="omsg" class="calc-out"></p>${src(`체결은 입력한 종가로 하고 수수료와 증권거래세를 빼요. ${L.TAX_ASOF}`)}</section>
  ${st ? `<section class="lform"><h2 class="sh">모의 성과</h2>${statRows(st)}</section>` : ''}
  <p class="src">가상 현금 ${won(LG.paper.start)}원으로 시작했어요. <button class="btn sm danger" data-act="preset">모의 계좌 처음부터</button></p>`;
}
const statRows = (s) => `<dl class="nums">${[['매매', `${s.n}번`], ['승률', `${(s.winRate * 100).toFixed(0)}%`], ['손익비', s.payoff ? s.payoff.toFixed(2) : '-'], ['기대값', s.expectR !== null ? `${s.expectR.toFixed(2)}R` : '-'], ['손익', `${won(s.pnl)}원`], ['최대 낙폭', pct(s.mdd)]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

// 복기실
export function review() {
  top('<h1>복기실</h1>'); const todo = L.unreviewed(LG), done = [...LG.reviews].reverse(), R = L.stats(L.trips(LG.journal, false)), P = L.stats(L.trips(LG.journal, true), LG.paper.start), miss = [...LG.rules.check, ...LG.rules.added];
  return `${todo.length ? `<h2 class="sh">복기할 매매 ${todo.length}</h2>${todo.map((t) => `<section class="lcard rv"><h3><span class="tag ${t.paper ? 'paper' : 'real'}">${t.paper ? '모의' : '실제'}</span>${esc(t.name)} <small>${esc(t.start)} ~ ${esc(t.end)}</small></h3><p>${won(t.entry)}원 → ${won(t.exit)}원 · ${pct(t.ret)} · ${won(t.pnl)}원${t.r !== null ? ` · ${t.r.toFixed(2)}R` : ''}</p>${t.why ? `<p class="src">처음 근거: ${esc(t.why)}</p>` : ''}
    <div class="grid"><label class="fld"><span>처음 근거가 맞았나</span><select id="rv_th_${t.id}"><option value="1">맞았다</option><option value="0">틀렸다</option><option value="2">아직 모른다</option></select></label><label class="fld"><span>내 규칙을 지켰나</span><select id="rv_ru_${t.id}"><option value="1">지켰다</option><option value="0">어겼다</option></select></label><label class="fld"><span>어디서 끝났나</span><select id="rv_ex_${t.id}"><option value="stop">손절가</option><option value="target">목표가</option><option value="other">그 밖</option></select></label></div>
    <p class="src">다시 보니 놓친 신호</p><ul class="ck">${miss.map((c, i) => `<li><label><input type="checkbox" data-rvm="${t.id}" value="${esc(c.c ?? '')}"> ${esc(c.t)}</label></li>`).join('')}</ul><label class="fld wide"><span>다음에 바꿀 한 가지</span><input id="rv_ch_${t.id}"></label><button class="btn pri" data-act="rvsave" data-id="${t.id}">복기 저장</button></section>`).join('')}` : '<p class="empty">복기할 매매가 없어요. 매매가 끝나면(보유 수량이 0이 되면) 여기에 나와요.</p>'}
  ${R ? `<section class="lform"><h2 class="sh">실제 매매 집계</h2>${statRows(R)}</section>` : ''}${P ? `<section class="lform"><h2 class="sh">모의 매매 집계</h2>${statRows(P)}</section>` : ''}
  ${done.length ? `<h2 class="sh">쓴 복기</h2><ul class="jlist">${done.slice(0, 20).map((r) => `<li><b>${esc(r.date)} ${esc(r.name)}</b><span>근거 ${['틀림', '맞음', '모름'][r.thesis]} · 규칙 ${r.rule ? '지킴' : '어김'} · ${({ stop: '손절가', target: '목표가', other: '그 밖' })[r.exit]}</span>${r.change ? `<small>다음엔: ${esc(r.change)}</small>` : ''}</li>`).join('')}</ul>` : ''}`;
}

// 오늘 게시판
export function today_(D, S) {
  top('<h1>오늘 게시판</h1>'); const real = L.flags(LG, L.view(LG)), pap = L.flags(LG, L.view(LG, 'paper')), todo = L.unreviewed(LG), rep = L.repeats(LG), name = (c) => D.zones.flatMap((z) => z.concepts).find((x) => x.id === c)?.name ?? c;
  return `<section class="lform"><h2 class="sh">내 장부</h2>${flagList(real)}<button class="btn sm" data-go="ledger:hold">장부 타워로</button></section>
  <section class="lform"><h2 class="sh">모의 계좌</h2>${flagList(pap)}<button class="btn sm" data-go="paper">모의 매매소로</button></section>
  <section class="lform"><h2 class="sh">복기</h2><p>${todo.length ? `복기할 매매가 ${todo.length}개 있어요.` : '밀린 복기가 없어요.'}</p>${todo.length ? '<button class="btn sm" data-go="review">복기실로</button>' : ''}</section>
  <section class="lform"><h2 class="sh">오늘의 훈련</h2>${rep.length ? `<p>복기에서 두 번 이상 놓친 개념이에요.</p><div class="row">${rep.slice(0, 3).map((c) => `<button class="btn sm pri" data-drill="${esc(c)}">${esc(name(c))}</button>`).join('')}</div>` : '<p>반복된 실수가 아직 없어요. 훈련장에서 다음 구역을 이어 가요.</p>'}<button class="btn sm" data-go="home">훈련장으로</button></section>
  <section class="lform"><h2 class="sh">관심 종목 새 공시</h2><p>공시 자동 확인은 저장소에 DART 인증키를 넣은 뒤 켜져요. 지금은 관심 종목 ${LG.watch.length}개의 조건만 보여요.</p>${LG.watch.filter((w) => w.cond).map((w) => `<p class="lcond">${esc(w.name)}: ${esc(w.cond)}</p>`).join('')}</section>`;
}

// 단추와 입력. main.js의 ACT에 합쳐진다
export function acts({ render, go }) {
  const back = (msg) => { save(); render(); if (msg) toast(msg); };
  loadMarket().then((ok) => { if (ok && document.querySelector('.adv-wait')) render(); });
  const find = (k) => LG.holdings.find((h) => h.code === k || h.name === k) ?? LG.watch.find((h) => h.code === k || h.name === k) ?? L.positions(LG.journal, true).find((h) => h.code === k || h.name === k);
  return {
    ...adviseActs({ get: () => LG, set: (x) => { LG = x; }, back, today }),
    lprice() { const k = val('pcode'), p = Number(val('pval')), d = val('pdate') || today(), h = find(k); if (!k || !(p > 0)) return toast('종목과 종가를 넣어 주세요.'); const code = h?.code ?? k; LG = { ...LG, prices: { ...LG.prices, [code]: { p, d } } }; back(`${h?.name ?? k} 시세 ${won(p)}원(${d}) 저장`); },
    lhold() { const name = val('hname'), qty = Number(val('hqty')), avg = Number(val('havg')); if (val('hcash')) LG = { ...LG, cash: Number(val('hcash')) }; if (!name || !(qty > 0) || !(avg > 0)) { if (val('hcash')) return back('현금 저장'); return toast('종목명, 수량, 평균 단가를 넣어 주세요.'); } const code = val('hcode') || name; LG = { ...LG, holdings: [...LG.holdings.filter((h) => h.code !== code), { code, name, qty, avg, sector: val('hsector'), stop: Number(val('hstop')) || null, target: Number(val('htarget')) || null, thesis: val('hthesis'), date: today() }] }; back(`${name} 추가`); },
    ldel(b) { const c = b.dataset.code; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.classList.add('sure'); return toast('한 번 더 누르면 지워요.'); } LG = { ...LG, holdings: LG.holdings.filter((h) => h.code !== c) }; back('지웠어요'); },
    lwatch() { const name = val('wname'); if (!name) return toast('종목명을 넣어 주세요.'); LG = { ...LG, watch: [...LG.watch, { code: val('wcode') || name, name, thesis: val('wthesis'), cond: val('wcond'), added: today() }] }; back(`${name} 관심 종목 추가`); },
    lwdel(b) { LG = { ...LG, watch: LG.watch.filter((_, i) => i !== Number(b.dataset.i)) }; back('뺐어요'); },
    lrecord() { const r = L.record(LG, { name: val('jname'), code: val('jcode') || val('jname'), side: val('jside'), market: val('jmkt'), price: val('jprice'), qty: val('jqty'), date: val('jdate'), stop: val('jstop'), target: val('jtarget'), score: val('jscore'), why: val('jwhy') }, today()); if (r.err) return toast(r.err); LG = r.L; back('기록했어요'); },
    lrules() { const R = { ...LG.rules }; for (const k of ['riskPct', 'maxWeight', 'maxSector', 'stopPct', 'rebalMonths', 'minScore']) { const v = Number(val(`r_${k}`)); if (Number.isFinite(v) && v >= 0) R[k] = v; } const f = Number(val('r_fee')); if (f >= 0 && f < 1) R.fee = f / 100; R.check = R.check.map((c, i) => ({ ...c, on: !!$(`[data-rcheck="${i}"]`)?.checked })); LG = { ...LG, rules: R }; back('규칙을 저장했어요'); },
    lradd(b) { LG = { ...LG, rules: { ...LG.rules, added: LG.rules.added.filter((_, i) => i !== Number(b.dataset.i)) } }; back('뺐어요'); },
    lsize() { const s = L.size({ equity: Number(val('zeq')), riskPct: LG.rules.riskPct, entry: Number(val('zentry')), stop: Number(val('zstop')), maxWeight: LG.rules.maxWeight }); $('#zout').textContent = s ? `${won(s.shares)}주, ${won(s.amount)}원. 손절하면 ${won(s.risk)}원(계좌의 ${LG.rules.riskPct}% 이내)을 잃어요.${s.limit === 'weight' ? ` 비중 상한 ${LG.rules.maxWeight}%에 걸려 줄였어요.` : ''}` : '매수가보다 낮은 손절가와 계좌 평가액을 넣어 주세요.'; },
    ckpaper(b) { pre = { code: b.dataset.code, name: b.dataset.name, score: score() }; go('paper'); },
    ckreal(b) { go('ledger:log'); setTimeout(() => { const s = score(); if ($('#jcode')) { $('#jcode').value = b.dataset.code; $('#jname').value = b.dataset.name; $('#jscore').value = s; $('details.lform').open = true; } }, 0); },
    psize() { const eq = L.paperEquity(LG), s = L.size({ equity: eq, riskPct: LG.rules.riskPct, entry: Number(val('oprice')), stop: Number(val('ostop')), maxWeight: LG.rules.maxWeight }); if (!s) return void ($('#omsg').textContent = '종가와 그보다 낮은 손절가를 먼저 넣어 주세요.'); $('#oqty').value = s.shares; $('#omsg').textContent = `내 규칙(위험 ${LG.rules.riskPct}%, 비중 ${LG.rules.maxWeight}%)으로 ${won(s.shares)}주, ${won(s.amount)}원이에요.`; },
    pbuy() { const o = { side: 'buy', name: val('oname'), code: val('ocode') || val('oname'), market: val('omkt'), price: val('oprice'), date: val('odate'), qty: val('oqty'), stop: val('ostop'), target: val('otarget'), why: val('owhy'), score: val('oscore') }, r = L.order(LG, o, today()); if (r.err) return void ($('#omsg').textContent = r.err); LG = { ...r.L, prices: { ...r.L.prices, [o.code]: { p: Number(o.price), d: o.date || today() } } }; pre = {}; back(r.j.warn.length ? `모의 매수 완료. ${r.j.warn.join(' / ')}` : '모의 매수 완료'); },
    psell(b) { const c = b.dataset.code, p = Number(val(`sp_${c}`)), r = L.order(LG, { side: 'sell', code: c, name: b.dataset.name, price: p, qty: b.dataset.qty }, today()); if (r.err) return toast(r.err); LG = { ...r.L, prices: { ...r.L.prices, [c]: { p, d: today() } } }; back('모의 매도 완료. 복기실에 복기할 매매가 생겼어요'); },
    preset(b) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '한 번 더 누르면 모의 기록이 모두 지워져요'; return; } LG = { ...LG, journal: LG.journal.filter((j) => !j.paper), reviews: LG.reviews.filter((r) => !r.paper), paper: { start: 10_000_000, cash: 10_000_000 } }; back('모의 계좌를 처음으로 돌렸어요'); },
    rvsave(b) { const id = b.dataset.id, t = L.unreviewed(LG).find((x) => x.id === id); if (!t) return; const miss = [...document.querySelectorAll(`[data-rvm="${id}"]:checked`)].map((e) => e.value).filter(Boolean); LG = { ...LG, reviews: [...LG.reviews, { id, name: t.name, paper: t.paper, date: today(), thesis: Number(val(`rv_th_${id}`)), rule: val(`rv_ru_${id}`) === '1', exit: val(`rv_ex_${id}`), miss, change: val(`rv_ch_${id}`) }] }; back('복기를 저장했어요'); },
  };
}
const score = () => document.querySelectorAll('#cklist [data-ck]:checked').length;
export function onInput(e) { // 체크리스트 점수를 바로 보여 준다
  if (e.target.matches('#cklist [data-ck]')) { const n = score(), all = document.querySelectorAll('#cklist [data-ck]').length; $('#ckscore').textContent = `${n} / ${all}점 · 내 기준 ${LG.rules.minScore}점${n < LG.rules.minScore ? ' 미달' : ''}`; }
}
export async function onFile(e, render) { // CSV 불러오기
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
