# 어두운 배경을 가장자리에서부터 지운다(도하린 전신에 썼다). python3 -I tools/cutbg.py <밝기 기준> <메움 크기>
import sys
from collections import deque
from PIL import Image, ImageFilter
T = int(sys.argv[1]); im = Image.open('/tmp/harin/harin.png').convert('RGBA'); W, H = im.size; px = im.load()
bg = bytearray(W * H); q = deque()
def dark(p): return p[3] < 128 or max(p[:3]) < T
for x in range(W):
    for y in (0, H - 1): q.append((x, y))
for y in range(H):
    for x in (0, W - 1): q.append((x, y))
while q:
    x, y = q.popleft(); i = y * W + x
    if bg[i] or not dark(px[x, y]): continue
    bg[i] = 1
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < W and 0 <= ny < H and not bg[ny * W + nx]: q.append((nx, ny))
m = Image.frombytes('L', (W, H), bytes(0 if b else 255 for b in bg))
m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
C = int(sys.argv[2]) if len(sys.argv) > 2 else 11
m = m.filter(ImageFilter.MaxFilter(C)).filter(ImageFilter.MinFilter(C))  # 머리카락 사이 가는 선 메우기
m = m.filter(ImageFilter.MaxFilter(5))  # 원본 바깥 선 2px 살리기
ring = m.filter(ImageFilter.MaxFilter(3))
out = Image.new('RGBA', (W, H), (0, 0, 0, 0)); out.paste((24, 18, 30, 255), (0, 0), ring)
body = im.copy(); body.putalpha(255); out.paste(body, (0, 0), m)
out.save(f'/tmp/harin/cut{T}.png'); print(T, out.getchannel('A').getbbox())
chk = Image.new('RGBA', (W, H), (235, 238, 245, 255)); chk.alpha_composite(out); chk.convert('RGB').save(f'/tmp/harin/chk{T}.png')
