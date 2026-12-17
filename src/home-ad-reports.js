// Reads dated reports only, through the existing Firebase login. No business data in source.
const build = new URL(import.meta.url).searchParams.get('v');
const query = build ? '?v='+encodeURIComponent(build) : '';
const {PATH,SOURCES,METRICS,kstDay,dayAdd,windowFor,parseDay,readReports,summaries} = await import('./home-ad-reports-core.mjs'+query);
const {currencyLabel:amount,textForNumber:count,kstStamp,policy,hints,makeReportDraft,purchaseProof} = await import('./home-ad-report-template.mjs'+query);
const el=(tag,cls='',t)=>{const n=document.createElement(tag);n.className=cls;if(t!==undefined)n.textContent=t;return n;};
const button=t=>{const n=el('button','',t);n.type='button';return n;};
const short=v=>v.slice(5).replace('-','/');
const channels=[['인스타 보고서','유료 광고와 자연 릴스를 나눠 확인해요.','◎','meta',['meta']],['네이버광고 보고서','파워링크와 쇼핑검색을 따로 보여줘요.','N','naver',['naver_powerlink','naver_shopping']]];
const note=(p,t)=>p.append(el('p','har-note',t));
const earlyReport=row=>row?.period==='closed'&&row.note?.startsWith('전일 1차 조회.');
function phaseLabel(f){
  if(earlyReport(f))return '전일 1차 조회';
  return f.status==='blocked'?'수집 실패':f.period!=='closed'?'잠정 집계':f.status==='complete'?'마감 확인':'마감 일부 확인';
}
function organic(parent){
  const a=el('section','har-source');a.append(el('h3','','자연 · 릴스 후보'),el('p','har-badge har-attention','후보·자연 지표 미확인'));
  note(a,'게시물 URL · 게시 후 24/48시간 · 영상 목적 · 도달 · 비팔로워 · 저장 · 공유 · 평균 시청시간.');
  note(a,'같은 목적과 관측시간의 자연 릴스끼리 비교. 유료 유입·종료 이벤트·오픈 예고 소재는 후보 근거와 분리해요.');
  parent.append(a);
}
function sourceCard(parent,source,rows,r){
  const s=summaries(rows,source,r),a=el('section','har-source'),h=el('div','har-source-head');
  const expected=r.kind==='day'?r.days.length:r.closedEligible.length;
  h.append(el('h3','',SOURCES[source].label));
  h.append(el('span','har-badge',r.kind!=='day'?s.closedDays+'/'+expected+'일 마감 반영':s.rows[0]?phaseLabel(s.rows[0]):'미집계'));
  a.append(h,el('p','har-source-proof',SOURCES[source].proof+' · '+SOURCES[source].currency));parent.append(a);
  if(!s.rows.length)note(a,'올라온 보고서가 없어요. 광고 집행 0을 뜻하지 않아요.');
  if(s.blockedDays)note(a,'수집 실패 '+s.blockedDays+'일은 합계에서 제외했어요.');
  if(r.kind!=='day'&&s.partialClosedDays)note(a,'부분 마감 '+s.partialClosedDays+'일은 확인된 항목만 반영해요.');
  if(r.kind!=='day'&&s.intradayDays)note(a,'중간 집계 '+s.intradayDays+'일은 마감 합계에 넣지 않았어요.');
  if(r.kind!=='day'&&r.today)note(a,'오늘 '+short(r.today)+'은 아직 마감일 계산에서 제외해요.');
  if(r.kind!=='day'&&s.missingDays.length)note(a,'보고 없음: '+s.missingDays.map(short).join(', '));
  if(s.emptyDays.length)note(a,'원본 응답에 수치 없음: '+s.emptyDays.map(short).join(', '));
  if(s.blocks.length>1)note(a,'보고 범위 또는 통화가 달라 따로 표시해요.');
  if(!s.blocks.length&&s.rows.length)note(a,'이 기간에 합산할 수 있는 수치가 없어요.');
  s.blocks.forEach((p,i)=>{
    if(s.blocks.length>1)a.append(el('small','har-clock','범위 '+(i+1)+' · '+(p.scope||'미확인')+' · '+(p.currency||'통화 미확인')+' · '+p.dates+'일'));
    const grid=el('dl','har-metrics');
    for(const name of ['spend','impressions','clicks','conversions','purchaseRevenue']){
      const m=p.metrics[name],tile=el('div','har-metric'),label=source==='meta'&&name==='clicks'?'링크 클릭':name==='conversions'?'광고 보고의 구매':name==='purchaseRevenue'?'광고 보고의 구매매출':METRICS[name];
      const v=m?(['spend','purchaseRevenue'].includes(name)?amount(m.sum,p.currency):count(m.sum)):'미확인';
      tile.append(el('dt','',label),el('dd','',v));
      if(r.kind!=='day')tile.append(el('dd','har-coverage',m?m.count+'/'+expected+'일 포함':'비교 자료 없음'));
      grid.append(tile);
    }
    a.append(grid);
    const rs=el('ul','har-rates');
    for(const [key,label,pct] of [['ctr','본 뒤 누른 비율',true],['cpc','한 번 누를 때 쓴 돈',false],['cpa','구매 한 건당 쓴 돈',false],['roas','광고비 대비 구매매출',true]]){
      const metric=p[key];
      if(metric)rs.append(el('li','',label+' '+(pct?count(metric.value)+'%':amount(metric.value,p.currency))+(r.kind==='day'?'':' · '+metric.count+'일 공통')));
    }
    if(rs.childNodes.length)a.append(rs);
    if(p.conversionScope)a.append(el('small','har-clock',purchaseProof[p.conversionScope]));
  });
  if(source==='meta')note(a,'링크 클릭은 버튼을 누른 횟수예요. 자사몰 방문·구매 횟수가 아니에요.');
  note(a,EXPLAIN.paid+' 장바구니 등 구매 아닌 행동도 별도예요.');
  const memo=s.rows.findLast(x=>x.note);
  if(memo)note(a,(r.kind==='day'?'':short(memo.day)+' · ')+memo.note);
  const dated=[...s.rows].sort((x,y)=>x.day.localeCompare(y.day)),last=dated.map(x=>x.asOf).sort((x,y)=>Date.parse(x)-Date.parse(y)).at(-1);
  if(last)a.append(el('small','har-clock','마지막 조회 '+kstStamp(last)+' (KST)'));
  if(dated.length>0){
    const proof=el('details','har-evidence'),ls=el('ul');
    proof.append(el('summary','','수집 일자·근거 보기'),ls);
    for(const x of dated)ls.append(el('li','',x.day+' · '+phaseLabel(x)+' · '+kstStamp(x.asOf)+' KST'+(x.scope?' · '+x.scope:'')));
    a.append(proof);
  }
}
const {BRIEF_PATH,ownerReportDates,ownerReportWake,readOwnerBrief,buildOwnerReport} = await import('./home-ad-owner-report.mjs'+query);
const {mountAdGuide,REEL_CANDIDATE,EXPLAIN} = await import('./ad-board-guide.mjs'+query);
function ownerPurchase(row,source){
  if(!row)return {text:'집계 대기',state:'waiting',hint:'아직 이 채널의 마감 자료가 없어요.'};
  if(source==='naver_powerlink')return {text:'구매 추적 확인 전',state:'unknown',hint:'구매 기록이 이 광고 보고에 들어오는지 아직 확인하지 않았어요. 구매 0건이라는 뜻이 아니에요.'};
  const n=row.metrics.conversions, revenue=row.metrics.purchaseRevenue;
  if(typeof n!=='number'&&typeof revenue!=='number')return {text:'구매 집계가 안 됨',state:'unknown',hint:'광고 보고에 구매 숫자가 없어요. 구매 0건이라는 뜻이 아니에요.'};
  return {state:typeof n!=='number'||typeof revenue!=='number'?'unknown':'observed',text:'일부 구매 수치만 확인',
    n:typeof n==='number'?count(n)+'건':'건수 미확인',revenue:typeof revenue==='number'?amount(revenue,row.currency):'매출 미확인',
    hint:n===0?'광고에 잡힌 구매가 0건이에요. 쇼핑몰 전체 주문이 0건이라는 뜻은 아니에요.':'광고 보고에 잡힌 값이에요. 실제 주문·결제와는 달라요.'};
}
const sourceTitles={meta:'인스타 등 메타 광고',naver_powerlink:'파워링크',naver_shopping:'쇼핑검색'};
function journalTerm(label,value,{state}={}){
 const term=el('div','journal-term'),d=el('dd','journal-value',value);
 if(state)d.dataset.adStatus=state;
 term.append(el('dt','',label),d);return term;
}
function journalSource(row,id,{board=false}={}){
 const journal=el(board?'article':'section',(board?'ad-dated-source':'owner-source')+' ad-journal');
 journal.dataset.adSource=id;
 const name=board&&id!=='meta'?'네이버 '+sourceTitles[id]:sourceTitles[id];
 const spend=row?.metrics.spend,clicks=row?.metrics.clicks,purchase=ownerPurchase(row,id);
 const figures=el('dl','journal-values');
 figures.append(journalTerm('광고비',typeof spend==='number'?amount(spend,row.currency):'금액 미확인',{state:typeof spend==='number'?'observed':'waiting'}),
   journalTerm(id==='meta'?'링크 클릭':'클릭',typeof clicks==='number'?count(clicks)+'회':'횟수 미확인',{state:typeof clicks==='number'?'observed':'waiting'}));
 const stateLabels={waiting:'집계 대기',unknown:'미확인',observed:'기록 있음'};
 const result=el('div','journal-result'),resultTitle=el('div','journal-result-title'),badge=el('span','journal-state',stateLabels[purchase.state]);
 badge.dataset.adStatus=purchase.state;
 resultTitle.append(el('b','','광고 보고의 구매'),badge);result.append(resultTitle);
 if(purchase.n!==undefined||purchase.revenue!==undefined){
   const observed=el('dl','journal-values journal-purchase-values');
   observed.append(journalTerm('구매건수',purchase.n),journalTerm('구매매출',purchase.revenue));
   result.append(observed);
 }else result.append(el('p','journal-missing',purchase.text===stateLabels[purchase.state]?'마감 자료를 기다려요.':purchase.text));
 result.append(el('p','owner-metric-help',purchase.hint));
 journal.append(el('h3','',name),figures,result);
 return journal;
}
function textRows(node,text){
 const parts=text.trim().split(/(?:\r?\n)+|(?<=[.!?])\s+(?=[가-힣A-Za-z0-9])/u).filter(Boolean);
 for(const row of parts)node.append(el('span','journal-text-line',row));
 return node;
}
function ownerChannel(name,theme,ids,report){
 const article=el('article','owner-card owner-'+theme), head=el('h2','',name), lines=el('div','owner-figures');
 article.append(head,lines);
 for(const id of ids)lines.append(journalSource(report.sources[id],id));
 const task=report.tasks[theme];
 const follow=el('section','owner-next');follow.dataset.ownerAction=theme;follow.tabIndex=-1;
 follow.append(el('p','owner-next-label','다음에 확인할 것'),el('h3','',task.action));
 const why=el('div','owner-why');why.append(el('b','','왜 보나요?'),textRows(el('p',''),task.why));follow.append(why);
 const d=el('dl','owner-next-details');
 for(const [k,v] of [['어디서',task.where],['담당',task.owner],['완료 기준',task.done]]){
  const item=el('div');item.append(el('dt','',k),textRows(el('dd',''),v));d.append(item);
 }
 follow.append(d);
 if(theme==='meta'&&report.authored&&task.where.includes(REEL_CANDIDATE.title)){
   const link=el('a','owner-post-link','군호구마 릴스 원본 보기 ↗');link.href=REEL_CANDIDATE.url;
   link.target='_blank';link.rel='noreferrer noopener';follow.append(link);
 }
 article.append(follow);return article;
}
function showAdsSummary(host,report,phase,refresh){
 const title=el('h2','','인스타·네이버 어제 실적'),box=el('header','ad-dated-header');
 const date=el('span','owner-performance',report.performance+' 실적 (어제)');date.dataset.ownerPerformance=report.performance;
 box.append(title,date);
 const link=el('a','ad-guide-link ad-guide-link--primary','운영홈에서 채널별 할 일 보기');link.href='index.html';
 const controls=el('div','ad-dated-controls');
 const next=el('div','journal-board-next');next.append(el('strong','','다음에 확인할 것'),link);
 const message={
   auth:'계정을 확인 중이에요.',signedout:'승인된 계정으로 아래에서 로그인하면 어제 실적이 보여요.',
   denied:'이 계정은 일간 실적을 볼 수 없어요.',error:'어제 실적을 읽지 못했어요. 연결을 확인하고 다시 확인해 주세요.',
   load:'어제 실적을 불러오는 중이에요.'
 }[phase];
 host.replaceChildren(box,next);
 const status=message??(report.count?null:report.reason);
 if(status){const p=el('p','ad-dated-note',status);p.setAttribute('role','status');host.append(p);}
 if(phase==='ready'&&report.count){
   const list=el('div','ad-dated-grid');
   for(const id of ['meta','naver_powerlink','naver_shopping'])list.append(journalSource(report.sources[id],id,{board:true}));
   host.append(list);
 }
 if(phase==='ready'&&report.count){
   const sourceRows=Object.values(report.sources),last=sourceRows.map(row=>row.asOf).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
   const early=sourceRows.some(earlyReport);
   const proof=el('div','ad-dated-note journal-proof');
   proof.append(el('strong','',early?'전일 1차 조회':'확인된 일간 자료'));
   if(last)proof.append(el('span','',kstStamp(last)+' (한국시간)'));
   proof.append(el('span','','추후 보정될 수 있으며 최종 정산이 아니에요.'),
     el('span','','광고 보고의 구매·매출은 실제 결제·취소·정산을 대신하지 않아요.'));
   host.append(proof);
 }
 if(['ready','error'].includes(phase)){const r=button('실적 다시 확인');r.onclick=refresh;controls.append(r);}
 if(controls.childNodes.length)host.append(controls);
}
export function mountHomeAdReports(host,{bridge=false}={}){
  let closed=false, epoch=0, abort, auth, user, off=()=>{},rows=[],phase='auth',showSignError=false;
  let unit='day',selected=ownerReportDates().performance;
  let ownerEpoch=0,ownerAbort=null,ownerRows=[],ownerBrief=null,ownerPhase='auth',ownerDay='',wake=null;
  const owner=el('section','owner-report'), explorer=el('details','har-explorer'), explorerSummary=el('summary','','지난 날짜·주간·월간 / 수치 자세히 보기');
  const shopHost=el('div','owner-shop-insights'),monthHost=el('div','ops-month-host'),daily=el('details','owner-daily-fold');
  const dailySummary=el('summary','','어제 광고·자사몰 숫자와 출처 보기');
  let monthlyModule,monthEpoch=0,monthAbort=null,monthRequestAt=0,brandMonth=null,monthSnapshot=null,monthChannels=null,bookSpend=null,monthFx=null,officialMonthAds=null,chosenMonth=null,productEvidence=null;
  let monthPhase='auth',monthAdPhase='auth';
  const monthlyReady=bridge?null:import('./home-brand-monthly.mjs'+query).then(m=>monthlyModule=m).catch(()=>null);
  function paintMonth(){
    if(bridge||closed||!monthlyModule)return;
    monthlyModule.renderBrandMonth({host:monthHost,range:brandMonth??monthlyModule.monthWindow(Date.now(),chosenMonth),
      phase:monthPhase,adPhase:monthAdPhase,sales:monthSnapshot?.sales,book:bookSpend,ads:monthChannels,fx:monthFx,officialAds:officialMonthAds,observation:monthSnapshot?.observations,
      daySources:buildOwnerReport(ownerRows,ownerBrief).sources,product:productEvidence,performance:ownerReportDates().performance,
      onRefresh:()=>loadBrandMonth(true),onMonth:m=>{
        const next=monthlyModule.monthWindow(Date.now(),m);
        if(next.month!==m)return;
        chosenMonth=m===next.current?null:m;loadBrandMonth(true);
      }});
  }
  function discardMonth(){
    ++monthEpoch;monthAbort?.abort();monthAbort=null;monthRequestAt=0;brandMonth=null;
    monthSnapshot=null;monthChannels=null;bookSpend=null;monthFx=null;officialMonthAds=null;productEvidence=null;monthPhase='auth';monthAdPhase='auth';paintMonth();
  }
  async function loadBrandMonth(force=false){
    if(bridge||closed)return;
    const monthly=await monthlyReady;if(!monthly||closed||!host.isConnected)return;
    const range=monthly.monthWindow(Date.now(),chosenMonth),uid=user?.uid;
    if(!auth||!uid){
       brandMonth=range;monthSnapshot=null;monthChannels=null;bookSpend=null;monthFx=null;officialMonthAds=null;productEvidence=null;monthPhase=auth?'signedout':'auth';paintMonth();return;
    }
    if(ownerPhase!=='ready'){
      ++monthEpoch;monthAbort?.abort();monthAbort=null;monthRequestAt=0;
      brandMonth=range;monthSnapshot=null;monthChannels=null;bookSpend=null;monthFx=null;officialMonthAds=null;monthPhase=ownerPhase==='denied'?'denied':ownerPhase==='error'?'error':'load';
      paintMonth();return;
    }
    if(!force&&brandMonth?.month===range.month&&brandMonth?.today===range.today&&Date.now()-monthRequestAt<45000)return;
    const v=++monthEpoch;monthAbort?.abort();const controller=new AbortController();monthAbort=controller;
    const timer=setTimeout(()=>controller.abort(),9000);
    monthRequestAt=Date.now();brandMonth=range;monthSnapshot=null;monthChannels=null;bookSpend=null;monthFx=null;officialMonthAds=null;monthPhase='load';monthAdPhase='load';paintMonth();
    const current=()=>!closed&&host.isConnected&&ownerPhase==='ready'&&monthEpoch===v&&auth.current()?.uid===uid;
    try{
      const [spend,sale,book,rate,official]=await Promise.allSettled([
        range.days.length?readPrivate(PATH,controller.signal,current,range):Promise.resolve({data:null}),
        readPrivate(monthly.MONTH_PATH+'/'+range.month,controller.signal,current),
        readPrivate(monthly.BOOK_PATH+'/'+range.month,controller.signal,current),
        readPrivate(monthly.FX_PATH+'/'+range.month,controller.signal,current),
        readPrivate(monthly.OFFICIAL_AD_PATH+'/'+range.month,controller.signal,current)
      ]);
      if(!current())return;
      if(monthly.monthWindow().today!==range.today){loadBrandMonth(true);return;}
      const denied=result=>result.status==='fulfilled'&&!!result.value.denied;
      const ok=result=>result.status==='fulfilled'&&!result.value.denied;
      const fetched=(result,fn)=>ok(result)?fn(result.value.data):null;
      monthChannels=fetched(spend,data=>monthly.summarizeMonthAds(readReports(data,range),range));
      monthSnapshot=fetched(sale,data=>monthly.readMonthSnapshot(data,range));
      bookSpend=fetched(book,data=>monthly.readBookSpend(data,range));
      monthFx=fetched(rate,data=>monthly.readMonthFx(data,range));
      officialMonthAds=fetched(official,data=>monthly.readMonthOfficialAds(data,range));
      monthAdPhase=ok(spend)?'ready':'error';
      monthPhase=denied(spend)&&denied(sale)?'denied':ok(spend)&&ok(sale)?'ready':'error';
      paintMonth();
    }catch{
      if(current()){monthPhase='error';monthAdPhase='error';paintMonth();}
    }finally{clearTimeout(timer);if(monthAbort===controller)monthAbort=null;}
  }
  let shopLife=0,shopLoading=false,shopControl=null;
  function discardShop(){
    shopLife++;shopLoading=false;shopControl?.destroy();shopControl=null;productEvidence=null;shopHost.replaceChildren();
  }
  function showShop(){
    if(bridge||!user?.uid||ownerPhase!=='ready'||!shopHost.isConnected)return;
    if(shopControl){shopControl.refresh();return;}
    if(shopLoading)return;
    shopLoading=true;
    const seq=++shopLife,uid=user.uid;
    const allowed=()=>!bridge&&!closed&&shopHost.isConnected&&ownerPhase==='ready'&&seq===shopLife&&auth.current()?.uid===uid;
    import('./home-product-insights.mjs'+query).then(({mountProductInsight})=>{
      if(!allowed())return;
      shopControl=mountProductInsight({host:shopHost,isCurrent:allowed,onReport:value=>{if(allowed()){productEvidence=value;paintMonth();}},getUrl:async path=>{
        const url=new URL(await auth.dbUrl(path));
        if(!allowed()||!url.searchParams.get('auth'))throw Error('no authorisation');
        return url.href;
      }});
    }).catch(()=>{}).finally(()=>{if(seq===shopLife)shopLoading=false;});
  }
  owner.setAttribute('aria-label','오늘 광고 보고');
  const bar=el('div','har-bar'),tabs=el('div','har-tabs'),dates=el('div','har-date-controls'),period=el('span','har-period');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','집계 단위');period.setAttribute('aria-live','polite');
  const choices=[['일간','day'],['주간','week'],['월간','month']].map(([label,v])=>{const b=button(label);b.onclick=()=>{unit=v;load();};tabs.append(b);return [b,v];});
  const prior=button('‹'),next=button('›'),today=button('오늘 실적(잠정)'),yesterday=button('어제 실적'),date=el('input','har-date');
  prior.setAttribute('aria-label','이전 기간');next.setAttribute('aria-label','다음 기간');date.type='date';date.min='2000-01-01';date.setAttribute('aria-label','기준 날짜');
  dates.append(prior,date,next,yesterday,today);bar.append(tabs,dates,period);
  const status=el('div','har-status'),slot=el('div','har-cards');status.setAttribute('role','status');
  const sheet=el('details','har-template');sheet.hidden=true;
  const body=el('div','har-template-body'),copy=button('선택 기간 실측값 포함 복사'),blank=button('빈 틀 복사'),copyStatus=el('p','har-copy-status'),output=el('textarea','har-draft');
  copy.className='har-copy';blank.className='har-copy';copyStatus.setAttribute('role','status');output.hidden=true;output.readOnly=true;output.rows=10;
  output.setAttribute('aria-label','복사용 보고서 초안');
  const list=el('dl','har-template-list');
  for(const [label,content] of hints){const cell=el('div');cell.append(el('dt','',label),el('dd','',content));list.append(cell);}
  const actions=el('div','har-copy-actions');actions.append(copy,blank);
  body.append(el('p','har-policy',policy),list,actions,el('p','har-copy-status','실측값 포함 복사는 사내 광고 수치를 클립보드에 넣어요.'),copyStatus,output);
  sheet.append(el('summary','','보고서 작성 틀'),body);
  explorer.append(explorerSummary,bar,status,slot,sheet);
  if(!bridge)host.replaceChildren(owner,explorer);
  let copySeq=0;
  async function copyDraft(includeValues){
    if(phase!=='ready')return;
    const packet=makeReportDraft(controls(),includeValues?rows:[]),seq=++copySeq;
    copyStatus.textContent='';
    try{
      if(!navigator.clipboard?.writeText)throw Error('no-clipboard');
      await navigator.clipboard.writeText(packet);
      if(seq===copySeq&&phase==='ready')copyStatus.textContent='복사했어요. 판단·근거·다음 행동은 확인 후 채워 주세요.';
    }catch{
      if(seq!==copySeq||phase!=='ready')return;
      output.value=packet;output.hidden=false;output.focus();output.select();
      copyStatus.textContent='자동 복사가 차단됐어요. 선택된 초안을 복사해 주세요.';
    }
  }
  copy.onclick=()=>copyDraft(true);blank.onclick=()=>copyDraft(false);
  const refresh=button('다시 불러오기');refresh.onclick=()=>load();
  const signIn=button('구글 로그인');signIn.onclick=beginSignIn;
  function beginSignIn(){auth?.signIn().catch(()=>{showSignError=true;show();showOwner();});}
  function controls(){
    const r=windowFor(selected,unit);date.max=kstDay();date.value=r.anchor;next.disabled=!r.next;prior.disabled=!Number.isFinite(parseDay(r.previous));
    period.textContent=(unit==='day'?r.anchor+(r.anchor===kstDay()?' 실적 · 잠정':r.anchor===dayAdd(kstDay(),-1)?' · 어제':''):unit==='month'?r.anchor.slice(0,7):r.start+' ~ '+r.end)+' · KST';
    choices.forEach(([b,v])=>b.setAttribute('aria-pressed',String(v===unit)));return r;
  }
  prior.onclick=()=>{const old=controls().previous;if(Number.isFinite(parseDay(old))){selected=old;load();}};next.onclick=()=>{const n=controls().next;if(n){selected=n;load();}};
  today.onclick=()=>{selected=kstDay();unit='day';load();};yesterday.onclick=()=>{selected=ownerReportDates().performance;unit='day';load();};
  date.onchange=()=>{if(Number.isFinite(parseDay(date.value))){selected=date.value;load();}else controls();};
  function show(){
    const r=controls();
    const text={auth:'로그인 상태를 확인 중이에요.',signedout:showSignError?'로그인 연결이 끝나지 않았어요. 다시 로그인해 주세요.':'승인된 계정으로 로그인하면 광고 보고서를 볼 수 있어요.',load:'선택한 기간의 보고서를 불러오는 중이에요.',denied:'이 계정은 광고 보고서 접근 권한이 없어요.',error:'보고서를 불러오지 못했어요. 연결을 확인해 주세요.'}[phase];
    status.replaceChildren();status.hidden=!text;
    sheet.hidden=phase!=='ready';if(sheet.hidden){++copySeq;output.value='';output.hidden=true;copyStatus.textContent='';}
    if(text)status.append(el('span','',text));
    if(phase==='signedout')status.append(signIn);
    if(phase==='error')status.append(refresh);
    slot.replaceChildren();
    if(phase!=='ready')return;
    for(const [name,hint,icon,theme,sources] of channels){
      const article=el('article','har-card har-'+theme),head=el('div','har-card-head'),brand=el('span','har-icon',icon),title=el('div');
      brand.setAttribute('aria-hidden','true');title.append(el('h2','',name),el('p','',hint));head.append(brand,title);article.append(head);
      sources.forEach(id=>sourceCard(article,id,rows,r));if(theme==='meta')organic(article);slot.append(article);
    }
  }
  function showOwner(){
    const s=buildOwnerReport(ownerRows,ownerBrief);
    if(bridge){showAdsSummary(host,s,ownerPhase,loadOwner);return;}
    const hero=el('header','owner-hero'),t=el('div','owner-dates');
    const published=el('span','owner-published',s.publication+' 오늘 보고');published.dataset.ownerPublication=s.publication;
    const performance=el('span','owner-performance',s.performance+' 실적 (어제)');performance.dataset.ownerPerformance=s.performance;
    t.append(published,performance);
    const stateText={auth:'계정을 확인하고 있어요.',signedout:showSignError?'연결이 되지 않았어요. 다시 로그인해 주세요.':'승인된 계정으로 로그인하면 어제 실적이 보여요.',
       denied:'이 계정은 어제 실적을 볼 수 없어요.',error:'어제 실적을 지금 불러오지 못했어요.',load:'어제 실적을 불러오고 있어요.'}[ownerPhase];
    const heading=el('h2','owner-answer',stateText??s.headline);heading.setAttribute('aria-live','polite');
    hero.append(t,heading);
    if(ownerPhase==='ready')hero.append(el('p','owner-status-badge','현재 광고 중단 유지 · 이 화면에서 광고 설정은 바꾸지 않아요'));
    if(ownerPhase==='ready')hero.append(textRows(el('p','owner-reason'),s.reason));
    if(ownerPhase==='ready'&&Object.values(s.sources).some(earlyReport)){
      const dataAsOf=Object.values(s.sources).map(f=>f.asOf).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
      const evidence=el('p','owner-early-report journal-proof');
      evidence.append(el('strong','','전일 1차 조회'),el('span','',kstStamp(dataAsOf)+' (한국시간)'),
        el('span','','최종 정산이 아니며, 실제 결제 기록을 대신하지 않아요.'));
      hero.append(evidence);
    }
    if(ownerPhase==='error')hero.append(el('p','owner-reason','지난 숫자로 바꿔서 보여주지 않아요. 수집 예정은 11:40 전후예요. 운영 담당자가 연결과 수집 결과를 확인해요.'));
    const footer=el('div','owner-foot');
    if(s.authored){
      footer.append(el('small','','판단 확인 '+kstStamp(s.briefAt)+' KST'));
      if(s.sourceRef){const evidence=el('a','','판단 근거 보기');evidence.href=s.sourceRef;footer.append(evidence);}
    }else if(ownerPhase==='ready')footer.append(el('small','',s.count?'확인된 실적 + 다음 확인 가이드':'수집 대기 · 담당: 인스타·네이버 운영'));
    if(ownerPhase==='signedout'){const btn=button('구글 로그인');btn.onclick=beginSignIn;footer.append(btn);}
    if(['ready','error'].includes(ownerPhase)){const check=button('자료 다시 확인');check.onclick=()=>loadOwner();footer.append(check);}
    if(footer.childNodes.length)hero.append(footer);
    if(ownerPhase==='ready'){
      const jump=el('div','owner-jump');
      for(const [label,key] of [['인스타에서 할 일','meta'],['네이버에서 할 일','naver']]){
        const btn=button(label+' ↓');btn.onclick=()=>{
          const task=owner.querySelector('[data-owner-action="'+key+'"]');
          task?.focus({preventScroll:true});task?.scrollIntoView({block:'center'});
        };
        jump.append(btn);
      }
      hero.append(jump);
    }
    if(ownerPhase!=='ready')discardShop();
    paintMonth();
    if(ownerPhase==='ready'){
      dailySummary.textContent=s.performance+' 어제 실적 · 광고와 자사몰 숫자 보기';
      daily.replaceChildren(dailySummary,hero);owner.replaceChildren(monthHost,daily);
    }else{daily.open=false;owner.replaceChildren(monthHost,hero);}
    if(ownerPhase==='ready'){
      const pair=el('div','owner-cards');
      pair.append(ownerChannel('인스타','meta',['meta'],s),ownerChannel('네이버','naver',['naver_powerlink','naver_shopping'],s));
      const guide=el('div','owner-guide');
      mountAdGuide(guide,{compact:true});daily.append(pair,shopHost,guide);showShop();
    }
  }
  function scheduleWake(){
    clearTimeout(wake);
    if(!closed)wake=setTimeout(()=>{if(!host.isConnected){dispose();return;}loadOwner();},ownerReportWake(Date.now(),ownerPhase==='error'||ownerPhase==='ready'&&Object.keys(buildOwnerReport(ownerRows,ownerBrief).sources).length<3));
  }
  async function readPrivate(path,signal,alive,range=null){
    const url=new URL(await auth.dbUrl(path));
    if(!alive())throw Error('stale');
    if(!url.searchParams.get('auth'))return {denied:true};
    if(range){
      url.searchParams.set('orderBy','"$key"');url.searchParams.set('startAt',JSON.stringify(range.start));url.searchParams.set('endAt',JSON.stringify(range.days.at(-1)));
    }
    const response=await fetch(url.toString(),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
    if(!alive())throw Error('stale');
    if(response.status===401||response.status===403)return {denied:true};
    if(!response.ok)throw Error('request');
    const data=await response.json();
    if(!alive())throw Error('stale');
    return {data};
  }
  async function loadOwner(){
    const version=++ownerEpoch;ownerAbort?.abort();ownerAbort=null;
    loadBrandMonth();
    const day=ownerReportDates().performance,lastDay=ownerDay;ownerDay=day;
    if(!auth||!user?.uid){ownerRows=[];ownerBrief=null;ownerPhase=auth?'signedout':'auth';showOwner();scheduleWake();return;}
    if(day!==lastDay||ownerPhase!=='ready'){ownerRows=[];ownerBrief=null;ownerPhase='load';showOwner();}
    const uid=user.uid,r=windowFor(day,'day'),controller=new AbortController();ownerAbort=controller;
    const timer=setTimeout(()=>controller.abort(),9000);
    const alive=()=>host.isConnected&&!closed&&ownerEpoch===version&&auth.current()?.uid===uid;
    try{
      const [metrics,brief]=await Promise.allSettled([
        readPrivate(PATH,controller.signal,alive,r),bridge?Promise.resolve({data:null}):readPrivate(BRIEF_PATH+'/'+day,controller.signal,alive)]);
      if(!alive())return;
      if(day!==ownerReportDates().performance){loadOwner();return;}
      if(metrics.status!=='fulfilled')throw Error('no metrics');
      if(metrics.value.denied){ownerRows=[];ownerBrief=null;ownerPhase='denied';}
      else{
        ownerRows=readReports(metrics.value.data,r);
        ownerBrief=brief.status==='fulfilled'&&!brief.value.denied?readOwnerBrief(brief.value.data,day):null;
        ownerPhase='ready';
      }
      showOwner();loadBrandMonth();
    }catch{
      if(alive()){ownerRows=[];ownerBrief=null;ownerPhase='error';showOwner();loadBrandMonth();}
    }finally{clearTimeout(timer);if(ownerAbort===controller)ownerAbort=null;scheduleWake();}
  }
  async function load(){
    const version=++epoch;abort?.abort();abort=null;rows=[];
    const r=controls();selected=r.anchor;const uid=user?.uid;
    if(!auth||!uid){phase=auth?'signedout':'auth';show();return;}
    phase='load';show();
    const controller=new AbortController();abort=controller;const timer=setTimeout(()=>controller.abort(),10000);
    const alive=()=>host.isConnected&&!closed&&epoch===version&&auth.current()?.uid===uid;
    try{
      const result=await readPrivate(PATH,controller.signal,alive,r);
      if(!alive())return;
      if(result.denied){phase='denied';show();return;}
      rows=readReports(result.data,r);phase='ready';show();
    }catch{if(alive()){phase='error';show();}}
    finally{clearTimeout(timer);if(abort===controller)abort=null;}
  }
  explorer.addEventListener('toggle',()=>{
    if(explorer.open){load();}
    else{++epoch;abort?.abort();rows=[];phase=auth?(user?'load':'signedout'):'auth';show();}
  });
  function resume(){if(!document.hidden){loadOwner();if(explorer.open)load();}}
  function onPageShow(e){if(e.persisted){explorer.open=false;unit='day';selected=ownerReportDates().performance;resume();}}
  document.addEventListener('visibilitychange',resume);window.addEventListener('pageshow',onPageShow);
  import('./fbauth.js?v=access20261028').then(a=>{
    if(closed||!host.isConnected)return;auth=a;off=a.onAuth(u=>{
      discardShop();discardMonth();ownerPhase='auth';
      if(user?.uid!==u?.uid){ownerRows=[];ownerBrief=null;ownerPhase='auth';rows=[];phase='auth';}
      user=u;showSignError=false;loadOwner();if(explorer.open)load();
    });
  }).catch(()=>{if(!closed){ownerPhase='error';phase='error';showOwner();show();}});
  showOwner();show();loadBrandMonth();
  function dispose(){closed=true;discardShop();discardMonth();++epoch;++ownerEpoch;abort?.abort();ownerAbort?.abort();off();clearTimeout(wake);document.removeEventListener('visibilitychange',resume);window.removeEventListener('pageshow',onPageShow);host.replaceChildren();}
  return dispose;
}
