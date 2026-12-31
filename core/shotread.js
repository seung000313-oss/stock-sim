// 잔고 캡처 읽기 순서. 화면 그리기(canvas)와 글자 읽기(ocr)는 밖에서 넣어 준다(휴대폰 브라우저와 시험용 node가 같은 순서를 쓴다).
// 토스증권 잔고 목록처럼 '왼쪽 이름·수량, 오른쪽 평가금액·손익' 모양이면 칸마다 따로 읽고 손익과 수익률로 검산한다.
// 그 밖의 화면은 글줄을 통째로 읽어 core/shot.js의 parseHoldings로 넘긴다.
// deps: { make(w, h) → canvas, ocr(canvas, { psm, lang, white }) → { text, words: [{ text, bbox }], conf } }
import { parseHoldings, nameIndex, snapName, numOf } from './shot.js';

const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// 어두운 화면은 뒤집고, 색 글씨(파랑·빨강 손익)도 진하게 나오도록 가장 밝은 채널을 쓴다
export function prep(src, make) {
  const W = src.width, H = src.height, c = make(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
  const id = g.getImageData(0, 0, W, H), d = id.data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 97) { sum += Math.max(d[i], d[i + 1], d[i + 2]); n++; }
  const dark = sum / n < 110;
  for (let i = 0; i < d.length; i += 4) {
    const v = dark ? 255 - clamp(((Math.max(d[i], d[i + 1], d[i + 2]) - 40) * 255) / 150) : clamp(((Math.min(d[i], d[i + 1], d[i + 2]) - 70) * 255) / 140);
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  const out = make(W, H); out.getContext('2d').putImageData(id, 0, 0);
  return { canvas: out, orig: c, dark, W, H, data: d0(c), pd: out.getContext('2d').getImageData(0, 0, W, H) };
}
function d0(c) { return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); }
function crop(P, b, make, k = 2, pad = 6) {
  const x = Math.max(0, b.x0 - pad), y = Math.max(0, b.y0 - pad), w = Math.min(P.W, b.x1 + (b.pr ?? pad)) - x, h = Math.min(P.H, b.y1 + pad) - y; // pr: 오른쪽 여백(잘라 낸 '주'가 다시 들어오지 않게)
  const c = make(Math.round(w * k) + 40, Math.round(h * k) + 40), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(P.canvas, x, y, w, h, 20, 20, w * k, h * k);
  return c;
}
// 글줄의 원래 색: 밝기(흰 이름·금액인지, 회색 수량인지)와 파랑·빨강(손익 부호)
function tone(P, b) {
  const { data: { data, width } } = P, br = [], cnt = { blue: 0, red: 0 };
  for (let y = b.y0; y < b.y1; y += 2) for (let x = b.x0; x < b.x1; x += 2) {
    const i = (y * width + x) * 4, r = data[i], g = data[i + 1], bl = data[i + 2], m = Math.max(r, g, bl), mn = Math.min(r, g, bl);
    if (P.dark ? m < 90 : mn > 165) continue; br.push(P.dark ? m : 255 - mn);
    if (bl > r + 50) cnt.blue++; else if (r > bl + 50) cnt.red++;
  }
  br.sort((a, b2) => a - b2); const p90 = br.length ? br[Math.floor(br.length * 0.9)] : 0;
  return { p90, blue: cnt.blue, red: cnt.red, n: br.length };
}
function onTile(P, b) { // 낱말 상자 안 대부분이 배경색이 아니면 로고 위 글자로 본다
  const { data: { data, width } } = P; let bg = 0, n = 0;
  for (let y = b.y0; y < b.y1; y += 3) for (let x = b.x0; x < b.x1; x += 3) { const i = (y * width + x) * 4, m = Math.max(data[i], data[i + 1], data[i + 2]), mn = Math.min(data[i], data[i + 1], data[i + 2]); n++; if (P.dark ? m < 55 : mn > 215) bg++; }
  return n > 0 && bg / n < 0.35;
}
const box = (ws) => ({ x0: Math.min(...ws.map((w) => w.bbox.x0)), y0: Math.min(...ws.map((w) => w.bbox.y0)), x1: Math.max(...ws.map((w) => w.bbox.x1)), y1: Math.max(...ws.map((w) => w.bbox.y1)) });
// 낱말을 세로 위치로 묶어 줄로 만든다(왼쪽·오른쪽 칸을 따로)
function rows(words) {
  const out = []; for (const w of [...words].sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
    const cy = (w.bbox.y0 + w.bbox.y1) / 2, h = w.bbox.y1 - w.bbox.y0, r = out.find((o) => Math.abs(o.cy - cy) < Math.max(o.h, h) * 0.5);
    if (r) { r.ws.push(w); r.cy = (r.cy + cy) / 2; r.h = Math.max(r.h, h); } else out.push({ ws: [w], cy, h });
  }
  return out.map((r) => { r.ws.sort((a, b) => a.bbox.x0 - b.bbox.x0); return { text: r.ws.map((w) => w.text).join(' '), b: box(r.ws), ws: r.ws }; });
}

// 글자 덩어리를 그림에서 바로 찾는다(글자 읽기 없이 잉크 위치만 본다). 가로로 줄을 나누고, 줄 안에서 큰 빈칸으로 덩어리를 나눈 뒤,
// 덩어리가 여러 줄을 품고 있으면 그 덩어리만 다시 가로로 나눈다
export function segments(P) {
  const { W, H } = P, d = P.pd.data, ink = (x, y) => d[(y * W + x) * 4] < 215; // 회색 수량 글씨도 잡히게 옅은 잉크까지 센다
  // 로고(색 칠한 네모)가 있는 화면이면 로고 오른쪽부터 본다
  let tileEdge = 0; { const x0 = Math.round(W * 0.04), x1 = Math.round(W * 0.17); let dense = 0; for (let y = 0; y < H; y += 2) { let n = 0; for (let x = x0; x < x1; x += 2) if (ink(x, y)) n++; if (n > (x1 - x0) / 2 * 0.6) dense++; } if (dense > H / 2 * 0.15) { for (let x = Math.round(W * 0.12); x < W * 0.3; x++) { let n = 0; for (let y = 0; y < H; y += 2) if (ink(x, y)) n++; if (n < 3) { tileEdge = x; break; } } } }
  const runs = (y0, y1, x0, x1, axis) => { // axis 'y': 가로 줄, 'x': 줄 안 덩어리
    const out = []; let st = -1, gap = 0, need = axis === 'y' ? 3 : Math.round(W * 0.035);
    const A = axis === 'y' ? [y0, y1] : [x0, x1];
    for (let i = A[0]; i <= A[1]; i++) {
      let n = 0; if (i < A[1]) { if (axis === 'y') { for (let x = x0; x < x1; x += 1) if (ink(x, i)) { n++; if (n > 1) break; } } else { for (let y = y0; y < y1; y++) if (ink(i, y)) { n++; break; } } }
      if (n > (axis === 'y' ? 1 : 0)) { if (st < 0) st = i; gap = 0; } else if (st >= 0) { gap++; if (gap >= need || i === A[1]) { out.push([st, i - gap + 1]); st = -1; gap = 0; } }
    }
    return out;
  };
  const tight = (b) => { let { x0, x1, y0, y1 } = b; const any = (f) => f(); void any; return b; };
  const res = [];
  const split = (y0, y1, x0, x1, depth) => {
    for (const [a, bb] of runs(y0, y1, x0, x1, 'y')) {
      if (bb - a < 6) continue;
      for (const [c, e] of runs(a, bb, x0, x1, 'x')) {
        const h = bb - a; if (depth < 2 && h > P.H * 0.03) { const sub = runs(a, bb, c, e, 'y'); if (sub.length > 1) { split(a, bb, c, e, depth + 1); continue; } }
        res.push(tight({ x0: c, x1: e, y0: a, y1: bb }));
      }
    }
  };
  split(0, H, tileEdge, W, 0);
  return { segs: res.filter((s) => s.y1 - s.y0 >= 8 && s.x1 - s.x0 >= 8).sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0), tileEdge };
}

// 토스 모양 화면에서 종목 칸을 찾는다. 수량 줄(회색, 숫자 크기 글씨)이 칸의 아래 끝이다
export function layout(P) {
  const W = P.W, { segs } = segments(P);
  for (const s of segs) s.t = tone(P, s);
  const left = segs.filter((s) => s.x0 < W * 0.5), right = segs.filter((s) => s.x0 >= W * 0.45 && s.x1 > W * 0.85 && s.x1 - s.x0 > W * 0.08);
  const white = Math.max(...left.map((r) => r.t.p90), 0), hs = left.map((s) => s.y1 - s.y0).sort((a, b) => a - b), hMed = hs[Math.floor(hs.length / 2)] ?? 0;
  const qty = left.filter((r) => r.t.p90 < white - 35 && r.t.n > 10 && r.y1 - r.y0 < hMed * 1.3); if (!qty.length) return [];
  const items = []; let top = 0;
  for (const q of qty) {
    const names = left.filter((r) => !qty.includes(r) && r.y0 >= top - 2 && r.y1 <= q.y0 + 4 && !(r.t.blue > 20 || r.t.red > 20));
    const vals = right.filter((r) => r.y0 >= top - 2 && r.y1 <= q.y1 + (q.y1 - q.y0));
    top = q.y1 + 2; if (!names.length || vals.length < 2) continue;
    const v = vals.sort((a, b) => a.y0 - b.y0); items.push({ names: names.map((b) => ({ b, t: b.t })), qty: { b: q, t: q.t }, value: { b: v[0], t: v[0].t }, pl: { b: v[v.length - 1], t: v[v.length - 1].t } });
  }
  return items;
}

const DIG = '0123456789';
const byCodeLast = () => null;
// 수량 줄의 글자 하나하나를 세로 빈칸으로 나눈다. 마지막 넓은 글자는 '주', 아래쪽에만 있는 좁은 점은 소수점이다
export function glyphs(P, b) {
  const { W } = P, d = P.pd.data, h = b.y1 - b.y0, cols = [];
  for (let x = b.x0; x < b.x1; x++) { let top = 99999, bot = -1; for (let y = b.y0; y < b.y1; y++) if (d[(y * W + x) * 4] < 160) { if (y < top) top = y; bot = y; } cols.push(bot >= 0 ? [top, bot] : null); }
  const runs = []; let st = -1; for (let i = 0; i <= cols.length; i++) { if (i < cols.length && cols[i]) { if (st < 0) st = i; } else if (st >= 0) { const seg = cols.slice(st, i); runs.push({ x0: b.x0 + st, x1: b.x0 + i, top: Math.min(...seg.map((c) => c[0])), bot: Math.max(...seg.map((c) => c[1])) }); st = -1; } }
  const last = runs[runs.length - 1], ju = last && (last.x1 - last.x0) > h * 0.55 ? last : null, body = ju ? runs.slice(0, -1) : runs;
  let dot = null, digits = 0; for (const r of body) { const w = r.x1 - r.x0; if (w < h * 0.25 && r.top > b.y0 + h * 0.6) dot = digits; else digits++; }
  return { ju, dot, digits, runs: body.length };
}
// 손익 글줄 '-564,216원 (-13.5%)', '-35,699 (35.5%)'를 금액·부호·수익률로 나눈다. 쉼표를 점으로 읽거나 '원'·'%'를 다른 글자로 읽어도 견딘다
export function parsePL(t) {
  const u = String(t).replace(/\s+/g, ''), i = u.indexOf('('), mon = i >= 0 ? u.slice(0, i) : u.replace(/\(?[+\-]?\d+(\.\d)?%?\)?$/, ''), pc = i >= 0 ? u.slice(i + 1) : (u.match(/\(?([+\-]?\d+(\.\d)?)%?\)?$/)?.[1] ?? '');
  const amts = moneys(mon); if (!amts.length) return null;
  const sign = /^[+]/.test(mon) ? 1 : /^[\-–—~]/.test(mon) ? -1 : null, pm = pc.match(/[+\-]?(\d+)(?:[.,](\d))?/), pcts = [];
  if (pm) { if (pm[2] !== undefined) pcts.push(Number(`${pm[1]}.${pm[2]}`)); else { const d = pm[1]; if (d.length >= 2) pcts.push(Number(`${d.slice(0, -1)}.${d.slice(-1)}`)); if (d.length >= 3) pcts.push(Number(`${d.slice(0, -2)}.${d.slice(-2, -1)}`)); if (d.length >= 4) pcts.push(Number(`${d.slice(0, -3)}.${d.slice(-3, -2)}`)); pcts.push(Number(d)); } } // '41%'는 4.1%, '4199'는 '%'를 9로 읽은 4.1%일 수 있다
  return { sign, amt: amts[0], amts, pct: pcts[0] ?? null, pcts };
}
// 금액 후보: 세 자리 묶음을 지킨 값, 구분점을 무시한 값, 끝 글자('원'을 숫자로 읽은 것)를 뺀 값
function moneys(t) {
  const u = String(t).replace(/\s+/g, ''), out = [], strict = u.match(/\d{1,3}(?:[,.]\d{3})+/), loose = u.match(/\d[\d,.]*/);
  if (strict) out.push(Number(strict[0].replace(/[,.]/g, ''))); if (loose) { const d = loose[0].replace(/[,.]/g, ''); out.push(Number(d)); if (d.length > 2) out.push(Number(d.slice(0, -1))); }
  return [...new Set(out.filter((x) => x > 0))];
}

async function fieldC(P, b, deps, opt, k = 2) { const r = await deps.ocr(crop(P, b, deps.make, k), opt); return { text: (r.text ?? '').replace(/\s+/g, ' ').trim().replace(/×/g, 'X'), conf: r.conf ?? 0 }; }
const best = (vs) => vs.reduce((a, b) => (b.conf > a.conf ? b : a));
const JUNK = /[|=\]\[{}!;:]/;
// 영문 설정은 한글을 'O|='처럼, 한글 설정은 영문을 '668'처럼 읽는다. 낱말마다 덜 깨진 쪽을 고르고, 한글+영문이 붙은 낱말은 둘을 이어 붙인다
export function fuse(a, k) {
  const A = String(a).split(' ').filter(Boolean), K = String(k).split(' ').filter(Boolean), hang = (t) => /[가-힣]/.test(t), latin = (t) => /[A-Za-z]/.test(t);
  if (A.length !== K.length) return JUNK.test(a) && hang(k) && !latin(k) ? k : a;
  return A.map((w, i) => { const v = K[i];
    if (!JUNK.test(w)) return w;
    const h = v.match(/^[가-힣]+/)?.[0]; if (h && /[A-Za-z0-9&]/.test(w.replace(/^.*[|=\]\[{}!;:]/, ''))) { const tail = w.replace(/^.*[|=\]\[{}!;:]/, ''); if (tail.length >= 2 && !hang(v.slice(h.length))) return h + tail; }
    return hang(v) ? v : w.replace(/[|=\]\[{}!;:]/g, '');
  }).join(' ');
}
async function field(P, b, deps, opt, k = 2) { const r = await deps.ocr(crop(P, b, deps.make, k), opt), t = (r.text ?? '').replace(/\s+/g, ' ').trim(); deps.log?.(opt.white ? 'num' : 'txt', b.y0, JSON.stringify(t)); return t; }
// 끝 글자('주', '원')를 잘라 낸 숫자 칸
const cut = (b, n = 1) => ({ ...b, x1: Math.max(b.x0 + 4, Math.round(b.x1 - (b.y1 - b.y0) * 0.92 * n)) });

// 손익과 수익률이 서로 맞는 부호를 고른다(괄호 안 부호가 없는 화면도 있다)
export function signCheck(value, pl, pct, color) { // 부호는 글자 색(파랑 손실, 빨강 이익)을 먼저 믿고, 수익률은 숫자를 바르게 읽었는지 확인하는 데 쓴다
  const fit = (s) => { const cost = value - s * pl; return cost > 0 ? Math.abs(Math.abs(s * pl) / cost * 100 - pct) : 99; };
  if (pct === null || pct === undefined || Number.isNaN(pct)) return { s: color ?? null, ok: false };
  const tol = Math.max(0.12, pct * 0.04); // 해외 주식은 달러 기준 수익률이라 원화로 계산한 값과 조금 다르다
  if (color) return { s: color, ok: fit(color) <= tol };
  const plus = fit(1), minus = fit(-1);
  if (plus <= tol && minus > tol) return { s: 1, ok: true }; if (minus <= tol && plus > tol) return { s: -1, ok: true };
  return { s: null, ok: false };
}

export async function readToss(P, words, names, deps) {
  const items = layout(P), ix = nameIndex(names), out = [];
  deps.log?.('items', items.map((i) => `${i.names.map((n) => `${n.b.x0},${n.b.y0}-${n.b.x1},${n.b.y1}`).join('/')} | q ${i.qty.b.y0} | v ${i.value.b.y0} | pl ${i.pl.b.y0}`).join('\n'));
  for (const it of items) {
    // 수량: '주'를 잘라 내고 숫자만 읽는다
    const g = glyphs(P, it.qty.b), qb = g.ju ? { ...it.qty.b, x1: g.ju.x0 - 2, pr: 0 } : it.qty.b;
    // '주' 글자를 그림에서 잘라 내고 숫자만 여러 설정으로 읽어, 그림에서 센 글자 수와 맞는 값 가운데 가장 많이 나온 값을 쓴다
    const votes = new Map(), x = it.names.length ? byCodeLast(ix, it) : null;
    for (const [psm, k] of [['7', 3], ['8', 4], ['13', 3], ['7', 4], ['6', 3]]) {
      let qt = (await field(P, qb, deps, { psm, white: DIG + '.' }, k)).replace(/[^\d.]/g, '').replace(/^\.+|\.+$/g, '');
      if (g.dot !== null && !qt.includes('.') && qt.length === g.digits) qt = `${qt.slice(0, g.dot)}.${qt.slice(g.dot)}`; // 작은 소수점은 그림에서 찾은 자리에 넣는다
      const n = numOf(qt, true); if (!(n > 0)) continue; const okLen = qt.replace('.', '').length === g.digits || g.digits === 0;
      votes.set(n, (votes.get(n) ?? 0) + (okLen ? 2 : 0.5)); if (votes.get(n) >= 6) break;
    }
    void x; let q = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    if (!(q > 0)) q = numOf((await field(P, it.qty.b, deps, { psm: '7' }, 3)).replace(/[주%7]\s*$/, ''), true);
    // 평가금액과 손익: 여러 방법으로 읽어 손익·수익률이 맞는 조합을 고른다
    const t = it.pl.t, color = t.blue > t.red * 2 && t.blue > 3 ? -1 : t.red > t.blue * 2 && t.red > 3 ? 1 : null;
    const vTry = [() => field(P, it.value.b, deps, { psm: '7', white: DIG + ',원' }), () => field(P, cut(it.value.b), deps, { psm: '7', white: DIG + ',' }), () => field(P, it.value.b, deps, { psm: '7' }, 3)];
    const pTry = [() => field(P, it.pl.b, deps, { psm: '7', white: DIG + ',.+-()%원' }), () => field(P, it.pl.b, deps, { psm: '7' }, 3), () => field(P, it.pl.b, deps, { psm: '7', white: DIG + ',.+-()%' }, 2.5)];
    const vs = [], ps = []; let value = null, pl = null, pct = null, sc = { s: color, ok: false }, m = null;
    found: for (let k = 0; k < 3; k++) {
      vs.push(...moneys(await vTry[k]())); ps.push(parsePL(await pTry[k]()));
      for (const vv of vs) for (const pp of ps) { if (!vv || !pp) continue; for (const a of pp.amts) for (const pc of pp.pcts) { const c = signCheck(vv, a, pc, pp.sign ?? color); if (c.ok) { value = vv; pl = a; pct = pc; sc = c; m = pp; break found; } } }
    }
    if (!sc.ok) { value = vs[0] ?? null; m = ps.find(Boolean) ?? null; pl = m?.amt ?? null; pct = m?.pct ?? null; }
    if (sc.s === null) sc.s = m?.sign ?? color;
    // 이름: 두 가지 언어 설정으로 읽고 목록의 이름에 맞춰 본다. 목록에 없으면 읽은 그대로 둔다
    const parts = [];
    for (const r of it.names) { const vs = []; for (const [lang, k] of [['kor+eng', 3], ['kor+eng', 2], ['kor', 3]]) vs.push({ lang, ...(await fieldC(P, r.b, deps, { psm: '7', lang }, k)) }); parts.push({ b: r.b, a: best(vs.filter((v) => v.lang === 'kor+eng')).text, k: vs.find((v) => v.lang === 'kor').text }); }
    for (const p of parts) p.f = fuse(p.a, p.k);
    const join = (key) => parts.reduce((s2, p, i) => (i === 0 ? p[key] : s2 + (parts[i - 1].b.x1 > P.W * 0.6 || /^\d/.test(p[key]) ? '' : ' ') + p[key]), '');
    const pick = snapName([join('f'), join('a'), join('k')], ix);
    const plS = pl === null || sc.s === null ? null : sc.s * pl, cost = value && plS !== null ? value - plS : null;
    const sure = []; if (!sc.ok) sure.push('손익과 수익률이 맞지 않아 숫자를 다시 봐 주세요'); if (!pick.x) sure.push('목록에 없음: 이름을 고쳐 넣거나 건너뛰세요. 넣으면 시세는 캡처 때 평가금액 기준이고, 해외 주식이면 원화 평균 단가에 환율이 섞여 있어요'); else if (pick.guess) sure.push('이름을 비슷한 글자로 맞췄어요');
    out.push({ name: pick.x?.name ?? pick.text, code: pick.x?.code ?? null, market: pick.x?.market ?? null, sector: pick.x?.sector ?? null, qty: q > 0 ? q : null, value: value || null, pl: plS, pct, avg: cost && q > 0 ? Math.round((cost / q) * 100) / 100 : null, price: value && q > 0 ? Math.round((value / q) * 100) / 100 : null, checked: sc.ok, sure });
  }
  return out;
}

// 화면 한 장을 읽는다. 토스 모양이면 칸별로, 아니면 글줄 통째로
export async function readImage(src, names, deps, step = () => {}) {
  const P = prep(src, deps.make); let n = 0; const d2 = { ...deps, ocr: (c, o) => { n++; step(`칸을 하나씩 읽는 중(${n})`); return deps.ocr(c, o); } };
  const toss = await readToss(P, [], names, d2);
  if (toss.length) return { rows: toss, kind: 'toss' };
  step('글줄을 읽는 중'); const full = await deps.ocr(P.dark ? P.canvas : P.orig, { psm: '6', lang: 'kor+eng' }); // 밝은 화면은 원래 그림 그대로 읽는 편이 낫다
  const r = parseHoldings((full.text ?? '').split('\n'), names); return { rows: r.rows, kind: 'text' };
}

// 여러 장: 스크롤로 겹친 같은 칸(이름·수량·평가금액·손익이 모두 같음)만 하나로 친다. 하나라도 다르면 다른 계좌의 보유로 둔다
export function mergeShots(lists) {
  const out = [], key = (r) => [r.name, r.qty, r.value, r.pl].join('|');
  for (const [i, rs] of lists.entries()) for (const r of rs) { if (out.some((o) => key(o) === key(r) && o.shot !== i)) continue; out.push({ ...r, shot: i }); }
  const groups = new Map(); for (const r of out) { const k = r.code ?? r.name; groups.set(k, [...(groups.get(k) ?? []), r]); }
  for (const g of groups.values()) if (g.length > 1) { const qty = g.reduce((a, r) => a + (r.qty ?? 0), 0), cost = g.reduce((a, r) => a + (r.avg ?? 0) * (r.qty ?? 0), 0); for (const r of g) r.group = { n: g.length, qty: Math.round(qty * 1e6) / 1e6, avg: qty ? Math.round((cost / qty) * 100) / 100 : null }; }
  return out;
}
