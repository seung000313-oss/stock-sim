// 새 동료가 처음 나타나는 연출. 인물의 성격마다 하나씩 다르다. 움직임 줄이기를 켜면 그냥 나타난다
import { $, $$, anim, el, still, PACE } from './ui.js';

const F = 'ease-out', at = (ms, fn) => setTimeout(fn, ms / PACE), fade = [{ opacity: 0 }, { opacity: 1 }];
const cover = (box, cls, html = '') => { const n = el(`<div class="fx fx-${cls}" aria-hidden="true">${html}</div>`); $('.talkbox', box).before(n); return n; };
const away = (n, k, ms, delay = 0) => anim(n, k, ms, { delay: delay / PACE, easing: F }).then(() => n.remove());
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const E = { // [걸리는 시간, 연출(무대, 인물, 소리)]
  chaewon: [700, (b, a, s) => { anim(a, [{ clipPath: 'circle(0 at 50% 40%)' }, { clipPath: 'circle(75% at 50% 40%)' }], 700, { easing: F }); s('hop'); }], // 살며시 원이 열린다
  sera: [620, (b, a, s) => { anim(a, [{ translate: '100% 0', rotate: '5deg' }, { translate: '-7% 0', rotate: '-3deg', offset: 0.65 }, { translate: '1.5% 0', rotate: '1deg', offset: 0.84 }, { translate: '0 0', rotate: '0deg' }], 620); anim(b, [0, 6, -5, 3, 0].map((x) => ({ translate: `${x}px 0` })), 300, { delay: 300 / PACE }); s('roll'); at(340, () => s('thud')); }], // 달려오다 미끄러져 멈춘다
  doyun: [1150, (b, a, s) => { const c = cover(b, 'doors', '<i></i><i></i><b></b>'); anim($('b', c), [{ rotate: '0deg' }, { rotate: '0deg', offset: 0.3 }, { rotate: '90deg', offset: 0.5 }, { rotate: '90deg' }], 700); for (const [i, n] of [...c.children].slice(0, 2).entries()) anim(n, [{ translate: '0 0' }, { translate: `${i ? 101 : -101}% 0` }], 450, { delay: 700 / PACE, fill: 'both' }); away(c, [{ opacity: 1 }, { opacity: 1 }], 1150); at(700, () => $('b', c)?.remove()); at(260, () => s('turn')); at(700, () => s('thud')); }], // 문의 자물쇠가 돌고 양쪽으로 열린다
  rumi: [1300, (b, a, s) => { const c = cover(b, 'wave', rep(13, (i) => `<i style="--h:${20 + (i * 37) % 70}%;--d:${i * 40}ms"></i>`)); anim(a, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], 1300); away(c, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], 1300); s('low'); at(600, () => s('tick')); }], // 소리 막대가 잦아들고 나타난다
  serin: [950, (b, a, s) => { const c = cover(b, 'board', '<i></i>'); anim($('i', c), [{ scale: '0 1' }, { scale: '1 1' }], 380, { fill: 'both' }); away(c, [{ translate: '0 0' }, { translate: '0 0', offset: 0.5 }, { translate: '-101% 0' }], 950); for (const t of [0, 120, 240]) at(t, () => s('tick')); at(480, () => s('roll')); }], // 칠판에 밑줄을 긋고 옆으로 민다
  gyeol: [1250, (b, a, s) => { const c = cover(b, 'dark'); anim(a, [{ filter: 'brightness(0)' }, { filter: 'brightness(0)', offset: 0.6 }, { filter: 'brightness(1)', offset: 0.62 }, { filter: 'brightness(1)' }], 1250); away(c, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0, offset: 0.62 }, { opacity: 0 }], 1250); s('low'); at(760, () => s('crack')); }], // 그림자로 서 있다가 불이 켜진다
  jian: [1500, (b, a, s) => { const c = cover(b, 'lens'), p = [['24%', '30%'], ['74%', '52%'], ['34%', '62%'], ['50%', '34%']]; away(c, [...p.map(([x, y]) => ({ '--x1': x, '--y1': y, '--r1': '56px' })), { '--x1': '50%', '--y1': '34%', '--r1': '1400px' }], 1500); for (const t of [0, 380, 760]) at(t, () => s('tick')); at(1160, () => s('win2')); }], // 돋보기가 훑다가 찾아낸다
};
export const hasEnter = (who) => who in E;
export function enter(box, who, actor, sfx) { if (still()) return 0; const [ms, run] = E[who], bd = $('.bd', box); box.classList.add('enter'); run(box, actor, sfx); at(ms, () => { box.classList.remove('enter'); $$('.fx', box).forEach((n) => n.remove()); [actor, bd].forEach((n) => n.getAnimations().forEach((v) => v.cancel())); }); return ms / PACE; }
