// Read-side contract for today's report. No private report facts are static.
const v=new URL(import.meta.url).searchParams.get('v');
const {kstDay,dayAdd,SOURCES}=await import('./home-ad-reports-core.mjs'+(v?'?v='+encodeURIComponent(v):''));
export const BRIEF_PATH='hub/adsHomeBriefV1';
const MINUTE=60000;
export function ownerReportDates(n=Date.now()){
 const publication=kstDay(n);
 return {publication,performance:dayAdd(publication,-1),nextCollection:publication+'T11:40:00+09:00'};
}
export function ownerReportWake(n=Date.now(),waiting=false){
 const {nextCollection}=ownerReportDates(n),next=Date.parse(nextCollection);
 const rollover=Date.parse(dayAdd(kstDay(n),1)+'T00:00:00+09:00')+40;
 if(n<next)return Math.min(rollover,next+75*1000)-n;
 return Math.min(rollover,waiting?n+5*MINUTE:rollover)-n;
}
const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
function clean(x,max){
 return typeof x==='string'&&x.trim()&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x)?x.trim():null;
}
function evidenceLink(x){
 if(typeof x!=='string'||x.length>160)return null;
 try{
  const u=new URL(x);
  if(u.protocol!=='https:'||u.search||u.hash||u.username||u.password||u.port)return null;
  if(u.hostname==='drive.google.com'&&/^\/file\/d\/[A-Za-z0-9_-]+\/view$/.test(u.pathname))return u.href;
  if(u.hostname==='docs.google.com'&&/^\/document\/d\/[A-Za-z0-9_-]+\/edit$/.test(u.pathname))return u.href;
 }catch{}
 return null;
}
export function readOwnerBrief(value,day,now=Date.now()){
 if(!record(value)||value.version!==1||value.date!==day||typeof value.asOf!=='string'||
    !/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value.asOf))return null;
 const asOf=Date.parse(value.asOf);
 if(!Number.isFinite(asOf)||kstDay(asOf)<=day||asOf>now+60000||!record(value.summary))return null;
 const decision=value.summary.decision,reason=clean(value.summary.reason,360);
 if(!['hold','check'].includes(decision)||!reason||!record(value.channels))return null;
 const channels={};
 for(const key of ['meta','naver']){
  const item=value.channels[key];
  if(!record(item))return null;
  const why=clean(item.why,370),action=clean(item.action,270),owner=clean(item.owner,70),
    where=clean(item.where,130),done=clean(item.done,210);
  if(!why||!action||!owner||!where||!done)return null;
  channels[key]={why,action,owner,where,done};
 }
 return {date:day,asOf:value.asOf,decision,reason,channels,sourceRef:evidenceLink(value.sourceRef)};
}
export function closedOwnerSources(rows,day){
 const output={};
 for(const id of Object.keys(SOURCES)){
  const row=rows.find(r=>r.day===day&&r.source===id&&r.period==='closed'&&r.status!=='blocked');
  if(row&&Object.keys(row.metrics).length)output[id]=row;
 }
 return output;
}
const GUIDE={
 meta:{
  action:'광고 숫자 말고, 자연 릴스 한 편의 반응부터 확인해요.',
  owner:'인스타 담당',where:'인스타그램 → 프로페셔널 대시보드 → 릴스 인사이트',
  done:'게시 후 48시간 도달·저장·공유와 유료가 섞였는지를 기록하면 완료.'},
 naver:{
  action:'쇼핑검색의 구매완료를 실제 주문과 대조해요.',
  owner:'네이버 담당',where:'네이버 검색광고 → 쇼핑검색 구매완료 / 스마트스토어 → 주문·취소',
  done:'같은 실적일의 구매완료와 취소를 뺀 주문을 따로 적고 차이를 표시하면 완료.'}
};
export function buildOwnerReport(rows,brief,now=Date.now()){
 const dates=ownerReportDates(now),sources=closedOwnerSources(rows,dates.performance);
 const hasMeta=Boolean(sources.meta),hasNaver=Boolean(sources.naver_powerlink||sources.naver_shopping),count=Object.keys(sources).length;
 const p=brief?.date===dates.performance&&count>0?brief:null;
 const waiting=count===0&&now<Date.parse(dates.nextCollection),phase=count===0?(waiting?'waiting':'late'):count<3?'partial':'ready';
 const metaDefault={...GUIDE.meta,why:hasMeta?
   (typeof sources.meta.metrics.conversions==='number'?'광고가 잡은 구매와 결제·취소를 뺀 실제 주문은 숫자가 다를 수 있어요.':'노출·클릭이 있어도 이 보고서만으로 구매가 있었는지는 알 수 없어요.'):
   '전날 메타 마감 자료를 아직 읽지 못해 광고비나 구매를 판단하지 않아요.'};
 const naverDefault={...GUIDE.naver,why:hasNaver?
   '파워링크의 자사몰 구매 추적은 미검수예요. 쇼핑검색도 구매완료와 장바구니 같은 전체 전환을 따로 봐야 해요.':
   '전날 네이버 마감 자료를 아직 읽지 못해 광고비나 구매를 판단하지 않아요.'};
 return {...dates,sources,phase,count,
  headline:count===0?(waiting?'어제 실적을 기다리고 있어요':'어제 집계가 아직 없어요'):
    p?.decision==='hold'?'광고는 계속 쉬고, 구매부터 확인해요':
    p?.decision==='check'?'광고는 그대로, 아래 두 가지만 확인해요':'광고는 다시 켜지 말고, 구매부터 확인해요',
  reason:p?p.reason:count===0?
   (waiting?'기존 수집은 오늘 11:40 전후예요. 어제 날짜는 바꾸지 않고, 자료가 오기 전에는 이전 숫자로 채우지 않아요.':
    '11:40 전후 수집 예정 시간이 지났어요. 어제 숫자가 들어오지 않아 이전 실적을 대신 표시하지 않아요. 담당자가 수집 결과를 다시 확인해야 해요.'):
   (count<3?'도착한 마감 결과만 보여줘요. 비어 있는 채널의 구매를 0건으로 보면 안 돼요.':'쓴 돈과 구매로 확인된 숫자만 가져왔어요. 쉬고 있는 광고는 다시 켜지 않고, 구매 확인과 자연 릴스 점검을 먼저 해요.'),
  authored:Boolean(p),briefAt:p?.asOf??null,sourceRef:p?.sourceRef??null,
  tasks:{meta:p?.channels.meta??metaDefault,naver:p?.channels.naver??naverDefault}};
}