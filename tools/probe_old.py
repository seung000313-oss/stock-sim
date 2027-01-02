# 한 번에 묻는 줄 수에 따라 2020년 시세 응답이 얼마나 걸리는지만 잰다. 인증키는 찍지 않는다.
import json, os, time, urllib.parse, urllib.request
G = os.environ.get('DATA_GO_KR_KEY', '')
PRICE = 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'
for rows, d in [(1, '20200102'), (200, '20200102'), (200, '20200103'), (500, '20200106'), (1000, '20200107'), (200, '20230103'), (1000, '20230104')]:
    q = urllib.parse.urlencode({'serviceKey': G, 'resultType': 'json', 'numOfRows': rows, 'pageNo': 1, 'basDt': d}, safe='%'); t = time.time()
    try:
        with urllib.request.urlopen(urllib.request.Request(f'{PRICE}?{q}', headers={'User-Agent': 'stock-sim-probe/1.0'}), timeout=60) as r: b = r.read(); n = len(json.loads(b)['response']['body']['items']['item'])
        print(rows, d, f'{time.time() - t:.1f}초', n, '줄', flush=True)
    except Exception as e: print(rows, d, f'{time.time() - t:.1f}초', type(e).__name__, flush=True)
