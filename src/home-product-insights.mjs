// Read-only analytics snapshot. No order rows or local storage; RTDB rules grant access.
const ROOT='hub/productAnalyticsBriefV1';
const DAYS=7;
const DATE=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const CHECKED=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const KRW=new Intl.NumberFormat('ko-KR');
const dateKey=d=>{const x=Object.fromEntries(DATE.formatToParts(d).map(p=>[p.type,p.value]));return x.year+'-'+x.month+'-'+x.day;};
const validDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().startsWith(s+'T');
const offset=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export function previousInsightDay(now=new Date()){return offset(dateKey(now),-1);}
const unsigned=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const sumNames=['viewItemUsers','addToCartUsers','beginCheckoutUsers','purchaseUsers'];
const rowScope='ga4_item_quantities';
const ordered=(data,end)=>data&&validDay(data.start)&&data.end===end&&data.start===offset(end,-6);
const orderTotals=x=>x&&typeof x==='object'?{count:unsigned(x.count),revenueKrw:unsigned(x.revenueKrw)}:null;
const goodText=name=>typeof name==='string'&&name.trim().length>0&&name.trim().length<=90&&!/[\x00-\x1f\x7f]/.test(name);
const printableDay=d=>d.slice(5).replace('-','/');
export function normalizeInsight(row, day){
 if(!validDay(day)||!row||row.version!==1||row.status!=='verified'||row.dayKey!==day||typeof row.checkedAt!=='string'||!/T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(row.checkedAt)||!Number.isFinite(Date.parse(row.checkedAt))||dateKey(new Date(row.checkedAt))<day)return null;
 const banner=normalizeBanner(row.bannerComparison,day);
 const ga=Object.fromEntries(sumNames.map(k=>[k,unsigned(row.ga?.[k])]));
 const dayOrders=orderTotals(row.orders?.day);
 const seven=ordered(row.orders?.recent7,day)?{...orderTotals(row.orders.recent7),start:row.orders.recent7.start,end:day}:null;
 if(!banner&&!Object.values(ga).some(v=>v!==null)&&(!dayOrders||Object.values(dayOrders).every(v=>v===null))&&(!seven||(seven.count===null&&seven.revenueKrw===null)))return null;
 const period=ordered(row.itemsPeriod,day)?{start:row.itemsPeriod.start,end:day}:null;
 const seen=new Set();
 const items=period&&Array.isArray(row.items)?row.items.slice(0,24).flatMap(it=>{
    if(it?.scope!==rowScope||!goodText(it.name)||unsigned(it.views)===null||seen.has(it.name.trim()))return [];
    const name=it.name.trim();seen.add(name);
    return [{name,views:it.views,adds:unsigned(it.adds),purchases:unsigned(it.purchases)}];
 }).sort((a,b)=>b.views-a.views||a.name.localeCompare(b.name,'ko')):[];
 return {dayKey:day,checkedAt:row.checkedAt,ga,dayOrders,seven,items,period,banner};
}
export function nextInspection(report){
 const eligible=report?.items?.filter(x=>x.views>=15&&x.adds===0)?.[0];
 if(eligible) return {name:eligible.name,text:'폰에서 첫 사진에 실제 크기가 보이는지, 옵션·가격·배송 안내를 읽고 담기 버튼을 찾을 수 있는지 먼저 보세요.',hits:eligible.views,adds:eligible.adds};
 return {name:null,text:'자사몰에서 많이 본 상품부터 첫 사진·크기·배송 정보를 휴대폰으로 점검해 보세요.'};
}
export async function readProductInsight({now=new Date(),getUrl,fetchImpl=fetch,valid=()=>true,signal}){
 const base=previousInsightDay(now);
 for(let n=0;n<DAYS;n++){
  const day=offset(base,-n);
  const url=await getUrl(ROOT+'/'+day);
  if(!valid()||signal?.aborted)return {status:'cancelled'};
  const r=await fetchImpl(url,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
  if(!valid()||signal?.aborted)return {status:'cancelled'};
  if(r.status===401||r.status===403)return {status:'denied'};
  if(!r.ok)return {status:'error'};
  const raw=await r.json();
  if(!valid()||signal?.aborted)return {status:'cancelled'};
  const report=normalizeInsight(raw,day);
  if(report)return {status:'ready',report,latest:base,stale:day!==base};
 }
 return {status:'missing',latest:base};
}
const node=(tag,text,css)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(css)n.className=css;return n;};
const amount=(n,unit)=>n===null||n===undefined?'미확인':KRW.format(n)+unit;
function formatOrders(row){return row?amount(row.count,'건')+' · '+amount(row.revenueKrw,'원'):'미확인';}
function stat(dt,dd){const n=node('div');n.append(node('dt',dt),node('dd',dd));return n;}
// Optional aggregate comparison from the same private verified brief. No public fallback counts.
function normalizeBanner(value,day){
 const pair=x=>{
  const home=unsigned(x?.home),reached=unsigned(x?.reached);
  return home===null||reached===null||reached>home?null:{home,reached};
 };
 const period=(x,start,end)=>{
  if(x?.start!==start||x?.end!==end)return null;
  const all=pair(x.all),paid=pair(x.paidSocial),other=pair(x.other);
  if(!all||!paid||!other||paid.home+other.home!==all.home||paid.reached+other.reached!==all.reached)return null;
  return {start,end,all,paid,other};
 };
 if(value?.schema!==1||!validDay(value.releaseDay)||value.releaseDay>offset(day,1))return null;
 const pre=period(value.pre,offset(value.releaseDay,-7),offset(value.releaseDay,-1));
 if(!pre)return null;
 const start=offset(value.releaseDay,1),end=offset(value.releaseDay,7);
 const preliminary=offset(end,1),review=offset(end,4);
 const post=day>=end&&value.postVerified===true?period(value.post,start,end):null;
 return {pre,post,start,end,preliminary,review};
}
const periodLabel=(a,b)=>printableDay(a)+'~'+printableDay(b);
const share=p=>p.home ? new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1,minimumFractionDigits:1}).format(p.reached/p.home*100)+'%' : '비율 미확인';
const cohort=p=>amount(p.reached,'')+' / '+amount(p.home,'')+' · '+share(p);
export function shortAnalyticsBrief(state){
 const report=state.report,b=report?.banner;
 if(state.status!=='ready')return {
  current:({loading:'GA4 자료를 불러오고 있어요.',missing:'최근 확인된 GA4 자료가 없어요.',denied:'이 계정은 GA4 요약을 볼 수 없어요.',error:'GA4 자료에 연결하지 못했어요.'})[state.status]||'GA4 자료 미확인',
  action:state.status==='denied'?'승인된 계정에서 다시 확인해 주세요.':'홈에서 소품상점으로 가는 버튼이 보이고 열리는지 확인하세요.',
  next:state.status==='error'?'연결 복구 뒤 다시 확인':'다음 집계에서 확인'
 };
 const prefix=state.stale?'최근 확인분 · '+printableDay(report.dayKey)+' · ':'';
 if(b)return {current:prefix+(b.post?'비교 집계 확인':'비교 대기')+' · 변경 전 '+cohort(b.pre.all),
  action:b.post?'유료 소셜과 그 외 유입을 나눠 확인하세요.':'변경 후 '+periodLabel(b.start,b.end)+' 방문을 모아 유입 경로별로 비교해요.',
  next:printableDay(b.preliminary)+' 잠정 · '+printableDay(b.review)+' 재확인'};
 const next=nextInspection(report);
 return {current:prefix+(sumNames.some(k=>report.ga[k]!==null)?'GA4 확인 · 배너 비교 자료 미확인':'GA4 자료 미확인'),
  action:next.name?next.name+'의 모바일 첫 사진·옵션·배송을 확인하세요.':'홈에서 소품상점으로 가는 버튼이 보이고 열리는지 확인하세요.',
  next:'다음 집계에서 배너 비교 자료 확인'};
}
function compact(state){
 const copy=shortAnalyticsBrief(state),list=node('dl',undefined,'product-insights-compact');
 for(const [label,key] of [['현재','current'],['할 일','action'],['다음 확인','next']])list.append(stat(label,copy[key]));
 list.setAttribute('aria-label','GA4 짧은 요약');
 return list;
}
// Local QA files are read in-memory, never sent or persisted in the browser.
const localKeys=['action','current','date_kst','next','publication','report_sha256','snapshot_sha256','version'];
const hash64=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const localLine=v=>goodText(v)||typeof v==='string'&&v.length<=175&&v.trim()!==''&&!/[\x00-\x1f\x7f]/.test(v);
export async function decodeLocalReview(text,now=new Date(),cryptoApi=globalThis.crypto){
 if(typeof text!=='string'||text.length>4096)return null;
 try {
  const x=JSON.parse(text);
  if(!x||Array.isArray(x)||JSON.stringify(Object.keys(x).sort())!==JSON.stringify(localKeys)
     ||x.version!==1||x.publication!=='queued'||x.date_kst!==previousInsightDay(now)
     ||!hash64(x.report_sha256)||!hash64(x.snapshot_sha256)
     ||['current','action','next'].some(k=>!localLine(x[k])||/@|https?:\/\/|Bearer /i.test(x[k])))return null;
  const core=Object.fromEntries(localKeys.filter(k=>k!=='report_sha256').map(k=>[k,x[k]]));
  const digest=await cryptoApi.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(core)));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')===x.report_sha256?x:null;
 }catch{return null}
}

export function mountProductInsight({host,isCurrent,getUrl,onReport=()=>{},fetchImpl=fetch,getNow=()=>new Date()}={}){
 if(!host||!host.isConnected||!isCurrent())return null;
 const section=node('section',undefined,'product-insights');section.setAttribute('aria-labelledby','product-insights-title');
 host.replaceChildren(section);
 let request,seq=0,lastAttempt=null,live=true,localReview=null,localMessage="",localSeq=0,lastView=null;
 const allowed=()=>live&&section.isConnected&&isCurrent();
 function appendLocalControls(state){
  if(state.status!=='ready'&&state.status!=='missing')return;
  const panel=node('details',undefined,'product-insights-local');
  panel.append(node('summary','이 브라우저에서 검수 파일 보기'));
  panel.append(node('p','로컬 파일을 열어 이 탭에만 표시합니다. 공유 업로드나 자동 반영은 하지 않아요.','product-insights-note'));
  const file=node('input');file.type='file';file.accept='.json,application/json';file.setAttribute('aria-label','비공개 GA4 검수 파일');
  const message=node('p',localMessage,'product-insights-note');message.setAttribute('role','status');
  file.addEventListener('change',async()=>{
    const candidate=file.files?.[0];if(!candidate)return;
    const serial=++localSeq;
    let value=null;
    try {if(candidate.size<=4096)value=await decodeLocalReview(await candidate.text(),getNow());}catch{}
    if(!allowed()||serial!==localSeq||!lastView||!['ready','missing'].includes(lastView.status))return;
    localReview=value;
    localMessage=value?'':'파일을 읽지 못했어요. 어제 자료의 검수 JSON을 확인해 주세요.';
    render(lastView);
    if(localMessage){section.querySelector('.product-insights-local').open=true;section.querySelector('.product-insights-local input').focus();}
  });
  panel.append(file,message);
  if(localReview){
    const clear=node('button','검수 파일 닫기','btn');clear.type='button';
    clear.addEventListener('click',()=>{localSeq++;localReview=null;localMessage='';render(lastView);section.querySelector('.product-insights-local summary')?.focus();});
    panel.append(clear);
  }
  section.append(panel);
 }
 function applyLocalView(state){
  if(localReview&&localReview.date_kst!==previousInsightDay(getNow()))localReview=null;
  if(localReview&&['ready','missing'].includes(state.status)){
    const panel=section.querySelector('.product-insights-compact');
    if(panel){
      const label=node('p','이 브라우저 · 1차 검수 · '+localReview.date_kst,'product-insights-local-stamp');
      panel.before(label);
      const stamp=section.querySelector(".product-insights-stamp");if(stamp)stamp.textContent="기존 집계 · "+printableDay(state.report.dayKey);
      for(const [i,k] of ['current','action','next'].entries())panel.children[i].querySelector('dd').textContent=localReview[k];
    }
  }
  appendLocalControls(state);
 }

 function render(state){
  lastView=state;
  if(state.status==="denied"){localSeq++;localReview=null;}
  const h=node('h2','자사몰 실제 구매와 상품 개선');h.id='product-insights-title';
  const head=node('div',undefined,'product-insights-head');head.append(h);
  if(state.status==='ready'){
    const {report,stale}=state,next=nextInspection(report);onReport(report);
    const stamp=node('p',(stale?'최근 확인 · ':'실적 기준 · ')+printableDay(report.dayKey),'product-insights-stamp');
    head.append(stamp);section.replaceChildren(head);
    section.append(compact(state));
    const summary=node('div',undefined,'product-insights-action');
    summary.append(node('span','먼저 할 일','product-insights-action-label'));
    if(next.name)summary.append(node('h3',next.name+' 먼저 보기'));
    summary.append(node('p',next.text));
    if(next.name)summary.append(node('p','최근 7일 조회된 상품 '+amount(next.hits,'개')+' · 담긴 상품 '+amount(next.adds,'개'),'product-insights-reason'));

    const details=node('details');details.append(node('summary','숫자와 출처 보기'));
    details.append(node('p',report.dayKey+' 실적 · '+CHECKED.format(new Date(report.checkedAt))+' 확인 (한국 시간)','product-insights-fresh'));
    if(stale)details.append(node('p','더 최근에 확인된 자료가 없어 마지막 확인분을 표시해요. 자동 집계가 아니에요.','product-insights-note'));
    if(report.banner){
      const {pre,post}=report.banner;
      details.append(node('h3','홈에서 소품상점에 도달한 방문'));
      for(const [name,p] of [['변경 전',pre],['변경 후',post]])if(p){
       details.append(node('p',name+' '+periodLabel(p.start,p.end)+' · 전체 '+cohort(p.all)+' / 유료 소셜 '+cohort(p.paid)+' / 기타 '+cohort(p.other),'product-insights-note'));
      }
      details.append(node('p','같은 방문에서 소품상점에 도달한 세션입니다. 배너 클릭률이나 변경으로 발생한 효과라는 뜻은 아니에요.','product-insights-note'));
    }
    details.append(node('p','자사몰 행동과 실제 결제예요. 위 광고 보고의 구매와는 별개예요.','product-insights-note'),summary,node('h3','GA4 · 자사몰에서 한 행동'));
    const funnel=node('dl',undefined,'product-insights-funnel');
    for(const [k,label] of [['viewItemUsers','상품 본 사람'],['addToCartUsers','담은 사람'],['beginCheckoutUsers','결제 시작'],['purchaseUsers','구매한 사람']])funnel.append(stat(label,amount(report.ga[k],'명')));
    details.append(funnel,node('p','단계별로 집계한 사람 수예요. 같은 사람이 순서대로 이동했다는 뜻은 아니에요.','product-insights-note'));
    details.append(node('h3','식스샵 · 실제 결제'));
    const orders=node('dl',undefined,'product-insights-orders');
    orders.append(stat(printableDay(report.dayKey)+' 하루',formatOrders(report.dayOrders)));
    if(report.seven)orders.append(stat(printableDay(report.seven.start)+'~'+printableDay(report.seven.end)+' · 7일',formatOrders(report.seven)));
    details.append(orders);
    if(report.items.length){
      details.append(node('h3','GA4 · 많이 본 상품'));
      const list=node('ul',undefined,'product-insights-items');
      report.items.slice(0,3).forEach(it=>{list.append(node('li',it.name+' · 조회 '+amount(it.views,'개')+' · 담김 '+amount(it.adds,'개')+' · 구매 '+amount(it.purchases,'개')));});
      details.append(node('p',printableDay(report.period.start)+'~'+printableDay(report.period.end)+' · 상품 수량 기준이며 사람 수나 전환율이 아니에요.','product-insights-note'),list);
    }
    details.append(node('p','표본이 작아 이 숫자만으로 원인이나 광고 성과는 판단하지 않아요.','product-insights-note'));
    section.append(details);
    applyLocalView(state);
    return;
  }
  if(state.status!=='loading')onReport(null);
  const p=node('p',({
    loading:'최근 확인한 자료를 불러오고 있어요.',
    denied:'이 계정은 상품 인사이트에 접근할 수 없어요.',
    missing:'최근 7일에 확인된 자료가 없어요. 판매가 없었다는 뜻은 아니에요.',
    error:'자료에 연결하지 못했어요. 숫자를 표시하지 않아요.',
  })[state.status]||'확인된 자료가 없어요.','product-insights-state');p.setAttribute('role','status');
  section.replaceChildren(head,compact(state),p);
  applyLocalView(state);
  if(state.status==='error'){
    const button=node('button','다시 확인','btn');button.type='button';button.addEventListener('click',refresh);section.append(button);
  }
 }
 async function refresh(){
    if(!allowed())return;
    const key=++seq;request?.abort();request=new AbortController();const signal=request.signal;
    const now=getNow();lastAttempt=previousInsightDay(now);
    const valid=()=>allowed()&&key===seq;
    render({status:'loading'});
    try{
      const response=await readProductInsight({now,getUrl,fetchImpl,valid,signal});
      if(valid()&&response.status!=='cancelled')render(response);
    }catch{
      if(valid()&&!signal.aborted)render({status:'error'});
    }
 }
 const awake=()=>{if(!document.hidden&&lastAttempt!==previousInsightDay(getNow()))refresh();};
 document.addEventListener('visibilitychange',awake);
 window.addEventListener('pageshow',awake);
 // Minute-resolution rollover while the product home remains on-screen.
 const timer=setInterval(awake,45000);
 refresh();
 return {refresh,destroy(){live=false;seq++;localSeq++;localReview=null;lastView=null;request?.abort();clearInterval(timer);document.removeEventListener('visibilitychange',awake);window.removeEventListener('pageshow',awake);section.remove();}};
}
