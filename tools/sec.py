# 미국 주식 준비: SEC EDGAR(미국 증권거래위원회 공시 시스템)에서 재무 요약과 최근 공시를 받는다. 키는 필요 없다.
# SEC는 자동 요청에 연락처가 든 User-Agent를 요구한다. 비밀값 SEC_USER_AGENT(예: '이름 연락받을주소')가 없으면 건너뛴다.
# 대상: SEC 회사 목록(company_tickers.json)의 앞쪽 N곳(대체로 시가총액 큰 순서). 초당 10회 한도를 넘지 않게 천천히 받는다.
# 출력: <사이트 폴더>/data/market/us.json. 숫자는 최근 연간 보고서(10-K, 외국 기업은 20-F)의 값이고, 단위는 달러다.
import json, os, sys, time, urllib.error, urllib.request
from pathlib import Path

UA = os.environ.get('SEC_USER_AGENT', '').strip(); N = int(os.environ.get('SEC_N', '150'))
root = sys.argv[1] if len(sys.argv) > 1 else '.'; CACHE = Path(os.environ.get('CACHE_DIR', '.cache')) / 'sec'; CACHE.mkdir(parents=True, exist_ok=True)
T0 = time.time()
def log(*a): print(f'[SEC {int(time.time() - T0)}초]', *a, flush=True)
def get(url, name, days=7):
    f = CACHE / name
    if f.is_file() and time.time() - f.stat().st_mtime < days * 86400: return json.loads(f.read_text())
    time.sleep(0.15)
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'identity', 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=40) as r: j = json.loads(r.read().decode())
    f.write_text(json.dumps(j)); return j

CONCEPT = {'rev': ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'], 'ni': ['NetIncomeLoss'], 'equity': ['StockholdersEquity'], 'liab': ['Liabilities'], 'eps': ['EarningsPerShareDiluted', 'EarningsPerShareBasic']}
def annual(facts, names, unit='USD'):
    for n in names:
        rows = [x for x in ((facts.get('us-gaap') or {}).get(n, {}).get('units', {}).get(unit) or []) if x.get('form') in ('10-K', '20-F') and x.get('fp') == 'FY']
        if rows: x = max(rows, key=lambda r: (r['end'], r.get('filed', ''))); return x['val'], x['end']
    return None, None

def main():
    if not UA: log('SEC_USER_AGENT 비밀값이 없어 건너뜀'); return
    out_p = Path(root) / 'data/market/us.json'
    try:
        tick = get('https://www.sec.gov/files/company_tickers.json', 'tickers.json', 7)
        firms = [tick[k] for k in sorted(tick, key=int)][:N]; out = []
        for t in firms:
            cik = f"{int(t['cik_str']):010d}"
            try: fx = get(f'https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json', f'f{cik}.json', 7).get('facts', {}); sub = get(f'https://data.sec.gov/submissions/CIK{cik}.json', f's{cik}.json', 1)
            except urllib.error.HTTPError as e: log(t['ticker'], 'HTTP', e.code); continue
            row = {'t': t['ticker'], 'n': t['title'], 'cik': cik}
            for k, names in CONCEPT.items():
                v, end = annual(fx, names, 'USD/shares' if k == 'eps' else 'USD'); row[k] = v
                if k == 'ni': row['fy'] = end
            sh = (fx.get('dei') or {}).get('EntityCommonStockSharesOutstanding', {}).get('units', {}).get('shares') or []
            row['shares'] = max(sh, key=lambda r: r['end'])['val'] if sh else None
            r = (sub.get('filings') or {}).get('recent') or {}; fl = []
            for form, date, acc, doc in zip(r.get('form', []), r.get('filingDate', []), r.get('accessionNumber', []), r.get('primaryDocument', [])):
                if form in ('10-K', '10-Q', '8-K', '20-F', '6-K'): fl.append({'form': form, 'date': date, 'url': f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{acc.replace('-', '')}/{doc}"})
                if len(fl) >= 5: break
            row['filings'] = fl; out.append(row)
        json.dump({'asof': time.strftime('%Y-%m-%d'), 'src': 'SEC EDGAR(미국 증권거래위원회 공시 시스템, 공개 자료)', 'unit': 'USD', 'list': out}, open(out_p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        log('미국 회사', len(out), '곳 재무·공시')
    except Exception as e: log('받지 못함', type(e).__name__, str(e)[:160])

if __name__ == '__main__': main()
