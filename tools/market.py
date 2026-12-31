# 실제 시장 자료 수집. GitHub Actions가 평일 하루 한 번 돌린다(.github/workflows/market.yml).
# 키는 저장소 비밀값에만 둔다: DATA_GO_KR_KEY(공공데이터포털 금융위원회_주식시세정보, 필수), DART_API_KEY(금융감독원 오픈DART).
# 승현의 종목 목록은 쓰지 않는다. 시장 전체를 받아 data/market/latest.json과 종목별 s/코드.json을 만들고, 화면이 기기 안의 장부로 거른다.
#
# 공식 설명(공공데이터포털 '금융위원회_주식시세정보', 2026-12-29 확인):
# - 갱신은 기준일 다음 영업일 오후 1시 이후, 하루 한 번. 그래서 저녁에 돌리면 '전 거래일'까지 들어온다.
# - 수정주가가 아닌 그날의 실제 거래가격(비수정주가)이다. 액면분할·병합은 상장주식수 변화로 추정해 이전 가격을 고친다.
# - 종가·시가·고가·저가는 정규장 마감 기준, 거래량은 한국거래소 거래 합계(다른 거래소 제외).
import datetime as dt, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET
root = sys.argv[1] if len(sys.argv) > 1 else '.'
DART, GOKR = os.environ.get('DART_API_KEY', ''), os.environ.get('DATA_GO_KR_KEY', '')
if not GOKR: print('DATA_GO_KR_KEY가 없어 건너뜀'); sys.exit(0)
KEEP, BUDGET, FIN_BUDGET, CACHE = 130, int(os.environ.get('PRICE_BUDGET', 25 * 60)), 20 * 60, os.environ.get('CACHE_DIR', f'{root}/.cache')  # 누적본은 Actions 캐시에만 두고 저장소에 넣지 않는다
os.makedirs(CACHE, exist_ok=True)
PRICE_API = 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'  # 2026-12-17 명세 개정 뒤 주소. 예전 service/...getStockPriceInfo는 '서비스 없음'(코드 12)을 돌려준다
PRICE_API_V3 = PRICE_API.replace('https://', 'http://')  # 실행 환경에서 https 연결이 끊기면 http로 다시 시도한다

def mask(t):  # 오류를 기록할 때 인증키가 찍히지 않게 가린다(공개 저장소라 실행 기록도 공개된다)
    t = str(t)
    for k in (GOKR, DART):
        if k:
            for v in {k, urllib.parse.quote(k, safe=''), urllib.parse.quote_plus(k)}: t = t.replace(v, '<키>')
    return t
T0 = time.time()
def log(*a): print(f'[{int(time.time() - T0)}초]', *a, flush=True)  # 진행 상황을 바로 기록한다
def raw(url, tries=3):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; stock-sim/1.0; +https://github.com/seung000313-oss/stock-sim)', 'Accept': 'application/json, */*'})
            with urllib.request.urlopen(req, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            body = e.read()[:300].decode('utf-8', 'replace')
            if k == tries - 1: raise RuntimeError(mask(f'HTTP {e.code} {body}')) from None
        except Exception as e:
            if k == tries - 1: raise RuntimeError(mask(f'{type(e).__name__} {e}')) from None
        time.sleep(3 * (k + 1))
def get(url): return json.loads(raw(url).decode('utf-8'))
def load(name, empty):
    p = f'{CACHE}/{name}'; return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else empty
def keep(name, obj): json.dump(obj, open(f'{CACHE}/{name}', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
def num(v):
    t = str(v).replace(',', '').strip()
    try: return int(float(t))
    except ValueError: return None

# 1. 시세
api = [PRICE_API]
ROWS = int(os.environ.get('PRICE_ROWS', 1000))  # 한 쪽에 4,000건을 달라고 하면 응답이 40초 넘게 걸려 1,000건씩 나눠 받는다
HINT = {'SERVICE_KEY_IS_NOT_REGISTERED': '공공데이터포털에 등록되지 않은 키로 나와요. 활용 신청 직후라면 키가 퍼지는 데 1~2시간 걸릴 수 있어요. 일반 인증키(Decoding)를 넣었는지 확인해 주세요',
        'SERVICE_ACCESS_DENIED': '이 서비스(금융위원회_주식시세정보) 활용 신청이 승인되지 않았거나 다른 서비스 키예요', 'LIMITED_NUMBER_OF_SERVICE_REQUESTS': '하루 호출 한도를 넘었어요',
        'DEADLINE_HAS_EXPIRED': '키 사용 기간이 끝났어요', 'NO_OPENAPI_SERVICE': '시세 주소가 바뀌었어요', 'SERVICE_KEY_IS_NULL': '키가 비어 있어요'}
def explain(t):
    m = re.search(r'([A-Z_]{8,})', t); code = m.group(1) if m else ''
    return next((v for k, v in HINT.items() if k in code), '')
def day_prices(d):
    q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': ROWS, 'pageNo': 1, 'basDt': d.strftime('%Y%m%d')}, safe='%')
    errs = []
    for u in dict.fromkeys((api[0], PRICE_API, PRICE_API_V3)):
        try: b = raw(f'{u}?{q}').decode('utf-8', 'replace')
        except Exception as e: errs.append(f'{u.split("/")[0][:5] + u.split("/")[4]}: {e}'); continue
        try: j = json.loads(b)
        except ValueError: errs.append(f'{u.split("/")[0][:5] + u.split("/")[4]}: JSON이 아닌 응답 {mask(b[:300])}'); continue
        h = j.get('response', {}).get('header', {})
        if h and h.get('resultCode') not in (None, '00'): errs.append(f'{u.split("/")[0][:5] + u.split("/")[4]}: {h.get("resultCode")} {h.get("resultMsg")}'); continue
        if 'OpenAPI_ServiceResponse' in j: errs.append(f'{u[:5]}: {mask(json.dumps(j, ensure_ascii=False)[:300])}'); continue
        api[0] = u; body = j.get('response', {}).get('body', {}); it = body.get('items', {}) or {}
        items = it.get('item', []) if isinstance(it, dict) else []
        total, page = int(body.get('totalCount') or len(items)), 1
        while len(items) < total and page < 10:  # 한 쪽에 다 오지 않으면 다음 쪽을 받는다
            page += 1; q2 = q.replace('pageNo=1', f'pageNo={page}')
            nxt = (json.loads(raw(f'{u}?{q2}').decode('utf-8')).get('response', {}).get('body', {}).get('items', {}) or {})
            more = nxt.get('item', []) if isinstance(nxt, dict) else []
            if not more: break
            items += more
        return items
    for e in errs: print('시세 오류', mask(e), '|', explain(e))
    try: raw('https://opendart.fss.or.kr/', tries=1); print('참고: 오픈DART 사이트에는 연결됨')
    except Exception as e: print('참고: 오픈DART 사이트도 연결 안 됨(해외 접속 차단 가능성)', mask(e))
    raise SystemExit('시세 주소에 연결하지 못했어요')
def probe():  # 작은 요청으로 연결 상태를 먼저 본다(키는 기록하지 않는다)
    for u in (PRICE_API, PRICE_API_V3):
        for rows, bas in ((1, '20261217'), (10, (dt.date.today() - dt.timedelta(days=1)).strftime('%Y%m%d'))):
            t = time.time(); q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'numOfRows': rows, 'pageNo': 1, 'basDt': bas}, safe='%')
            try: b = raw(f'{u}?{q}', tries=1).decode('utf-8', 'replace'); log('점검', u[:5], rows, bas, f'{time.time() - t:.1f}초', mask(b[:160]).replace(chr(10), ' '))
            except Exception as e: log('점검', u[:5], rows, bas, f'{time.time() - t:.1f}초', mask(e)[:200])
probe()
store = load('px.json', {'days': [], 'meta': {}, 'px': {}})
have = set(store['days']); today = dt.date.today(); d = today - dt.timedelta(days=1); calls = 0
while calls < 230:
    if d.weekday() < 5 and d.isoformat() not in have:
        t = time.time(); rows = day_prices(d); calls += 1
        if calls <= 3: log('시세 한 날 받는 데', round(time.time() - t, 1), '초,', len(rows), '종목')
        if calls % 10 == 1: log('시세', d.isoformat(), len(rows), '종목'); keep('px.json', store)  # 중간에 멈춰도 받은 날은 남긴다
        if rows:
            ds = d.isoformat(); store['days'].append(ds)
            for r in rows:
                c = r.get('srtnCd')
                if not c: continue
                store['meta'][c] = {'name': r.get('itmsNm'), 'market': r.get('mrktCtg')}
                store['px'].setdefault(c, []).append([ds, num(r.get('mkp')) or 0, num(r.get('hipr')) or 0, num(r.get('lopr')) or 0, num(r.get('clpr')) or 0, num(r.get('trqu')) or 0, num(r.get('lstgStCnt')) or 0])
    if time.time() - T0 > BUDGET: log('시세 받기 시간을 다 써서 다음 실행에서 이어 받아요'); break
    if len(set(store['days'])) >= KEEP and (d.isoformat() in have or d < today - dt.timedelta(days=12)): break
    d -= dt.timedelta(days=1)
store['days'] = sorted(set(store['days']))[-KEEP:]
if not store['days']: log('받은 시세가 없어요'); sys.exit(0)
cut = store['days'][0]
for c in list(store['px']):
    rows = sorted({r[0]: r for r in store['px'][c] if r[0] >= cut}.values()); store['px'][c] = rows
    if not rows: store['px'].pop(c); store['meta'].pop(c, None)
keep('px.json', store); log('시세 누적', len(store['days']), '거래일')
if len(store['days']) < 61: log('시세가 61거래일보다 적어 아직 제안을 만들 수 없어요. 다음 실행에서 이어 받아요'); sys.exit(0)  # 사이트는 예시 자료 그대로 둔다

def adjusted(rows):  # 비수정주가를 고친다: 하루 변동이 가격제한폭(±30%)을 넘으면 분할·병합·무상증자로 본다(주식수 변화, 없으면 시가 비율)
    out = [list(r) for r in rows]
    for i in range(1, len(out)):
        p, c = out[i - 1], out[i]
        if not (p[4] and c[4]) or 0.69 <= c[4] / p[4] <= 1.31: continue
        if p[6] and c[6] and p[6] != c[6]: f = p[6] / c[6]
        elif c[1] and not (0.69 <= c[1] / p[4] <= 1.31): f = c[1] / p[4]  # 무상증자는 새 주식이 몇 주 뒤에 상장돼 주식수가 그날 바뀌지 않는다. 시가가 제한폭 밖이면 기준가가 바뀐 날로 보고 시가 비율로 고친다
        else: continue
        if True:
            for k in range(i):
                for j in (1, 2, 3, 4): out[k][j] = round(out[k][j] * f)
                out[k][5] = round(out[k][5] / f); out[k][6] = c[6] or out[k][6]
    return [r[:6] for r in out]

# 2. 공시, 재무, 업종(오픈DART). 키가 없으면 '확인 못 함'으로 남긴다
disc, warn, fin, sector = {}, set(), {}, {}
TONE = [(-1, ['유상증자', '전환사채', '신주인수권부사채', '최대주주변경', '불성실공시', '관리종목', '감사의견', '횡령', '배임', '매매거래정지', '상장폐지', '소송']), (1, ['자기주식취득', '자기주식소각', '현금배당', '현금ㆍ현물배당', '단일판매ㆍ공급계약', '무상증자'])]
KSIC = {'10': '식료품', '11': '음료', '13': '섬유', '14': '의복', '17': '종이', '19': '석유정제', '20': '화학', '21': '의약품', '22': '고무·플라스틱', '23': '비금속광물', '24': '1차 금속', '25': '금속가공', '26': '전자부품·통신장비', '27': '의료·정밀기기', '28': '전기장비', '29': '기계', '30': '자동차', '31': '운송장비', '32': '가구', '33': '기타 제조', '35': '전기·가스', '41': '건설', '42': '전문 건설', '45': '자동차 판매', '46': '도매', '47': '소매', '49': '육상 운송', '50': '해운', '51': '항공', '52': '물류', '55': '숙박', '56': '음식점', '58': '출판·게임·소프트웨어', '59': '영상·음악', '60': '방송', '61': '통신', '62': '정보기술 서비스', '63': '정보 서비스', '64': '금융', '65': '보험', '66': '금융 서비스', '68': '부동산', '70': '연구개발', '71': '전문 서비스', '72': '엔지니어링', '73': '과학기술 서비스', '74': '시설 관리', '75': '사업 지원', '85': '교육', '86': '보건', '90': '창작·예술', '91': '스포츠·오락'}
def dart(path, **q): return get(f'https://opendart.fss.or.kr/api/{path}?' + urllib.parse.urlencode({'crtfc_key': DART, **q}))
if DART:
    end = today
    WARN_OK = True
    # 관리종목은 지정 공시로만 알 수 있다. 회사를 정하지 않은 검색은 3개월까지만 되므로, 최근 89일을 매번 보고 실행마다 89일씩 더 옛날을 채워 1년까지 쌓는다
    wst = load('warn2.json', {'from': today.isoformat(), 'ev': {}}); seen = {}
    spans = [('', today - dt.timedelta(days=30), today), ('I', today - dt.timedelta(days=89), today)]
    old_from = dt.date.fromisoformat(wst['from'])
    if old_from > today - dt.timedelta(days=89): old_from = today - dt.timedelta(days=89)
    if old_from > today - dt.timedelta(days=365): spans.append(('I', old_from - dt.timedelta(days=89), old_from - dt.timedelta(days=1)))
    for kind, bgn, end in spans:
        page = 1
        while page < 400:
            q = {'bgn_de': bgn.strftime('%Y%m%d'), 'end_de': end.strftime('%Y%m%d'), 'page_count': 100, 'page_no': page, **({'pblntf_ty': kind} if kind else {})}
            j = dart('list.json', **q)
            if j.get('status') not in (None, '000', '013'):  # 013은 결과 없음
                log('공시 검색', kind or '전체', j.get('status'), j.get('message'))
                if kind == 'I': WARN_OK = False
                break
            for x in sorted(j.get('list', []), key=lambda x: x['rcept_dt']):
                c = x.get('stock_code'); t = x.get('report_nm', '').replace(' ', '')
                if not c: continue
                if c not in store['px'] and not kind: continue
                if '관리종목' in t and kind: seen[t] = seen.get(t, 0) + 1
                if '관리종목지정' in t and not any(w in t for w in ('우려', '예고', '사유발생', '가능성', '예정')) and wst['ev'].get(c, ['0'])[0] <= x['rcept_dt']: wst['ev'][c] = [x['rcept_dt'], 0 if '해제' in t else 1]  # '지정 우려'·'사유 발생' 안내는 지정이 아니다
                if kind: continue
                tone = next((v for v, ks in TONE if any(k in t for k in ks)), 0)
                if tone == 0 and '실적' not in t and '주요사항' not in t: continue
                rd = x['rcept_dt']; disc.setdefault(c, []).append({'date': f'{rd[:4]}-{rd[4:6]}-{rd[6:]}', 'title': x['report_nm'].strip(), 'tone': tone, 'url': f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x['rcept_no']}"})
            if page % 20 == 1: log('공시', kind or '전체', page, '/', j.get('total_page'))
            if page >= int(j.get('total_page') or 1): break
            page += 1
        if kind == 'I' and WARN_OK and bgn < old_from: wst['from'] = bgn.isoformat()
    if WARN_OK and dt.date.fromisoformat(wst['from']) > today - dt.timedelta(days=89): wst['from'] = (today - dt.timedelta(days=89)).isoformat()
    keep('warn2.json', wst); log('관리종목 공시 제목', sorted(seen.items(), key=lambda kv: -kv[1])[:12]); warn = {c for c, (d, on) in wst['ev'].items() if on}
    WARN_FROM = wst['from']; log('관리종목', len(warn), '종목, 지정 공시를 본 기간', WARN_FROM, '부터')
    for c in disc: disc[c].sort(key=lambda x: x['date'], reverse=True)
    # 종목코드 → 오픈DART 고유번호(30일마다 새로 받는다)
    codes = load('corp.json', {})
    if not codes or load('corp_at.json', {'d': ''})['d'] < (today - dt.timedelta(days=30)).isoformat():
        z = zipfile.ZipFile(io.BytesIO(raw(f'https://opendart.fss.or.kr/api/corpCode.xml?crtfc_key={urllib.parse.quote(DART)}')))
        for e in ET.fromstring(z.read(z.namelist()[0])).iter('list'):
            s = (e.findtext('stock_code') or '').strip()
            if s: codes[s] = e.findtext('corp_code')
        keep('corp.json', codes); keep('corp_at.json', {'d': today.isoformat()})
    # 최근 사업보고서의 주요 계정(순이익, 자본총계, 부채총계). 연결 재무제표가 있으면 연결, 없으면 별도
    year = today.year - 1 if today.month >= 4 else today.year - 2
    fin = load(f'fin2-{year}.json', {})
    for c_, v in load(f'fin-{year}.json', {}).items():  # 예전 형식(연결 또는 별도 하나)은 새로 받기 전까지 그대로 쓴다
        if c_ not in fin and v.get('equity'): fin[c_] = {('c' if '연결' in (v.get('basis') or '') else 'o'): {k: v.get(k) for k in ('ni', 'equity', 'liab')}, 'year': year, 'old': 1}  # 연결(c)과 별도(o)를 함께 남긴다. 지주회사는 연결 이익에 자회사 몫이 섞여 PER이 지나치게 낮아 보인다
    want = [codes[c] for c in store['px'] if c in codes and (c not in fin or fin[c].get('old'))]
    back = {v: k for k, v in codes.items()}; t1 = time.time()
    for i in range(0, len(want), 100):
        if time.time() - t1 > FIN_BUDGET: log('재무는 시간을 다 써서 다음 실행에서 이어 받아요'); break
        try: j = dart('fnlttMultiAcnt.json', corp_code=','.join(want[i:i + 100]), bsns_year=year, reprt_code='11011')
        except Exception as e: log('재무 오류', mask(e)[:120]); continue
        got = {}
        for x in j.get('list', []):
            s_ = back.get(x.get('corp_code')); a = x.get('account_nm', '').replace(' ', ''); v = num(x.get('thstrm_amount'))
            if not s_ or v is None: continue
            g = got.setdefault(s_, {'c': {}, 'o': {}}).setdefault('c' if x.get('fs_div') == 'CFS' else 'o', {})
            if a.startswith('당기순이익'): g['ni'] = v
            elif a == '자본총계': g['equity'] = v
            elif a == '부채총계': g['liab'] = v
        for s_, g in got.items(): fin[s_] = {**g, 'year': year}
        for cc in want[i:i + 100]: fin.setdefault(back[cc], {}).pop('old', None)  # 자료가 없는 회사도 다시 묻지 않게 빈칸으로 둔다
        time.sleep(0.2)
    keep(f'fin2-{year}.json', fin); log('재무', sum(1 for v in fin.values() if v.get('c') or v.get('o')), '회사')
    # 업종: 회사 개황의 표준산업분류 앞 두 자리. 한 번 받은 것은 90일 동안 다시 묻지 않는다
    sector = load('sector.json', {}); n = 0
    for c in store['px']:
        if c in codes and (c not in sector or sector[c].get('at', '') < (today - dt.timedelta(days=90)).isoformat() or (sector[c].get('s') == '금융' and 'ic' not in sector[c])) and n < 1000:  # 예전에 지주회사를 '금융'으로 묶어 둔 곳은 다시 묻는다. 한 번에 1,000곳씩 묻고 나머지는 다음 실행에서 채운다
            try:
                j = dart('company.json', corp_code=codes[c]); ic = j.get('induty_code') or ''; k = ic[:2]
                sector[c] = {'s': '지주회사' if ic.startswith('6499') or ic.startswith('7151') else KSIC.get(k, f'산업분류 {k}') if k else None, 'ic': ic[:5], 'at': today.isoformat()}
            except Exception: pass
            n += 1; time.sleep(0.1)
    keep('sector.json', sector); log('업종', sum(1 for v in sector.values() if v.get('s')), '종목')

# 3. 내보내기
def stock(c, n):
    m, rows, f = store['meta'][c], adjusted(store['px'][c]), fin.get(c, {})
    return {'code': c, 'name': m['name'], 'market': m['market'], 'sector': (sector.get(c) or {}).get('s'), 'shares': store['px'][c][-1][6] or None, 'eps': None, 'bps': None, 'roe': None, 'debt': None, 'div': None,
            'ni': (f.get('c') or f.get('o') or {}).get('ni'), 'equity': (f.get('c') or f.get('o') or {}).get('equity'), 'liab': (f.get('c') or f.get('o') or {}).get('liab'),
            'niO': (f.get('o') or {}).get('ni'), 'equityO': (f.get('o') or {}).get('equity'), 'fin': f"{f['year']} 사업보고서 {'연결' if f.get('c') else '별도'}" if f.get('year') and (f.get('c') or f.get('o')) else None, 'halt': False, 'warn': c in warn, 'px': rows[-n:], 'disc': disc.get(c, [])[:10]}
codes_all = [c for c in store['meta'] if c in store['px']]
val = lambda c: sum(r[4] * r[5] for r in store['px'][c][-20:]) / max(1, len(store['px'][c][-20:]))
liquid = sorted(codes_all, key=val, reverse=True)[:500]  # 후보는 거래대금 상위 500종목에서만 고른다(휴대폰에서 받을 파일 크기 때문)
src = '금융위원회 주식시세정보(공공데이터포털, 공공누리 제1유형 출처표시, 전 거래일까지, 분할·병합은 추정 보정)' + (', 금융감독원 오픈DART(공시·재무·업종)' if DART else '')
head = {'asof': store['days'][-1], 'sample': False, 'source': src, 'discKnown': bool(DART), 'haltKnown': bool(DART) and WARN_OK, 'warnFrom': WARN_FROM if DART else None}
os.makedirs(f'{root}/data/market/s', exist_ok=True)
for c in codes_all:  # 보유·관심 종목은 화면이 이 파일을 종목별로 따로 받는다. 어떤 종목을 받는지는 저장소에 남지 않는다
    json.dump({**head, 'stock': stock(c, 130)}, open(f'{root}/data/market/s/{c}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# 종목명 자동완성용 목록: [코드, 이름, 시장, 업종, 최근 종가, 날짜]. 시장 칸은 나중에 미국 주식(NASDAQ 등)이 붙어도 같은 모양으로 쓴다
names = [[c, store['meta'][c]['name'], store['meta'][c]['market'], (sector.get(c) or {}).get('s'), store['px'][c][-1][4], store['px'][c][-1][0]] for c in codes_all]
json.dump({'asof': head['asof'], 'currency': 'KRW', 'list': names}, open(f'{root}/data/market/names.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
out = {**head, 'stocks': [stock(c, 65) for c in liquid]}
json.dump(out, open(f'{root}/data/market/latest.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('latest', out['asof'], len(liquid), 'candidates,', len(codes_all), 'stock files,', sum(len(v) for v in disc.values()), 'disclosures,', sum(1 for v in fin.values() if v.get('c') or v.get('o')), 'financials')
