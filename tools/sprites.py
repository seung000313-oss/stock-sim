# Dot에서 받은 인물·보스 그림을 게임용 webp로 바꾼다. python3 -I tools/sprites.py <받은 그림 폴더> [저장소 폴더]
# 몸 1024x1536 → assets/cast/{key}.webp, 표정 3x2 → assets/cast/{key}-{1..6}.webp, 보스 1536 → assets/boss/{n}.webp, {n}-hit.webp
# 원본은 4px 한 칸 픽셀 그림이라 절반으로 줄여도(최근접) 칸이 깨지지 않는다.
import json, os, sys
from PIL import Image
src = sys.argv[1]; root = sys.argv[2] if len(sys.argv) > 2 else '.'
KEY = {'harin': 'blue', 'taeo': 'red', 'bora': 'yellow'}  # Dot 파일 이름 → 게임 안 키
cast = json.load(open(f'{root}/data/cast.json', encoding='utf-8'))
half = lambda im: im.resize((im.width // 2, im.height // 2), Image.NEAREST)
def save(im, path): im.save(path, 'WEBP', lossless=True, quality=100, method=6)
done, faces, skip = [], [], []
for f in sorted(os.listdir(src)):
    name, ext = os.path.splitext(f)
    if ext.lower() != '.png' or name.startswith('boss'): continue
    sheet = name.endswith('-faces'); key = KEY.get(name.removesuffix('-faces'), name.removesuffix('-faces'))
    if key not in cast: skip.append(f); continue
    im = Image.open(os.path.join(src, f)).convert('RGBA')
    if sheet:
        if im.size != (1536, 1024): skip.append(f'{f} 크기 {im.size}'); continue
        for i in range(6):
            x, y = i % 3 * 512, i // 3 * 512
            save(half(im.crop((x, y, x + 512, y + 512))), f'{root}/assets/cast/{key}-{i + 1}.webp')
        cast[key]['img']['sheet'] = True; faces.append(key); continue
    if im.size != (1024, 1536): skip.append(f'{f} 크기 {im.size}'); continue
    im = half(im); l, t, r, b = im.getchannel('A').getbbox(); pad = 4
    l, t, r, b = max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b)
    save(im.crop((l, t, r, b)), f'{root}/assets/cast/{key}.webp')
    w, h = r - l, b - t; cast[key]['img'] = {'box': [0, 0, w, h], 'base': [0, 0, w, h], 'face': {}, **({'sheet': True} if cast[key]['img'].get('sheet') else {})}; done.append(key)
for key in faces:  # 몸보다 표정 파일을 먼저 읽었어도 표시를 남긴다
    cast[key]['img']['sheet'] = True
os.makedirs(f'{root}/assets/boss', exist_ok=True); boss = []
for n in range(1, 7):
    a, b = os.path.join(src, f'boss-{n}.png'), os.path.join(src, f'boss-{n}-hit.png')
    if not os.path.exists(a): continue
    ims = [half(Image.open(p).convert('RGBA')) for p in (a, b) if os.path.exists(p)]
    boxes = [i.getchannel('A').getbbox() for i in ims]; box = (min(x[0] for x in boxes), min(x[1] for x in boxes), max(x[2] for x in boxes), max(x[3] for x in boxes))
    save(ims[0].crop(box), f'{root}/assets/boss/{n}.webp')
    if len(ims) > 1: save(ims[1].crop(box), f'{root}/assets/boss/{n}-hit.webp')
    boss.append(n)
json.dump(cast, open(f'{root}/data/cast.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('몸', done); print('표정', faces); print('보스', boss); print('건너뜀', skip)
print('그림 없음', [k for k in cast if k not in done])
