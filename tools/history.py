# 과거 자료 검증(백테스트)용 자료를 받는다. 결과 숫자만 data/backtest.json으로 남기고, 받은 원자료는 Actions 캐시에만 둔다.
# 시세: 금융위원회 주식시세정보(그날 상장돼 있던 모든 종목. 나중에 상장폐지된 종목도 그날 자료에는 들어 있다)
# 지수: 금융위원회 지수시세정보(코스피). 재무: 금융감독원 오픈DART 사업보고서 주요 계정
# 실행마다 정해진 시간만큼 받고, 다음 실행에서 이어 받는다. 인증키는 기록에 찍히지 않게 가린다.
import datetime as dt, io, json, os, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET

GOKR, DART = os.environ.get('DATA_GO_KR_KEY', ''), os.environ.get('DART_API_KEY', '')
CACHE = os.environ.get('CACHE_DIR', '.cache') + '/bt'
START, END = dt.date.fromisoformat(os.environ.get('BT_START', '2023-01-02')), dt.date.fromisoformat(os.environ.get('BT_END', '2026-12-30'))
BUDGET = int(os.environ.get('BT_BUDGET', 300 * 60))
ROWS, WAIT = int(os.environ.get('BT_ROWS', 1000)), int(os.environ.get('BT_TIMEOUT', 90))  # 큰 쪽이 응답이 끊길 때 작게 나눠 묻는다
PRICE = 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'
INDEX = 'https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3/getStockMarketIndex_V3'
ETF = 'https://apis.data.go.kr/1160100/GetSecuritiesProductInfoService_V3/getETFPriceInfo_V3'  # 금융위원회 증권상품시세정보(공공누리 제1유형)
T0 = time.time()
os.makedirs(f'{CACHE}/px', exist_ok=True)

def mask(t):
    t = str(t)
    for k in (GOKR, DART):
        if k:
            for v in {k, urllib.parse.quote(k, safe=''), urllib.parse.quote_plus(k)}: t = t.replace(v, '<키>')
    return t
def log(*a): print(f'[{int(time.time() - T0)}초]', *a, flush=True)
def raw(url, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'stock-sim-backtest/1.0', 'Accept': 'application/json, */*'})
            with urllib.request.urlopen(req, timeout=WAIT) as r: return r.read()
        except urllib.error.HTTPError as e:
            if k == tries - 1: raise RuntimeError(mask(f'HTTP {e.code} {e.read()[:200]}')) from None
        except Exception as e:
            if k == tries - 1: raise RuntimeError(mask(f'{type(e).__name__} {e}')) from None
        time.sleep(4 * (k + 1))
def get(url): return json.loads(raw(url).decode('utf-8', 'replace'))
def num(v):
    try: return float(str(v).replace(',', '').strip())
    except ValueError: return None
def items(j):
    if 'OpenAPI_ServiceResponse' in j: raise RuntimeError(mask(json.dumps(j, ensure_ascii=False)[:200]))
    b = j.get('response', {}).get('body', {}); it = b.get('items') or {}
    return (it.get('item', []) if isinstance(it, dict) else []), int(b.get('totalCount') or 0)

def day(d):
    rows, page, total = [], 1, None
    while True:
        q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': ROWS, 'pageNo': page, 'basDt': d.strftime('%Y%m%d')}, safe='%')
        it, total = items(get(f'{PRICE}?{q}')); rows += it
        if not it or len(rows) >= total or page >= 6000 // ROWS: break
        page += 1
    # [코드, 이름, 시장, 시가, 고가, 저가, 종가, 거래량, 상장주식수]
    return [[x['srtnCd'], x['itmsNm'].strip(), x.get('mrktCtg'), num(x.get('mkp')), num(x.get('hipr')), num(x.get('lopr')), num(x.get('clpr')), num(x.get('trqu')), num(x.get('lstgStCnt'))] for x in rows if x.get('srtnCd') and x.get('mrktCtg') in ('KOSPI', 'KOSDAQ')]

def prices():
    d, got, empty, bad = START, 0, 0, 0
    while d <= END and time.time() - T0 < BUDGET:
        p = f'{CACHE}/px/{d:%Y%m%d}.json'
        if d.weekday() < 5 and not os.path.exists(p):
            try: r = day(d); bad = 0
            except Exception as e:
                bad += 1; log('시세 오류', d, mask(e)[:200])
                if bad >= 5: log('같은 오류가 다섯 번 이어져 이번 실행은 멈춰요(하루 호출 한도일 수 있음)'); break
                time.sleep(10 * bad); continue
            json.dump(r, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); got += 1; empty += not r
            if got % 20 == 0: log('시세', d, len(r), '종목')
        d += dt.timedelta(days=1)
    left = sum(1 for k in range((END - START).days + 1) if (START + dt.timedelta(days=k)).weekday() < 5 and not os.path.exists(f'{CACHE}/px/{START + dt.timedelta(days=k):%Y%m%d}.json'))
    log('시세 새로 받은 날', got, '(휴장일', empty, ') 남은 날', left); return left

def etfs():  # ETF 일별 시세. 주식 시세를 받은 거래일만 묻는다. [코드, 이름, 시가, 고가, 저가, 종가, 거래량]
    os.makedirs(f'{CACHE}/etf', exist_ok=True); got, bad = 0, 0
    for f in sorted(os.listdir(f'{CACHE}/px')):
        if time.time() - T0 > BUDGET: break
        p = f'{CACHE}/etf/{f}'
        if os.path.exists(p) or not json.load(open(f'{CACHE}/px/{f}')): continue
        rows, page = [], 1
        try:
            while True:
                q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': min(2000, ROWS), 'pageNo': page, 'basDt': f[:8]}, safe='%')
                it, total = items(get(f'{ETF}?{q}')); rows += it
                if not it or len(rows) >= total or page >= 6000 // min(2000, ROWS): break
                page += 1
            bad = 0
        except Exception as e:
            bad += 1; log('ETF 오류', f[:8], mask(e)[:200])
            if bad >= 5: log('ETF 오류가 다섯 번 이어져 멈춰요'); break
            time.sleep(10 * bad); continue
        json.dump([[x['srtnCd'], x['itmsNm'].strip(), num(x.get('mkp')), num(x.get('hipr')), num(x.get('lopr')), num(x.get('clpr')), num(x.get('trqu'))] for x in rows if x.get('srtnCd')], open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':')); got += 1
        if got % 50 == 0: log('ETF', f[:8], len(rows), '종목')
    left = sum(1 for f in os.listdir(f'{CACHE}/px') if not os.path.exists(f'{CACHE}/etf/{f}') and json.load(open(f'{CACHE}/px/{f}')))
    log('ETF 새로 받은 날', got, '남은 날', left); return left

def kospi():  # 받은 값은 지킨다. 한 해를 한 번에 물으면 응답이 끊겨 달마다 나눠 묻는다. 이미 받은 달은 건너뛴다
    try: out = json.load(open(f'{CACHE}/kospi.json'))
    except (OSError, ValueError): out = {}
    have = {d[:7] for d in out}; bad = 0
    y, m = START.year, START.month
    while (y, m) <= (END.year, END.month):
        ym = f'{y}-{m:02d}'; ny, nm = (y + 1, 1) if m == 12 else (y, m + 1)
        last_month = (y, m) >= (END.year, END.month)
        if ym not in have or last_month:
            q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': 40, 'pageNo': 1, 'idxNm': '코스피', 'beginBasDt': f'{y}{m:02d}01', 'endBasDt': f'{ny}{nm:02d}01'}, safe='%')
            try:
                it, _ = items(json.loads(raw(f'{INDEX}?{q}', tries=2).decode('utf-8', 'replace'))); bad = 0
                for x in it: out[f"{x['basDt'][:4]}-{x['basDt'][4:6]}-{x['basDt'][6:]}"] = num(x.get('clpr'))
            except Exception as e:
                bad += 1; log('지수 오류', ym, mask(e)[:200])
                if bad >= 4: log('지수 오류가 네 번 이어져 멈춰요'); break
        y, m = ny, nm
    log('코스피', len(out), '일'); json.dump(out, open(f'{CACHE}/kospi.json', 'w'), separators=(',', ':'))

def financials():
    if not DART: log('재무: DART_API_KEY 없음'); return
    p = f'{CACHE}/fin.json'; fin = json.load(open(p)) if os.path.exists(p) else {}
    z = zipfile.ZipFile(io.BytesIO(raw(f'https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key={urllib.parse.quote(DART)}')))
    codes = {e.findtext('stock_code').strip(): e.findtext('corp_code') for e in ET.fromstring(z.read(z.namelist()[0])).iter('list') if (e.findtext('stock_code') or '').strip()}
    want = sorted({r[0] for f in os.listdir(f'{CACHE}/px') for r in json.load(open(f'{CACHE}/px/{f}')) if r[0] in codes})
    back = {codes[c]: c for c in want}
    for y in range(START.year - 1, END.year):  # y년 사업보고서는 y+1년 3월 말까지 나온다. 검증에서는 y+1년 4월 1일부터만 쓴다
        todo = [codes[c] for c in want if f'{c}:{y}' not in fin]
        for i in range(0, len(todo), 100):
            q = urllib.parse.urlencode({'crtfc_key': DART, 'corp_code': ','.join(todo[i:i + 100]), 'bsns_year': y, 'reprt_code': '11011'})
            try: j = get(f'https://opendart.fss.or.kr/api/fnlttMultiAcnt.json?{q}')
            except Exception as e: log('재무 오류', y, mask(e)[:160]); continue
            g = {}
            for x in j.get('list', []):
                c = back.get(x.get('corp_code')); a = (x.get('account_nm') or '').replace(' ', ''); v = num(x.get('thstrm_amount'))
                if not c or v is None: continue
                k = 'c' if x.get('fs_div') == 'CFS' else 'o'; h = g.setdefault(c, {}).setdefault(k, {})
                if a.startswith('당기순이익'): h['ni'] = v
                elif a == '자본총계': h['equity'] = v
                elif a == '부채총계': h['liab'] = v
            for cc in todo[i:i + 100]: fin[f'{back[cc]}:{y}'] = g.get(back[cc], {})
        log('재무', y, '년', sum(1 for k, v in fin.items() if k.endswith(f':{y}') and v), '곳')
    json.dump(fin, open(p, 'w'), separators=(',', ':'))

if __name__ == '__main__':
    if not GOKR: log('DATA_GO_KR_KEY가 없어 건너뜀'); sys.exit(0)
    left = prices()
    kospi()
    if left == 0: financials()
    if left == 0 and os.environ.get('BT_ETF'): open(os.environ.get('GITHUB_OUTPUT', '/dev/null'), 'a').write(f'etf_left={etfs()}\n')
    open(os.environ.get('GITHUB_OUTPUT', '/dev/null'), 'a').write(f'left={left}\n')
