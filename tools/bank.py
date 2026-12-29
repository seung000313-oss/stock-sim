# content/*.txt 원고를 data/bank.json으로 바꾼다. python3 -I tools/bank.py <저장소 폴더>
# 원고 문법
#   # 아이디 | 개념 코드 | 출처 | 기준일
#   ? 문제
#   - 정답 줄. [핵심어] 뒤에 {오답1|오답2|오답3}을 붙이면 그 빈칸의 오답 보기가 된다
#   x 틀린 문장(목록 놀이의 가짜 답)
#   ! 해설
import json, re, sys, glob
root = sys.argv[1] if len(sys.argv) > 1 else '.'
items, ids = [], set()
for f in sorted(glob.glob(f'{root}/content/*.txt')):
    q = None
    for n, raw in enumerate(open(f, encoding='utf-8'), 1):
        l = raw.strip()
        if not l or l.startswith('//'): continue
        tag, body = l[0], l[2:].strip()
        if tag == '#':
            parts = [p.strip() for p in body.split('|')]
            qid, c, src, asof = (parts + ['', '', '', ''])[:4]
            if qid in ids: sys.exit(f'{f}:{n} 아이디 겹침 {qid}')
            ids.add(qid); q = {'id': qid, 'c': c, 'y': [asof or '2026-12 기준'], 'p': '', 'a': [], 'w': [], 'd': {}, 'src': src}; items.append(q)
        elif q is None: sys.exit(f'{f}:{n} 문제 머리줄이 없다')
        elif tag == '?': q['p'] = body
        elif tag == '-':
            m = re.search(r'\{([^}]*)\}\s*$', body)
            if m:
                q['d'][str(len(q['a']))] = [t.strip() for t in m.group(1).split('|') if t.strip()]
                body = body[:m.start()].rstrip()
            q['a'].append(body)
        elif tag == 'x': q['w'].append(body)
        elif tag == '!': q['note'] = body
        else: sys.exit(f'{f}:{n} 모르는 줄: {l}')
for q in items:
    if not q['p'] or not q['a']: sys.exit(f'{q["id"]} 문제나 답이 비었다')
    if not q['w']: del q['w']
    if not q['d']: del q['d']
    q['n'] = len(q['a'])
json.dump(items, open(f'{root}/data/bank.json', 'w', encoding='utf-8'), ensure_ascii=False)
print('문제', len(items))
