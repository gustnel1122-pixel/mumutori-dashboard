// Calendar and report arithmetic only; deliberately no default numbers or external writes.
export const PATH = 'hub/adsHomeDailyV1';
export const SOURCES = Object.freeze({
  meta: {label:'유료 · Meta 광고', card:'instagram',currency:'USD',purchase:'meta_omni_purchase',proof:'Meta 광고 인사이트 · 계정 전체(다른 게재 위치 포함 가능)'},
  naver_powerlink: {label:'파워링크 · 자사몰', card:'naver',currency:'KRW',purchase:null,proof:'네이버 검색광고 통계 · 파워링크 별도 · 자사몰 구매 추적 미검수'},
  naver_shopping: {label:'쇼핑검색 · 스마트스토어', card:'naver',currency:'KRW',purchase:'naver_purchase_complete',proof:'네이버 검색광고 통계 · 쇼핑검색 별도'},
});
export const STATUS = {complete:'마감 확인',partial:'일부 확인',blocked:'확인 실패'};
export const METRICS = {impressions:'노출',clicks:'클릭',spend:'광고비',conversions:'매체 귀속 구매',purchaseRevenue:'구매 매출'};
const DAY=86400000;
export function parseDay(v){
  if(typeof v!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v))return NaN;
  const d=Date.parse(v+'T00:00:00Z');
  return Number.isFinite(d)&&dayString(d)===v?d:NaN;
}
const dayString=d=>new Date(d).toISOString().slice(0,10);
export const kstDay=(n=Date.now())=>dayString(n+9*3600000);
export const dayAdd=(key,n)=>dayString(parseDay(key)+n*DAY);
export function windowFor(anchor,kind,today=kstDay()){
  let n=parseDay(anchor),now=parseDay(today);
  if(!Number.isFinite(n)||!Number.isFinite(now)||!['day','week','month'].includes(kind))throw Error('Invalid date period');
  n=Math.min(n,now);
  let a=n,b=n;
  if(kind==='week'){a=n-(new Date(n).getUTCDay()+6)%7*DAY;b=a+6*DAY;}
  if(kind==='month'){
    const d=new Date(n);
    a=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);
    b=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0);
  }
  const count=Math.round((b-a)/DAY)+1;
  const days=Array.from({length:count},(_,i)=>dayString(a+i*DAY));
  return {anchor:dayString(n),start:days[0],end:days.at(-1),kind,days:days.filter(x=>x<=today),
    closedEligible:days.filter(x=>x<today),today:days.includes(today)?today:null,
    previous:dayString(a-DAY),next:b<now?dayString(b+DAY):null};
}
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)?v.trim():null;
const code=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,62}$/.test(v)?v:null;
const timestamp=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))?v:null;
const num=(v,whole=false)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<1e12&&(!whole||Number.isSafeInteger(v))?v:null;
export function normalizeReport(day,source,r){
  if(!Number.isFinite(parseDay(day))||!own(SOURCES,source)||!plain(r))return null;
  const status=own(STATUS,r.status)?r.status:null,asOf=timestamp(r.asOf),scope=code(r.scope);
  if(!status||!asOf||kstDay(Date.parse(asOf))<day)return null;
  const asOfDay=kstDay(Date.parse(asOf));
  const closed=status==='complete'&&asOfDay>day || status==='partial'&&r.period==='closed'&&asOfDay>day;
  const result={day,source,status:status==='complete'&&!closed?'partial':status,asOf,scope,period:closed?'closed':'intraday',note:clean(r.note,420),metrics:{}};
  result.currency=r.currency==='KRW'||r.currency==='USD'?r.currency:null;
  result.conversionScope=SOURCES[source].purchase&&code(r.conversionScope)===SOURCES[source].purchase?SOURCES[source].purchase:null;
  if(!scope||status==='blocked')return result;
  for(const k of Object.keys(METRICS)){
    if((k==='conversions'||k==='purchaseRevenue')&&!result.conversionScope)continue;
    if((k==='spend'||k==='purchaseRevenue')&&!result.currency)continue;
    const n=num(r[k],k==='impressions'||k==='clicks');if(n!==null)result.metrics[k]=n;
  }
  return result;
}
export function readReports(raw,range){
  if(raw===null)return [];
  if(!plain(raw))throw Error('Bad feed');
  const rows=[];
  for(const date of range.days){
    const day=own(raw,date)?raw[date]:null;
    if(!plain(day))continue;
    for(const s of Object.keys(SOURCES)){
      if(!own(day,s))continue;
      const row=normalizeReport(date,s,day[s]);if(row)rows.push(row);
    }
  }
  return rows;
}
export function summaries(rows,source,range){
  const selected=rows.filter(x=>x.source===source&&range.days.includes(x.day));
  const valid=selected.filter(x=>x.status!=='blocked'&&Object.keys(x.metrics).length>0);
  const included=range.kind==='day'?valid:valid.filter(x=>x.period==='closed');
  const buckets=new Map();
  for(const row of included){
    const key=JSON.stringify([row.scope,row.currency]);
    let p=buckets.get(key);
    if(!p){p={scope:row.scope,currency:row.currency,conversionScope:row.conversionScope,metrics:{},dates:0,ctrRows:[],roasRows:[],cpcRows:[],cpaRows:[]};buckets.set(key,p);}
    p.dates++;if(row.conversionScope)p.conversionScope=row.conversionScope;
    for(const [name,value] of Object.entries(row.metrics)){const m=p.metrics[name]??={sum:0,count:0};m.sum+=value;m.count++;}
    const m=row.metrics;
    if(typeof m.clicks==='number'&&typeof m.impressions==='number')p.ctrRows.push([m.clicks,m.impressions]);
    if(typeof m.spend==='number'&&typeof m.purchaseRevenue==='number')p.roasRows.push([m.purchaseRevenue,m.spend]);
    if(typeof m.spend==='number'&&typeof m.clicks==='number')p.cpcRows.push([m.spend,m.clicks]);
    if(typeof m.spend==='number'&&typeof m.conversions==='number')p.cpaRows.push([m.spend,m.conversions]);
  }
  const ratio=(arr,mul=1)=>{
    let a=0,b=0;for(const [x,y] of arr){a+=x;b+=y;}
    return b>0?{value:a/b*mul,count:arr.length}:null;
  };
  const blocks=[...buckets.values()].map(p=>({...p,ctr:ratio(p.ctrRows,100),roas:ratio(p.roasRows,100),cpc:ratio(p.cpcRows),cpa:ratio(p.cpaRows)}));
  return {rows:selected,blocks,closedDays:valid.filter(x=>x.period==='closed').length,
    partialClosedDays:valid.filter(x=>x.period==='closed'&&x.status==='partial').length,
    intradayDays:valid.filter(x=>x.period!=='closed').length,
    missingDays:(range.kind==='day'?range.days:range.closedEligible).filter(d=>!selected.some(x=>x.day===d)),
    emptyDays:selected.filter(x=>x.status!=='blocked'&&!Object.keys(x.metrics).length).map(x=>x.day),
    blockedDays:selected.filter(x=>x.status==='blocked').length};
}
