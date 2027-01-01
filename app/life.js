// 첫 화면 사람들: 업무 부탁, 잡담, 커피와 오락기, 점심 식사. 두 테마가 같이 쓴다.
// 걷는 그림: assets/walk/<인물>.webp, 112x160 칸 4열 3행(앞, 뒤, 오른쪽 옆). 왼쪽 걷기 그림(<인물>-left.webp)이 있으면 쓰고, 없으면 옆모습을 뒤집는다.
import { PODS, SEAT, CEIL, DIR } from './floor2.js';
import { has, pose, leave } from './pose.js';
const CW = 112, CH = 160, SPEED = 96, STEP = { side: 15, up: 11 }, HALL = 450, FRONT = 654;
// 업무 부탁: [가는 사람, 받는 사람, [누가(0 간 사람, 1 받는 사람), 말] ...]. 매수·매도를 권하는 말, 실제 시장 일정·수치·공시·내 거래로 들릴 말은 넣지 않는다
export const ASKS = [
  ['blue', 'rumi', [0, '루미, 공시 읽는 순서 적은 메모 좀 줄래요?'], [1, '응! 그림까지 그려서 줄게!'], [0, '고마워요. 저도 옆에 두고 볼게요.']],
  ['red', 'sera', [0, '이 차트, 네가 한번 봐 줘.'], [1, '흥, 나 없으면 안 되지?'], [0, '…됐고, 거래량부터 봐.']],
  ['yellow', 'doyun', [0, '도윤 씨, 채권 책 좀 빌려주세요!'], [1, '두 번째 칸에 있습니다. 천천히 보시죠.'], [0, '금방 읽고 돌려드릴게요!']],
  ['jian', 'chaewon', [0, '새 양식, 한 번 더 확인 부탁합니다.'], [1, '네, 보기 쉽게 칸을 나눠 드릴게요.'], [0, '…감사합니다. 사탕 드시죠.']],
  ['gyeol', 'red', [0, '비중 표 만드는 법, 같이 볼래요?'], [1, '알았어. 손절선 칸도 넣자.'], [0, '좋아요. 그게 제일 중요해요.']],
  ['chaewon', 'gyeol', [0, '회의 때 쓸 메모지 가져왔어요.'], [1, '고마워요. 마침 다 떨어졌어요.'], [0, '모자라면 또 불러 주세요.']],
  ['doyun', 'yellow', [0, '발표 연습, 한 번 들어 주시겠습니까?'], [1, '좋아요! 조금만 더 웃으면서요!'], [0, '훌륭합니다. 바로 고치죠.']],
  ['rumi', 'jian', [0, '지안! 이 주석 무슨 뜻이야?'], [1, '…표 아래 세 번째 줄을 보십시오.'], [0, '빙고! 여기 있었네!']],
  ['sera', 'serin', [0, '배당 자료 좀 빌려 가도 돼?'], [1, '그럼. 차도 한 잔 가져가.'], [0, '…차까지는 됐는데. 고마워.']],
  ['serin', 'blue', [0, '이 회사 현금, 같이 봐 줄래?'], [1, '네, 영업현금흐름부터 펼게요.'], [0, '역시 하린이 빠르네.']],
];
// 잡담: 옆자리끼리 앉은 채로, 또는 커피 바에서 둘이 만나서
export const CHATS = [
  ['gyeol', 'red', [0, '우산은 늘 두 개 갖고 다녀요.'], [1, '…하나 빌려줘.']],
  ['gyeol', 'red', [1, '커피 또 식었네.'], [0, '일하다 보면 늘 그렇죠.']],
  ['rumi', 'yellow', [0, '딩동이 낮잠 자!'], [1, '그럼 카페 지도 보러 갈까요?']],
  ['rumi', 'yellow', [1, '제 신문 못 보셨어요?'], [0, '태오 책상 밑에 있던데!']],
  ['blue', 'jian', [0, '사탕 하나 남았어요?'], [1, '두 개 있습니다.']],
  ['blue', 'jian', [1, '계산기가 한 대 늘었군요.'], [0, '보라가 이제야 돌려줬어요.']],
  ['chaewon', 'sera', [0, '번호표 1번, 아직 안 드렸어요.'], [1, '그럼 그거 내 거네?']],
  ['chaewon', 'sera', [1, '나 오늘 손 좀 빨랐지?'], [0, '네, 번호표보다 빨랐어요.']],
  ['serin', 'doyun', [0, '목도리 거의 다 떴어.'], [1, '겨울 만기 전에 끝나겠군요.']],
  ['serin', 'doyun', [1, '차 향이 좋습니다.'], [0, '한 모금 하고 쉬어 가.']],
];
export const MEETS = [
  ['yellow', 'blue', [0, '여기 커피가 제일 나아요!'], [1, '장부 옆에만 안 두면요.'], [0, '하린 씨답네요.']],
  ['jian', 'serin', [0, '잠깐 쉬러 왔습니다.'], [1, '잘 왔어. 천천히 마셔.'], [0, '…괜찮네요.']],
  ['red', 'doyun', [0, '한 판 하자. 진 사람이 커피.'], [1, '좋습니다. 3분이면 됩니다.'], [0, '말은 잘하네.'], 'arcade'],
  ['sera', 'rumi', [0, '기록 깨러 왔어.'], [1, '나도! 누가 먼저 해?'], [0, '당연히 나지.'], 'arcade'],
];
// 창밖이 실제로 그럴 때만 나오는 말
export const SKYTALK = {
  rain: [['gyeol', 'red', [0, '비 와요. 우산 챙겼어요?'], [1, '…하나 빌려줘.']], ['rumi', 'yellow', [0, '창밖 봐, 비 온다!'], [1, '이런 날엔 따뜻한 커피죠.']]],
  snow: [['serin', 'doyun', [0, '눈 온다. 목도리 챙겨.'], [1, '퇴근길이 미끄럽겠군요.']], ['rumi', 'yellow', [0, '눈이다! 눈사람 만들자!'], [1, '일 끝나고요!']]],
  fog: [['blue', 'jian', [0, '오늘 안개가 짙네요.'], [1, '이럴 때일수록 천천히 가야 합니다.']]],
  night: [['chaewon', 'sera', [0, '벌써 밤이네요.'], [1, '야경은 봐 줄 만하네.']], ['blue', 'jian', [0, '이 줄만 보고 퇴근할까요?'], [1, '찬성합니다.']]],
  day: [['serin', 'doyun', [0, '볕이 좋네. 창가 쪽이 따뜻해.'], [1, '잠깐 산책하기 좋은 날입니다.']]],
};
// 점심 대화: 마주 앉은 두 사람이 나눈다
export const LUNCH = [
  ['rumi', 'yellow', [0, '잘 먹겠습니다!'], [1, '많이 먹어요. 국물이 끝내줘요.']], ['rumi', 'yellow', [1, '이 집 찌개, 제 카페 지도에도 적을래요.'], [0, '그럼 카페가 아니잖아!']],
  ['blue', 'red', [0, '나눠 낼 돈은 제가 계산할게요.'], [1, '밥 먹을 땐 숫자 얘기 금지.']], ['blue', 'red', [1, '계란말이 누가 다 먹었어.'], [0, '…맛있었어요.']],
  ['jian', 'chaewon', [1, '물 더 드릴까요?'], [0, '…감사합니다. 국물이 좋군요.']], ['jian', 'chaewon', [0, '식후 사탕, 있습니다.'], [1, '그럼 하나만 받을게요.']],
  ['gyeol', 'sera', [1, '내가 제일 먼저 다 먹었지?'], [0, '천천히 드세요. 체해요.']], ['gyeol', 'sera', [0, '반찬도 골고루 나눠 담아요.'], [1, '빠른 사람이 임자야.']],
  ['serin', 'doyun', [0, '꼭꼭 씹어 먹어.'], [1, '서른 번씩 세고 있습니다.']], ['serin', 'doyun', [0, '매실차 가져왔어. 한 잔씩 해.'], [1, '1시까지는 푹 쉬시죠.']],
];
// 식탁 다섯 개: [왼쪽 사람(오른쪽을 봄), 오른쪽 사람(왼쪽을 봄), 식탁 가운데 x, 손 높이 y]
const TABLE = [['gyeol', 'sera', 350, 492], ['rumi', 'yellow', 600, 492], ['blue', 'red', 850, 492], ['jian', 'chaewon', 475, 636], ['serin', 'doyun', 725, 636]], SIDE = 72;
// 점심시간: 한국 시각 12시부터 1시까지
export const isLunch = (now = Date.now()) => new Date(now + 9 * 36e5).getUTCHours() === 12;
const BAR = { wood: [[986, 546, 'side'], [902, 546, 'side']], neon: [[998, 546, 'side'], [914, 546, 'side']] }, GAME = { wood: [[126, 668, 'back'], [212, 668, 'back']], neon: [[130, 668, 'back'], [220, 668, 'back']] };
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function mountLife(floor, theme, { auto = true, now = () => Date.now() } = {}) {
  const base = floor.querySelector('.nfloor'); if (!base) return () => {};
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, k = () => parseFloat(getComputedStyle(base).getPropertyValue('--k')) || 1;
  const seat = (w) => base.querySelector(`.nsit[data-who="${w}"]`), hit = (w) => base.querySelector(`.nhit[data-who="${w}"]`), chip = (w) => base.querySelector(`.nchip[data-chip="${w}"]`);
  // 앉은 사람이 상대 쪽(dir: 'left' | 'right', 화면 기준)을 본다. 옆을 보는 그림이 없으면 지금처럼 정면에서 말한다
  const face = (w, dir, talk, flap = 0) => (has('turn', w) && pose(base, w, 'turn', (dir === 'right' ? 2 : 0) + (talk && flap % 2 === 0 ? 1 : 0)) ? 0 : pose(base, w, '', talk ? 2 : 0));
  const hold = (w) => { const s = seat(w); if (s) s.dataset.away = '1'; hit(w)?.querySelector('.ssay')?.remove(); }, free = (w) => { const s = seat(w); if (s) { delete s.dataset.away; pose(base, w); } const h = hit(w), c = chip(w); if (h) h.style.visibility = ''; if (c) c.style.visibility = ''; };
  const put = (el, x, y) => { el.style.setProperty('--x', Math.round(x)); el.style.setProperty('--y', Math.round(y) + CEIL); };
  // 말풍선. 층의 양 끝에서는 안쪽으로 밀고 꼬리만 그 사람을 가리킨다
  function bubble(x, y, text) {
    const e = document.createElement('span'); e.className = 'wsay'; e.setAttribute('aria-hidden', 'true'); e.textContent = text; base.append(e); const half = e.offsetWidth / 2 / k() + 6, X = Math.min(1200 - half, Math.max(half, x)); put(e, X, y); e.style.setProperty('--tip', `${Math.round((x - X) * k())}px`); return e;
  }
  const body = (w, cls = '') => { const e = document.createElement('i'); e.className = `walker ${cls}`; e.setAttribute('aria-hidden', 'true'); e.style.backgroundImage = `url("${new URL(`assets/walk/${w}.webp`, document.baseURI).href}")`; base.append(e); return e; };
  // 길: 책상 옆으로 나와 가로 길을 지나 목적지로 간다
  const door = (w) => { const s = SEAT[w], X = s.cx + s.side * 148; return { s, x: X, out: [[s.x, s.y - 14], [X, s.y - 14], [X, s.y > 500 ? FRONT - 30 : HALL]] }; };
  const hall = (w) => { const d = door(w); return d.s.y > 500 ? [...d.out.slice(0, 2), [d.x, HALL]] : d.out; };
  const clean = (p) => p.filter((a, i) => !i || Math.hypot(a[0] - p[i - 1][0], a[1] - p[i - 1][1]) > 1);
  function routeTo(w, t) { // 부탁받는 사람의 책상 바깥쪽 옆
    const a = hall(w), s = SEAT[t], X = s.cx + s.side * 146, same = SEAT[w].pod === s.pod; if (same) return null; return { path: clean([...a, [X, HALL], [X, s.y + 22]]), look: s.side < 0 ? 'side' : 'left' };
  }
  const routeSpot = (w, [x, y, dir], low) => ({ path: clean([...hall(w), ...(low ? [[600, HALL], [600, FRONT + 8], [x, FRONT + 8]] : [[x, HALL]]), [x, y]]), look: dir });
  class Walk {
    constructor(w, r) { this.w = w; this.r = r; this.el = body(w); this.own = null; if (has('left', w)) { this.own = new Image(); this.own.src = `assets/walk/${w}-left.webp`; } this.pts = r.path; this.i = 0; this.d = 0; this.n = 0; this.state = 'go'; hold(w); leave(base, w); hit(w).style.visibility = 'hidden'; const c = chip(w); if (c) c.style.visibility = 'hidden'; this.x = this.pts[0][0]; this.y = this.pts[0][1]; this.draw('front', 1); }
    draw(dir, n) { // 왼쪽 걷기 그림이 있으면 그것을 쓰고, 없으면 옆모습을 뒤집는다
      const own = dir === 'left' && this.own?.complete && this.own.naturalWidth > 0, row = { front: 0, back: 1, side: 2, left: 2 }[dir]; put(this.el, this.x - CW / 2, this.y - CH + 2); this.el.style.zIndex = Math.round(this.y);
      if (own !== this.isOwn) { this.isOwn = own; this.el.style.backgroundImage = `url("${new URL(`assets/walk/${this.w}${own ? '-left' : ''}.webp`, document.baseURI).href}")`; this.el.style.backgroundSize = own ? '400% 100%' : ''; }
      this.el.style.backgroundPosition = `${(n * 100) / 3}% ${own ? 0 : row * 50}%`; this.el.style.transform = dir === 'left' && !own ? 'scaleX(-1)' : '';
    }
    step(dt) { // 다 왔으면 true
      if (this.state !== 'go') return true; let m = SPEED * dt;
      while (m > 0 && this.i < this.pts.length - 1) { const [bx, by] = this.pts[this.i + 1], dx = bx - this.x, dy = by - this.y, l = Math.hypot(dx, dy), q = Math.min(l, m); this.dir = Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx < 0 ? 'left' : 'side') : dy < 0 ? 'back' : 'front'; if (l > 0) { this.x += (dx / l) * q; this.y += (dy / l) * q; } this.d += q; m -= q; if (q >= l - 0.01) this.i++; else break; }
      const done = this.i >= this.pts.length - 1; this.draw(done ? this.r.look ?? 'front' : this.dir, done ? 1 : Math.floor(this.d / (this.dir === 'side' || this.dir === 'left' ? STEP.side : STEP.up)) % 4); if (done) this.state = 'there'; return done;
    }
    back() { this.pts = [...this.r.path].reverse(); this.i = 0; this.state = 'go'; this.r = { ...this.r, look: 'front' }; }
    gone() { this.el.remove(); free(this.w); }
  }
  // 장면 하나: 걸어가기 > 번갈아 말하기 > 돌아오기
  let scenes = [], eaters = null;
  const busy = (w) => scenes.some((s) => s.who.includes(w));
  // who(0|1) -> { at: () => [x, 머리 위 y], look: (말하는 중, 입 움직임) => 자세 }. 시작하면 둘이 마주보고, 잠깐 뒤 말한다
  function talkers(lines, who) {
    const P = [who(0), who(1)]; let i = 0, t = 0.45, e = null, on = -1, n = 0, m = 0; const look = () => P.forEach((p, k) => p.look?.(k === on, n)); look();
    const next = () => { e?.remove(); e = null; on = -1; if (i >= lines.length) { i++; t = 0.4; look(); return i <= lines.length + 1; } const [w, s] = lines[i++]; on = w; n = 0; e = bubble(...P[w].at(), s); t = Math.max(2.2, 1 + s.length * 0.11); look(); return true; };
    return { step: (dt) => { m += dt; if (m > 0.16) { m = 0; n++; if (e) look(); } t -= dt; return t > 0 ? true : next(); }, end: () => e?.remove() };
  }
  const seated = (w, dir) => ({ at: () => [SEAT[w].x, SEAT[w].y - 114], look: (talk, n) => face(w, dir, talk, n) }), standing = (w, look) => ({ at: () => [w.x, w.y - 142], look });
  function ask([a, b, ...lines]) {
    if (busy(a) || busy(b)) return;
    const r = routeTo(a, b); if (!r) return; const w = new Walk(a, r); let t = null, p = 0; const s = { who: [a, b], step(dt) {
      if (p === 0) { if (w.step(dt)) { p = 1; hold(b); t = talkers(lines, (i) => (i ? seated(b, SEAT[b].side < 0 ? 'left' : 'right') : standing(w))); } return true; }
      if (p === 1) { if (!t.step(dt)) { p = 2; free(b); w.back(); s.who = [a]; } return true; }
      if (w.step(dt)) { w.gone(); return false; } return true; }, end() { t?.end(); w.gone(); if (p < 2) free(b); } }; scenes.push(s);
  }
  function chat([a, b, ...lines]) { if (busy(a) || busy(b)) return; hold(a); hold(b); const t = talkers(lines, (i) => seated(i ? b : a, SEAT[i ? b : a].x < SEAT[i ? a : b].x ? 'right' : 'left')); scenes.push({ who: [a, b], step: (dt) => { if (t.step(dt)) return true; free(a); free(b); return false; }, end() { t.end(); free(a); free(b); } }); }
  function meet([a, b, ...rest]) {
    if (busy(a) || busy(b)) return;
    const arcade = rest.at(-1) === 'arcade', lines = arcade ? rest.slice(0, -1) : rest, sp = (arcade ? GAME : BAR)[theme] ?? BAR.wood, A = new Walk(a, routeSpot(a, sp[0], arcade)), B = new Walk(b, routeSpot(b, sp[1], arcade)); let p = 0, t = null, da = false, db = false, rest0 = 1.6;
    scenes.push({ who: [a, b], step(dt) {
      if (p === 0) { const x = A.step(dt), y = B.step(dt); if (x && y) { p = 1; const own = has('left', b); if (!arcade) A.draw('left', 1); else if (own) { A.draw('side', 1); B.draw('left', 1); } t = talkers(lines, (i) => standing(i ? B : A)); } return true; }
      if (p === 1) { if (!t.step(dt)) { p = 2; A.draw(arcade ? 'back' : 'side', 1); if (arcade) B.draw('back', 1); } return true; }
      if (p === 2) { rest0 -= dt; if (rest0 <= 0) { p = 3; A.back(); B.back(); } return true; }
      if (!da && A.step(dt)) { A.gone(); da = true; } if (!db && B.step(dt)) { B.gone(); db = true; } return !(da && db); }, end() { t?.end(); if (!da) A.gone(); if (!db) B.gone(); } });
  }
  function solo(w, where) { const sp = (where === 'arcade' ? GAME : BAR)[theme][0], A = new Walk(w, routeSpot(w, sp, where === 'arcade')); let p = 0, t = 3; scenes.push({ who: [w], step(dt) { if (p === 0) { if (A.step(dt)) p = 1; return true; } if (p === 1) { t -= dt; if (t <= 0) { p = 2; A.back(); } return true; } if (A.step(dt)) { A.gone(); return false; } return true; }, end() { A.gone(); } }); }
  // 점심: 둘씩 마주 앉는 식탁 다섯 개에 열 명이 모인다. 이름표와 누르는 자리도 함께 옮긴다
  function lunch(on) {
    if (on === !!eaters) return; clearScenes();
    if (!on) { eaters.list.forEach((e) => { e.el.remove(); const h = hit(e.w), c = chip(e.w), s = SEAT[e.w]; put(h, s.x, s.y); h.style.zIndex = s.y + 41; if (c) { c.style.setProperty('--x', e.cx); c.style.setProperty('--y', e.cy); } free(e.w); }); eaters.tables.forEach((t) => t.remove()); eaters.talk?.end(); eaters = null; base.classList.remove('lunch'); return; }
    base.classList.add('lunch'); const list = [], tables = TABLE.map(([l, r, cx, y], i) => { const t = document.createElement('img'); t.className = 'ltable'; t.alt = ''; t.src = `${DIR}meal-${theme}-${i}.webp`; put(t, cx - 116, y - 18); t.style.zIndex = y + 30; base.append(t);
      [l, r].forEach((w, j) => { const x = cx + (j ? SIDE : -SIDE), el = body(w, 'eat'), h = hit(w), c = chip(w), e = { w, x, y, el, side: j, t: Math.random() * 2, cx: c?.style.getPropertyValue('--x'), cy: c?.style.getPropertyValue('--y') }; hold(w); leave(base, w); el.style.zIndex = y + 10; el.style.backgroundPosition = '33.333% 0'; put(el, x - CW / 2, y - 106); put(h, x, y); h.style.zIndex = y + 31; if (c) put(c, x, y - 108); list.push(e);
        if (has('eat', w)) { const im = new Image(); im.onload = () => { if (!el.isConnected) return; e.art = true; el.classList.add('own'); el.style.backgroundImage = `url("${im.src}")`; bite(e, 0); }; im.src = new URL(`assets/room/seat/${w}-eat.webp`, document.baseURI).href; } }); return t; });
    eaters = { list, tables, t: 1, deck: [], talk: null };
  }
  // 먹는 그림이 있으면 마주보고 그릇 들기와 한 입 먹기를 오간다. 없으면 지금 앞모습으로 앉아 고개만 까딱인다
  function bite(e, on) { if (e.art) { put(e.el, e.x - 64, e.y - 112); e.el.style.backgroundPosition = `${((e.side * 2 + on) * 100) / 3}% 0`; } else put(e.el, e.x - CW / 2, e.y - 106 + on * 2); }
  function eat(dt) {
    const E = eaters, who = (w) => E.list.find((e) => e.w === w); for (const e of E.list) { e.t += dt; const q = e.t % 2.8; bite(e, e.talking ? 0 : e.art ? +(q < 0.7) : +(q < 0.25 || (q > 0.5 && q < 0.75))); }
    if (E.talk) { if (!E.talk.step(dt)) { E.talk = null; E.t = 1.2; } return; }
    E.t -= dt; if (E.t > 0) return; if (!E.deck.length) E.deck = shuffle(LUNCH); const [a, b, ...lines] = E.deck.pop(); E.talk = talkers(lines, (i) => { const e = who(i ? b : a); return { at: () => [e.x, e.y - 112], look: (talk) => { e.talking = talk; } }; }); // 말하는 동안에는 먹지 않는다
  }
  function clearScenes() { scenes.forEach((s) => s.end()); scenes = []; }
  // 진행: 한꺼번에 많아야 두 장면. 같은 장면은 한 바퀴 다 돌 때까지 다시 나오지 않는다
  const deck = { ask: [], chat: [], meet: [] }, ALL = { ask: ASKS, chat: CHATS, meet: MEETS }, RUN = { ask, chat, meet }; let order = ['ask', 'chat', 'ask', 'chat', 'meet'], turn = 0, wait = 2.5, check = 0, quiet = false;
  function cue() {
    const kind = order[turn++ % order.length], walking = scenes.filter((s) => s.walk).length; if (kind !== 'chat' && walking) return (wait = 3);
    if (kind === 'chat' && Math.random() < 0.3) { const o = floor.closest('.office')?.classList ?? [], wx = ['rain', 'snow', 'fog'].find((x) => o.contains?.(`wx-${x}`)), t = SKYTALK[wx ?? ['night', 'day'].find((x) => base.classList.contains(`sky-${x}`))] ?? [], c = shuffle(t).find(([a, b]) => !busy(a) && !busy(b)); if (c) return chat(c); }
    if (!deck[kind].length) deck[kind] = shuffle(ALL[kind]); const i = deck[kind].findIndex(([a, b]) => !busy(a) && !busy(b)); if (i < 0) return; const s = deck[kind].splice(i, 1)[0]; RUN[kind](s); if (kind !== 'chat' && scenes.at(-1)) scenes.at(-1).walk = true;
  }
  function tick(dt) { check -= dt; if (check <= 0) { check = 5; lunch(isLunch(now())); } if (calm) return; if (eaters) return eat(dt); scenes = scenes.filter((s) => s.step(dt)); wait -= dt; if (wait <= 0 && auto && !quiet) { wait = 5 + Math.random() * 5; if (scenes.length < 2) cue(); } }
  let id = 0, last = performance.now(), off = false; lunch(isLunch(now()));
  const loop = (t) => { if (off) return; if (!floor.isConnected) return stop(); const dt = Math.min(0.1, (t - last) / 1000); last = t; if (!document.hidden) tick(dt); id = requestAnimationFrame(loop); }; if (auto) id = requestAnimationFrame(loop);
  function stop() { off = true; cancelAnimationFrame(id); if (base.isConnected) { clearScenes(); lunch(false); } }
  stop.test = { tick, quiet: () => { quiet = true; }, ask, chat, meet, solo, lunch, scenes: () => scenes }; globalThis.__life = stop.test; return stop;
}
