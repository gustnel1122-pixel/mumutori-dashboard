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
function phaseLabel(f){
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
      const m=p.metrics[name],tile=el('div','har-metric'),label=source==='meta'&&name==='clicks'?'링크 클릭':METRICS[name];
      const v=m?(['spend','purchaseRevenue'].includes(name)?amount(m.sum,p.currency):count(m.sum)):'미확인';
      tile.append(el('dt','',label),el('dd','',v));
      if(r.kind!=='day')tile.append(el('dd','har-coverage',m?m.count+'/'+expected+'일 포함':'비교 자료 없음'));
      grid.append(tile);
    }
    a.append(grid);
    const rs=el('ul','har-rates');
    for(const [key,label,pct] of [['ctr','클릭률',true],['cpc','클릭당 비용',false],['cpa','구매당 비용',false],['roas','구매 ROAS',true]]){
      const metric=p[key];
      if(metric)rs.append(el('li','',label+' '+(pct?count(metric.value)+'%':amount(metric.value,p.currency))+(r.kind==='day'?'':' · '+metric.count+'일 공통')));
    }
    if(rs.childNodes.length)a.append(rs);
    if(p.conversionScope)a.append(el('small','har-clock',purchaseProof[p.conversionScope]));
  });
  note(a,'전체·대체 전환 또는 실제 주문·취소 후 순매출: 별도 원본 미확인. 위 매체 숫자와 섞지 않아요.');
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
let unit='day',selected=null;
export function mountHomeAdReports(host){
  let closed=false,epoch=0,abort,auth,user,off=()=>{},rows=[],phase='auth',showSignError=false;
  const bar=el('div','har-bar'),tabs=el('div','har-tabs'),dates=el('div','har-date-controls'),period=el('span','har-period');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','집계 단위');period.setAttribute('aria-live','polite');
  const choices=[['일간','day'],['주간','week'],['월간','month']].map(([label,v])=>{const b=button(label);b.onclick=()=>{unit=v;load();};tabs.append(b);return [b,v];});
  const prior=button('‹'),next=button('›'),today=button('오늘'),yesterday=button('어제'),date=el('input','har-date');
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
  host.replaceChildren(bar,status,sheet,slot);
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
  };
  if(!selected)selected=dayAdd(kstDay(),-1);
  copy.onclick=()=>copyDraft(true);blank.onclick=()=>copyDraft(false);
  const refresh=button('다시 불러오기');refresh.onclick=()=>load();
  const signIn=button('구글 로그인');signIn.onclick=async()=>{try{await auth.signIn();}catch{showSignError=true;show();}};
  function controls(){
    const r=windowFor(selected,unit);date.max=kstDay();date.value=r.anchor;next.disabled=!r.next;prior.disabled=!Number.isFinite(parseDay(r.previous));
    period.textContent=(unit==='day'?r.anchor+(r.anchor===dayAdd(kstDay(),-1)?' · 어제':''):unit==='month'?r.anchor.slice(0,7):r.start+' ~ '+r.end)+' · KST';
    choices.forEach(([b,v])=>b.setAttribute('aria-pressed',String(v===unit)));return r;
  }
  prior.onclick=()=>{const old=controls().previous;if(Number.isFinite(parseDay(old))){selected=old;load();}};next.onclick=()=>{const n=controls().next;if(n){selected=n;load();}};
  today.onclick=()=>{selected=kstDay();unit='day';load();};yesterday.onclick=()=>{selected=dayAdd(kstDay(),-1);unit='day';load();};date.onchange=()=>{if(Number.isFinite(parseDay(date.value))){selected=date.value;load();}else controls();};
  function show(){
    const r=controls();
    const text={auth:'로그인 상태를 확인 중이에요.',signedout:showSignError?'로그인 연결이 끝나지 않았어요. 다시 로그인해 주세요.':'승인된 계정으로 로그인하면 광고 보고서를 볼 수 있어요.',load:'선택한 기간의 보고서를 불러오는 중이에요.',denied:'이 계정은 광고 보고서 접근 권한이 없어요.',error:'보고서를 불러오지 못했어요. 연결을 확인해 주세요.'}[phase];
    status.replaceChildren();status.hidden=!text;
    sheet.hidden=phase!=='ready';if(sheet.hidden){++copySeq;output.value='';output.hidden=true;copyStatus.textContent='';}
    if(text)status.append(el('span','',text));
    if(phase==='signedout')status.append(signIn);
    if(phase==='error')status.append(refresh);
    slot.replaceChildren();
    for(const [name,hint,icon,theme,sources] of channels){
      const article=el('article','har-card har-'+theme),head=el('div','har-card-head'),brand=el('span','har-icon',icon),title=el('div');
      brand.setAttribute('aria-hidden','true');title.append(el('h2','',name),el('p','',hint));head.append(brand,title);article.append(head);
      if(phase==='ready'){sources.forEach(id=>sourceCard(article,id,rows,r));if(theme==='meta')organic(article);}slot.append(article);
    }
  }
  async function load(){
    const version=++epoch;abort?.abort();abort=null;rows=[];
    const r=controls();selected=r.anchor;const uid=user?.uid;
    if(!auth||!uid){phase=auth?'signedout':'auth';show();return;}
    phase='load';show();
    const controller=new AbortController();abort=controller;const timer=setTimeout(()=>controller.abort(),10000);
    const alive=()=>host.isConnected&&!closed&&epoch===version&&auth.current()?.uid===uid;
    try{
      const url=new URL(await auth.dbUrl(PATH));
      if(!alive())return;
      if(!url.searchParams.get('auth')){phase='denied';show();return;}
      url.searchParams.set('orderBy','"$key"');url.searchParams.set('startAt',JSON.stringify(r.start));url.searchParams.set('endAt',JSON.stringify(r.days.at(-1)));
      const response=await fetch(url.toString(),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
      if(!alive())return;
      if(response.status===401||response.status===403){phase='denied';show();return;}
      if(!response.ok)throw Error('request');
      const data=await response.json();if(!alive())return;
      rows=readReports(data,r);phase='ready';show();
    }catch{if(alive()){phase='error';show();}}
    finally{clearTimeout(timer);if(abort===controller)abort=null;}
  }
  function onVisible(){if(!document.hidden&&phase!=='auth')load();}
  document.addEventListener('visibilitychange',onVisible);
  import('./fbauth.js?v=access20261028').then(a=>{
    if(closed||!host.isConnected)return;auth=a;off=a.onAuth(u=>{user=u;showSignError=false;load();});
  }).catch(()=>{if(!closed){phase='error';show();}});
  show();
  return ()=>{closed=true;++epoch;abort?.abort();off();document.removeEventListener('visibilitychange',onVisible);host.replaceChildren();};
}
