// 한국·미국 정규장 상태를 한국 시간으로 알려 준다. 화면 없이 계산만 한다.
// 휴장일 출처: 미국은 NYSE 발표(2025-12-23, 2026·2027년), 한국은 한국거래소 연말 공지(2026-12-31 휴장, 2027-01-04 10시 개장)와
// 2027년 월력요항으로 계산한 예정 휴장일. 임시공휴일이 생기면 늘 수 있고, 2027년이 지나면 다시 넣어야 한다.
export const UNTIL = '2027-12-31';
const KR_OFF = new Set(['2026-12-25', '2026-12-31', '2027-01-01', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-07-19', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-04', '2027-10-11', '2027-12-27', '2027-12-31']);
const KR_OPEN = { '2027-01-04': 600 }; // 새해 첫 거래일은 한 시간 늦게 연다
const US_OFF = new Set(['2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24']);
const US_CLOSE = { '2026-12-24': 780, '2027-11-26': 780 }; // 오후 1시 조기 폐장
const DAY = 864e5, WD = '일월화수목금토';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
// n번째 일요일(UTC 날짜 기준)
const sunday = (y, m, n) => { const d = new Date(Date.UTC(y, m, 1)); return 1 + ((7 - d.getUTCDay()) % 7) + (n - 1) * 7; };
// 미국 동부 시간의 UTC 차이(분). 서머타임은 3월 둘째 일요일 02:00(EST)부터 11월 첫째 일요일 02:00(EDT)까지
export function usOffset(ms) {
  const y = new Date(ms).getUTCFullYear(), a = Date.UTC(y, 2, sunday(y, 2, 2), 7), b = Date.UTC(y, 10, sunday(y, 10, 1), 6);
  return ms >= a && ms < b ? -240 : -300;
}
const SPEC = {
  kr: { name: '한국', off: () => 540, holi: KR_OFF, open: (d) => KR_OPEN[d] ?? 540, close: () => 930 },
  us: { name: '미국', off: usOffset, holi: US_OFF, open: () => 570, close: (d) => US_CLOSE[d] ?? 960 },
};
const local = (ms, off) => { const d = new Date(ms + off * 6e4); return { date: ymd(d), min: d.getUTCHours() * 60 + d.getUTCMinutes(), wd: d.getUTCDay(), d }; };
const shut = (s, L) => (L.wd === 0 || L.wd === 6 ? '주말' : s.holi.has(L.date) ? '휴장일' : '');
// 그 시장 시간 date의 min분을 UTC로
const toUtc = (s, date, min) => { const t = Date.parse(`${date}T00:00:00Z`) + min * 6e4; return t - s.off(t - 5 * 36e5) * 6e4; };
// 한국 시간 표기: 오늘이면 시각만, 내일이면 '내일', 그 뒤면 날짜와 요일
export function kst(ms, now) {
  const a = local(ms, 540), b = local(now, 540), gap = Math.round((Date.parse(a.date) - Date.parse(b.date)) / DAY), hm = `${pad(Math.floor(a.min / 60))}:${pad(a.min % 60)}`;
  if (gap === 0) return hm; if (gap === 1) return `내일 ${hm}`;
  return `${a.d.getUTCMonth() + 1}월 ${a.d.getUTCDate()}일(${WD[a.wd]}) ${hm}`;
}
export function market(k, now = Date.now()) {
  const s = SPEC[k], L = local(now, s.off(now)), why = shut(s, L), o = s.open(L.date), c = s.close(L.date);
  const sure = L.date <= UNTIL;
  if (!why && L.min >= o && L.min < c) return { k, state: 'open', name: s.name, until: toUtc(s, L.date, c), short: c < (k === 'kr' ? 930 : 960), sure };
  if (!why && L.min < o) return { k, state: 'pre', name: s.name, next: toUtc(s, L.date, o), sure };
  for (let i = 1; i <= 14; i++) { // 다음 거래일
    const t = Date.parse(`${L.date}T12:00:00Z`) + i * DAY, N = local(t, 0);
    if (!shut(s, N)) return { k, state: why ? 'off' : 'post', why, name: s.name, next: toUtc(s, N.date, s.open(N.date)), sure: sure && N.date <= UNTIL };
  }
  return { k, state: 'off', why, name: s.name, next: null, sure: false };
}
export function line(m, now = Date.now()) { // 전광판 한 줄
  const tail = m.sure ? '' : '(휴장일 확인 필요)';
  if (m.state === 'open') return `${m.name} 장 열림 · ${kst(m.until, now)} 마감${m.short ? '(조기 폐장)' : ''}${tail}`;
  const head = { pre: '개장 전', post: '마감', off: m.why === '주말' ? '주말 휴장' : '휴장' }[m.state];
  return `${m.name} 장 ${head}${m.next ? ` · ${kst(m.next, now)} 개장` : ''}${tail}`;
}
// 전광판 큰 글씨: 열린 시장, 없으면 먼저 여는 시장
export function headline(now = Date.now()) {
  const a = market('kr', now), b = market('us', now), open = [a, b].find((m) => m.state === 'open');
  const m = open ?? [a, b].filter((x) => x.next).sort((x, y) => x.next - y.next)[0] ?? a;
  return { big: `${m.name} 장 ${{ open: '열림', pre: '개장 전', post: '마감', off: '휴장' }[m.state]}`, at: kst(m.state === 'open' ? m.until : m.next, now), kr: a, us: b };
}
