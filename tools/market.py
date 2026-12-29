# 실제 시장 자료 수집. GitHub Actions가 하루 한 번 돌린다(.github/workflows/market.yml).
# 키는 저장소 비밀값에만 둔다: DART_API_KEY(금융감독원 오픈DART), DATA_GO_KR_KEY(공공데이터포털 금융위원회_주식시세정보).
# 승현의 종목 목록은 쓰지 않는다. 시장 전체를 받아 data/market/latest.json을 만들고, 화면이 기기 안의 장부로 거른다.
import datetime as dt, json, os, sys, time, urllib.parse, urllib.request
root = sys.argv[1] if len(sys.argv) > 1 else '.'
DART, GOKR = os.environ.get('DART_API_KEY', ''), os.environ.get('DATA_GO_KR_KEY', '')
if not GOKR: print('DATA_GO_KR_KEY가 없어 건너뜀'); sys.exit(0)
KEEP, PXF = 130, os.environ.get('PX_STORE', f'{root}/.cache/px.json')  # 시세 누적본은 Actions 캐시에만 두고 저장소에 넣지 않는다
os.makedirs(os.path.dirname(PXF), exist_ok=True)
def get(url, tries=3):
    for k in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return json.loads(r.read().decode('utf-8'))
        except Exception as e:
            if k == tries - 1: raise
            time.sleep(3 * (k + 1))
def day_prices(d):  # 그날 전 종목 시세. 휴장일이면 빈 목록
    q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': 4000, 'pageNo': 1, 'basDt': d.strftime('%Y%m%d')}, safe='%')
    j = get(f'https://apis.data.go.kr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo?{q}')
    it = j.get('response', {}).get('body', {}).get('items', {}) or {}
    return it.get('item', []) if isinstance(it, dict) else []
store = json.load(open(PXF, encoding='utf-8')) if os.path.exists(PXF) else {'days': [], 'meta': {}, 'px': {}}
have = set(store['days']); today = dt.date.today(); d = today; tries = 0
while tries < 220:  # 처음에는 130거래일을 채우고, 그 뒤로는 새 날만 받는다
    if d.weekday() < 5 and d.isoformat() not in have:
        rows = day_prices(d)
        if rows:
            ds = d.isoformat(); store['days'].append(ds)
            for r in rows:
                c = r.get('srtnCd'); 
                if not c: continue
                store['meta'][c] = {'name': r.get('itmsNm'), 'market': r.get('mrktCtg'), 'shares': int(r.get('lstgStCnt') or 0)}
                store['px'].setdefault(c, []).append([ds, int(r['mkp']), int(r['hipr']), int(r['lopr']), int(r['clpr']), int(r['trqu'])])
        tries += 1
    if len(store['days']) >= KEEP and (d.isoformat() in have or d < today - dt.timedelta(days=10)): break
    d -= dt.timedelta(days=1)
store['days'] = sorted(set(store['days']))[-KEEP:]; cut = store['days'][0]
for c in list(store['px']):
    rows = sorted({r[0]: r for r in store['px'][c] if r[0] >= cut}.values()); store['px'][c] = rows
    if not rows: store['px'].pop(c); store['meta'].pop(c, None)
json.dump(store, open(PXF, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# 공시: 최근 30일 전체 목록에서 성격을 낱말로 나눈다(제목만 보고 나누므로 틀릴 수 있다)
TONE = [(-1, ['유상증자', '전환사채', '신주인수권부사채', '최대주주변경', '불성실공시', '관리종목', '감사의견', '횡령', '배임', '거래정지', '상장폐지', '소송']), (1, ['자기주식취득', '자기주식소각', '현금배당', '현금ㆍ현물배당', '단일판매ㆍ공급계약', '무상증자'])]
disc = {}
if DART:
    end, bgn, page = today, today - dt.timedelta(days=30), 1
    while page < 400:
        q = urllib.parse.urlencode({'crtfc_key': DART, 'bgn_de': bgn.strftime('%Y%m%d'), 'end_de': end.strftime('%Y%m%d'), 'page_count': 100, 'page_no': page})
        j = get(f'https://opendart.fss.or.kr/api/list.json?{q}')
        for x in j.get('list', []):
            c = x.get('stock_code'); t = x.get('report_nm', '').replace(' ', '')
            if not c or c not in store['px']: continue
            tone = next((v for v, ks in TONE if any(k in t for k in ks)), 0)
            if tone == 0 and '실적' not in t and '주요사항' not in t: continue
            rd = x['rcept_dt']; disc.setdefault(c, []).append({'date': f'{rd[:4]}-{rd[4:6]}-{rd[6:]}', 'title': x['report_nm'].strip(), 'tone': tone, 'url': f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x['rcept_no']}"})
        if page >= int(j.get('total_page') or 1): break
        page += 1
def stock(c, m, n):
    return {'code': c, 'name': m['name'], 'market': m['market'], 'sector': None, 'shares': m['shares'], 'eps': None, 'bps': None, 'roe': None, 'debt': None, 'div': None, 'halt': False, 'px': store['px'][c][-n:], 'disc': disc.get(c, [])[:10]}
codes = [c for c in store['meta'] if c in store['px']]
val = lambda c: sum(r[4] * r[5] for r in store['px'][c][-20:]) / max(1, len(store['px'][c][-20:]))
liquid = sorted(codes, key=val, reverse=True)[:500]  # 후보는 거래대금 상위 500종목에서만 고른다(휴대폰에서 받을 파일 크기 때문)
src = '금융위원회 주식시세정보(공공데이터포털)' + (', 금융감독원 오픈DART' if DART else '')
os.makedirs(f'{root}/data/market/s', exist_ok=True)
for c in codes:  # 보유·관심 종목은 화면이 이 파일을 종목별로 따로 받는다. 어떤 종목을 받는지는 저장소에 남지 않는다
    json.dump({'asof': store['days'][-1], 'stock': stock(c, store['meta'][c], 130)}, open(f'{root}/data/market/s/{c}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
out = {'asof': store['days'][-1], 'sample': False, 'source': src, 'stocks': [stock(c, store['meta'][c], 65) for c in liquid]}
json.dump(out, open(f'{root}/data/market/latest.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('latest', out['asof'], len(liquid), 'candidates,', len(codes), 'stock files,', sum(len(v) for v in disc.values()), 'disclosures')
