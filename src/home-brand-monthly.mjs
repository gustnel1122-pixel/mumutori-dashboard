import {dayAdd, kstDay, parseDay, windowFor} from './home-ad-reports-core.mjs';
export const MONTH_PATH='hub/brandMonthlyBriefV1';
export const BOOK_PATH='hub/brandMonthlyBookSpendV1';
export const FX_PATH='hub/brandMonthlyFxV1';
export const OFFICIAL_AD_PATH='hub/brandMonthlyAdSpendV1';
const number=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e12;
const int=n=>number(n)&&Number.isSafeInteger(n);
const netMoney=n=>Number.isSafeInteger(n)&&Math.abs(n)<1e12;
const day=d=>Number.isFinite(parseDay(d));
const timestamp=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s));
export function monthWindow(now=Date.now(),requested){
 const today=kstDay(now),current=today.slice(0,7);
 const month=typeof requested==='string'&&/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(requested)&&requested<=current?requested:current;
 const range=windowFor(month===current?today:month+'-01','month',today);
 return {...range,days:range.closedEligible,month,current,today,through:range.closedEligible.at(-1)??null,
   prior:month>'2000-01'?range.previous.slice(0,7):null,next:month<current?range.next?.slice(0,7):null};
}
const checked=(t,end,now)=>timestamp(t)&&Date.parse(t)<=now+300000&&kstDay(Date.parse(t))>=end;
const inMonth=(start,end,range)=>!!range.through&&day(start)&&day(end)&&range.start<=start&&start<=end&&end<=range.through;
const salesKeys={toss_pos:'physical_yeonnam',smartstore:'naver_smartstore'};
function readOtherSale(id,row,range,now){
 if(!row||!['verified','partial'].includes(row.status)||!inMonth(row.start,row.end,range)||!checked(row.checkedAt,row.end,now)||
    !['net_paid_sales_krw','gross_paid_sales_krw','net_product_sales_krw'].includes(row.scope)||!netMoney(row.revenueKrw)||
    (row.scope==='net_product_sales_krw'&&id!=='smartstore')||(row.currency!==undefined&&row.currency!=='KRW')||(row.scope==='gross_paid_sales_krw'&&row.revenueKrw<0))return null;
 const {status,start,end,scope,revenueKrw,dedupKey}=row;
 return {status,start,end,scope,revenueKrw,eligible:
  status==='verified'&&scope==='net_paid_sales_krw'&&start===range.start&&dedupKey===salesKeys[id]};
}
export function readBookSpend(raw,range,now=Date.now()){
 // The older flag identified the same ledger source, not a verified exclusion of all personal costs.
 const excludesOwner=raw&&Object.hasOwn(raw,'ownerWithdrawalsExcluded')?raw.ownerWithdrawalsExcluded===true:raw?.personalExcluded===true;
 if(!raw||raw.version!==1||raw.monthKey!==range.month||!['verified','partial'].includes(raw.status)||
    !inMonth(raw.start,raw.end,range)||!checked(raw.checkedAt,raw.end,now)||raw.scope!=='business_book_expense_krw'||
    raw.currency!=='KRW'||!excludesOwner||raw.excludedTransfers!==true||!int(raw.amountKrw)||
    (raw.refundsDeducted!==undefined&&raw.refundsDeducted!==true)||
    !['included','excluded','unknown'].includes(raw.adPayments))return null;
 const {status,start,end,checkedAt,amountKrw,adPayments}=raw;
 return {status,start,end,checkedAt,amountKrw,adPayments};
}
export function readMonthSnapshot(raw,range,now=Date.now()){
 if(!raw||raw.version!==1||!['verified','partial'].includes(raw.status)||raw.monthKey!==range.month||!timestamp(raw.checkedAt)||Date.parse(raw.checkedAt)>now+300000)return null;
 const s=raw.sixshop, source=typeof raw.sources?.sixshop==='string'&&raw.sources.sixshop.startsWith('https://store.sixshop.com/')?raw.sources.sixshop:null;
 const sale=raw.status==='verified'&&raw.start===range.start&&day(raw.end)&&raw.end>=raw.start&&range.through&&raw.end<=range.through&&kstDay(Date.parse(raw.checkedAt))>=raw.end&&
  int(s?.orderCount)&&netMoney(s?.revenueKrw)&&((s?.scope==='sixshop_net_paid_orders'&&s.cancellationIncluded===true)||(s?.scope==='sixshop_paid_orders'&&s.cancellationIncluded===false))
   ?{...s, start:raw.start,end:raw.end,checkedAt:raw.checkedAt,source}:null;
 const o=raw.observations;
 const observations=o&&day(o.gaPeriodStart)&&day(o.gaPeriodEnd)&&o.gaPeriodStart===dayAdd(o.gaPeriodEnd,-6)&&o.gaPeriodEnd<range.today&&kstDay(Date.parse(raw.checkedAt))>=o.gaPeriodEnd&&int(o.igSocialPurchases)&&int(o.igPaidPurchases)?
  {start:o.gaPeriodStart,end:o.gaPeriodEnd,social:o.igSocialPurchases,paid:o.igPaidPurchases}:null;
 const channels={sixshop:sale?{...sale,status:'verified',eligible:sale.cancellationIncluded}:null,
  toss_pos:readOtherSale('toss_pos',raw.salesChannels?.toss_pos,range,now),
  smartstore:readOtherSale('smartstore',raw.salesChannels?.smartstore,range,now)};
 const recon=raw.salesReconciliation, all=Object.values(channels);
 const total=recon?.status==='verified'&&recon.basis==='same_paid_net_period_and_no_duplicate'&&recon.start===range.start&&
   inMonth(recon.start,recon.end,range)&&checked(recon.checkedAt,recon.end,now)&&all.every(x=>x?.eligible&&x.start===recon.start&&x.end===recon.end)
   ?{revenueKrw:all.reduce((sum,x)=>sum+x.revenueKrw,0),start:recon.start,end:recon.end}:null;
 const observed=all.filter(Boolean),first=observed[0];
 const same=!!first&&observed.every(x=>x.start===first.start&&x.end===first.end);
 const rollup=first?{revenueKrw:observed.reduce((sum,x)=>sum+x.revenueKrw,0),channels:observed.length,
  shared:same?{start:first.start,end:first.end}:null,allConfirmed:observed.length===3&&observed.every(x=>x.status==='verified'),
  partial:observed.length<3||observed.some(x=>x.status!=='verified'),
  settled:!!total}:null;
 return {sale,observations,sales:{channels,total:rollup,reconciledTotal:total}};
}
const fxHosts=new Set(['ecos.bok.or.kr','www.bok.or.kr','www.smbs.biz','smbs.biz','fred.stlouisfed.org','www.federalreserve.gov','federalreserve.gov','www.bok.kr']);
export function readMonthFx(raw,range,now=Date.now()){
 if(!raw||raw.version!==1||raw.status!=='verified'||raw.monthKey!==range.month||raw.rateKind!=='end_day_reference'||
    raw.periodStart!==range.start||!inMonth(raw.periodStart,raw.periodEnd,range)||!checked(raw.checkedAt,raw.periodEnd,now)||
    !day(raw.rateDate)||raw.rateDate>raw.periodEnd||raw.rateDate<dayAdd(raw.periodEnd,-7)||
    !number(raw.usdKrw)||raw.usdKrw<1||raw.usdKrw>100000)return null;
 if(typeof raw.sourceLabel!=='string'||!raw.sourceLabel.trim()||raw.sourceLabel.length>96||
    typeof raw.sourceUrl!=='string'||raw.sourceUrl.length>800)return null;
 let url;
 try{url=new URL(raw.sourceUrl);if(url.protocol!=='https:'||!fxHosts.has(url.hostname)||url.username||url.password||url.port)return null;}
 catch{return null;}
 const {periodStart,periodEnd,rateDate,usdKrw,sourceLabel}=raw;
 return {periodStart,periodEnd,rateDate,usdKrw,sourceLabel,sourceUrl:url.href};
}
export function readMonthOfficialAds(raw,range,now=Date.now()){
 if(!raw||raw.version!==1||raw.status!=='verified'||raw.monthKey!==range.month||raw.basis!=='official_full_period_ad_accounts'||
    raw.start!==range.start||raw.end!==range.through||!inMonth(raw.start,raw.end,range)||
    !checked(raw.checkedAt,raw.end,now)||kstDay(Date.parse(raw.checkedAt))<=raw.end)return null;
 const meta=raw.meta,naver=raw.naver;
 if(meta?.currency!=='USD'||meta.scope!=='meta_ad_account'||!number(meta.spend)||
    naver?.currency!=='KRW'||naver.scope!=='naver_searchad_account_all_campaigns'||!int(naver.spend))return null;
 return {start:raw.start,end:raw.end,checkedAt:raw.checkedAt,metaUsd:meta.spend,naverKrw:naver.spend};
}
export function overallMonthRoas(sales,ads,fx,range,official){
 const t=sales?.total;
 if(!t?.allConfirmed||t.shared?.start!==range.start||!t.shared?.end)return {status:'sales'};
 const {start,end}=t.shared;
 const slice=id=>{
   const a=ads?.[id],rows=a?.spendDays?.filter(x=>x.day>=start&&x.day<=end)??[];
   if(!rows.length||rows.at(-1)?.day!==end||a?.conflict)return null;
   return {spend:rows.reduce((z,x)=>z+x.value,0),count:rows.length};
 };
 const useOfficial=official?.start===start&&official?.end===end;
 const meta=useOfficial?null:slice('meta'),power=useOfficial?null:slice('naver_powerlink'),shop=useOfficial?null:slice('naver_shopping');
 if(!useOfficial&&(!meta||!power||!shop))return {status:'ad',start,end};
 const naverKrw=useOfficial?official.naverKrw:power.spend+shop.spend;
 const metaUsd=useOfficial?official.metaUsd:meta.spend;
 if(metaUsd>0&&(!fx||fx.periodStart!==start||fx.periodEnd!==end))return {status:'fx',start,end};
 const exactCost=naverKrw+metaUsd*(fx?.usdKrw??0);
 if(!(exactCost>0&&Number.isFinite(exactCost)))return {status:exactCost===0?'zero':'ad',start,end};
 return {status:'ready',percent:t.revenueKrw/exactCost*100,costKrw:Math.round(exactCost),naverKrw,metaUsd,
   revenueKrw:t.revenueKrw,start,end,coverage:useOfficial?null:{meta:meta.count,power:power.count,shop:shop.count},
   official:useOfficial,fx:metaUsd>0?fx:null};
}
const ids={meta:'USD',naver_powerlink:'KRW',naver_shopping:'KRW'};
export function summarizeMonthAds(rows,range){
 const eligible=new Set(range.closedEligible);
 const selected=Array.isArray(rows)?rows.filter(r=>r.period==='closed'&&r.status!=='blocked'&&eligible.has(r.day)&&Object.hasOwn(ids,r.source)&&r.currency===ids[r.source]&&r.scope):[];
 const channels={}, denominator=range.closedEligible.length;
 for(const [source,currency] of Object.entries(ids)){
  const src=selected.filter(r=>r.source===source&&number(r.metrics?.spend));
  const groups=[...new Set(src.map(r=>r.scope))];
  if(groups.length!==1||new Set(src.map(r=>r.day)).size!==src.length){
   channels[source]={currency,spend:null,days:0,denominator,conflict:src.length>0,dates:[]};continue;
  }
  const dates=src.map(r=>r.day).sort();
  const sum=(name,list)=>list.reduce((a,r)=>a+r.metrics[name],0);
  const paired=source==='naver_shopping'?src.filter(r=>r.conversionScope==='naver_purchase_complete'&&number(r.metrics.purchaseRevenue)):[];
  const base=sum('spend',paired);
  channels[source]={currency,spend:sum('spend',src),days:dates.length,denominator, dates,
   spendDays:src.map(r=>({day:r.day,value:r.metrics.spend})).sort((a,b)=>a.day.localeCompare(b.day)),
   roas:base>0?{percent:sum('purchaseRevenue',paired)/base*100,spend:base,revenue:sum('purchaseRevenue',paired),days:paired.length,dates:paired.map(r=>r.day).sort()}:null};
 }
 return channels;
}
export function nextActions(daySources,observation,product){
 const meta=daySources?.meta, shop=daySources?.naver_shopping, power=daySources?.naver_powerlink;
 const latest=product?.items?.find(it=>it.views>=15&&it.adds===0);
 const metaFact=number(meta?.metrics?.clicks)?'링크 클릭 '+meta.metrics.clicks.toLocaleString('ko-KR')+'회. 광고 구매는 '+(number(meta.metrics.conversions)?'매체 보고 '+meta.metrics.conversions+'건.':'미확인.'):'확인된 링크 클릭 수가 아직 없어요.';
 const social=observation?'GA4 세션 태그로 본 구매: ig/social '+observation.social+'건, ig/paid '+observation.paid+'건. 광고가 만든 구매라는 뜻은 아니에요.':'';
 const naverFact=typeof shop?.metrics?.conversions==='number'?'쇼핑검색 광고 보고 구매 '+shop.metrics.conversions.toLocaleString('ko-KR')+'건. 파워링크 구매 추적은 미검수.':
  number(power?.metrics?.clicks)?'파워링크 클릭 '+power.metrics.clicks.toLocaleString('ko-KR')+'회. 구매 추적은 미검수.':'마감 광고 자료가 없어 구매로 이어졌는지는 아직 몰라요.';
 return {
  meta:{fact:metaFact, social, inference:number(meta?.metrics?.clicks)&&meta.metrics.clicks>0?'클릭이 프로필로 향했거나 자사몰까지 도달하는 중에 줄었을 수 있어요. 클릭만으로는 구분 못 해요.':'추정 근거가 부족해요. 구매가 없었다는 뜻은 아니에요.',
   action:'광고 버튼이 프로필과 자사몰 중 어디로 가는지 확인하고, 자사몰로 가는 광고만 랜딩페이지 조회와 대조해요.'},
  naver:{fact:naverFact,inference:'광고 클릭이 상품에 대한 관심일 수는 있지만, 추적이 확인되기 전엔 자사몰 구매나 매출로 판단할 수 없어요.',
    action:'파워링크에서 실제로 연결된 상품 페이지와 구매 이벤트가 잡히는지부터 확인해요. 쇼핑검색 광고 보고의 구매와 섞지 않아요.'},
  shop:{fact:latest?latest.name+' · 조회 '+latest.views.toLocaleString('ko-KR')+'개, 담김 '+latest.adds+'개.':null, productPeriod:latest?product.period:null,
   inference:latest?'첫 사진에서 크기가 잘 안 보이거나 옵션·배송 조건을 찾기 어려울 가능성이 있어요. 표본이 작아 원인은 아직 몰라요.':'상품별 확인 숫자가 부족해 어떤 상품이 막혔는지는 아직 몰라요.',
   action:latest?'휴대폰에서 '+latest.name+' 페이지를 열고, 첫 사진만 보고 실제 크기를 알 수 있는지부터 확인해요.':'가장 많이 본 상품의 첫 사진과 실제 크기 표시를 휴대폰에서 먼저 확인해요.'}
 };
}
const $=(tag,cl,...kids)=>{const e=document.createElement(tag);if(cl)e.className=cl;for(const x of kids)if(x!==null&&x!==undefined)e.append(x);return e;};
const fmt=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
const money=(n,c)=>!(c==='KRW'?(Number.isSafeInteger(n)&&Math.abs(n)<3e12):number(n))?'미확인':c==='USD'?'US$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):fmt.format(n)+'원';
const short=d=>d?d.slice(5).replace('-','/'):null;
const dates=(s,e)=>s&&e?(s===e?short(s)+' 하루':short(s)+'~'+short(e)):'';
const stamp=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function unit(title,name){const section=$('section','ops-month-kpi ops-month-'+name,$('h3','',title));section.dataset.kpi=name;return section;}
function labelValue(label,value){return $('div','ops-month-row',$('span','',label),$('strong','',value));}
function task(id,name,lines,metadata){
 const section=$('section','ops-month-task', $('h3','',name));section.dataset.monthAction=id;
 const list=$('dl','ops-month-actions-list');
 for(const [label,value] of [['확인한 사실',lines.fact],['가능성이 있어요',lines.inference],['이걸 확인할 일',lines.action]]){
  if(value)list.append($('div','',$('dt','',label),$('dd','',value)));
 }
 section.append(list);
 if(metadata)section.append($('p','ops-month-note',metadata));
 return section;
}
export function renderBrandMonth({host,range,phase,adPhase,sales,book,ads,fx,officialAds,observation,daySources,product,performance,onRefresh,onMonth}){
 const header=$('header','ops-month-head');
 const time=$('p','ops-month-datestamp',range.month.replace('-','년 ')+'월');
 const title=$('h1','','월간 운영 성적표');title.id='ops-month-heading';
 const menu=$('a','ops-month-menu','광고 메뉴');menu.href='ads.html';
 header.append($('div','',time,title),$('div','ops-month-date',
  range.through?$('span','',dates(range.start,range.through)+' 마감'):null,
  $('span','','조회 '+short(range.today)+' KST'),menu));
 const root=$('section','ops-month',header);root.setAttribute('aria-labelledby',title.id);
 const controls=$('div','ops-month-picker');
 const step=(text,label,value)=>{const b=$('button','',text);b.type='button';b.dataset.monthControl=label;b.setAttribute('aria-label',label);b.disabled=!value;b.onclick=()=>onMonth?.(value);return b;};
 const picker=$('input','ops-month-input');picker.type='month';picker.min='2000-01';picker.max=range.current;picker.value=range.month;picker.dataset.monthControl='월 선택';picker.setAttribute('aria-label','월 선택');
 picker.onchange=()=>{const m=picker.value;if(m&&m<=range.current)onMonth?.(m);else picker.value=range.month;};
 controls.append(step('‹','이전 월',range.prior),picker,step('›','다음 월',range.next),step('이번 달','이번 달',range.month!==range.current?range.current:null));
 root.append(controls);
 const summary=$('div','ops-month-kpis');
 const saleTile=unit('월간 매출','revenue');
 const total=sales?.total, all=sales?.channels;
 saleTile.append($('strong','ops-month-value'+(total?'':' ops-month-pending'),total?money(total.revenueKrw,'KRW'):'합계 미확인'),
  $('p','ops-month-definition',total?(total.shared?dates(total.shared.start,total.shared.end):'채널별 기간 다름')+' · 확인분 합산 '+total.channels+'/3채널':'확인된 채널 자료가 없어요.'));
 if(total&&!total.settled)saleTile.append($('p','ops-month-note','집계 기준·중복 미대조. 정산 매출 아님.'));
 if(total?.partial)saleTile.append($('p','ops-month-note','미확인 채널·기간을 0으로 넣지 않았어요.'));
 const channelList=$('dl','ops-month-sales');
 for(const [id,label] of [['sixshop','식스샵 자사몰'],['toss_pos','연남 토스포스'],['smartstore','스마트스토어']]){
  const row=all?.[id], line=$('div','ops-month-sales-channel');line.dataset.salesChannel=id;
  const net=id==='sixshop'?row?.cancellationIncluded:row?.scope==='net_paid_sales_krw';
  const rangeLabel=row?dates(row.start,row.end)+' · '+(net?'취소·반품 차감':row.scope==='net_product_sales_krw'?'순상품매출 · 배송비·쿠폰 제외':'총 결제액 · 차감 미확인')+(row.status==='partial'?' · 일부만 확인':'')+(id==='sixshop'&&int(row.orderCount)?' · 결제 완료 '+fmt.format(row.orderCount)+'건':''):'월 집계 미확인';
  line.append($('dt','',label),$('dd','',row?money(row.revenueKrw,'KRW'):'미확인'),$('p','ops-month-note',rangeLabel));
  channelList.append(line);
 }
 saleTile.append(channelList);
 const sale=all?.sixshop;
 if(sale?.source){const a=$('a','ops-month-source','식스샵 기준 보기');a.href=sale.source;a.rel='noreferrer';a.target='_blank';saleTile.append(a);}
 const spend=unit('쓴 돈','spend');
 spend.append($('strong','ops-month-value'+(book?'':' ops-month-pending'),book?money(book.amountKrw,'KRW'):'미확인'),
  $('p','ops-month-definition','장부에 기록된 지출'),
  $('p','ops-month-note',book?dates(book.start,book.end)+(book.status==='partial'?' · 일부만 확인':'')+' · 사장님 인출·계좌 이동 제외 · 받은 환불 차감':'검증된 장부 월 집계 없음'));
 if(book)spend.append($('p','ops-month-note','개인성·미분류 지출은 따로 확인되지 않았어요.'));
 if(book)spend.append($('p','ops-month-note',book.adPayments==='included'?'장부에 잡힌 광고비는 다시 더하지 않아요.':book.adPayments==='excluded'?'이 장부 집계에는 광고 결제가 포함되지 않아요.':'광고 결제 포함 여부 미확인. 아래 광고비를 합산하지 않아요.'));
 if(phase==='ready'||phase==='error'){
  const a=$('a','ops-month-source','장부 보기');a.href='finance.html';spend.append(a);
 }
 const roas=unit('광고비·전체 ROAS','roas');
 const meta=ads?.meta, power=ads?.naver_powerlink, shop=ads?.naver_shopping;
 const metaShown=officialAds?officialAds.metaUsd:meta?.spend;
 const naverShown=officialAds?officialAds.naverKrw:number(power?.spend)||number(shop?.spend)?(power?.spend??0)+(shop?.spend??0):null;
 roas.append($('p','ops-month-definition',officialAds?'매체 공식 월 광고비':'이달 확인된 광고비'),
  labelValue('메타',money(metaShown,'USD')),labelValue('네이버',money(naverShown,'KRW')));
 if(officialAds)roas.append($('p','ops-month-note',dates(officialAds.start,officialAds.end)+' · 메타 광고계정과 연결된 네이버 검색광고 계정 전체 기준.'));
 const k=range.closedEligible.length;
 if(!officialAds&&(!k||!(number(meta?.spend)||number(power?.spend)||number(shop?.spend))))roas.append($('p','ops-month-note',adPhase==='error'?'광고비 원본 연결을 확인해 주세요.':'확인된 마감 자료 없음'));
 const overall=overallMonthRoas(sales,ads,fx,range,officialAds),q=shop?.roas, ratio=$('div','ops-month-roas-ratio');
 const waiting={sales:'같은 기간의 세 채널 매출 확인 필요',ad:'같은 마감일의 광고비 확인 필요',fx:'환율 확인 중',zero:'확인된 광고비가 0원이어서 비율을 계산하지 않아요.'};
 ratio.append($('p','ops-month-scope','전체 매출 기준'),
  $('strong','ops-month-value'+(overall.status==='ready'?'':' ops-month-pending'),overall.status==='ready'?fmt.format(overall.percent)+'%':overall.status==='fx'?'환율 확인 중':'미확인'),
  $('p','ops-month-note',overall.status==='ready'?dates(overall.start,overall.end)+' · '+money(overall.revenueKrw,'KRW')+' ÷ 약 '+money(overall.costKrw,'KRW'):overall.status==='fx'?'원화 광고비가 확인되면 계산해요.':waiting[overall.status]),
  $('p','ops-month-note','광고 외 매출 포함 · 광고 귀속 ROAS 아님'));
 if(overall.fx){
  const fxlink=$('a','ops-month-source',short(overall.fx.rateDate)+' · '+overall.fx.sourceLabel+' · US$1 = '+fmt.format(overall.fx.usdKrw)+'원');
  fxlink.href=overall.fx.sourceUrl;fxlink.target='_blank';fxlink.rel='noreferrer';ratio.append(fxlink,$('p','ops-month-note','기준일 환산 추정 · 실제 결제 환율과 다를 수 있어요.'));
 }
 const sourceRoas=$('details','ops-month-coverage',$('summary','','참고 · 네이버 쇼핑검색 ROAS'));
 sourceRoas.append($('p','ops-month-note',q?fmt.format(q.percent)+'% · '+money(q.revenue,'KRW')+' ÷ '+money(q.spend,'KRW')+' · '+q.days+'/'+k+'일':'비교 가능한 구매매출·광고비 없음'),
  $('p','ops-month-note','광고에 잡힌 구매매출 기준. 메타·파워링크 구매 추적 미확인.'));
 roas.append(ratio,sourceRoas);
 if(officialAds||k&&(number(meta?.spend)||number(power?.spend)||number(shop?.spend))){
  const coverage=$('details','ops-month-coverage',$('summary','',officialAds?'공식 월 합계와 일별 보고':'반영 일자 · 오늘 제외'));
  if(officialAds)coverage.append($('p','ops-month-note','월 광고비는 매체의 기간 전체 조회값이에요. 기존 일간·주간 보고는 유지하고, 확인 안 된 날짜를 0으로 채우지 않았어요.'));
  coverage.append($('p','ops-month-note',(officialAds?'별도 일별 기록: ':'')+'마감 '+k+'일 중 메타 '+(meta?.days??0)+'일 · 파워링크 '+(power?.days??0)+'일 · 쇼핑검색 '+(shop?.days??0)+'일 반영.'));
  for(const [name,a] of [['메타',meta],['파워링크',power],['쇼핑검색',shop]]){
   const ds=a?.dates??[];
   coverage.append($('p','ops-month-note',name+' ('+(a?.currency??'미확인')+') '+(ds.length?ds.map(short).join(', '):'확인된 자료 없음')));
  }
  roas.append(coverage);
 }
 summary.append(saleTile,spend,roas);root.append(summary);
 const status=phase==='signedout'?'운영 계정으로 로그인하면 확인한 숫자를 볼 수 있어요.':phase==='load'?'확인된 월간 자료를 불러오고 있어요.':phase==='denied'?'이 계정은 월간 자료를 볼 수 없어요.':phase==='error'?'월간 일부 자료를 읽지 못했어요. 비어 있는 값은 0이 아니에요.':null;
 if(status){const t=$('p','ops-month-state',status);t.setAttribute('role','status');root.append(t);}
 if(phase==='ready'||phase==='error'){
  const footer=$('footer','ops-month-foot',$('span','',sale||book?[sale?'식스샵 '+stamp.format(new Date(sale.checkedAt)):null,book?'장부 '+stamp.format(new Date(book.checkedAt)):null].filter(Boolean).join(' · ')+' 확인':'한국 시간 기준. 오늘 중간 집계는 제외.'));
  if(onRefresh){const button=$('button','','월간 자료 새로고침');button.type='button';button.onclick=onRefresh;footer.append(button);}
  root.append(footer);
 }
 if(range.month===range.current&&(phase==='ready'||phase==='error')){
  const acts=$('section','ops-month-steps',$('h2','','다음에 확인할 일'));
  if(performance)acts.append($('p','ops-month-note',short(performance)+' 마감 광고와 자사몰 최근 확인 자료를 나눠서 봐요.'));
  const a=nextActions(daySources,observation,product),list=$('div','ops-month-task-grid');
  if(observation&&a.meta.social)a.meta.fact+=' '+dates(observation.start,observation.end)+' '+a.meta.social;
  list.append(task('meta','인스타',a.meta),task('naver','네이버',a.naver),task('shop','자사몰 상품',a.shop,a.shop.productPeriod?dates(a.shop.productPeriod.start,a.shop.productPeriod.end)+' · GA4 상품 수량 기준':null));
  acts.append(list);root.append(acts);
 }
 const focus=host.contains(document.activeElement)?document.activeElement.dataset.monthControl:null;
 host.replaceChildren(root);
 if(focus)([...controls.querySelectorAll('[data-month-control]')].find(x=>x.dataset.monthControl===focus&&!x.disabled)??picker).focus({preventScroll:true});
}
