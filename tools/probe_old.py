# 2023년 이전 자료가 어디까지 받아지는지만 센다. 인증키는 찍지 않는다(가림).
import io, json, os, urllib.parse, urllib.request, zipfile, time
import xml.etree.ElementTree as ET
G, D = os.environ.get('DATA_GO_KR_KEY', ''), os.environ.get('DART_API_KEY', '')
def mask(t):
    t = str(t)
    for k in (G, D):
        if k:
            for v in {k, urllib.parse.quote(k, safe=''), urllib.parse.quote_plus(k)}: t = t.replace(v, '<키>')
    return t
def raw(u, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'stock-sim-probe/1.0'}), timeout=90) as r: return r.read()
        except Exception as e:
            err = mask(f'{type(e).__name__} {e}')[:120]; time.sleep(5 * (i + 1))
    return ('ERR ' + err).encode()
def gk(base, **p):
    q = urllib.parse.urlencode({'serviceKey': G, 'resultType': 'json', **p}, safe='%'); b = raw(f'{base}?{q}')
    try: j = json.loads(b.decode('utf-8', 'replace'))
    except Exception: return None, mask(b[:120])
    body = j.get('response', {}).get('body', {}); it = (body.get('items') or {}); it = it.get('item', []) if isinstance(it, dict) else []
    return int(body.get('totalCount') or 0), it
PRICE = 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'
INDEX = 'https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3/getStockMarketIndex_V3'
ETF = 'https://apis.data.go.kr/1160100/GetSecuritiesProductInfoService_V3/getETFPriceInfo_V3'
out = {'price': {}, 'etf': {}, 'kospi': {}, 'dart': {}}
for d in ['20170102', '20180102', '20190102', '20190603', '20191001', '20191202', '20200102', '20200601', '20210104', '20220103', '20221229']:
    n, _ = gk(PRICE, numOfRows=1, pageNo=1, basDt=d); out['price'][d] = n
    n, _ = gk(ETF, numOfRows=1, pageNo=1, basDt=d); out['etf'][d] = n
for ym in [('20170101', '20170201'), ('20190101', '20190201'), ('20191001', '20191101'), ('20200101', '20200201')]:
    n, it = gk(INDEX, numOfRows=40, pageNo=1, idxNm='코스피', beginBasDt=ym[0], endBasDt=ym[1]); out['kospi'][ym[0]] = n
# 2020-01-02와 2022-12-29 종목 목록(코드만)으로 DART 연결 비율과 나중에 빠진 종목 수를 센다
def codes(d):
    s, p = set(), 1
    while True:
        n, it = gk(PRICE, numOfRows=1000, pageNo=p, basDt=d)
        if not isinstance(it, list) or not it: break
        s |= {x['srtnCd'] for x in it if x.get('mrktCtg') in ('KOSPI', 'KOSDAQ')}
        if len(s) >= (n or 0) or p >= 6: break
        p += 1
    return s
a, b, c = codes('20200102'), codes('20221229'), codes('20261229')
z = zipfile.ZipFile(io.BytesIO(raw(f'https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key={urllib.parse.quote(D)}')))
cc = {e.findtext('stock_code').strip(): e.findtext('corp_code') for e in ET.fromstring(z.read(z.namelist()[0])).iter('list') if (e.findtext('stock_code') or '').strip()}
gone = a - c
out['map'] = {'2020_codes': len(a), '2020_mapped': len(a & set(cc)), 'gone_by_2026': len(gone), 'gone_mapped': len(gone & set(cc)), '2022_codes': len(b), '2022_gone_by_2026': len(b - c), '2022_gone_mapped': len((b - c) & set(cc))}
# DART 사업보고서 주요 계정: 연도별로 2020-01-02 종목 중 100곳(나중에 빠진 종목 우선)
sample = sorted(gone & set(cc))[:50] + sorted((a & c) & set(cc))[:50]
for y in [2016, 2017, 2018, 2019, 2021]:
    q = urllib.parse.urlencode({'crtfc_key': D, 'corp_code': ','.join(cc[s] for s in sample), 'bsns_year': y, 'reprt_code': '11011'})
    try: j = json.loads(raw(f'https://opendart.fss.or.kr/api/fnlttMultiAcnt.json?{q}').decode())
    except Exception as e: out['dart'][y] = mask(e)[:100]; continue
    got = {x['corp_code'] for x in j.get('list', [])}
    out['dart'][y] = {'status': j.get('status'), 'with_data': len(got), 'gone_with_data': len(got & {cc[s] for s in sample[:50]})}
print('@@JSON@@'); print(json.dumps(out, ensure_ascii=False)); print('@@END@@')
