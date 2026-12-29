# 홈 화면 아이콘. safety-sim·history-sim과 같은 규격(icon.svg, 32·192·512, 둥근 사각형은 투명 모서리, apple-touch와 maskable은 꽉 찬 사각형)
# 그림: 오르는 양봉 세 개와 바닥선. 마지막 봉은 상승을 뜻하는 빨강. python3 -I tools/icon.py
import sys
from PIL import Image, ImageDraw
root = sys.argv[1] if len(sys.argv) > 1 else '.'
BG, FG, UP = '#1b1a3a', '#ffffff', '#ff5a4e'
# (x, y, w, h, 색) — 128칸 기준
SHAPES = [(30, 50, 4, 46, FG), (24, 60, 16, 26, FG), (58, 36, 4, 52, FG), (52, 46, 16, 30, FG), (86, 18, 4, 56, UP), (80, 26, 16, 34, UP), (18, 100, 92, 6, FG)]
def svg():
    body = ''.join(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"/>' for x, y, w, h, c in SHAPES)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="512" height="512">\n  <title>투자 복기실</title>\n  <rect width="128" height="128" rx="29" fill="{BG}"/>\n  {body}\n</svg>\n'
def draw(size, full=False, safe=1.0):
    s = 4; S = size * s; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    if full: d.rectangle([0, 0, S, S], fill=BG)
    else: d.rounded_rectangle([0, 0, S - 1, S - 1], radius=29 * S / 128, fill=BG)
    k = S / 128 * safe; o = S * (1 - safe) / 2
    for x, y, w, h, c in SHAPES: d.rectangle([o + x * k, o + y * k, o + (x + w) * k - 1, o + (y + h) * k - 1], fill=c)
    return im.resize((size, size), Image.LANCZOS)
open(f'{root}/icon.svg', 'w', encoding='utf-8').write(svg())
draw(32).save(f'{root}/assets/icon/icon-32.png'); draw(192).save(f'{root}/assets/icon/icon-192.png'); draw(512).save(f'{root}/assets/icon/icon-512.png')
draw(180, full=True, safe=0.9).save(f'{root}/assets/icon/apple-touch-icon.png'); draw(512, full=True, safe=0.78).save(f'{root}/assets/icon/maskable-512.png')
print('icons ok')
