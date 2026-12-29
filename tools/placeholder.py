# 임시 인물 그림. Dot 그림이 오기 전까지 쓰는 색 실루엣(312x503). python3 -I tools/placeholder.py
import json, sys
from PIL import Image, ImageDraw
root = sys.argv[1] if len(sys.argv) > 1 else '.'
cast = json.load(open(f'{root}/data/cast.json'))
def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
for key, p in cast.items():
    W, H, s = 312, 503, 4
    im = Image.new('RGBA', (W // s, H // s), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    c = hexrgb(p['color']); dark = tuple(max(0, v - 90) for v in c) + (255,); ink = (40, 36, 48, 255); skin = (255, 224, 196, 255)
    cx = 158 // s
    d.rectangle([cx - 16, 66, cx - 6, 118], fill=dark, outline=ink); d.rectangle([cx + 6, 66, cx + 16, 118], fill=dark, outline=ink)  # 다리
    d.polygon([(cx - 26, 70), (cx + 26, 70), (cx + 20, 40), (cx - 20, 40)], fill=c + (255,), outline=ink)  # 몸
    d.ellipse([cx - 28, 14, cx + 28, 66], fill=skin, outline=ink)  # 얼굴
    d.pieslice([cx - 30, 10, cx + 30, 58], 180, 360, fill=dark, outline=ink)  # 머리카락
    d.rectangle([cx - 12, 40, cx - 8, 46], fill=ink); d.rectangle([cx + 8, 40, cx + 12, 46], fill=ink)  # 눈
    im = im.resize((W, H), Image.NEAREST)
    im.save(f'{root}/assets/cast/{key}.webp', lossless=True)
    p['img'] = {'box': [98, 6, 310, 501], 'base': [97, 5, 312, 503], 'face': {}}
json.dump(cast, open(f'{root}/data/cast.json', 'w'), ensure_ascii=False, indent=1)
print('placeholders', len(cast))
