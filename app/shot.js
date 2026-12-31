// 증권사 잔고 화면 캡처를 이 기기 안에서 읽는다. 캡처와 읽은 글은 어디로도 보내지 않고 저장하지도 않는다.
// 글자 읽기는 저장소에 함께 둔 tesseract.js(vendor/ocr)로 하고, 보유 종목 찾기는 core/shot.js가 한다.
import { parseHoldings } from '../core/shot.js';

const at = (p) => new URL(p, location.href).href;
let lib = null;
function load() {
  if (lib) return lib;
  lib = new Promise((ok, no) => { if (window.Tesseract) return ok(window.Tesseract); const s = document.createElement('script'); s.src = at('vendor/ocr/tesseract.min.js'); s.onload = () => ok(window.Tesseract); s.onerror = () => { lib = null; no(new Error('글자 읽기 파일을 받지 못했어요. 인터넷 연결을 확인해 주세요.')); }; document.head.append(s); });
  return lib;
}
// 작은 캡처는 키우고 흑백으로 바꿔 읽기 쉽게 한다
async function prep(file) {
  const img = await createImageBitmap(file), k = img.width < 1000 ? 2 : 1, c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k; const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.2)'; g.drawImage(img, 0, 0, c.width, c.height); img.close?.();
  return c;
}
export async function read(file, names, step = () => {}) {
  step('글자 읽기 도구를 여는 중이에요(처음 한 번은 10MB쯤 받아요)'); const T = await load();
  const w = await T.createWorker('kor+eng', 1, { workerPath: at('vendor/ocr/worker.min.js'), corePath: at('vendor/ocr/core'), langPath: at('vendor/ocr/lang'), gzip: true, logger: (m) => { if (m.status === 'recognizing text') step(`글자를 읽는 중 ${Math.round(m.progress * 100)}%`); } });
  try { step('캡처를 준비하는 중이에요'); const { data } = await w.recognize(await prep(file)); return parseHoldings(data.text.split('\n'), names); }
  finally { await w.terminate(); }
}
