// 앉은 사람의 자세 바꾸기. 기본 그림 위에 타자 그림과 옆을 보는 그림을 겹쳐 두고 하나만 보이게 한다.
// 그림이 있는 사람만 아래 목록에 적는다(제작/사무실2/newart.py가 고쳐 준다). 목록에 없으면 지금 그림 그대로 움직인다.
//   type: assets/room/seat/<인물>-type.webp, 128x192 네 칸. 정면으로 앉아 두 손을 번갈아 누름
//   turn: assets/room/seat/<인물>-turn.webp, 128x192 네 칸. 화면 왼쪽 보기(입 다묾, 말함), 화면 오른쪽 보기(입 다묾, 말함)
//   eat: assets/room/seat/<인물>-eat.webp, 128x192 네 칸. 화면 오른쪽 보고 먹기(그릇 듦, 한 입), 화면 왼쪽 보고 먹기(그릇 듦, 한 입)
//   left: assets/walk/<인물>-left.webp, 112x160 네 칸. 화면 왼쪽으로 걷기
export const ART = { type: ['blue', 'chaewon', 'doyun', 'gyeol', 'jian', 'red', 'rumi', 'sera', 'serin', 'yellow'], turn: ['blue', 'chaewon', 'doyun', 'gyeol', 'jian', 'red', 'rumi', 'sera', 'serin', 'yellow'], left: ['blue', 'chaewon', 'doyun', 'gyeol', 'jian', 'red', 'rumi', 'sera', 'serin', 'yellow'], eat: ['blue', 'chaewon', 'doyun', 'gyeol', 'jian', 'red', 'rumi', 'sera', 'serin', 'yellow'] };
export const has = (kind, who) => ART[kind].includes(who);
export const extraSeats = (who, style) => ['type', 'turn'].filter((k) => has(k, who)).map((k) => `<img class="nsx" src="assets/room/seat/${who}-${k}.webp" alt="" data-of="${who}" data-sheet="${k}" style="${style};visibility:hidden">`).join('');
const base = (root, who) => root.querySelector(`.nsit[data-who="${who}"]`);
// sheet: ''(기본) | 'type' | 'turn', f: 칸 번호. 겹친 그림이 아직 안 왔으면 기본 그림을 쓴다
export function pose(root, who, sheet = '', f = 0) {
  const b = base(root, who); if (!b) return; const x = sheet && root.querySelector(`.nsx[data-of="${who}"][data-sheet="${sheet}"]`), ok = x && x.complete && x.naturalWidth > 0;
  for (const e of root.querySelectorAll(`.nsx[data-of="${who}"]`)) e.style.visibility = ok && e === x ? '' : 'hidden';
  b.style.visibility = ok ? 'hidden' : ''; (ok ? x : b).style.setProperty('--f', ok || !sheet ? f : 0); return !!ok;
}
export function leave(root, who) { const b = base(root, who); if (b) b.style.visibility = 'hidden'; for (const e of root.querySelectorAll(`.nsx[data-of="${who}"]`)) e.style.visibility = 'hidden'; }
