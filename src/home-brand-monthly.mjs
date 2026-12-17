import {dayAdd, kstDay, parseDay, windowFor} from './home-ad-reports-core.mjs';
export const MONTH_PATH='hub/brandMonthlyBriefV1';
export const BOOK_PATH='hub/brandMonthlyBookSpendV1';
const number=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e12;
const int=n=>number(n)&&Number.isSafeInteger(n);
const netMoney=n=>Number.isSafeInteger(n)&&Math.abs(n)<1e12;
const day=d=>Number.isFinite(parseDay(d));
const timestamp=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s));
export function monthWindow(now=Date.now()){
 const today=kstDay(now), range=windowFor(today,'month',today);
 return {...range, days:range.closedEligible, month:today.slice(0,7), today, through:range.closedEligible.at(-1)??null};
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
 if(!raw||raw.version!==1||raw.monthKey!==range.month||!['verified','partial'].includes(raw.status)||
    !inMonth(raw.start,raw.end,range)||!checked(raw.checkedAt,raw.end,now)||raw.scope!=='business_book_expense_krw'||
    raw.currency!=='KRW'||raw.personalExcluded!==true||raw.excludedTransfers!==true||!int(raw.amountKrw)||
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
 return {sale,observations,sales:{channels,total}};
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
export function renderBrandMonth({host,range,phase,adPhase,sales,book,ads,observation,daySources,product,performance,onRefresh}){
 const header=$('header','ops-month-head');
 const time=$('p','ops-month-datestamp',range.month.replace('-','년 ')+'월');
 const title=$('h1','','월간 운영 성적표');title.id='ops-month-heading';
 const menu=$('a','ops-month-menu','광고 메뉴');menu.href='ads.html';
 header.append($('div','',time,title),$('div','ops-month-date',
  range.through?$('span','',dates(range.start,range.through)+' 마감'):null,
  $('span','','조회 '+short(range.today)+' KST'),menu));
 const root=$('section','ops-month',header);root.setAttribute('aria-labelledby',title.id);
 const summary=$('div','ops-month-kpis');
 const saleTile=unit('월간 매출','revenue');
 const total=sales?.total, all=sales?.channels;
 saleTile.append($('strong','ops-month-value'+(total?'':' ops-month-pending'),total?money(total.revenueKrw,'KRW'):'합계 검증 중'),
  $('p','ops-month-definition',total?dates(total.start,total.end)+' · 세 채널 순매출':'기간·취소/반품 기준·중복을 맞춘 뒤 합쳐요.'));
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
  $('p','ops-month-definition','장부에 기록된 사업 지출'),
  $('p','ops-month-note',book?dates(book.start,book.end)+(book.status==='partial'?' · 일부만 확인':'')+' · 개인 지출·계좌 이동 제외':'검증된 장부 월 집계 없음'));
 if(book)spend.append($('p','ops-month-note',book.adPayments==='included'?'장부에 잡힌 광고비는 다시 더하지 않아요.':book.adPayments==='excluded'?'이 장부 집계에는 광고 결제가 포함되지 않아요.':'광고 결제 포함 여부 미확인. 아래 광고비를 합산하지 않아요.'));
 if(phase==='ready'||phase==='error'){
  const a=$('a','ops-month-source','장부 보기');a.href='finance.html';spend.append(a);
 }
 const roas=unit('광고비·ROAS','roas');
 const meta=ads?.meta, power=ads?.naver_powerlink, shop=ads?.naver_shopping;
 roas.append($('p','ops-month-definition','이달 확인된 광고비'),
  labelValue('메타',money(meta?.spend,'USD')),labelValue('네이버',number(power?.spend)||number(shop?.spend)?money((power?.spend??0)+(shop?.spend??0),'KRW'):'미확인'));
 const k=range.closedEligible.length;
 if(!k||!(number(meta?.spend)||number(power?.spend)||number(shop?.spend)))roas.append($('p','ops-month-note',adPhase==='error'?'광고비 원본 연결을 확인해 주세요.':'확인된 마감 자료 없음'));
 const q=shop?.roas, ratio=$('div','ops-month-roas-ratio');
 ratio.append($('p','ops-month-scope','네이버 쇼핑검색 ROAS'),
  $('strong','ops-month-value'+(q?'':' ops-month-pending'),q?fmt.format(q.percent)+'%':'미확인'),
  $('p','ops-month-note',q?money(q.revenue,'KRW')+' ÷ '+money(q.spend,'KRW')+' · '+q.days+'/'+k+'일':'비교 가능한 구매매출·광고비 없음'),
  $('p','ops-month-note','메타·파워링크 구매 추적 미확인'));
 roas.append(ratio);
 if(k&&(number(meta?.spend)||number(power?.spend)||number(shop?.spend))){
  const coverage=$('details','ops-month-coverage',$('summary','','반영 일자 · 오늘 제외'));
  coverage.append($('p','ops-month-note','마감 '+k+'일 중 메타 '+(meta?.days??0)+'일 · 파워링크 '+(power?.days??0)+'일 · 쇼핑검색 '+(shop?.days??0)+'일 반영.'));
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
 if(phase==='ready'||phase==='error'){
  const acts=$('section','ops-month-steps',$('h2','','다음에 확인할 일'));
  if(performance)acts.append($('p','ops-month-note',short(performance)+' 마감 광고와 자사몰 최근 확인 자료를 나눠서 봐요.'));
  const a=nextActions(daySources,observation,product),list=$('div','ops-month-task-grid');
  if(observation&&a.meta.social)a.meta.fact+=' '+dates(observation.start,observation.end)+' '+a.meta.social;
  list.append(task('meta','인스타',a.meta),task('naver','네이버',a.naver),task('shop','자사몰 상품',a.shop,a.shop.productPeriod?dates(a.shop.productPeriod.start,a.shop.productPeriod.end)+' · GA4 상품 수량 기준':null));
  acts.append(list);root.append(acts);
 }
 host.replaceChildren(root);
}
