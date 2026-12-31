"""동료 대사를 음성 파일로 만든다(Gemini TTS). GitHub Actions에서 GEMINI_API_KEY가 있을 때만 돈다.
- 보내는 것은 data/voice.json의 대사와 말투뿐이다. 장부나 다른 자료는 읽지도 보내지도 않는다.
- 대사·말투·목소리·모델이 바뀐 파일만 다시 만든다(assets/voice/manifest.json에 지문을 남긴다).
- 하루 한도(429)에 걸리면 거기서 멈추고, 다음 실행이 이어서 만든다.
- 인증키는 요청 머리글로만 보내고, 화면에 찍지 않는다. 오류는 상태 코드와 서버의 오류 문구만 남긴다.
사용: python3 tools/voice.py --who rumi   (전원은 --who all, 만들 것만 보려면 --dry)
"""
import argparse, base64, hashlib, json, os, pathlib, subprocess, sys, tempfile, time, urllib.error, urllib.request, wave

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODEL = 'gemini-3.8-flash-tts'
URL = f'https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent'
OUT = ROOT / 'assets' / 'voice'


def finger(text, tone, voice):
    return hashlib.sha256(f'{MODEL}|{voice}|{tone}|{text}'.encode()).hexdigest()[:16]


def ask(key, text, tone, voice):
    body = {'contents': {'role': 'user', 'parts': [{'text': text, 'speech_metadata': {'style': tone}}]},
            'generationConfig': {'responseModalities': 'AUDIO', 'speechConfig': {'voiceConfig': {'voice': voice}}}}
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), headers={'x-goog-api-key': key, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=90) as r:
        j = json.load(r)
    part = j['candidates'][0]['content']['parts'][0]['inlineData']
    return base64.b64decode(part['data']), part.get('mimeType', '')


def to_mp3(raw, mime, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as d:
        src = pathlib.Path(d) / 'in.wav'
        if raw[:4] == b'RIFF':
            src.write_bytes(raw)
        else:  # 머리글 없는 16비트 PCM(24kHz, 한 채널)으로 오면 WAV로 싼다
            rate = 24000
            for p in mime.split(';'):
                if p.strip().startswith('rate='):
                    rate = int(p.split('=')[1])
            with wave.open(str(src), 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(raw)
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(src), '-ac', '1', '-ar', '24000', '-b:a', '48k', str(dest)], check=True)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--who', default='rumi'); ap.add_argument('--dry', action='store_true'); ap.add_argument('--max', type=int, default=200)
    a = ap.parse_args()
    lines = json.loads((ROOT / 'data' / 'voice.json').read_text(encoding='utf-8'))
    mpath = OUT / 'manifest.json'; man = json.loads(mpath.read_text()) if mpath.exists() else {}
    who = [k for k in lines if k != '_'] if a.who == 'all' else [a.who]
    todo = []
    for w in who:
        c = lines[w]
        for k, t in c['lines'].items():
            f = finger(t, c['tone'], c['voice']); rel = f'{w}/{k}.mp3'
            if man.get(rel) != f or not (OUT / rel).exists():
                todo.append((w, k, t, c['tone'], c['voice'], f, rel))
    keep = {f'{w}/{k}.mp3' for w in lines if w != '_' for k in lines[w]['lines']}
    gone = [r for r in man if r not in keep]
    print(f'만들 파일 {len(todo)}개, 대사에서 빠진 파일 {len(gone)}개, 글자 {sum(len(x[2]) for x in todo)}자')
    if a.dry:
        for x in todo: print(' ', x[6], x[2])
        return
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    if not key:
        print('GEMINI_API_KEY가 없어 음성을 만들지 않았어요.'); return
    for r in gone:
        (OUT / r).unlink(missing_ok=True); man.pop(r, None)
    made = 0
    for w, k, t, tone, voice, f, rel in todo[:a.max]:
        try:
            raw, mime = ask(key, t, tone, voice)
            to_mp3(raw, mime, OUT / rel); man[rel] = f; made += 1; print('만듦', rel)
        except urllib.error.HTTPError as e:
            msg = ''
            try: msg = json.loads(e.read().decode()).get('error', {}).get('message', '')[:200]
            except Exception: pass
            print(f'오류 {rel}: HTTP {e.code} {msg}')
            if e.code == 429:
                print('한도에 걸려 멈춰요. 다음 실행에서 이어서 만들어요.'); break
            if e.code in (400, 401, 403, 404): break  # 키·모델·목소리 문제면 더 보내지 않는다
        except Exception as e:
            print(f'오류 {rel}: {type(e).__name__}')
        time.sleep(1.5)
        mpath.parent.mkdir(parents=True, exist_ok=True); mpath.write_text(json.dumps(man, ensure_ascii=False, indent=1, sort_keys=True))
    mpath.parent.mkdir(parents=True, exist_ok=True); mpath.write_text(json.dumps(man, ensure_ascii=False, indent=1, sort_keys=True))
    print(f'이번에 {made}개 만듦, 남은 것 {len(todo) - made}개')


if __name__ == '__main__':
    sys.exit(main())
