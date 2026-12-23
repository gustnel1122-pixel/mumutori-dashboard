import {bookSpendingForRange} from './fin-spend-range.mjs?v=card-payment-20261222';
const won=new Intl.NumberFormat('ko-KR');
const pct=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const CHECK=['분류 미확인','개인성 확인','그 밖에 확인 필요'];
const UNCLASSIFIED_REASON={
 missing:'지출 분류가 비어 있어요.',
 unrecognized:'현재 장부에 없는 분류예요.',
 pending:'지출 분류 확인이 끝나지 않았어요.',
};
function safeDate(value){
 const stamp=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value;
}
const PAYMENT_UNKNOWN='결제 내용 확인 필요';
const KNOWN_PAYMENT=new Set([
 '쿠팡','쿠팡페이','쿠팡 와우','쿠팡 와우 멤버십','네이버','네이버페이','네이버플러스 멤버십','네이버플러스멤버십','스마트스토어','네이버 검색광고','네이버 광고',
 '다이소','우체국','우체국 택배','한진택배','롯데택배','CJ대한통운','대한통운','이마트','홈플러스','롯데마트','GS25','CU','세븐일레븐','이마트24',
 '식스샵','Sixshop','토스페이','오픈에이아이','앤트로픽','카카오모빌리티','네이버클라우드','네이버 클라우드','한국전력공사','국세청','KT','SK텔레콤','LG유플러스','토스페이먼츠','아이템스카우트','쿠팡이츠','배달의민족','요기요','스타벅스','메가커피','컴포즈커피',
 'Google','Google One','Google AI Plus','YouTube Premium','구글','구글 원','유튜브 프리미엄','OpenAI','ChatGPT','ChatGPT Plus','ChatGPT Pro','Anthropic','Claude','Claude Pro','Claude Max','Adobe','애플','Apple','Apple Services','Microsoft','Microsoft 365','메타 광고','Meta Ads','1688','알리바바',
].map(name=>name.toLowerCase()));
export function paymentDisplayName(value){
 // This is the existing transaction title (vendor), never a memo, card, account, alert or AI field.
 if(typeof value!=='string'||value.length>96||/[\p{C}\n\r]/u.test(value))return PAYMENT_UNKNOWN;
 const label=value.normalize('NFKC').trim().replace(/\s+/gu,' ');
 if(!label||label.length>60||/[@+/:\\*#_=<>]|\b(?:com|net|org|co\.kr)\b|계좌|카드|승인번호|예금주|받는\s*분|보낸\s*분|고객명|대표자|송금|이체|명의|전화|휴대폰|이메일|주민번호|님(?:\s|$)/iu.test(label))return PAYMENT_UNKNOWN;
 // A business-like suffix on a freely entered vendor is not proof that it contains no person's name.
 return KNOWN_PAYMENT.has(label.toLowerCase())?label:PAYMENT_UNKNOWN;
}
// Existing ledger UI already contains a business-labelled vendor. Only emit the fixed
// public business name; never project or store its suffix, memo or purchase evidence.
export function bookPayee(v){
 const basic=paymentDisplayName(v);if(basic!==PAYMENT_UNKNOWN)return basic;
 if(typeof v!=='string'||v.length>96||/[\p{C}]/u.test(v))return PAYMENT_UNKNOWN;
 const canonical=v.normalize('NFKC').trim();
 return /^쿠팡(?:\s*·\s+|\s*\()/.test(canonical)?'쿠팡 (장부 결제처)':PAYMENT_UNKNOWN;
}
const bucket=()=>({amount:0,count:0});
const add=(map,name,value)=>{const x=map.get(name)??bucket();x.amount+=value;x.count++;map.set(name,x);};
const sorted=map=>[...map].map(([name,value])=>({name,...value})).sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'ko'));
export function spendingBreakdown(core,book,start,end,now=new Date(),{includePayments=false}={}){
 const canonical=bookSpendingForRange(core,book,start,end,now);
 if(!canonical)return null;
 const known=new Set(core.OUT_CATEGORIES),held=core.pendingTransferIds(book);
 const groups=new Map(),review=new Map(),refund=bucket(),excluded={moves:0,owner:0,pending:0};
 const unclassified=[],paymentGroups=includePayments?new Map():null;
 let considered=0;
 for(const row of Object.values(book.entries??{})){
  if(!row||row.status==='void'||typeof row.date!=='string'||row.date<start||row.date>end)continue;
  if(held.has(row.id)){if(row.kind==='out')excluded.pending++;continue;}
  considered++;
  if(row.kind==='move'){excluded.moves++;continue;}
  if(row.kind==='out'&&row.category===core.OWNER_OUT){excluded.owner++;continue;}
  if(core.isCardPayment(row)){excluded.cardPayment=(excluded.cardPayment||0)+1;continue;}
  const value=Number(row.kind==='out'?core.expenseAmount(row):row.amount)||0;
  if(row.kind==='in'&&row.category==='환불 받음'){refund.amount+=value;refund.count++;continue;}
  if(row.kind!=='out')continue;
  const categoryReason=!row.category?'missing':!known.has(row.category)?'unrecognized':null;
  const amountOk=Number.isSafeInteger(Number(row.amount))&&value>=0;
  let why=null;
  if(categoryReason||!amountOk)why=CHECK[0];
  else if(row.category===core.OWNER_MEAL)why=CHECK[1];
  else if(['other','tax'].includes(core.reviewGroup(row)))why=CHECK[2];
  const hasAmount=typeof row.amount==='number'||(typeof row.amount==='string'&&/^[0-9]+$/.test(row.amount));
  if(why)add(review,why,value);else {
   add(groups,row.category,value);
   if(paymentGroups&&hasAmount&&safeDate(row.date)){
    const rows=paymentGroups.get(row.category)??[];
    rows.push({date:row.date,amount:value,label:bookPayee(row.vendor)});paymentGroups.set(row.category,rows);
   }
  }
  // For the unclassified disclosure never pass the original row or any of its strings except an exact calendar date.
  if(why===CHECK[0]&&categoryReason&&row.category!==core.OWNER_MEAL&&hasAmount&&amountOk&&safeDate(row.date)){
   unclassified.push({date:row.date,amount:value,reason:UNCLASSIFIED_REASON[categoryReason]});
  }
 }
 const categories=sorted(groups),needs=sorted(review);
 const sum=xs=>xs.reduce((n,x)=>n+x.amount,0);
 const reviewAmount=sum(needs),groupAmount=sum(categories),gross=reviewAmount+groupAmount;
 const counted=xs=>xs.reduce((n,x)=>n+x.count,0);
 // Fail closed if the maintained finance summary and this presentation no longer agree.
 if(!Number.isSafeInteger(gross)||!Number.isSafeInteger(refund.amount)||canonical.refundKrw!==refund.amount||gross-refund.amount!==canonical.amountKrw){
  return {status:'mismatch',start,end,net:canonical.amountKrw};
 }
 const output={status:considered||excluded.pending?'ready':'empty',start,end,net:canonical.amountKrw,gross,refund,
   groups:categories,review:needs,groupAmount,reviewAmount,reviewCount:counted(needs),count:counted(categories)+counted(needs),excluded,
   unclassified:unclassified.sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount)};
 if(paymentGroups)output.payments=Object.fromEntries(categories.map(x=>{
  const rows=paymentGroups.get(x.name)??[];
  return [x.name, rows.length===x.count&&sum(rows)===x.amount
   ?rows.sort((a,b)=>b.date.localeCompare(a.date)||b.amount-a.amount||a.label.localeCompare(b.label,'ko')):null];
 }));
 return output;
}
const $=(tag,cl,...kids)=>{const node=document.createElement(tag);if(cl)node.className=cl;for(const k of kids)if(k!==null&&k!==undefined)node.append(k);return node;};
const textKrw=n=>won.format(n)+'원';
const friendly=x=>x==='차량(주유·주차)'?'차량 · 주유·주차':x==='매입'?'상품 매입':x;
const interval=(start,end)=>start&&end?start.slice(5).replace('-','/')+'~'+end.slice(5).replace('-','/'):'';
const weekdays=86400000;
const validMonth=x=>typeof x==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(x);
export function structureMonthRange(core,month,now=new Date()){
 const today=core.kstDate(now),last=core.kstDate(new Date(now.getTime()-weekdays)),current=today.slice(0,7);
 if(!validMonth(month)||month>current)month=current;
 const start=month+'-01',y=Number(month.slice(0,4)),m=Number(month.slice(5));
 return {month,current,start,end:last<start?null:last.slice(0,7)===month?last:new Date(Date.UTC(y,m,0)).toISOString().slice(0,10),last};
}
const ac=(keys,...kids)=>$('div',keys,...kids);
function receiptRow(label,value,cl=''){
 return ac('fin-structure-math-row '+cl,$('dt','',label),$('dd','',value));
}
function createGroupRow(readOnly,isAllowed){
 const label=$('strong',''),money=$('strong','fin-structure-money'),count=$('span','fin-category-count'),rate=$('span','');
 const meter=$('meter','fin-structure-bar');meter.min=0;meter.max=100;meter.setAttribute('aria-hidden','true');
 const head=$('span','fin-structure-line-head',label,money),line=$('span','fin-structure-line-note',count,rate);
 const panel=$('div','fin-category-body');
 const summary=readOnly?null:$('summary','fin-category-summary',head,meter,line);
 const fold=summary?$('details','fin-structure-details fin-category',summary,panel):null;
 const li=fold?$('li','fin-structure-line fin-category-line',fold):$('li','fin-structure-line',head,meter,line);
 let payments=null;
 function refresh(){
  const outer=li.closest('.fin-structure-more');
  if(!fold?.open||!isAllowed()||!li.isConnected||(outer&&!outer.open)){panel.replaceChildren();return;}
  if(!payments?.length){
   panel.replaceChildren($('p','fin-structure-quiet','합계와 대조할 수 없는 결제 건은 기존 장부에서 확인해 주세요.'),jump('기존 거래 목록 보기','#fin-ledger'));return;
  }
  const list=$('ul','fin-category-payments');
  for(const row of payments){
   const date=$('time','',row.date);date.dateTime=row.date;
   list.append($('li','fin-category-payment',date,$('strong','fin-structure-money',textKrw(row.amount)),$('span','fin-category-payee',row.label===PAYMENT_UNKNOWN?label.textContent+' · 거래처 미표시':row.label)));
  }
  panel.replaceChildren(list);
  if(payments.some(row=>row.label===PAYMENT_UNKNOWN))panel.append($('p','fin-structure-quiet','이 항목의 지출 분류는 완료됐어요. 안전하게 표시할 업체명이 없는 줄만 거래처 미표시로 남겨요. 품목과 주문 증빙은 비공개 보조명세에서 확인해 주세요.'),jump('기존 거래 목록 보기','#fin-ledger'));
 }
 fold?.addEventListener('toggle',refresh);
 return {li,fold,summary,refresh,reset(){payments=null;panel.replaceChildren();if(fold)fold.open=false;li.remove();},
  update(item,gross,rows){
   const share=gross>0?item.amount/gross*100:0;
   label.textContent=friendly(item.name);money.textContent=textKrw(item.amount);
   count.textContent=item.count+'건'+(fold?' 보기':'');rate.textContent=gross>0?pct.format(share)+'%':'비중 없음';
   meter.value=Math.max(0,Math.min(100,share));payments=rows??null;
  }};
}
function jump(label,target){const link=$('a','fin-structure-link',label);link.href=target;return link;}
function createSpendingView(container,readOnly,isAllowed){
 const amount=$('strong','fin-structure-big'),period=$('p','fin-structure-quiet'),note=$('p','fin-structure-quiet');
 const lead=ac('fin-structure-lead',$('h3','','순장부 지출'),amount,period,note);
 lead.dataset.structureTotal='true';

 const list=$('ul','fin-structure-list'),moreTitle=$('summary',''),rest=$('ul','fin-structure-list');
 const chartEmpty=$('p','fin-structure-quiet','확인된 지출 분류가 아직 없어요.');
 const restEmpty=$('p','fin-structure-quiet','이 기간에 더 표시할 지출 항목이 없어요.');
 const more=$('details','fin-structure-details fin-structure-more',moreTitle,rest,restEmpty);
 const groupNotice=$('p','fin-structure-quiet');groupNotice.setAttribute('role','status');groupNotice.hidden=true;
 const chart=$('section','fin-structure-chart',$('h3','','어디에 썼나요?'),
  $('p','fin-structure-quiet',readOnly?'비중은 환불을 빼기 전 지출 기준이에요.':'항목을 눌러 결제 내역을 볼 수 있어요. 비중은 환불 전 기준이에요.'),list,chartEmpty,groupNotice,more);
 const categoryRows=new Map();
 more.addEventListener('toggle',()=>{
  more.hidden=!more.open&&!rest.childElementCount;
  for(const child of categoryRows.values())if(child.li.parentElement===rest)child.refresh();
 });
 function updateCategories(result){
  const visible=new Set(result.groups.map(x=>x.name));
  const focused=document.activeElement;
  for(const [name,child] of categoryRows)if(!visible.has(name)){
   if(child.fold?.open){groupNotice.textContent=friendly(name)+'에 이 기간 표시할 결제가 없어요.';groupNotice.hidden=false;}
   child.reset();categoryRows.delete(name);
  }
  const extra=result.groups.slice(6);
  chartEmpty.hidden=!!result.groups.length;
  moreTitle.textContent=extra.length?'나머지 항목 '+extra.length+'개':'나머지 항목';
  restEmpty.hidden=!!extra.length;
  let topIndex=0,restIndex=0;
  result.groups.forEach((item,index)=>{
   let child=categoryRows.get(item.name);
   if(!child){child=createGroupRow(readOnly,isAllowed);categoryRows.set(item.name,child);}
   const target=index<6?list:rest;
   if(index>=6&&child.fold?.open&&child.li.parentElement===list)more.open=true;
   const slot=index<6?topIndex++:restIndex++;
   if(target.children[slot]!==child.li)target.insertBefore(child.li,target.children[slot]??null);
   child.update(item,result.gross,result.payments?.[item.name]);
  });
  more.hidden=!extra.length&&!more.open;
  if(focused?.isConnected&&focused.matches('.fin-category-summary')&&document.activeElement!==focused)focused.focus({preventScroll:true});
 }

 const reviewAmount=$('strong','fin-structure-todo-value'),reviewNote=$('p','fin-structure-quiet'),checks=$('ul','fin-structure-checks');
 const checkNote=$('p','fin-structure-quiet'),unavailable=$('p','fin-structure-quiet','분류 미확인 기록은 기존 장부에서 확인해 주세요.');
 const unclassifiedTitle=$('summary',''),unclassifiedPanel=$('div','fin-unclassified-content');
 const unclassified=$('details','fin-structure-details fin-unclassified',unclassifiedTitle,unclassifiedPanel);
 let unclassifiedRows=[],unclassifiedCount=0;
 function updateUnclassified(){
  unclassified.hidden=!unclassified.open&&!unclassifiedRows.length;
  if(!unclassified.open||!isAllowed()){unclassifiedPanel.replaceChildren();return;}
  if(!unclassifiedRows.length){
   unclassifiedPanel.replaceChildren($('p','fin-structure-quiet','이 기간에 더 표시할 미분류 지출이 없어요.'));return;
  }
  const ul=$('ul','fin-unclassified-list');
  for(const row of unclassifiedRows){
   const date=$('time','',row.date);date.dateTime=row.date;
   ul.append($('li','fin-unclassified-item',date,$('strong','fin-structure-money',textKrw(row.amount)),$('span','fin-unclassified-reason',row.reason)));
  }
  unclassifiedPanel.replaceChildren(ul,$('p','fin-structure-quiet','금액과 날짜로 기존 장부의 거래를 찾아 용도를 확인해 주세요. 여기서는 분류를 바꾸지 않아요.'));
  if(unclassifiedCount!==unclassifiedRows.length)unclassifiedPanel.append($('p','fin-structure-quiet','분류 미확인 합계 중 이 목록에 표시할 수 없는 기록은 기존 장부에서 확인해 주세요.'));
 }
 unclassified.addEventListener('toggle',updateUnclassified);
 const todo=$('section','fin-structure-todo',$('h3','','확인할 지출'),reviewAmount,reviewNote,checks,unclassified,unavailable,checkNote);
 if(!readOnly)todo.append(jump('기존 거래와 필터 보기','#fin-ledger'));
 const columns=ac('fin-structure-body',chart,todo);

 const math=$('dl','fin-structure-math'),pending=$('p','fin-structure-quiet');
 const disclosure=$('details','fin-structure-details fin-structure-proof',$('summary','','순지출 계산 보기'),math,
  $('p','fin-structure-quiet','사장님 인출·카드대금·계좌 이동·확인 전 이체는 제외. 받은 환불은 받은 기간에서 뺐고 임의로 항목에 배분하지 않았어요. 신고용 비용과 다릅니다.'),pending);

 function scrub(){
  unclassifiedRows=[];unclassifiedCount=0;
  unclassifiedPanel.replaceChildren();checks.replaceChildren();math.replaceChildren();
  for(const child of categoryRows.values())child.reset();
  categoryRows.clear();groupNotice.textContent='';groupNotice.hidden=true;
  // Detached controls retain neither the prior visible rows nor their open state.
  more.open=unclassified.open=disclosure.open=false;
  lead.remove();columns.remove();disclosure.remove();
 }
 return {scrub,draw(result){
  amount.textContent=result?.status==='ready'||result?.status==='mismatch'?textKrw(result.net):'미확인';
  period.textContent=result?interval(result.start,result.end)+' · 한국시간':'마감된 기간을 선택하세요.';
  if(!result||result.status!=='ready'){
   note.textContent=result?.status==='mismatch'?'기존 장부 합계와 분류 합이 맞지 않아 항목을 표시하지 않아요.':result?.status==='empty'?'이 기간에 확인된 장부 기록이 없어요. 지출 0원이라고 보는 건 아니에요.':'기록을 읽었더라도 두 날짜나 마감 범위가 없으면 숫자를 표시하지 않아요.';
   scrub();container.replaceChildren(lead);return;
  }
  note.textContent=result.count+'건 · 받은 환불 차감 후 · 오늘 제외';
  updateCategories(result);

  reviewAmount.textContent=textKrw(result.reviewAmount);
  reviewNote.textContent=result.reviewCount+'건 · 총지출에 포함 · 환불은 별도 차감';
  checks.replaceChildren(...result.review.map(x=>$('li','',x.name+' '+x.count+'건 · '+textKrw(x.amount))));
  checkNote.textContent=result.reviewCount?'분류·증빙을 먼저 확인해요. 개인 지출이나 세무 비용으로 단정하지 않아요.':'이 기간에 표시할 확인 대상은 없어요.';
  unclassifiedRows=result.unclassified;
  unclassifiedCount=result.review.find(x=>x.name===CHECK[0])?.count??0;
  unavailable.hidden=!unclassifiedCount||!!unclassifiedRows.length;
  unclassifiedTitle.textContent=unclassifiedRows.length?'미분류 지출 '+unclassifiedRows.length+'건 보기':'미분류 지출';
  updateUnclassified();

  math.replaceChildren(receiptRow('분류된 지출',textKrw(result.groupAmount)),receiptRow('확인할 지출',textKrw(result.reviewAmount)),
   receiptRow('받은 환불 차감 · '+result.refund.count+'건',result.refund.amount?('−'+textKrw(result.refund.amount)):'0원'),
   receiptRow('순장부 지출',textKrw(result.net),'fin-structure-final'));
  pending.hidden=!result.excluded.pending;
  pending.textContent=result.excluded.pending?'아직 맞춰보는 계좌 이동 출금 '+result.excluded.pending+'건은 합계에 넣지 않았어요.':'';
  // Keep each native details and its summary connected and focused on same-period book updates.
  if(columns.parentElement!==container)container.replaceChildren(lead,columns,disclosure);
  for(const child of categoryRows.values())child.refresh();
 }};
}
export function mountSpendingStructure(root,{core,getBook,isAllowed,readOnly}={}){
 if(!root||!core)return null;
 const date=new Date(),d=structureMonthRange(core,null,date);
 let window_=d,chosenDefault=true,cache=null,view=null;
 const head=ac('fin-structure-heading',$('h2','','지출 한눈에 보기'));
 const controls=$('div','fin-structure-controls');
 const month=$('input','');month.type='month';month.min='2000-01';month.setAttribute('aria-label','지출 조회 월');
 const monthBox=$('label','fin-structure-month-label',$('span','','조회 월'),month);
 const form=$('form','fin-structure-form');form.noValidate=true;
 const from=$('input',''),to=$('input','');from.type=to.type='date';from.required=to.required=true;
 const go=$('button','','기간 적용');go.type='submit';
 form.append($('label','',$('span','','시작일'),from),$('label','',$('span','','종료일'),to),go);
 const dates=$('details','fin-structure-dates',$('summary','','날짜 범위 바꾸기'),form);
 controls.append(monthBox,dates);head.append(controls);
 const state=$('p','fin-structure-state');state.setAttribute('role','status');state.hidden=true;
 const body=$('div','fin-structure-out');
 root.replaceChildren(head,state,body);
 function controlsFor(){
  month.max=window_.current;month.value=window_.month;
  from.max=to.max=window_.last;from.value=window_.start??'';to.value=window_.end??'';
 }
 function reset(){view?.scrub();view=null;cache=null;state.hidden=true;body.replaceChildren();root.hidden=true;}
 function draw(force=false){
  if(!isAllowed()){reset();return;}
  if(chosenDefault){
   const latest=structureMonthRange(core,null);
   if(latest.start!==window_.start||latest.end!==window_.end){window_=latest;controlsFor();}
  }
  root.hidden=false;
  const book=getBook(),key=window_.start+'/'+window_.end;
  if(!force&&cache?.book===book&&cache?.key===key)return;
  const result=spendingBreakdown(core,book,window_.start,window_.end,new Date(),{includePayments:!readOnly});
  const rendered=JSON.stringify(result);
  const samePeriod=cache?.key===key,sameView=samePeriod&&cache?.rendered===rendered;
  cache={book,key,rendered};
  if(!samePeriod){
   view?.scrub();view=createSpendingView(body,readOnly,isAllowed);
  }
  if(sameView){if(result)state.hidden=true;return;}
  state.textContent=result?'':(!window_.end?'한국시간 기준 마감된 날이 아직 없어요.':'같은 달에서 오늘 이전의 시작일·종료일을 확인해 주세요.');
  state.hidden=!!result;
  view.draw(result);
 }
 month.onchange=()=>{
  const selected=structureMonthRange(core,month.value);
  if(!validMonth(month.value)||month.value!==selected.month){controlsFor();return;}
  chosenDefault=selected.month===selected.current;window_=selected;controlsFor();draw(true);
 };
 form.onsubmit=e=>{
  e.preventDefault();
  const start=from.value,end=to.value;
  if(start&&end&&start<=end&&start.slice(0,7)===end.slice(0,7)&&end<=window_.last){
   chosenDefault=false;window_={...window_,month:start.slice(0,7),start,end};controlsFor();draw(true);dates.open=false;
  }else{
   state.textContent='같은 달에서 오늘 이전의 시작일·종료일을 확인해 주세요.';state.hidden=false;
  }
 };
 controlsFor();
 return {draw,reset};
}
