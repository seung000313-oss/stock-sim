# sw.js의 판 번호와 파일 목록을 채운다. python3 -I tools/build.py <저장소 폴더>
import hashlib, json, os, re, sys
root = sys.argv[1] if len(sys.argv) > 1 else '.'
keep = ['app', 'assets', 'core', 'data']
lazy = ['assets/room/', 'assets/room-neon/', 'assets/walk/', 'assets/office2/'] # 테마 그림은 처음 쓸 때 받아 둔다(고른 테마 그림만 받게)
files = sorted([os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for k in keep for d, _, fs in os.walk(os.path.join(root, k)) for f in fs if not f.startswith('.') and 'market' not in os.path.relpath(d, root).replace(os.sep, '/').split('/')] + ['icon.svg', 'index.html', 'manifest.json'])
h = hashlib.sha1()
for f in files: h.update(f.encode()); h.update(open(os.path.join(root, f), 'rb').read())
files = [f for f in files if not any(f.startswith(p) for p in lazy)]
ver = h.hexdigest()[:10]
sw = open(os.path.join(root, 'sw.js'), encoding='utf-8').read()
sw = re.sub(r"const ID = '[^']*', CACHE = `\$\{ID\}-[^`]*`, FILES = \[.*?\](?:, LAZY = \[.*?\])?;", f"const ID = 'stock-sim', CACHE = `${{ID}}-{ver}`, FILES = {json.dumps(files, ensure_ascii=False)}, LAZY = {json.dumps(lazy)};", sw, count=1, flags=re.S)
open(os.path.join(root, 'sw.js'), 'w', encoding='utf-8').write(sw)
idx = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
idx = re.sub(r'data-build="[^"]*"', f'data-build="{ver}"', idx)
open(os.path.join(root, 'index.html'), 'w', encoding='utf-8').write(idx)
print('판', ver, '파일', len(files))
