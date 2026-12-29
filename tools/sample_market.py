# 지어낸 시장 자료. 실제 자료(tools/market.py)와 같은 모양으로 data/market/sample.json을 만든다.
# 종목은 모두 지어낸 이름이고 코드는 X로 시작한다. 실제 추천으로 보이지 않게 화면에 '예시'를 붙인다.
import json, math, random, datetime as dt, sys
root = sys.argv[1] if len(sys.argv) > 1 else '.'
r = random.Random(20261228)
END = dt.date(2026, 12, 28)
days = []
d = END
while len(days) < 130:
    if d.weekday() < 5: days.append(d)
    d -= dt.timedelta(days=1)
days.reverse()
SPEC = [  # 이름, 시장, 업종, 시작가, 추세(일), 변동성, EPS, BPS, ROE, 부채비율, 배당수익률, 공시
    ('예시반도체', 'KOSPI', '반도체', 41000, 0.0016, 0.018, 3900, 30500, 12.8, 48, 1.4, [(-6, '자기주식 취득 결정', 1), (-40, '분기 실적(영업이익 증가)', 1)]),
    ('가상바이오', 'KOSDAQ', '바이오', 18200, 0.0004, 0.041, -620, 5100, -11.5, 92, 0, [(-3, '유상증자 결정(제3자배정)', -1), (-25, '임상 2상 결과 발표', 0)]),
    ('모의건설', 'KOSPI', '건설', 9300, -0.0011, 0.016, 1450, 21400, 6.8, 188, 3.1, [(-12, '단일판매·공급계약 체결', 1)]),
    ('샘플식품', 'KOSPI', '음식료', 62000, 0.0007, 0.010, 5200, 48000, 10.9, 61, 2.2, [(-30, '현금배당 결정', 1)]),
    ('연습에너지', 'KOSPI', '에너지', 27500, 0.0021, 0.022, 2600, 19800, 13.1, 104, 1.8, [(-2, '분기 실적(영업이익 증가)', 1), (-50, '전환사채 발행 결정', -1)]),
    ('테스트게임즈', 'KOSDAQ', '게임', 33800, -0.0019, 0.029, 900, 14100, 6.4, 37, 0, [(-8, '최대주주 변경', -1)]),
    ('가상화학', 'KOSPI', '화학', 118000, -0.0006, 0.017, 7300, 152000, 4.8, 79, 2.5, []),
    ('예시은행지주', 'KOSPI', '금융', 54300, 0.0012, 0.011, 11800, 132000, 8.9, 0, 5.2, [(-15, '자기주식 소각 결정', 1)]),
    ('모의로봇', 'KOSDAQ', '기계', 12900, 0.0035, 0.038, 210, 4300, 4.9, 66, 0, [(-1, '단일판매·공급계약 체결', 1), (-4, '주요사항보고서(전환사채)', -1)]),
    ('샘플유통', 'KOSPI', '유통', 15700, -0.0008, 0.013, 1100, 26400, 4.2, 142, 2.9, []),
    ('연습소재', 'KOSDAQ', '2차전지', 47200, 0.0009, 0.034, 1800, 16900, 10.6, 115, 0.3, [(-20, '시설투자 결정', 0)]),
    ('테스트통신', 'KOSPI', '통신', 38900, 0.0003, 0.008, 3300, 41800, 7.9, 96, 5.8, [(-45, '현금배당 결정', 1)]),
]
def tick(p):
    for lim, t in ((2000, 1), (5000, 5), (20000, 10), (50000, 50), (200000, 100), (500000, 500)):
        if p < lim: return t
    return 1000
stocks = []
for i, (name, mkt, sec, p0, mu, sig, eps, bps, roe, debt, div, disc) in enumerate(SPEC):
    p, px, base_v = p0, [], int(4e9 / p0 * (0.6 + r.random()))
    for k, day in enumerate(days):
        shock = 0
        for off, _, tone in disc:
            if len(days) + off == k: shock += tone * sig * (2.5 if mkt == 'KOSDAQ' else 1.6)
        ret = mu + sig * r.gauss(0, 1) + shock
        o = p * (1 + sig * r.gauss(0, 0.3)); c = max(tick(p), p * (1 + ret)); h = max(o, c) * (1 + abs(r.gauss(0, sig / 2))); l = min(o, c) * (1 - abs(r.gauss(0, sig / 2)))
        rnd = lambda x: int(round(x / tick(x)) * tick(x))
        v = int(base_v * (1 + abs(ret) / sig * 0.6) * (3.5 if shock else 1) * (0.7 + r.random() * 0.6))
        px.append([day.isoformat(), rnd(o), rnd(h), rnd(l), rnd(c), v]); p = c
    stocks.append({ 'code': f'X{i + 1:04d}', 'name': name, 'market': mkt, 'sector': sec, 'shares': int(3e11 / p0 * (0.5 + r.random())), 'eps': eps, 'bps': bps, 'roe': roe, 'debt': debt, 'div': div, 'halt': False,
        'px': px, 'disc': [{ 'date': days[len(days) + off].isoformat(), 'title': t, 'tone': tone, 'url': None } for off, t, tone in disc] })
out = { 'asof': END.isoformat(), 'sample': True, 'discKnown': True, 'haltKnown': True, 'source': '지어낸 예시 자료(실제 종목 아님)', 'stocks': stocks }
json.dump(out, open(f'{root}/data/market/sample.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('sample', len(stocks), 'stocks', len(days), 'days')
