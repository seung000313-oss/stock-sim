// 증권사 잔고 화면 캡처를 이 기기 안에서 읽는다. 캡처와 읽은 글은 어디로도 보내지 않고 저장하지도 않는다.
// 글자 읽기는 저장소에 함께 둔 tesseract.js(vendor/ocr)로 하고, 칸 찾기와 검산은 core/shotread.js가 한다.
import { readImage, mergeShots } from '../core/shotread.js';

const at = (p) => new URL(p, location.href).href;
let lib = null;
function load() {
  if (lib) return lib;
  lib = new Promise((ok, no) => { if (window.Tesseract) return ok(window.Tesseract); const s = document.createElement('script'); s.src = at('vendor/ocr/tesseract.min.js'); s.onload = () => ok(window.Tesseract); s.onerror = () => { lib = null; no(new Error('글자 읽기 파일을 받지 못했어요. 인터넷 연결을 확인해 주세요.')); }; document.head.append(s); });
  return lib;
}
const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// 여러 장을 차례로 읽는다. 작업자(글자 읽기 도구)는 한 번만 열어 모든 장에 같이 쓴다
export async function readMany(files, names, step = () => {}) {
  step('글자 읽기 도구를 여는 중이에요(처음 한 번은 10MB쯤 받아요)'); const T = await load();
  const opt = { workerPath: at('vendor/ocr/worker.min.js'), corePath: at('vendor/ocr/core'), langPath: at('vendor/ocr/lang'), gzip: true };
  const W = { 'kor+eng': await T.createWorker('kor+eng', 1, opt), kor: await T.createWorker('kor', 1, opt) };
  const deps = { make, async ocr(c, o) {
    const w = W[o.lang ?? 'kor+eng']; await w.setParameters({ tessedit_pageseg_mode: o.psm ?? '3', tessedit_char_whitelist: o.white ?? '' });
    const { data } = await w.recognize(c, {}, { blocks: true, text: true }); const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
    return { text: data.text, words, conf: data.confidence };
  } };
  try {
    const lists = [];
    for (const [i, f] of files.entries()) { const img = await createImageBitmap(f); try { lists.push((await readImage(img, names, deps, (t) => step(`${files.length}장 중 ${i + 1}장째: ${t}`))).rows); } finally { img.close?.(); } }
    return mergeShots(lists);
  } finally { await Promise.all(Object.values(W).map((w) => w.terminate())); }
}
