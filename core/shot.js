// 증권사 잔고 화면 캡처에서 읽은 글줄로 보유 종목(이름, 코드, 수량, 평균 단가)을 찾는다.
// 글자 읽기(OCR)는 기기 안에서 하고, 이 파일은 읽은 글줄만 다룬다. 계좌번호처럼 보이는 줄은 버리고 남기지 않는다.
// names: [[코드, 이름, 시장, 업종, 종가, 날짜], ...]

const ACCT = /(?<![\d,.])\d{2,6}\s?[-‐–]\s?\d{2,8}(\s?[-‐–]\s?\d{1,8})?(?![\d,.])/; // 계좌번호 모양(쉼표가 붙은 금액 '287,000 -43,500'은 제외)
const squash = (t) => t.replace(/\s+/g, '').replace(/[|·•]/g, '');
export const numOf = (t) => { // '49,8001'처럼 '원'을 숫자로 잘못 읽은 꼬리는 세 자리 묶음까지만 쓴다
  const u = String(t).replace(/(?<=\d)[oO](?=[\d,])/g, '0'), g = u.match(/-?\d{1,3}(,\d{3})+/), m = u.match(/-?\d+(\.\d+)?/);
  const hit = g && (!m || g.index <= m.index) ? g[0] : m?.[0]; return hit ? Number(hit.replace(/,/g, '')) : null;
};
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const LABEL = { qty: /(보유\s*수량|잔고\s*수량|수량|보유주식|주식수)/, avg: /(평균\s*단가|평균\s*매입가|매입\s*단가|매입가|평단가?|평균가|매수\s*평균|구매가|평균)/, price: /(현재가|현재\s*가격|시세)/ };

export function nameIndex(names) {
  const list = (names ?? []).filter((n) => n[1] && n[1].length >= 2).map((n) => ({ code: n[0], name: n[1], key: squash(n[1]), market: n[2], sector: n[3] ?? null, last: n[4] ?? null, date: n[5] ?? null }));
  list.sort((a, b) => b.key.length - a.key.length);
  return { list, byCode: new Map(list.map((x) => [x.code, x])), byName: new Map(list.map((x) => [x.key, x])) };
}

// 한 줄에서 종목 이름 찾기: 긴 이름부터, 한 글자 틀린 것까지 받아 준다(OCR이 가끔 한 글자를 잘못 읽는다)
function findName(line, ix) {
  const s = squash(line); if (s.length < 2) return null;
  const code = s.match(/(?<!\d)\d{6}(?!\d)/); if (code && ix.byCode.has(code[0])) return ix.byCode.get(code[0]);
  const headTok = squash(String(line).trim().split(/\s{2,}|\s(?=[+\-]?\d[\d,]*(\s|$))/)[0]).replace(/[\d,.%+\-]+$/, '');
  for (const x of ix.list) if (s.includes(x.key) && x.key.length >= headTok.length * 0.8) return x; // 이름 일부만 겹치는 다른 종목('…하이닉스' 속 '이닉스')은 받지 않는다
  // 영문이 섞인 이름(SK하이닉스, HD현대)은 OCR이 '5하이닉스'처럼 읽기도 해서, 첫 낱말을 가장 가까운 이름 하나에 맞춘다
  const head = squash(String(line).trim().split(/\s{2,}|\s(?=[+\-]?\d[\d,]*(\s|$))/)[0]).replace(/[\d,.%+\-]+$/, ''); if (head.length < 3 || /^[\d,.\s%+\-원주]+$/.test(head)) return null;
  let best = null, bd = 9, tie = false;
  for (const x of ix.list) { if (x.key.length < 3 || Math.abs(x.key.length - head.length) > 2) continue; const d = lev(head, x.key); if (d < bd) { bd = d; best = x; tie = false; } else if (d === bd) tie = true; }
  if (!best || tie || bd > Math.min(2, Math.floor(best.key.length / 3))) return null;
  return { ...best, guess: true };
}

// 표 모양(머리줄에 수량·평균 단가 같은 칸 이름이 한 줄로 있는 화면)이면 칸 순서를 기억한다
function header(lines) {
  for (const l of lines) { const cols = []; let rest = l; for (;;) { let hit = null; for (const [k, re] of Object.entries(LABEL)) { const m = rest.match(re); if (m && (!hit || m.index < hit.i)) hit = { k, i: m.index, len: m[0].length }; } const etc = rest.match(/(평가\s*금액|평가\s*손익|손익|수익률|매입\s*금액|평가금)/); if (etc && (!hit || etc.index < hit.i)) hit = { k: 'etc', i: etc.index, len: etc[0].length }; if (!hit) break; cols.push(hit.k); rest = rest.slice(hit.i + hit.len); } if (cols.filter((c) => c !== 'etc').length >= 2) return cols; }
  return null;
}

export function parseHoldings(lines, names) {
  const ix = Array.isArray(names) ? nameIndex(names) : names, clean = lines.map((l) => String(l).trim()).filter(Boolean).filter((l) => !ACCT.test(l) || /주|원|%/.test(l.replace(ACCT, ''))).map((l) => l.replace(ACCT, ' '));
  const cols = header(clean), blocks = [];
  clean.forEach((l, i) => { const x = findName(l, ix); if (x && !blocks.some((b) => b.x.code === x.code)) blocks.push({ x, i }); });
  const rows = blocks.map((b, k) => {
    const end = k + 1 < blocks.length ? blocks[k + 1].i : Math.min(clean.length, b.i + 8), part = clean.slice(b.i, end), text = part.join(' '), r = { code: b.x.code, name: b.x.name, market: b.x.market, sector: b.x.sector, qty: null, avg: null, price: null, sure: [] };
    const after = (re) => { for (let j = 0; j < part.length; j++) { const m = part[j].match(re); if (!m) continue; const tail = part[j].slice(m.index + m[0].length), n = numOf(tail) ?? numOf(part[j + 1] ?? ''); if (n !== null) return n; } return null; };
    r.qty = after(LABEL.qty); r.avg = after(LABEL.avg); r.price = after(LABEL.price);
    if (r.qty === null) { const m = text.match(/(\d[\d,]*)\s*주(?!당)/); if (m) r.qty = Number(m[1].replace(/,/g, '')); }
    if (cols && (r.qty === null || r.avg === null)) { // 표 모양: 이름 다음 숫자들을 칸 순서대로 맞춘다
      const toks = text.slice(text.indexOf(squash(b.x.name).slice(-1)) + 1).match(/[+\-]?\d[\d,]*(\.\d+)?\s*%?/g) ?? [], nums = toks.map((t) => t.trim()).filter((t) => !/^0?\d{6}$/.test(t.replace(/[+\-,%\s]/g, '')) || t.includes(','));
      cols.forEach((c, j) => { const t = nums[j]; if (!t || t.endsWith('%')) return; if (c === 'qty' && r.qty === null) r.qty = numOf(t); if (c === 'avg' && r.avg === null) r.avg = numOf(t); if (c === 'price' && r.price === null) r.price = numOf(t); });
    }
    if (r.qty !== null && !(Number.isInteger(r.qty) && r.qty > 0)) r.qty = null;
    if (r.avg !== null && !(r.avg > 0)) r.avg = null;
    if (r.avg && b.x.last && (r.avg > b.x.last * 5 || r.avg < b.x.last / 5)) { r.sure.push('평균 단가가 최근 종가와 너무 달라요'); }
    if (b.x.guess) r.sure.push('이름을 비슷한 글자로 추정했어요');
    if (r.qty === null) r.sure.push('수량을 못 읽었어요'); if (r.avg === null) r.sure.push('평균 단가를 못 읽었어요');
    return r;
  });
  return { rows, header: cols, lines: clean.length };
}

// 한글은 자모로 풀고, OCR이 자주 헷갈리는 글자(I·l·|·1, O·0, S·5, B·8)는 같은 글자로 본다
const CON = { l: 'I', '|': 'I', '!': 'I', '1': 'I', i: 'I', o: 'O', '0': 'O', s: 'S', '5': 'S', '8': 'B', '6': 'G', z: 'Z', '2': 'Z' };
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
export function canon(t) {
  let o = ''; for (const ch of String(t).replace(/\s+/g, '')) { const c = ch.charCodeAt(0) - 0xac00; if (c >= 0 && c < 11172) { o += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + (c % 28 ? JONG[c % 28] : ''); } else o += CON[ch] ?? CON[ch.toLowerCase()] ?? ch.toUpperCase(); }
  return o;
}
const odd = (t) => (String(t).match(/[^가-힣A-Za-z0-9 &.\-]/g) ?? []).length;
// 읽은 이름 후보 여러 개를 목록의 이름 하나에 맞춘다. 비슷한 이름이 둘 이상이거나 많이 다르면 맞추지 않고 읽은 글자를 그대로 쓴다
export function snapName(cands, ix) {
  const cs = cands.map((t) => String(t ?? '').trim()).filter(Boolean); let best = null, bd = 9, second = 9;
  for (const t of cs) {
    const ct = canon(t); if (ct.length < 2) continue; const exact = ix.byName.get(squash(t)); if (exact) return { x: exact, guess: false, text: exact.name };
    for (const x of ix.list) { const ck = x.ckey ?? (x.ckey = canon(x.name)); if (Math.abs(ck.length - ct.length) > Math.max(2, ct.length * 0.3)) continue; const d = lev(ct, ck) / Math.max(ck.length, ct.length); if (d < bd) { second = bd; bd = d; best = x; } else if (d < second && x !== best) second = d; }
  }
  const text = [...cs].sort((a, b) => odd(a) - odd(b))[0] ?? '';
  if (best && bd <= 0.26 && second - bd >= 0.08) return { x: best, guess: bd > 0, text: best.name };
  return { x: null, guess: false, text: text.replace(/[|\]\[{}!]/g, '').replace(/\s{2,}/g, ' ') };
}
