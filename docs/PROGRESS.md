# 진행 기록

## 2026-12-29
- 1단계 기획서 완료: docs/GAME.md (참고: github seung000313-oss/history-sim, safety-sim를 같은 날 읽음)
- 2단계 완료: docs/CAST.md(인물 10 + 보스 6), docs/DOT_PROMPTS.md(Dot용 프롬프트)
- 다음: 3단계. safety-sim 엔진(core/)을 옮겨 오고 개념 카드·문제 은행을 장 1부터 쓴다. 그림은 임시 실루엣.
- 승현 몫: Dot에 프롬프트 보내기(시범: 도하린 먼저). 받은 그림은 art/inbox/에 넣는다.

- 2판(같은 날): 승현 요청으로 방향 변경. 장부(보유·관심·일지·규칙)가 본체, 게임은 훈련장. 실제 기업 블라인드 사례 + 실제 이후 주가 채점(근거 60:결과 40), 모의 매매, 복기 추가. GAME.md 전체 개정.
- 3단계 진행: safety-sim 코드 복사, data/zones·stages·balance·cast(임시 그림) 작성. 기본 셋은 내부 키 blue=도하린, red=강태오, yellow=윤보라.
- 3·4단계 진행: 저장소 seung000313-oss/stock-sim(비공개로 만듦, 공개 전환은 승현 몫). 픽셀 연구소 단지(app/hub.js)를 첫 화면으로 옮김. 건물: 연구동=개념 도감, 장부동=내 장부, 훈련장, 매매장=모의 매매, 복기실, 게시판=오늘 확인할 것.
- core/ledger.js(평단·수량 계산·경고·매매일지·통계·CSV 읽기)와 app/ledger.js(장부, 점검표, 모의 매매, 복기, 오늘 확인할 것) 작성. 저장은 기기 안(localStorage stock-sim:ledger)만.
- 문제 은행: content/1-basics.txt 31문제(1스테이지). tools/bank.py로 data/bank.json을 만든다. 2~6스테이지 문제는 아직 없음.
- tools/build.py: sw.js 파일 목록과 판 번호, index.html data-build를 채운다. npm run build / npm test.
- 검사: qa/ledger.test.mjs 8개, qa/run.test.mjs 2개(1스테이지 6개 소단원 끝까지, 모두 틀리면 기준 미달) 통과. 헤드리스 크로미움으로 첫 화면·장부·모의 매매·복기·훈련 시작 확인, 오류 없음.
- 남은 일: 2~6스테이지 문제, 훈련 판정 화면의 '내 규칙에 추가' 연결, 그림·배경의 공장 흔적 바꾸기, 블라인드 사례용 데이터 파이프라인(공개 전환과 Secrets 키 뒤), Dot 그림 교체, 밸런스·QA·배포.
- 5단계(일부): 승현이 보낸 Dot 그림 zip 반영. tools/sprites.py가 몸(1024x1536)을 절반 최근접으로 줄여 assets/cast/{key}.webp, 표정 3x2를 {key}-1..6.webp, 보스를 assets/boss/{n}.webp·{n}-hit.webp로 만든다. 표정 칸은 얼굴 자리(face 모드)에 그대로 쓰고, 몸 그림에는 표정을 겹치지 않는다. 보스는 시장 사건 화면에 서고 남은 위기만큼 커진다. 도하린은 따로 받아 반영: 전신은 어두운 반투명 배경이라 가장자리에서 채우기로 배경을 지우고(밝기 45 미만), 머리카락 사이 선은 닫힘 연산으로 메움. 원본이 4px 격자가 아니라 다른 인물보다 덜 또렷하다.
- 휴대폰 글자 깨짐: app/ledger.css의 .cond가 스테이지 화면의 클리어 조건 목록(.cond)과 이름이 겹쳐 글자가 세로로 쪼개졌다. 장부 쪽을 .lcond로 바꿈. 놀이 이름·설명·아이콘을 투자 쪽으로 바꾸고(호가 오르기, 종목 담기, 뉴스 분류, 공시 점검 등), 역할 표시를 공격·수비·분석으로, '이어서 근무'와 '시장 사건가' 같은 남은 말을 고침. 놀이 그림(비계, 크레인 등)과 배경은 아직 공장 그림이다.
- 능동형 장부 설계를 GAME.md '5. 능동형 장부'에 추가. 다음 구현: data/market/sample.json → core/score.js(규칙 점수와 근거) → 장부·관심 등록 시 이슈 카드 → Actions 워크플로(키는 승현이 Secrets에).
- 능동형 장부(사이트가 먼저 제안) 구현: core/advisor.js(규칙 제안·후보 점수·매매 계획·체결 비교·이슈 카드·AI 쏠림 대리 지표), app/advise.js(장부 타워 첫 탭 '제안'), data/market/sample.json(지어낸 12종목, tools/sample_market.py), qa/advisor.test.mjs 5개. 실제 자료는 tools/market.py와 .github/workflows/market.yml(Pages를 Actions로 배포, 자료는 커밋 안 함). 승현이 할 일: Settings > Pages > Source를 GitHub Actions로, Secrets에 DATA_GO_KR_KEY·DART_API_KEY.
- 다른 세션도 이 저장소에 푸시한다. 푸시 전에 fetch·rebase.

## 직접 확인하지 못한 것
- tools/market.py는 키가 없어 실제 API로 돌려 보지 못했다. 가짜 응답(분할 포함)으로만 확인. 시세 주소가 예전 주소인지 _V3 주소인지, 오픈DART fnlttMultiAcnt의 계정 이름(당기순이익 표기)이 회사마다 같은지 확인 필요.
- 종목별 프로그램 매매 자료를 받을 공개 API가 있는지
- 스케일2 CSV의 실제 열 이름
- DART 오픈API 브라우저 호출 가능 여부(키 필요)
- 보스 배경 사건의 날짜·수치(3단계에서 확인)
