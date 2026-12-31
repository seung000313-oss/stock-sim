# 투자 복기실 PC 도구: 토스증권 Open API로 시세를 '조회만' 하고, 이 PC 안(127.0.0.1)에서만 화면에 보여 준다.
# - 주문·정정·취소·조건주문 코드는 없다. 아래 ALLOWED에 없는 주소는 부르지 않는다.
# - 키는 이 PC의 '토스키.txt'에서만 읽고, 화면·로그·파일 어디에도 다시 쓰지 않는다(토큰만 pc/data/token.json에 저장해 다시 쓴다).
# - 시세는 이 PC 밖(공개 사이트, 저장소, 다른 기기)으로 보내지 않는다. 서버는 127.0.0.1에만 열린다.
# 파이썬 3.9 이상, 표준 라이브러리만 쓴다. 시험: TOSS_FAKE=1이면 토스증권에 접속하지 않고 지어낸 응답을 쓴다.
import base64, json, os, random, re, socket, ssl, struct, sys, threading, time, urllib.error, urllib.parse, urllib.request, webbrowser
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

PC = Path(__file__).resolve().parent; ROOT = PC.parent; DATA = PC / 'data'; DATA.mkdir(exist_ok=True)
PORT = int(os.environ.get('PC_PORT', '8770')); FAKE = os.environ.get('TOSS_FAKE') == '1'
API = 'https://openapi.tossinvest.com'; WS_HOST, WS_PATH = 'openapi-ws.tossinvest.com', '/ws/v1'
SITE = 'https://seung000313-oss.github.io/stock-sim/data/market/latest.json'
# 조회만: 이 목록 밖의 주소는 call()이 거부한다
ALLOWED = {('POST', '/oauth2/token'), ('GET', '/api/v1/prices'), ('GET', '/api/v1/stocks'), ('GET', '/api/v1/accounts'), ('GET', '/api/v1/holdings'), ('GET', '/api/v1/market-indicators/prices'), ('GET', '/api/v1/market-calendar/KR')}
STORES = {'ledger', 'paper', 'alerts', 'settings'}
SECRETS = []  # 로그에 찍히면 안 되는 값(키·토큰). say()가 가린다

def say(*a):
    t = ' '.join(str(x) for x in a)
    for s in SECRETS:
        if s: t = t.replace(s, '***')
    print(t, flush=True)

# ── 키 파일 ──
def key_paths():
    h = Path.home(); out = [PC / '토스키.txt', ROOT / '토스키.txt']
    for d in ['Desktop', '바탕 화면', 'Documents', '문서', 'Downloads', '다운로드', 'OneDrive/Desktop', 'OneDrive/바탕 화면', 'OneDrive/Documents', 'OneDrive/문서']: out.append(h / d / '토스키.txt')
    return out
def read_keys():
    for p in key_paths():
        if p.is_file():
            kv = {}
            for line in p.read_text(encoding='utf-8-sig', errors='replace').splitlines():
                if '=' in line: k, v = line.split('=', 1); kv[k.strip().upper()] = v.strip().strip('"\'')
            cid, sec = kv.get('TOSS_CLIENT_ID', ''), kv.get('TOSS_CLIENT_SECRET', '')
            if cid and sec: SECRETS.extend([cid, sec]); return cid, sec, str(p)
            return None, None, f'{p} 파일은 찾았는데 두 줄(TOSS_CLIENT_ID=, TOSS_CLIENT_SECRET=)이 비어 있거나 이름이 달라요.'
    return None, None, '토스키.txt를 찾지 못했어요. 이 폴더(pc)나 바탕 화면, 문서 폴더에 두 줄로 넣어 주세요: TOSS_CLIENT_ID=… / TOSS_CLIENT_SECRET=…'

# ── 쉬운 오류 안내 ──
HINT = {
    'access_denied': '토스증권에 등록한 허용 IP와 지금 이 PC의 IP가 달라요. 토스증권 PC 웹 > 설정 > Open API > 허용 IP 관리에 지금 IP를 추가해 주세요. VPN을 켰다면 끄고 다시 해 보세요.',
    'ip-not-allowed': '토스증권에 등록한 허용 IP와 지금 이 PC의 IP가 달라요. 토스증권 PC 웹 > 설정 > Open API > 허용 IP 관리에 지금 IP를 추가해 주세요. VPN을 켰다면 끄고 다시 해 보세요.',
    'invalid_client': '키가 잘못 들어갔어요. 토스키.txt의 두 줄을 앞뒤 공백 없이 다시 넣어 주세요. 시크릿 키를 잃어버렸다면 토스증권에서 재발급해야 해요.',
    'token-revoked': '같은 키로 다른 곳에서 토큰을 새로 받아 연결이 끊겼어요. 같은 키를 쓰는 다른 프로그램을 닫고 이 도구를 다시 켜 주세요.',
    'expired-token': '토큰이 만료돼 새로 받는 중이에요.',
    'rate-limit-exceeded': '조회를 너무 자주 해서 잠깐 막혔어요. 잠시 뒤 저절로 다시 해요.',
    'maintenance': '토스증권이 점검 중이에요. 점검이 끝나면 다시 켜 주세요.',
    'internal-error': '토스증권 서버에 일시적인 문제가 있어요. 잠시 뒤 다시 해요.',
}
class TossError(Exception):
    def __init__(self, code, status=0, msg=''): super().__init__(code); self.code, self.status, self.msg = code, status, msg
    def korean(self): return HINT.get(self.code) or (f'토스증권 응답 오류({self.status} {self.code})' if self.code else f'토스증권에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. ({self.msg})')

STATE = {'key': '', 'token': '', 'error': '', 'ws': '꺼짐', 'last_tick': 0}
LOCK = threading.Lock(); TOK = {'v': None, 'exp': 0}
def load_token():
    f = DATA / 'token.json'
    if f.is_file():
        try: t = json.loads(f.read_text()); TOK.update(v=t['access_token'], exp=t['exp']); SECRETS.append(t['access_token'])
        except Exception: pass
def save_token():
    f = DATA / 'token.json'; f.write_text(json.dumps({'access_token': TOK['v'], 'exp': TOK['exp']}))
    try: os.chmod(f, 0o600)
    except Exception: pass

def http(method, path, query=None, form=None, auth=True):
    if (method, path) not in ALLOWED: raise TossError('not-allowed', 0, '조회 전용 도구라 부르지 않는 주소예요')
    if FAKE: return fake(method, path, query or {})
    url = API + path + ('?' + urllib.parse.urlencode(query) if query else '')
    data = urllib.parse.urlencode(form).encode() if form else None
    req = urllib.request.Request(url, data=data, method=method, headers={'Accept': 'application/json', 'User-Agent': 'stock-sim-pc/1'})
    if form: req.add_header('Content-Type', 'application/x-www-form-urlencoded')
    if auth: req.add_header('Authorization', f'Bearer {token()}')
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors='replace')
        try: j = json.loads(body); code = (j.get('error') or {}).get('code') if isinstance(j.get('error'), dict) else j.get('error')
        except Exception: code = ''
        raise TossError(code or '', e.code)
    except (urllib.error.URLError, socket.timeout, OSError) as e: raise TossError('', 0, type(e).__name__)

def token(force=False):
    with LOCK:
        if not force and TOK['v'] and TOK['exp'] - 120 > time.time(): return TOK['v']
        cid, sec, where = read_keys()
        if not cid: STATE['key'] = where; raise TossError('no-key', 0, where)
        STATE['key'] = '찾음'
        j = http('POST', '/oauth2/token', form={'grant_type': 'client_credentials', 'client_id': cid, 'client_secret': sec}, auth=False)
        TOK.update(v=j['access_token'], exp=time.time() + int(j.get('expires_in', 3600))); SECRETS.append(TOK['v']); save_token(); STATE['token'] = '받음'
        say('토큰을 새로 받았어요. 만료까지', int(j.get('expires_in', 3600)) // 60, '분')
        return TOK['v']

def call(method, path, query=None):
    try: return http(method, path, query)
    except TossError as e:
        if e.code in ('expired-token', 'invalid-token'): token(force=True); return http(method, path, query)
        raise

# ── 실시간 체결(웹소켓). 표준 라이브러리로 최소한만 구현: 텍스트 프레임, ping/pong, close ──
SUBS = {'codes': []}; LISTENERS = []; WS = {'sock': None, 'want': threading.Event()}
def push(ev):
    data = json.dumps(ev, ensure_ascii=False)
    for q in list(LISTENERS):
        try: q.append(data)
        except Exception: pass
def ws_send(sock, text):
    b = text.encode(); hdr = bytearray([0x81]); mask = os.urandom(4); n = len(b)
    hdr += bytes([0x80 | n]) if n < 126 else (bytes([0x80 | 126]) + struct.pack('>H', n) if n < 65536 else bytes([0x80 | 127]) + struct.pack('>Q', n))
    sock.sendall(bytes(hdr) + mask + bytes(c ^ mask[i % 4] for i, c in enumerate(b)))
def ws_frame(sock, buf):
    def need(k):
        while len(buf) < k:
            d = sock.recv(65536)
            if not d: raise ConnectionError('closed')
            buf.extend(d)
    need(2); op = buf[0] & 0x0F; n = buf[1] & 0x7F; i = 2
    if n == 126: need(4); n = struct.unpack('>H', buf[2:4])[0]; i = 4
    elif n == 127: need(10); n = struct.unpack('>Q', buf[2:10])[0]; i = 10
    need(i + n); payload = bytes(buf[i:i + n]); del buf[:i + n]; return op, payload
def declare(sock):
    kr = [c for c in SUBS['codes'] if re.fullmatch(r'[0-9A-Z]{6}', c)]; us = [c for c in SUBS['codes'] if c not in kr]
    arr = [{'id': f'sub-{int(time.time())}'}] + ([{'type': 'trade:kr', 'codes': kr}] if kr else []) + ([{'type': 'trade:us', 'codes': us}] if us else [])
    ws_send(sock, json.dumps(arr))
def ws_loop():
    wait = 2
    while True:
        WS['want'].wait()
        if FAKE: fake_ticks(); continue
        try:
            tok = token(); raw = socket.create_connection((WS_HOST, 443), timeout=20); sock = ssl.create_default_context().wrap_socket(raw, server_hostname=WS_HOST)
            key = base64.b64encode(os.urandom(16)).decode()
            sock.sendall((f'GET {WS_PATH} HTTP/1.1\r\nHost: {WS_HOST}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\nAuthorization: Bearer {tok}\r\n\r\n').encode())
            head = b''
            while b'\r\n\r\n' not in head:
                d = sock.recv(4096)
                if not d: raise ConnectionError('handshake')
                head += d
            status = int(head.split(b' ', 2)[1]); buf = bytearray(head.split(b'\r\n\r\n', 1)[1])
            if status == 401: token(force=True); raise TossError('expired-token', 401)
            if status == 403: raise TossError('ip-not-allowed', 403)
            if status != 101: raise TossError('', status, 'websocket')
            WS['sock'] = sock; STATE['ws'] = '연결됨'; STATE['error'] = ''; wait = 2; declare(sock); sock.settimeout(1.0); last_ping = time.time(); push({'type': 'state', 'ws': '연결됨'})
            while True:
                if time.time() - last_ping > 60: ws_send(sock, 'PING'); last_ping = time.time()
                try: op, p = ws_frame(sock, buf)
                except socket.timeout: continue
                if op == 0x8: raise ConnectionError('server closed')
                if op == 0x9: sock.sendall(b'\x8a\x80' + os.urandom(4)); continue
                if op != 0x1: continue
                m = json.loads(p.decode())
                if m.get('type') == 'message' and m.get('topic', '').startswith('trade:'):
                    d = m['data']; code = m['topic'].split(':')[-1]; STATE['last_tick'] = time.time()
                    push({'type': 'tick', 'code': code, 'price': float(d['price']), 'vol': float(d.get('volume', 0)), 'at': d.get('timestamp', '')})
                elif m.get('type') == 'error':
                    code = (m.get('error') or {}).get('code', '')
                    if code == 'auth-revoked': raise TossError('token-revoked', 0)
                    say('실시간 구독 오류:', code)
                elif m.get('type') == 'subscriptions' and m.get('rejected'): say('구독이 거절된 종목:', ', '.join(m['rejected']))
        except TossError as e:
            STATE['error'] = e.korean(); say(STATE['error'])
        except Exception as e:
            STATE['error'] = f'실시간 연결이 끊겼어요({type(e).__name__}). 다시 연결해요.'; say(STATE['error'])
        finally:
            try: WS['sock'] and WS['sock'].close()
            except Exception: pass
            WS['sock'] = None; STATE['ws'] = '다시 연결 중'; push({'type': 'state', 'ws': STATE['ws'], 'error': STATE['error']})
        time.sleep(wait); wait = min(wait * 2, 60)
def set_subs(codes):
    SUBS['codes'] = sorted({c for c in codes if re.fullmatch(r'[A-Za-z0-9.\-]{1,12}', c)})[:100]
    if SUBS['codes']: WS['want'].set()
    s = WS['sock']
    if s:
        try: declare(s)
        except Exception: pass

# ── 시험용 가짜 응답 ──
FP = {}
def fake(method, path, q):
    if path == '/oauth2/token': return {'access_token': 'fake-token', 'token_type': 'Bearer', 'expires_in': 86400}
    if path == '/api/v1/prices': return {'result': [{'symbol': s, 'timestamp': time.strftime('%Y-%m-%dT%H:%M:%S+09:00'), 'lastPrice': str(FP.setdefault(s, 10000 + random.randint(0, 50) * 100)), 'currency': 'KRW'} for s in q.get('symbols', '').split(',') if s]}
    if path == '/api/v1/market-indicators/prices': return {'result': [{'symbol': 'KOSPI', 'timestamp': '', 'lastPrice': '2500.00'}]}
    if path == '/api/v1/accounts': return {'result': [{'accountNo': '00000000000', 'accountSeq': 1, 'accountType': 'BROKERAGE'}]}
    if path == '/api/v1/holdings': return {'result': {'items': [{'symbol': '000001', 'name': '가상전자', 'currency': 'KRW', 'quantity': '10', 'lastPrice': '10000', 'averagePurchasePrice': '9500'}]}}
    if path == '/api/v1/market-calendar/KR':  # FAKE_OPEN=1이면 지금 장이 열려 있는 것처럼(2분 전 개장)
        k = time.gmtime(time.time() + 9 * 3600); d = time.strftime('%Y-%m-%d', k); iso = lambda t: time.strftime('%Y-%m-%dT%H:%M:%S+09:00', time.gmtime(t + 9 * 3600))
        reg = {'startTime': iso(time.time() - 120), 'endTime': iso(time.time() + 3600)} if os.environ.get('FAKE_OPEN') == '1' else {'startTime': f'{d}T09:00:00+09:00', 'endTime': f'{d}T15:30:00+09:00'}
        return {'result': {'today': {'date': d, 'integrated': {'regularMarket': reg}}}}
    return {'result': []}
def fake_ticks():
    STATE['ws'] = '연결됨(시험)'
    while WS['want'].is_set():
        for c in SUBS['codes']:
            FP[c] = max(100, round(FP.setdefault(c, 10000) * (1 + random.uniform(-0.004, 0.004)) / 10) * 10); push({'type': 'tick', 'code': c, 'price': FP[c], 'vol': 1, 'at': time.strftime('%H:%M:%S')})
        time.sleep(1)

# ── PC 알림창(윈도우). 다른 OS에서는 화면 안 알림만 쓴다 ──
def popup(title, body):
    if os.name != 'nt' or FAKE: say('[알림]', title, '-', body); return
    def run():
        try:
            import ctypes; ctypes.windll.user32.MessageBoxW(0, body, title, 0x40 | 0x40000 | 0x1000)  # 정보 아이콘, 맨 앞, 시스템 모달
        except Exception as e: say('알림창을 띄우지 못했어요:', e)
    threading.Thread(target=run, daemon=True).start()

MARKET = {'t': 0, 'j': None}
def market():
    if MARKET['j'] and time.time() - MARKET['t'] < 1800: return MARKET['j']
    try:
        if FAKE: raise OSError('fake')
        with urllib.request.urlopen(urllib.request.Request(SITE, headers={'User-Agent': 'stock-sim-pc/1'}), timeout=20) as r: MARKET['j'] = json.loads(r.read().decode())
    except Exception:
        f = ROOT / 'data/market/latest.json'; f = f if f.is_file() else ROOT / 'data/market/sample.json'  # 사이트 자료를 못 받으면 예시 자료(sample: true). 예시로는 가상 매매를 하지 않는다(시험 모드만 예외)
        MARKET['j'] = json.loads(f.read_text(encoding='utf-8')) if f.is_file() else {'stocks': [], 'sample': True}
        if FAKE: MARKET['j'] = {**MARKET['j'], 'fakeOk': True}
    MARKET['t'] = time.time(); return MARKET['j']

# ── 화면 서버(127.0.0.1 전용) ──
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml'}
SERVE = ('pc/web/', 'core/', 'data/', 'assets/fonts/', 'assets/icon/')
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body, ctype='application/json; charset=utf-8'):
        b = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Cache-Control', 'no-store'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def body(self):
        n = int(self.headers.get('Content-Length') or 0); return json.loads(self.rfile.read(n).decode() or '{}') if n else {}
    def guard(self):  # 다른 사이트가 이 PC의 도구를 몰래 부르지 못하게, 이 화면에서 온 요청만 받는다
        o = self.headers.get('Origin') or ''; h = self.headers.get('Host') or ''
        return (not o or o in (f'http://127.0.0.1:{PORT}', f'http://localhost:{PORT}')) and h.split(':')[0] in ('127.0.0.1', 'localhost')
    def do_GET(self):
        if not self.guard(): return self.send(403, {'error': '이 PC의 도구 화면에서만 쓸 수 있어요'})
        u = urllib.parse.urlparse(self.path); q = dict(urllib.parse.parse_qsl(u.query)); p = u.path
        try:
            if p == '/': self.send_response(302); self.send_header('Location', '/pc/web/'); self.end_headers(); return
            if p == '/api/status': return self.send(200, {**STATE, 'fake': FAKE, 'subs': SUBS['codes']})
            if p == '/api/prices':
                syms = [s for s in q.get('symbols', '').split(',') if s][:200]
                return self.send(200, call('GET', '/api/v1/prices', {'symbols': ','.join(syms)}) if syms else {'result': []})
            if p == '/api/index': return self.send(200, call('GET', '/api/v1/market-indicators/prices', {'symbols': 'KOSPI,KOSDAQ'}))
            if p == '/api/calendar': return self.send(200, call('GET', '/api/v1/market-calendar/KR'))
            if p == '/api/holdings':
                acc = call('GET', '/api/v1/accounts').get('result', []); items = []
                for a in acc:
                    r = http_acc('/api/v1/holdings', a['accountSeq'])
                    for it in (r.get('result') or {}).get('items', []): items.append({**it, 'account': a.get('accountType', '')})
                return self.send(200, {'items': items})
            if p == '/api/market': return self.send(200, market())
            if p.startswith('/api/store/'):
                n = p.rsplit('/', 1)[1]
                if n not in STORES: return self.send(404, {})
                f = DATA / f'{n}.json'; return self.send(200, json.loads(f.read_text(encoding='utf-8')) if f.is_file() else None)
            if p == '/api/events': return self.sse()
            rel = p.lstrip('/')
            if rel.endswith('/'): rel += 'index.html'
            f = (ROOT / rel).resolve()
            if any(rel.startswith(s) for s in SERVE) and str(f).startswith(str(ROOT)) and f.is_file(): return self.send(200, f.read_bytes(), TYPES.get(f.suffix, 'application/octet-stream'))
            return self.send(404, {'error': '없는 주소'})
        except TossError as e: STATE['error'] = e.korean(); return self.send(502, {'error': e.korean(), 'code': e.code})
    def do_POST(self):
        if not self.guard(): return self.send(403, {'error': '이 PC의 도구 화면에서만 쓸 수 있어요'})
        p = urllib.parse.urlparse(self.path).path; b = self.body()
        if p == '/api/watch': set_subs([str(c) for c in b.get('codes', [])]); return self.send(200, {'subs': SUBS['codes']})
        if p == '/api/alert': popup(str(b.get('title', '투자 복기실'))[:60], str(b.get('body', ''))[:400]); return self.send(200, {'ok': True})
        if p.startswith('/api/store/'):
            n = p.rsplit('/', 1)[1]
            if n not in STORES: return self.send(404, {})
            (DATA / f'{n}.json').write_text(json.dumps(b, ensure_ascii=False), encoding='utf-8'); return self.send(200, {'ok': True})
        return self.send(404, {})
    def sse(self):
        self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.send_header('Cache-Control', 'no-store'); self.end_headers()
        q = []; LISTENERS.append(q)
        try:
            self.wfile.write(f'data: {json.dumps({"type": "state", "ws": STATE["ws"], "error": STATE["error"]}, ensure_ascii=False)}\n\n'.encode()); self.wfile.flush()
            while True:
                while q: self.wfile.write(f'data: {q.pop(0)}\n\n'.encode())
                self.wfile.write(b': keep\n\n'); self.wfile.flush(); time.sleep(0.5)
        except Exception: pass
        finally: LISTENERS.remove(q)

def http_acc(path, seq):  # 계좌 헤더가 필요한 조회(보유 주식)
    if ('GET', path) not in ALLOWED: raise TossError('not-allowed')
    if FAKE: return fake('GET', path, {})
    req = urllib.request.Request(API + path, headers={'Accept': 'application/json', 'Authorization': f'Bearer {token()}', 'X-Tossinvest-Account': str(seq), 'User-Agent': 'stock-sim-pc/1'})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try: code = json.loads(e.read().decode()).get('error', {}).get('code', '')
        except Exception: code = ''
        raise TossError(code, e.code)

def main():
    load_token(); threading.Thread(target=ws_loop, daemon=True).start()
    try: srv = ThreadingHTTPServer(('127.0.0.1', PORT), H)
    except OSError: say(f'{PORT}번 문이 이미 쓰이고 있어요. 도구가 벌써 켜져 있을 수 있어요. 브라우저에서 http://127.0.0.1:{PORT}/ 을 열어 보세요.'); return
    url = f'http://127.0.0.1:{PORT}/'; say('투자 복기실 PC 도구를 켰어요.', url, '(이 창을 닫으면 꺼져요)', '[시험 모드: 토스증권에 접속하지 않음]' if FAKE else '')
    cid, _, where = read_keys(); STATE['key'] = '찾음' if cid else where
    if not cid: say(where)
    if os.environ.get('PC_NO_BROWSER') != '1': webbrowser.open(url)
    try: srv.serve_forever()
    except KeyboardInterrupt: pass

if __name__ == '__main__': main()
