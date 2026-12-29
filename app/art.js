// 인물 그림. 몸 한 장과 표정 시트(얼굴만 보이는 자리)를 쓴다. mood는 1 낯가림, 2 호기심, 3 미소, 4 설렘, 5 윙크, 6 활짝 웃음
import { esc, PACE, still } from './ui.js';
let cast = {};
const NAMED = { hurt: 1, hint: 2, calm: 3, happy: 5 }, FACE = [146, 66, 218, 218];
export const setCast = (c) => { cast = c; };
export const src = (who) => `assets/cast/${who}.webp`;
const sheet = (who, n) => `assets/cast/${who}-${Math.min(6, Math.max(1, Number(n) || 3))}.webp`;
export const frame = (who) => cast[who].img;
const at = ([x, y, w, h]) => `x="${x}" y="${y}" width="${w}" height="${h}"`;
export const portrait = (who, { mood = 3, name = '', face = false, cls = 'who' } = {}) => {
  const i = cast[who].img, n = NAMED[mood] ?? mood;
  if (face && i.sheet) return `<svg class="${cls} face" viewBox="0 0 256 256" preserveAspectRatio="xMidYMid slice" data-who="${who}" data-mood="${n}" data-sheet ${name ? `role="img" aria-label="${esc(name)}"` : 'aria-hidden="true"'}><image data-face-layer href="${sheet(who, n)}" x="0" y="0" width="256" height="256"/></svg>`; // Dot 표정 시트의 한 칸
  return `<svg class="${cls}${face ? ' face' : ''}" viewBox="${(face ? FACE : i.box).join(' ')}" preserveAspectRatio="xMidYMax ${face ? 'slice' : 'meet'}" data-who="${who}" data-mood="${n}" ${name ? `role="img" aria-label="${esc(name)}"` : 'aria-hidden="true"'}><image href="${src(who)}" ${at(i.base)}/>${i.face[n] ? `<image data-face-layer href="assets/cast/${who}-${n}.webp" ${at(i.face[n])}/>` : ''}</svg>`;
};
export const chibi = (who) => portrait(who, { cls: 'chibi' });

// 같은 원본 몸 위에 표정만 교체한다. 연타해도 늦게 로드된 과거 표정이 다시 나오지 않는다.
const pending = new WeakMap(), images = new Map();
function prepared(url) {
  if (!images.has(url)) {
    const img = new Image();
    const ready = img.decode ? (img.src = url, img.decode()) : new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
    images.set(url, ready.then(() => true, () => { images.delete(url); return false; }));
  }
  return images.get(url);
}
export function setMood(svg, who, mood) {
  if (!svg || svg.dataset.who !== who) return false;
  const n = NAMED[mood] ?? mood, task = {}, i = cast[who].img;
  pending.set(svg, task);
  if (svg.dataset.mood === String(n)) return true;
  if (svg.hasAttribute('data-sheet')) { const url = sheet(who, n); prepared(url).then((ok) => { if (ok && pending.get(svg) === task && svg.isConnected) { svg.querySelector('[data-face-layer]')?.setAttribute('href', url); svg.dataset.mood = n; } }); return true; }
  const apply = () => {
    if (pending.get(svg) !== task || !svg.isConnected) return;
    const prev = svg.querySelector('[data-face-layer]');
    if (i.face[n]) {
      const next = document.createElementNS('http://www.w3.org/2000/svg', 'image');
      next.setAttribute('data-face-layer', '');
      next.setAttribute('href', `assets/cast/${who}-${n}.webp`);
      ['x', 'y', 'width', 'height'].forEach((k, j) => next.setAttribute(k, i.face[n][j]));
      prev ? prev.replaceWith(next) : svg.append(next);
    } else prev?.remove();
    svg.dataset.mood = n;
  };
  if (i.face[n]) prepared(`assets/cast/${who}-${n}.webp`).then((ok) => { if (ok) apply(); });
  else apply();
  return true;
}
// 얼굴·몸 레이어는 함께 움직이며 발쪽을 축으로 짧고 작은 반응만 준다.
const gestures = new WeakMap();
export function reactPortrait(svg, kind = 'speak') {
  if (!svg || still()) return;
  const prior = gestures.get(svg);
  prior?.cancel();
  const frames = kind === 'speak'
    ? [{ scale: '1 1' }, { scale: '.995 1.022', offset: .30 }, { scale: '1.008 .994', offset: .65 }, { scale: '1 1' }]
    : [{ scale: '1 1' }, { scale: '1.018 .97', offset: .2 }, { scale: '.993 1.025', offset: .55 }, { scale: '1 1' }];
  // 별도 scale 속성이 CSS의 작은 기본 호흡이나 회전과 충돌하지 않는다.
  if (!svg.animate) return;
  const a = svg.animate(frames, { duration: 300 / PACE, fill: 'none', easing: 'cubic-bezier(.24,.6,.38,1)' });
  gestures.set(svg, a); a.finished.catch(() => {}).then(() => { if (gestures.get(svg) === a) gestures.delete(svg); });
}
