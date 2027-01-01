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
DART, GOKR, ECOS, FRED = os.environ.get('DART_API_KEY', ''), os.environ.get('DATA_GO_KR_KEY', ''), os.environ.get('ECOS_API_KEY', ''), os.environ.get('FRED_API_KEY', '')
if not GOKR: print('DATA_GO_KR_KEY가 없어 건너뜀'); sys.exit(0)
KEEP, BUDGET, FIN_BUDGET, GOV_BUDGET, OWN_BUDGET, CACHE = 130, int(os.environ.get('PRICE_BUDGET', 25 * 60)), 20 * 60, 12 * 60, int(os.environ.get('OWN_BUDGET', 10 * 60)), os.environ.get('CACHE_DIR', f'{root}/.cache')  # 누적본은 Actions 캐시에만 두고 저장소에 넣지 않는다
os.makedirs(CACHE, exist_ok=True)
PRICE_API = 'https://apis.data.go.kr/1160100/GetStockSecuritiesInfoService_V3/getStockPriceInfo_V3'  # 2026-12-17 명세 개정 뒤 주소. 예전 service/...getStockPriceInfo는 '서비스 없음'(코드 12)을 돌려준다
PRICE_API_V3 = PRICE_API.replace('https://', 'http://')  # 실행 환경에서 https 연결이 끊기면 http로 다시 시도한다

def mask(t):  # 오류를 기록할 때 인증키가 찍히지 않게 가린다(공개 저장소라 실행 기록도 공개된다)
    t = str(t)
    for k in (GOKR, DART, ECOS, FRED):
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
def fnum(v):  # 소수점을 살리는 숫자(지분율, 배당수익률)
    try: return float(str(v).replace(',', '').strip())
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
    raise Unreachable('시세 주소에 연결하지 못했어요')
class Unreachable(Exception): pass  # 시세 서버가 응답하지 않음: 지난 시세로 사이트를 만든다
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
        t = time.time()
        try: rows = day_prices(d)
        except Unreachable as e: log('시세 서버가 응답하지 않아 새 날짜는 받지 않고 지난 시세로 이어 가요:', e); break
        calls += 1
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
disc, warn, fin, sector, gov = {}, set(), {}, {}, {}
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
            try: j = dart('list.json', **q)
            except RuntimeError as e:  # 공시 서버가 늦으면 이번에는 공시 없이 배포한다(관리종목 확인은 다음 실행에서)
                log('공시 검색 실패', kind or '전체', str(e)); WARN_OK = False if kind == 'I' else WARN_OK; break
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
                if tone == 0 and '실적' not in t and '주요사항' not in t and '기업설명회' not in t: continue  # 실적 예고·잠정실적·IR 개최는 실적 발표 일정으로 쓴다
                rd = x['rcept_dt']; disc.setdefault(c, []).append({'date': f'{rd[:4]}-{rd[4:6]}-{rd[6:]}', 'title': x['report_nm'].strip(), 'tone': tone, 'url': f"https://dart.fss.or.kr/dsaf001/main.do?rcpNo={x['rcept_no']}"})
            if page % 20 == 1: log('공시', kind or '전체', page, '/', j.get('total_page'))
            if page >= int(j.get('total_page') or 1): break
            page += 1
        if kind == 'I' and WARN_OK and bgn < old_from: wst['from'] = bgn.isoformat()
    if WARN_OK and dt.date.fromisoformat(wst['from']) > today - dt.timedelta(days=89): wst['from'] = (today - dt.timedelta(days=89)).isoformat()
    keep('warn2.json', wst); log('관리종목 공시 제목', sorted(seen.items(), key=lambda kv: -kv[1])[:12]); warn = {c for c, (d, on) in wst['ev'].items() if on}
    WARN_FROM = wst['from']; log('관리종목', len(warn), '종목, 지정 공시를 본 기간', WARN_FROM, '부터')
    log('관리종목 지정일', sorted(((store['meta'].get(c) or {}).get('name', c), wst['ev'][c][0]) for c in warn))  # 회사 이름과 지정 공시일만(공개 정보)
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
    # 지배주주 순이익: 연결 손익계산서의 '지배기업 소유주지분 순이익'. 요약 계정(fnlttMultiAcnt)에는 없어 회사마다 전체 재무제표를 받는다.
    # 연결 순이익에는 자회사 외부 주주 몫이 섞여 지주회사 PER이 낮게 나오므로, PER은 이 값으로만 계산한다. 거래대금이 큰 회사부터, 실행마다 정해진 시간만큼
    OWN_IDS = ('ifrs-full_ProfitLossAttributableToOwnersOfParent', 'ifrs_ProfitLossAttributableToOwnersOfParent')
    tv = lambda c: sum(r[4] * r[5] for r in store['px'].get(c, [])[-20:])
    todo = sorted([c for c, v in fin.items() if (v.get('c') or {}).get('ni') is not None and 'own' not in v['c'] and c in codes], key=tv, reverse=True); t2, got = time.time(), 0
    for c in todo:
        if time.time() - t2 > OWN_BUDGET: break
        try: j = dart('fnlttSinglAcntAll.json', corp_code=codes[c], bsns_year=fin[c].get('year', year), reprt_code='11011', fs_div='CFS')
        except Exception as e: log('지배주주 순이익 오류', mask(e)[:120]); time.sleep(1); continue
        if j.get('status') == '020': log('지배주주 순이익: 오픈DART 하루 한도'); break
        own = next((num(x.get('thstrm_amount')) for x in j.get('list', []) if x.get('sj_div') in ('IS', 'CIS') and x.get('account_id') in OWN_IDS and num(x.get('thstrm_amount')) is not None), None)
        if own is None: own = next((num(x.get('thstrm_amount')) for x in j.get('list', []) if x.get('sj_div') in ('IS', 'CIS') and (x.get('account_nm') or '').replace(' ', '').startswith(('지배기업소유주지분', '지배기업의소유주에게귀속되는당기순이익', '지배기업소유주')) and num(x.get('thstrm_amount')) is not None), None)
        fin[c]['c']['own'] = own; got += 1; time.sleep(0.15)
    left = sum(1 for v in fin.values() if (v.get('c') or {}).get('ni') is not None and 'own' not in v['c'])
    log('지배주주 순이익', got, '곳 새로 받음, 못 찾은 곳', sum(1 for v in fin.values() if (v.get('c') or {}).get('own', 0) is None), ', 남은 곳', left)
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
    # 배당(주당 현금배당금)과 최대주주 지분율: 사업보고서 항목이라 1년에 한 번 바뀐다. 거래대금이 큰 종목부터 시간 안에서 나눠 받는다
    gov = load(f'gov-{year}.json', {}); t2 = time.time(); n2 = 0
    order = sorted(store['px'], key=lambda c: -sum(r[4] * r[5] for r in store['px'][c][-20:]))
    for c in order:
        if c not in codes or c in gov: continue
        if time.time() - t2 > GOV_BUDGET: log('배당·최대주주는 시간을 다 써서 다음 실행에서 이어 받아요'); break
        g = {}
        try:
            j = dart('alotMatter.json', corp_code=codes[c], bsns_year=year, reprt_code='11011')
            for x in j.get('list', []):
                se, kind = (x.get('se') or '').replace(' ', ''), (x.get('stock_knd') or '').replace(' ', '')
                if kind and '보통' not in kind: continue
                if se.startswith('주당현금배당금'): g['dps'] = num(x.get('thstrm')) or 0
                elif se.startswith('현금배당수익률'): g['dy'] = fnum(x.get('thstrm'))
            if j.get('status') == '000' and 'dps' not in g: g['dps'] = 0
            j = dart('hyslrSttus.json', corp_code=codes[c], bsns_year=year, reprt_code='11011'); tot = None; part = 0.0
            for x in j.get('list', []):
                if '보통' not in (x.get('stock_knd') or '보통'): continue
                q = fnum(x.get('trmend_posesn_stock_qota_rt'))
                if q is None: continue
                if (x.get('nm') or '').replace(' ', '') == '계': tot = q
                else: part += q
            if tot is not None or part: g['major'] = round(tot if tot is not None else part, 2)
        except Exception as e: log('배당·최대주주 오류', mask(e)[:120]); continue
        gov[c] = g; n2 += 1; time.sleep(0.1)
    keep(f'gov-{year}.json', gov); log('배당·최대주주', n2, '곳 새로 받음,', sum(1 for v in gov.values() if 'dps' in v), '곳 배당,', sum(1 for v in gov.values() if 'major' in v), '곳 최대주주')

# 2-2. 환율(유럽중앙은행 기준환율, 키 없이 공개)과 금리(한국은행 ECOS 국고채 3년, 키가 있을 때만)
def series_fx():
    a, b = (today - dt.timedelta(days=200)).isoformat(), today.isoformat()
    for u in (f'https://api.frankfurter.dev/v1/{a}..{b}?base=USD&symbols=KRW', f'https://api.frankfurter.app/{a}..{b}?from=USD&to=KRW'):  # v1은 유럽중앙은행 자료만 쓴다(출처를 밝히고 가공 사실을 적으면 재사용 가능)
        try: j = get(u); r = {d: v['KRW'] for d, v in j.get('rates', {}).items() if v.get('KRW')}
        except Exception as e: log('환율 오류', mask(e)[:120]); continue
        if r: return r
    return {}
def series_rate():
    if not ECOS: return {}
    a, b = (today - dt.timedelta(days=200)).strftime('%Y%m%d'), today.strftime('%Y%m%d')
    try: j = get(f'https://ecos.bok.or.kr/api/StatisticSearch/{urllib.parse.quote(ECOS)}/json/kr/1/1000/817Y002/D/{a}/{b}/010200000')
    except Exception as e: log('금리 오류', mask(e)[:120]); return {}
    rows = (j.get('StatisticSearch') or {}).get('row', [])
    if not rows: log('금리 응답', mask(json.dumps(j, ensure_ascii=False))[:200])
    return {f"{x['TIME'][:4]}-{x['TIME'][4:6]}-{x['TIME'][6:]}": float(x['DATA_VALUE']) for x in rows if x.get('DATA_VALUE')}
# 미국 금리(FRED, 미국 세인트루이스 연준). 원자료는 미 연준 이사회(H.15). S&P 500·VIX 같은 지수는 저작권 때문에 받지 않는다
FRED_SERIES = (('DFF', '미국 기준금리(실효 연방기금금리)'), ('DGS2', '미국 국채 2년'), ('DGS10', '미국 국채 10년'))
FRED_NOTICE = 'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.'
def series_us():
    if not FRED: log('미국 금리: FRED_API_KEY 비어 있음, 건너뜀'); return []
    a, out = (today - dt.timedelta(days=60)).isoformat(), []
    for sid, nm in FRED_SERIES:
        q = urllib.parse.urlencode({'series_id': sid, 'api_key': FRED, 'file_type': 'json', 'observation_start': a})
        try: j = get(f'https://api.stlouisfed.org/fred/series/observations?{q}')
        except Exception as e: log('미국 금리 오류', sid, mask(e)[:160]); continue
        rows = [(x['date'], float(x['value'])) for x in j.get('observations', []) if x.get('value') not in (None, '', '.')]
        if rows: out.append({'id': sid, 'n': nm, 'last': rows[-1], 'chg20': round(rows[-1][1] - rows[-21][1], 3) if len(rows) > 20 else None})
        else: log('미국 금리 응답', sid, mask(json.dumps(j, ensure_ascii=False))[:160])
    return out
FX, RATE, US = series_fx(), series_rate(), series_us(); log('환율', len(FX), '일, 금리', len(RATE), '일, 미국 금리', len(US), '개')
def beta(c, ser, diff=False, n=120):  # 주가 하루 수익률을 환율 변화율(금리는 %p 변화)에 견준 기울기와 상관계수
    px = adjusted(store['px'][c])[-n - 1:]; xs, ys = [], []
    for a, b in zip(px, px[1:]):
        if a[0] in ser and b[0] in ser and a[4] and b[4]:
            xs.append(ser[b[0]] - ser[a[0]] if diff else ser[b[0]] / ser[a[0]] - 1); ys.append(b[4] / a[4] - 1)
    if len(xs) < 40: return None
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys); sxx = sum((x - mx) ** 2 for x in xs); syy = sum((y - my) ** 2 for y in ys); sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    if not sxx or not syy: return None
    return [round(sxy / sxx, 3), round(sxy / (sxx * syy) ** 0.5, 2), len(xs)]  # 기울기: 환율은 1% 변화, 금리는 1%p 변화당 주가 수익률

# 2-3. 같은 업종 비교: 업종마다 PER·PBR·ROE·부채비율·20일 수익률의 중앙값과 시가총액 큰 회사
def ratios(c):
    f = fin.get(c, {}); cf, of = f.get('c') or {}, f.get('o') or {}; last = store['px'][c][-1][4]; sh = store['px'][c][-1][6] or 0; cap = last * sh if sh else None
    eqs = [v for v in (cf.get('equity'), of.get('equity')) if v and v > 0]; m = cf or of
    pe = (cf.get('own') if cf.get('own') else None) if cf else of.get('ni')  # 연결이 있으면 지배주주 순이익만 쓴다. 못 구하면 PER을 비운다
    r = {'cap': cap, 'per': cap / pe if cap and pe and pe > 0 else None, 'pbr': cap / min(eqs) if cap and eqs else None,
         'roe': m['ni'] / m['equity'] * 100 if m.get('ni') is not None and (m.get('equity') or 0) > 0 else None, 'debt': m['liab'] / m['equity'] * 100 if m.get('liab') is not None and (m.get('equity') or 0) > 0 else None}
    p = store['px'][c]; r['r20'] = p[-1][4] / p[-21][4] - 1 if len(p) > 21 and p[-21][4] else None
    return r
med = lambda a: (sorted(a)[len(a) // 2] if len(a) % 2 else sum(sorted(a)[len(a) // 2 - 1:len(a) // 2 + 1]) / 2) if a else None
RT = {c: ratios(c) for c in store['meta'] if c in store['px']}; SEC, PEERS = {}, {}
groups = {}
for c in RT:
    s_ = (sector.get(c) or {}).get('s')
    if s_ and not s_.startswith('산업분류'): groups.setdefault(s_, []).append(c)
for s_, cs in groups.items():
    if len(cs) < 5: continue
    def smed(k):  # 업종 중앙값. PER은 200배 넘는 값을 빼고, 남는 값이 없으면 비운다
        v = [RT[c][k] for c in cs if RT[c][k] is not None and (k != 'per' or RT[c][k] < 200)]
        m = med(v) if v else None
        return round(m, 3) if m is not None else None
    SEC[s_] = {'n': len(cs), **{k: smed(k) for k in ('per', 'pbr', 'roe', 'debt', 'r20')}}
    big = sorted([c for c in cs if RT[c]['cap']], key=lambda c: -RT[c]['cap'])
    for c in cs: PEERS[c] = [[x, store['meta'][x]['name']] for x in big if x != c][:3]

# 3. 내보내기
def stock(c, n):
    m, rows, f = store['meta'][c], adjusted(store['px'][c]), fin.get(c, {})
    return {'code': c, 'name': m['name'], 'market': m['market'], 'sector': (sector.get(c) or {}).get('s'), 'shares': store['px'][c][-1][6] or None, 'eps': None, 'bps': None, 'roe': None, 'debt': None, 'div': None,
            'ni': (f.get('c') or f.get('o') or {}).get('ni'), 'equity': (f.get('c') or f.get('o') or {}).get('equity'), 'liab': (f.get('c') or f.get('o') or {}).get('liab'),
            'niO': (f.get('o') or {}).get('ni'), 'niOwn': (f.get('c') or {}).get('own'), 'cons': bool(f.get('c')), 'equityO': (f.get('o') or {}).get('equity'), 'fin': f"{f['year']} 사업보고서 {'연결' if f.get('c') else '별도'}" if f.get('year') and (f.get('c') or f.get('o')) else None, 'halt': False, 'warn': c in warn, 'dps': gov.get(c, {}).get('dps'), 'major': gov.get(c, {}).get('major'), 'fxb': beta(c, FX) if FX else None, 'rateb': beta(c, RATE, True) if RATE else None, 'peers': PEERS.get(c, []), 'px': rows[-n:], 'disc': disc.get(c, [])[:10]}
codes_all = [c for c in store['meta'] if c in store['px']]
val = lambda c: sum(r[4] * r[5] for r in store['px'][c][-20:]) / max(1, len(store['px'][c][-20:]))
liquid = sorted(codes_all, key=val, reverse=True)[:500]  # 후보는 거래대금 상위 500종목에서만 고른다(휴대폰에서 받을 파일 크기 때문)
src = '금융위원회 주식시세정보(공공데이터포털, 공공누리 제1유형 출처표시, 전 거래일까지, 분할·병합은 추정 보정)' + (', 금융감독원 오픈DART(공시·재무·업종·배당·최대주주)' if DART else '') + (', 유럽중앙은행 유로 기준환율(원/달러는 교차 계산)' if FX else '') + (', 한국은행 ECOS(국고채 3년)' if RATE else '')
fxl = sorted(FX.items()); rtl = sorted(RATE.items())
head = {'asof': store['days'][-1], 'sample': False, 'source': src, 'sectors': SEC, 'govKnown': bool(DART), 'fx': {'src': '유럽중앙은행 유로 기준환율로 계산한 원/달러(교차환율, Frankfurter 경유)', 'last': fxl[-1], 'chg20': round(fxl[-1][1] / fxl[-21][1] - 1, 4) if len(fxl) > 21 else None} if fxl else None, 'rate': {'src': '한국은행 ECOS 국고채 3년', 'last': rtl[-1], 'chg20': round(rtl[-1][1] - rtl[-21][1], 3) if len(rtl) > 21 else None} if rtl else None, 'us': {'src': 'FRED, Federal Reserve Bank of St. Louis(원자료: 미 연준 이사회 H.15)', 'notice': FRED_NOTICE, 'list': US} if US else None, 'discKnown': bool(DART), 'haltKnown': bool(DART) and WARN_OK, 'warnFrom': WARN_FROM if DART else None}
os.makedirs(f'{root}/data/market/s', exist_ok=True)
for c in codes_all:  # 보유·관심 종목은 화면이 이 파일을 종목별로 따로 받는다. 어떤 종목을 받는지는 저장소에 남지 않는다
    json.dump({**head, 'stock': stock(c, 130)}, open(f'{root}/data/market/s/{c}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
# 금융위원회 시세 자료(공공누리 제1유형). 같은 공공데이터포털 키를 쓰지만 자료마다 활용 신청을 따로 해야 한다.
# 신청 전이거나 오류가 나면 기록만 남기고 빈 값을 돌려준다(나머지 수집은 계속). 기록에는 키가 찍히지 않게 mask를 거친다
GOKR_ETF = 'https://apis.data.go.kr/1160100/GetSecuritiesProductInfoService_V3/getETFPriceInfo_V3'  # 2026-12-31 공식 명세 확인
GOKR_IDX = 'https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3/getStockMarketIndex_V3'  # 2026-12-31 공식 명세 확인
def gokr(url, name, **params):
    q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'pageNo': 1, **params}, safe='%')
    try: b = raw(f'{url}?{q}').decode('utf-8', 'replace')
    except Exception as e: log(f'{name} 오류', mask(e)[:200]); return None
    try: j = json.loads(b)
    except ValueError: log(f'{name} 응답', mask(b[:200])); return None
    h = j.get('response', {}).get('header', {})
    if h.get('resultCode') not in (None, '00') or 'OpenAPI_ServiceResponse' in j: log(f'{name} 응답', mask(json.dumps(j, ensure_ascii=False))[:200]); return None
    it = (j.get('response', {}).get('body', {}).get('items') or {}); return it.get('item', []) if isinstance(it, dict) else []
def etf_list():
    for d in store['days'][::-1][:3]:
        it = gokr(GOKR_ETF, 'ETF 시세', numOfRows=2000, basDt=d.replace('-', ''))
        if it is None: return []
        if it: return [[x['srtnCd'], x['itmsNm'].strip(), 'ETF', 'ETF', num(x.get('clpr')), d] for x in it if x.get('srtnCd') and x.get('itmsNm')]
    return []
IDX_NAMES = ('코스피', '코스닥', '코스피 200')  # 2024-12-06 일부 지수 이름이 바뀜(활용가이드). 응답 이름이 다르면 기록을 보고 고친다
def index_list():
    begin = (dt.date.fromisoformat(store['days'][-1]) - dt.timedelta(days=110)).strftime('%Y%m%d'); out = []  # 60거래일 평균(시장 상황 판단)을 내려고 110일을 받는다
    for n in IDX_NAMES:
        it = gokr(GOKR_IDX, '지수 시세', numOfRows=120, idxNm=n, beginBasDt=begin)
        if it is None: return []
        rows = sorted((f"{x['basDt'][:4]}-{x['basDt'][4:6]}-{x['basDt'][6:8]}", fnum(x.get('clpr'))) for x in it if x.get('basDt') and fnum(x.get('clpr')))
        if not rows: log('지수 시세', n, '자료 없음'); continue
        ma = lambda k: round(sum(v for _, v in rows[-k:]) / k, 2) if len(rows) >= k else None
        out.append({'n': n, 'ma20': ma(20), 'ma60': ma(60), 'last': rows[-1], 'chg1': round(rows[-1][1] / rows[-2][1] - 1, 4) if len(rows) > 1 else None, 'chg20': round(rows[-1][1] / rows[-21][1] - 1, 4) if len(rows) > 20 else None})
    return out
ETF = etf_list(); log('ETF', len(ETF), '종목')
# ETF 일별 시세를 쌓는다(보유 평가의 흐름 판단과 후보 고르기에 씀). 실행마다 정해진 시간만큼 빠진 날을 채운다
ETFPX = load('etfpx.json', {'days': [], 'px': {}, 'meta': {}}); t5 = time.time(); have_e = set(ETFPX['days'])
for d in store['days'][::-1][:70]:
    if d in have_e: continue
    if time.time() - t5 > 4 * 60: log('ETF 시세는 시간을 다 써서 다음 실행에서 이어 받아요'); break
    it = gokr(GOKR_ETF, 'ETF 시세', numOfRows=2000, basDt=d.replace('-', ''))
    if it is None: break
    if not it: continue
    ETFPX['days'].append(d)
    for x in it:
        c = x.get('srtnCd')
        if not c: continue
        ETFPX['meta'][c] = x.get('itmsNm', '').strip(); ETFPX['px'].setdefault(c, []).append([d, num(x.get('mkp')) or 0, num(x.get('hipr')) or 0, num(x.get('lopr')) or 0, num(x.get('clpr')) or 0, num(x.get('trqu')) or 0])
ETFPX['days'] = sorted(set(ETFPX['days']))[-70:]; cut_e = ETFPX['days'][0] if ETFPX['days'] else '9999'
for c in list(ETFPX['px']):
    rows = sorted({r[0]: r for r in ETFPX['px'][c] if r[0] >= cut_e}.values()); ETFPX['px'][c] = rows
    if not rows: ETFPX['px'].pop(c); ETFPX['meta'].pop(c, None)
keep('etfpx.json', ETFPX); log('ETF 시세 누적', len(ETFPX['days']), '거래일,', len(ETFPX['px']), '종목')
if not ETF and ETFPX['px']:  # 오늘 ETF 목록을 못 받았으면 쌓아 둔 시세로 종목명 목록을 채운다(ETF 보유가 '모르는 종목'이 되지 않게)
    ETF = [[c, ETFPX['meta'].get(c, c), 'ETF', 'ETF', rows[-1][4], rows[-1][0]] for c, rows in ETFPX['px'].items() if rows]; log('ETF 목록은 쌓아 둔 시세로 대신', len(ETF), '종목')
def etf_stock(c):  # 종목 파일과 같은 모양. 재무 칸은 비운다
    rows = [[r[0], r[1] or r[4], r[2] or r[4], r[3] or r[4], r[4], r[5]] for r in ETFPX['px'][c] if r[4] > 0]
    return {'code': c, 'name': ETFPX['meta'].get(c, c), 'market': 'ETF', 'sector': 'ETF', 'px': rows[-65:], 'shares': None}
etf_val = lambda c: sum(r[4] * r[5] for r in ETFPX['px'][c][-20:]) / max(1, len(ETFPX['px'][c][-20:]))
ETF_TOP = sorted([c for c in ETFPX['px'] if len(ETFPX['px'][c]) >= 61], key=etf_val, reverse=True)[:100]
for c in ETFPX['px']:
    if len(ETFPX['px'][c]) >= 20: json.dump({**head, 'stock': etf_stock(c)}, open(f'{root}/data/market/s/{c}.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
if ETFPX['days']: head['source'] += ', 금융위원회 증권상품시세정보(ETF, 공공누리 제1유형)'
IDX = index_list(); log('지수', len(IDX), '개')
if IDX: head['source'] += ', 금융위원회 지수시세정보(공공누리 제1유형)'; head['index'] = {'src': '금융위원회 지수시세정보(공공데이터포털, 공공누리 제1유형 출처표시)', 'list': IDX}
# 금융위원회 자료 세 가지(2027-01-01 활용 신청). 주소는 공공데이터포털 표준 메타데이터(서비스 주소)와 공개 코드의 오퍼레이션 이름으로 맞췄다.
# 신청 직후에는 키가 퍼지지 않아 오류가 날 수 있다. 어느 하나가 실패해도 기록만 남기고 나머지 수집과 배포는 계속한다
def gokr_try(urls, name, tries=2, **params):  # 주소 후보를 차례로 시험해 (행, 전체 건수, 통한 주소)를 돌려준다
    for u in urls:
        q = urllib.parse.urlencode({'serviceKey': GOKR, 'resultType': 'json', 'pageNo': 1, **params}, safe='%')
        try: b = raw(f'{u}?{q}', tries=tries).decode('utf-8', 'replace')
        except Exception as e: log(f'{name} 오류', u.split('/')[-1], mask(e)[:160]); continue
        try: j = json.loads(b)
        except ValueError: log(f'{name} 응답', u.split('/')[-1], mask(b[:200]).replace(chr(10), ' '), '|', explain(b)); continue
        h = j.get('response', {}).get('header', {})
        if h.get('resultCode') not in (None, '00') or 'OpenAPI_ServiceResponse' in j:
            t = mask(json.dumps(j, ensure_ascii=False))[:200]; log(f'{name} 응답', u.split('/')[-1], t, '|', explain(t)); continue
        body = j.get('response', {}).get('body', {}) or {}; it = body.get('items') or {}; rows = it.get('item', []) if isinstance(it, dict) else []
        if isinstance(rows, dict): rows = [rows]
        return rows, int(body.get('totalCount') or len(rows)), u
    return None, 0, None
def gokr_pages(u, name, rows_per, maxp, **params):  # 통한 주소에서 여러 쪽을 받는다
    out, tot, page = [], None, 1
    while page <= maxp:
        r, t, _ = gokr_try([u], name, pageNo=page, numOfRows=rows_per, **params)
        if r is None: break
        out += r; tot = t
        if len(out) >= t or not r: break
        page += 1
    return out, tot
ymd = lambda s: f'{s[:4]}-{s[4:6]}-{s[6:8]}' if s and len(s) >= 8 else None

# (1) 투자자예탁금·신용융자 잔고(금융투자협회 종합통계, 이용허락 제한 없음). 단위는 원(공개 코드 여럿이 금융투자협회 발표와 대조해 원으로 확인)
KOFIA = ('https://apis.data.go.kr/1160100/service/GetKofiaStatisticsInfoService', 'https://apis.data.go.kr/1160100/GetKofiaStatisticsInfoService_V2')
def kofia(op, fields, name):
    b, e = (today - dt.timedelta(days=130)).strftime('%Y%m%d'), (today + dt.timedelta(days=1)).strftime('%Y%m%d')  # endBasDt는 그날 '미만'이라 하루 더한다
    rows, tot, u = gokr_try([f'{x}/{op}' for x in KOFIA], name, numOfRows=300, beginBasDt=b, endBasDt=e)
    if not rows: log(name, '자료 없음' if rows is not None else '받지 못함'); return []
    ser = sorted((ymd(r['basDt']), {f: num(r.get(f)) for f in fields}) for r in rows if r.get('basDt'))
    log(name, len(ser), '일,', ser[0][0], '~', ser[-1][0]); return ser
def chg(ser, f, n=20):
    v = [(d, x[f]) for d, x in ser if x.get(f)]
    return [v[-1], round(v[-1][1] / v[-1 - n][1] - 1, 4) if len(v) > n and v[-1 - n][1] else None] if v else [None, None]
FLOW = {}
cr = kofia('getGrantingOfCreditBalanceInfo', ('crdTrFingWhl', 'crdTrFingScrs', 'crdTrFingKosdaq'), '신용융자 잔고')
cp = kofia('getSecuritiesMarketTotalCapitalInfo', ('invrDpsgAmt', 'brkTrdUcolMnyVsOppsTrdAmt'), '투자자예탁금')
if cr:
    (l, c20) = chg(cr, 'crdTrFingWhl'); FLOW['credit'] = {'last': l, 'chg20': c20, 'kospi': cr[-1][1].get('crdTrFingScrs'), 'kosdaq': cr[-1][1].get('crdTrFingKosdaq')}
if cp:
    (l, c20) = chg(cp, 'invrDpsgAmt'); FLOW['deposit'] = {'last': l, 'chg20': c20}
    fr = [(d, x['brkTrdUcolMnyVsOppsTrdAmt']) for d, x in cp if x.get('brkTrdUcolMnyVsOppsTrdAmt') is not None]
    if fr: FLOW['forced'] = {'last': fr[-1], 'avg20': round(sum(v for _, v in fr[-20:]) / len(fr[-20:]))}
if FLOW: FLOW['got'] = today.isoformat(); keep('flow.json', FLOW)
else:
    FLOW = load('flow.json', {})  # 오늘 못 받으면 지난번에 받은 값을 그대로 쓴다(기준일이 화면에 함께 나온다)
    if FLOW: log('예탁금·신용융자: 지난번 값으로 이어 씀,', FLOW.get('got'), '받음')
if FLOW:
    FLOW['src'] = '금융위원회 금융투자협회종합통계정보(공공데이터포털, 이용허락 제한 없음, 다음 영업일 오후 1시 뒤 갱신)'; FLOW['unit'] = '원'
    head['flow'] = FLOW; head['source'] += ', 금융투자협회 종합통계(예탁금·신용융자)'

# (2) 코스피 200 선물·옵션(파생상품시세정보, 공공누리 제1유형 출처표시). 날마다 받은 값을 누적본에 쌓아 20거래일 변화를 본다
DERIV = ('https://apis.data.go.kr/1160100/GetDerivativeProductInfoService_V3', 'https://apis.data.go.kr/1160100/GetDerivativeProductInfoService_V2')
FUT_OPS, OPT_OPS = ('getStockFuturesPriceInfo_V3', 'getStockFuturesPriceInfo_V2'), ('getOptionsPriceInfo_V3', 'getOptionsPriceInfo_V2')
k200 = lambda r: re.sub(r'\s', '', f"{r.get('prdCtg') or ''}{r.get('itmsNm') or ''}").find('코스피200') >= 0 and not re.search(r'미니|위클리|야간|Mini|Weekly', f"{r.get('prdCtg') or ''}{r.get('itmsNm') or ''}")
def deriv_day(kind, d, urls):
    for flt in ({'prdCtg': '파생 선물 코스피200 (주간)' if kind == 'fut' else '파생 옵션 코스피200'}, {}):  # 상품 이름으로 먼저 거르고, 비면 그날 전체에서 고른다
        r, t, u = gokr_try(urls, f'코스피 200 {"선물" if kind == "fut" else "옵션"}', tries=1, basDt=d.replace('-', ''), numOfRows=5000 if not flt else 2000, **flt)
        if r is None:
            if flt: continue  # 상품 이름 조건을 받지 않는 주소일 수 있어 조건 없이 한 번 더 본다
            return None, None
        if u: urls[:] = [u]
        page, per = 2, 5000 if not flt else 2000
        while len(r) < t and page <= 10:  # 옵션은 하루 행사가·만기가 많아 한 쪽에 다 오지 않는다. 다 받아야 콜·풋이 한쪽으로 쏠리지 않는다
            more, _, _ = gokr_try([u], '코스피 200 옵션' if kind == 'opt' else '코스피 200 선물', tries=1, pageNo=page, basDt=d.replace('-', ''), numOfRows=per, **flt)
            if not more: break
            r += more; page += 1
        if len(r) < t: return None, None  # 다 못 받은 날은 쌓지 않고 다음 실행에서 다시 받는다
        pick = [x for x in r if k200(x)]
        if pick: return pick, u
        if r and not flt: log('코스피 200 이름을 못 찾음, 상품 이름 예:', sorted({x.get('prdCtg') for x in r})[:12])
    return [], urls[0]
dv = load('deriv.json', {}); fut_urls, opt_urls = [f'{b}/{o}' for b in DERIV for o in FUT_OPS if o.endswith(b[-2:])], [f'{b}/{o}' for b in DERIV for o in OPT_OPS if o.endswith(b[-2:])]; t3 = time.time(); fut_dead = opt_dead = False; fail = {'fut': 0, 'opt': 0}  # 서버가 연결을 끊는 날이 있어 세 번 연속 실패해야 이번 실행에서 그만 묻는다
for d in store['days'][-22:]:
    if time.time() - t3 > 6 * 60: log('선물·옵션은 시간을 다 써서 다음 실행에서 이어 받아요'); break
    cur = dv.get(d, {})
    if 'fut' not in cur and not fut_dead:
        rows, u = deriv_day('fut', d, fut_urls)
        if rows is None: fail['fut'] += 1; fut_dead = fail['fut'] >= 3
        elif rows:
            fail['fut'] = 0; f = max(rows, key=lambda x: num(x.get('trqu')) or 0); oi = [num(x.get('opnint')) for x in rows]
            cur['fut'] = {'n': (f.get('itmsNm') or '').strip(), 'c': fnum(f.get('clpr')), 'oi': sum(v for v in oi if v) or None, 'v': num(f.get('trqu'))}
    if cur.get('opt', {}).get('full') != 1: cur.pop('opt', None)  # 첫 배포 때 한 쪽만 받아 풋이 빠진 날은 다시 받는다
    if 'opt' not in cur and not opt_dead:
        rows, u = deriv_day('opt', d, opt_urls)
        if rows is None: fail['opt'] += 1; opt_dead = fail['opt'] >= 3
        elif rows:
            fail['opt'] = 0; s = {'C': [0, 0], 'P': [0, 0]}
            for x in rows:
                m = re.search(r'\s([CP])\s', f" {x.get('itmsNm') or ''} ")
                if m: s[m.group(1)][0] += num(x.get('trqu')) or 0; s[m.group(1)][1] += num(x.get('opnint')) or 0
            if s['C'][0]: cur['opt'] = {'cv': s['C'][0], 'pv': s['P'][0], 'co': s['C'][1], 'po': s['P'][1], 'full': 1}
    if cur: dv[d] = cur
dv = {k: v for k, v in dv.items() if k >= store['days'][0]}; keep('deriv.json', dv)
fd, od = [(d, dv[d]['fut']) for d in sorted(dv) if 'fut' in dv[d]], [(d, dv[d]['opt']) for d in sorted(dv) if dv[d].get('opt', {}).get('full') == 1]
log('선물', len(fd), '일, 옵션', len(od), '일' + (' (선물 주소 안 통함)' if fut_dead else '') + (' (옵션 주소 안 통함)' if opt_dead else ''))
DV = {}
if fd:
    (d, f), base_ = fd[-1], fd[-21] if len(fd) > 20 else fd[0]
    DV['fut'] = {'date': d, 'name': f['n'], 'close': f['c'], 'oi': f['oi'], 'days': len(fd), 'from': base_[0], 'chg': round(f['c'] / base_[1]['c'] - 1, 4) if base_[1]['c'] and base_[0] != d else None, 'oiChg': round(f['oi'] / base_[1]['oi'] - 1, 4) if f['oi'] and base_[1]['oi'] and base_[0] != d else None}
if od:
    d, o = od[-1]; a = od[-20:]
    DV['opt'] = {'date': d, 'pcr': round(o['pv'] / o['cv'], 2) if o['cv'] else None, 'pcrOi': round(o['po'] / o['co'], 2) if o['co'] else None, 'pcr20': round(sum(x['pv'] for _, x in a) / max(1, sum(x['cv'] for _, x in a)), 2), 'days': len(od)}
if DV:
    DV['src'] = '금융위원회 파생상품시세정보(공공데이터포털, 공공누리 제1유형 출처표시, 다음 영업일 오후 1시 뒤 갱신)'; head['deriv'] = DV; head['source'] += ', 금융위원회 파생상품시세정보(공공누리 제1유형)'

# (3) 주식 권리 일정(배당·증자·감자 등, 한국예탁결제원 자료). 공공누리 제2유형: 출처표시, 상업적 이용 금지. 이 사이트는 개인 학습용이라 비상업으로 쓴다
RIGHT = 'https://apis.data.go.kr/1160100/GetStocRighScheService_V2/getRighExerReasSche_V2'
RCOV = []  # [받은 날 수, 기간 날 수, 마지막 날]
def rights():
    lo, hi = today - dt.timedelta(days=20), today + dt.timedelta(days=60)
    r, t, u = gokr_try([RIGHT], '권리 일정', numOfRows=1000, rgtExertSttgDt=lo.strftime('%Y%m%d'))
    if r is None: return None
    ds = sorted(str(x.get('rgtExertSttgDt') or '') for x in r if x.get('rgtExertSttgDt'))
    log('권리 일정 시험: 시작일', lo.isoformat(), '조건 건수', t, '받은 표본 날짜', ds[:1], '~', ds[-1:])
    if t > 200000: log('권리 일정: 날짜 조건이 먹지 않아 이번에는 건너뜀'); return None
    norm = lambda s: re.sub(r'\(주\)|㈜|주식회사|\s|\.|,', '', str(s or '')).upper()
    by = {}
    for c, m in store['meta'].items():
        if m.get('market') in ('KOSPI', 'KOSDAQ', 'KONEX') and m.get('name'): by.setdefault(norm(m['name']), c)
    rows, t4 = [], time.time()
    if ds and ds[0] == ds[-1] and len(ds) == len(r) and t <= len(r):  # 그날과 같은 날만 오는 '같음' 조건: 날마다 따로 묻고, 받은 날은 누적본에 남겨 다음 실행에서 나머지 날을 채운다
        cache = load('rights_days.json', {}); cache = {k: v for k, v in cache.items() if k >= lo.isoformat()}
        slim = lambda xs: [{k: x.get(k) for k in ('stckIssuCmpyNm', 'stckIssuRcdNm', 'rgtExertRcdNm', 'rgtExertSttgDt', 'rgtExertEdDt')} for x in xs]
        cache[lo.isoformat()] = {'at': today.isoformat(), 'rows': slim(r)}
        todo = [lo + dt.timedelta(days=i) for i in range(1, (hi - lo).days + 1)]
        todo = [d for d in todo if d.isoformat() not in cache] + sorted([d for d in todo if d.isoformat() in cache and cache[d.isoformat()]['at'] < (today - dt.timedelta(days=3)).isoformat()], key=lambda d: cache[d.isoformat()]['at'])  # 안 받은 날 먼저, 그다음 사흘 넘은 날
        n_ = 0
        for d in todo:
            if time.time() - t4 > 5 * 60: log('권리 일정은 시간을 다 써서', n_, '일만 새로 받았어요. 남은', len(todo) - n_, '일은 다음 실행에서'); break
            got_, tot_ = gokr_pages(RIGHT, '권리 일정', 1000, 8, rgtExertSttgDt=d.strftime('%Y%m%d'))
            if tot_ is None or len(got_) < tot_: continue  # 다 못 받은 날은 남기지 않는다
            cache[d.isoformat()] = {'at': today.isoformat(), 'rows': slim(got_)}; n_ += 1
        keep('rights_days.json', cache); rows = [x for v in cache.values() for x in v['rows']]
        log('권리 일정 누적', len(cache), '/', (hi - lo).days + 1, '일'); RCOV[:] = [len(cache), (hi - lo).days + 1, max(cache) if cache else None]
    else:  # 그날 이후가 모두 오는 조건: 한 번의 조회를 쪽마다 받고 기간 밖은 버린다
        rows += r; page = 2
        while len(rows) < t and page <= 40:
            if time.time() - t4 > 6 * 60: log('권리 일정은 시간을 다 써서 일부만 받았어요', len(rows), '/', t); break
            got_, _, _ = gokr_try([RIGHT], '권리 일정', pageNo=page, numOfRows=1000, rgtExertSttgDt=lo.strftime('%Y%m%d'))
            if not got_: break
            rows += got_; page += 1
    got, miss, inwin = {}, {}, 0
    for x in rows:
        a_ = ymd(str(x.get('rgtExertSttgDt') or ''))
        if not a_ or not (lo.isoformat() <= a_ <= hi.isoformat()): continue
        inwin += 1; nm = x.get('stckIssuCmpyNm'); c = by.get(norm(nm))
        if not c: miss[nm] = miss.get(nm, 0) + 1; continue
        ev = {'r': (x.get('stckIssuRcdNm') or '').strip(), 'k': (x.get('rgtExertRcdNm') or '').strip(), 'a': a_, 'b': ymd(str(x.get('rgtExertEdDt') or ''))}
        if ev not in got.setdefault(c, []): got[c].append(ev)
    for c in got: got[c].sort(key=lambda e: e['a'])
    log('권리 일정', len(rows), '건 받음, 기간 안', inwin, '건 →', sum(len(v) for v in got.values()), '건(', len(got), '종목), 상장 종목과 이름이 안 맞은 회사', len(miss), '곳')
    return got
RG, RG_AT = rights(), today.isoformat()
if RG is not None: keep('rights.json', {'asof': RG_AT, 'map': RG, 'cover': RCOV})
else:
    old_ = load('rights.json', {})  # 오늘 못 받으면 지난번 일정을 쓰고 받은 날을 그대로 적는다
    if old_.get('map'): RG, RG_AT, RCOV = old_['map'], old_.get('asof'), old_.get('cover', []); log('권리 일정: 지난번 값으로 이어 씀,', RG_AT, '받음')
if RG is not None:
    json.dump({'asof': RG_AT, 'src': '금융위원회 주식권리일정정보(공공데이터포털, 원천 한국예탁결제원)', 'terms': '공공누리 제2유형: 출처표시, 상업적 이용 금지', 'cover': RCOV, 'map': RG}, open(f'{root}/data/market/rights.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    head['rights'] = {'n': sum(len(v) for v in RG.values()), 'asof': RG_AT}
    head['source'] += ', 한국예탁결제원 주식권리일정(공공누리 제2유형, 비상업)'
# 종목명 자동완성용 목록: [코드, 이름, 시장, 업종, 최근 종가, 날짜]. 시장 칸은 나중에 미국 주식(NASDAQ 등)이 붙어도 같은 모양으로 쓴다
names = [[c, store['meta'][c]['name'], store['meta'][c]['market'], (sector.get(c) or {}).get('s'), store['px'][c][-1][4], store['px'][c][-1][0]] for c in codes_all]
json.dump({'asof': head['asof'], 'currency': 'KRW', 'etf': bool(ETF), 'list': names + [e for e in ETF if e[0] not in store['meta']]}, open(f'{root}/data/market/names.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
out = {**head, 'stocks': [stock(c, 65) for c in liquid] + [etf_stock(c) for c in ETF_TOP]}  # ETF는 거래대금 상위 100곳(61거래일 넘게 쌓인 것)
json.dump(out, open(f'{root}/data/market/latest.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('latest', out['asof'], len(liquid), 'candidates,', len(codes_all), 'stock files,', sum(len(v) for v in disc.values()), 'disclosures,', sum(1 for v in fin.values() if v.get('c') or v.get('o')), 'financials')
