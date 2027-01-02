export const SITE='https://seung000313-oss.github.io/stock-sim/';
export function seoulDay(d=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)}
const fmt=x=>Number(x).toLocaleString('ko-KR',{maximumFractionDigits:2});
export function brief(m,day=seoulDay()){
 if(!m||m.sample||!/^\d{4}-\d{2}-\d{2}$/.test(m.asof||'')||m.asof!==day)return null;
 const ind=(m.index?.list||[]).filter(x=>['코스피','코스닥'].includes(x.n)&&x.last?.[0]===day&&Number.isFinite(x.last?.[1])&&Number.isFinite(x.chg1));
 const lines=ind.map(x=>x.n+' '+fmt(x.last[1])+' ('+(x.chg1>=0?'+':'')+(x.chg1*100).toFixed(2)+'%)');
 const fx=m.fx?.last;if(fx?.[0]===day&&Number.isFinite(fx[1]))lines.push('원/달러 '+fmt(fx[1])+'원');
 if(!lines.length)return null;
 return {kind:'daily',id:'market-'+day,title:'투자 복기실 | 시장 마감 브리핑',body:lines.join(' / '),date:day};
}
export function reviewReminder(day=seoulDay()){return {kind:'review',id:'review-'+day,title:'투자 복기실 | 주간 복기',body:'이번 주 학습 기록과 복기할 사례를 확인해 보세요.',date:day}}
export function safeMessage(p){
 if(!p||!['daily','review','test'].includes(p.kind)||typeof p.id!=='string'||typeof p.title!=='string'||typeof p.body!=='string')return null;
 return {kind:p.kind,id:p.id.slice(0,80),title:p.title.slice(0,90),body:p.body.slice(0,250)};
}
export function checkSubscription(s){if(!s?.endpoint||!s?.keys?.p256dh||!s?.keys?.auth)return false;try{const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='fcm.googleapis.com')&&s.endpoint.length<4096&&/^[\w-]+$/.test(s.keys.p256dh)&&/^[\w-]+$/.test(s.keys.auth)}catch{return false}}
