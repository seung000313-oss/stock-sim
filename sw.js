// tools/build.mjs가 버전과 파일 목록을 채운다. 손으로 고치지 않는다.
const ID = 'stock-sim', CACHE = `${ID}-37dc91d59e`, FILES = ["app/art.js", "app/audio.js", "app/backdrop.js", "app/bgm.js", "app/book.js", "app/calc.js", "app/cg.js", "app/clips.js", "app/crisis.js", "app/crisisart.js", "app/enter.js", "app/fx.js", "app/games.css", "app/games1.js", "app/games2.js", "app/games3.js", "app/games4.js", "app/guide.css", "app/guide.js", "app/hub.js", "app/ledger.css", "app/ledger.js", "app/lock.js", "app/main.js", "app/map2.js", "app/play.js", "app/scene.js", "app/sets.js", "app/stage.css", "app/stageui.js", "app/start.js", "app/store.js", "app/storyui.js", "app/style.css", "app/ui.js", "assets/cast/blue.webp", "assets/cast/chaewon.webp", "assets/cast/doyun.webp", "assets/cast/gyeol.webp", "assets/cast/jian.webp", "assets/cast/red.webp", "assets/cast/rumi.webp", "assets/cast/sera.webp", "assets/cast/serin.webp", "assets/cast/yellow.webp", "assets/fonts/Galmuri11-Bold.woff2", "assets/fonts/OFL.txt", "assets/icon/apple-touch-icon.png", "assets/icon/icon-192.png", "assets/icon/icon-32.png", "assets/icon/icon-512.png", "assets/icon/maskable-512.png", "core/bond.js", "core/calc.js", "core/crisis.js", "core/deck.js", "core/games.js", "core/guide.js", "core/ledger.js", "core/mark.js", "core/pack.js", "core/parts.js", "core/puzzles.js", "core/rng.js", "core/run.js", "core/save.js", "core/stage.js", "core/story.js", "data/balance.json", "data/bank.json", "data/cast.json", "data/clips.json", "data/crisis.json", "data/fx.json", "data/guide/1.txt", "data/guide/2.txt", "data/guide/3.txt", "data/guide/4.txt", "data/guide/5.txt", "data/guide/6.txt", "data/guide/media.json", "data/howto.json", "data/meet.json", "data/stages.json", "data/story.json", "data/zones.json", "icon.svg", "index.html", "manifest.json"];
self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()), // 다음에 열 때 새 판이 나오게 한다
));
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(
  // 같은 도메인의 다른 게임 캐시는 지우지 않는다.
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(`${ID}-`) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const path = u.pathname.slice(scope.pathname.length) || 'index.html';
  if (!FILES.includes(path)) return; // 목록에 없는 요청(로그인 응답 등)은 저장하지 않는다
  e.respondWith(caches.open(CACHE).then((c) => c.match(path)).then((r) => r || fetch(e.request)));
});
