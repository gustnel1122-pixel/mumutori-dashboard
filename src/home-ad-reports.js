// Reads dated reports only, through the existing Firebase login. No business data in source.
import {PATH,SOURCES,METRICS,kstDay,dayAdd,windowFor,parseDay,readReports,summaries} from './home-ad-reports-core.mjs';
const el=(tag,cls='',t)=>{const n=document.createElement(tag);n.className=cls;if(t!==undefined)n.textContent=t;return n;};
const button=t=>{const n=el('button','',t);n.type='button';return n;};
const nf=Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
const clock=v=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',hour12:false}).format(Date.parse(v));
const count=v=>nf.format(v),short=v=>v.slice(5).replace('-','/');
const amount=(v,c)=>c==='USD'?'US$'+count(v):count(v)+'원';
const channels=[['인스타 보고서','Meta 광고 계정 · 인스타·페이스북 게재가 포함될 수 있어요.','◎','meta',['meta']],['네이버광고 보고서','파워링크와 쇼핑검색을 따로 보여줘요.','N','naver',['naver_powerlink','naver_shopping']]];
const note=(p,t)=>p.append(el('p','har-note',t));
function sourceCard(parent,source,rows,r){
  const s=summaries(rows,source,r),a=el('section','har-source'),h=el('div','har-source-head');
  h.append(el('h3','',SOURCES[source].label));a.append(h);parent.append(a);
  if(r.kind!=='day')h.append(el('span','har-badge',(s.closedDays)+'/'+r.days.length+'일 마감 수치'));
  else if(s.rows[0]){const f=s.rows[0];h.append(el('span','har-badge',f.status==='blocked'?'확인 실패':f.period!=='closed'?'중간 집계':f.status==='complete'?'마감 확인':'일부 항목 확인'));}
  if(!s.rows.length){note(a,'올라온 보고서가 없어요. 광고 집행 0을 뜻하지 않아요.');return;}
  if(s.blockedDays)note(a,'수집 실패 '+s.blockedDays+'일은 합계에서 제외했어요.');
  if(r.kind!=='day'&&s.intradayDays)note(a,'중간 집계 '+s.intradayDays+'일은 마감 합계에 넣지 않았어요.');
  if(r.kind!=='day'&&s.missingDays.length)note(a,'보고 없음: '+s.missingDays.map(short).join(', '));
  if(s.blocks.length>1)note(a,'보고 범위·통화·구매 기준이 달라 따로 표시해요.');
  if(!s.blocks.length)note(a,'이 기간에 합산할 수 있는 수치가 없어요.');
  s.blocks.forEach((p,i)=>{
    if(s.blocks.length>1)a.append(el('small','har-clock','범위 '+(i+1)+(p.currency?' · '+p.currency:'')+' · '+p.dates+'일'));
    const grid=el('div','har-metrics');
    for(const name of ['spend','impressions','clicks','conversions']){
      const m=p.metrics[name],tile=el('div','har-metric'),label=source==='meta'&&name==='clicks'?'링크 클릭':METRICS[name];
      tile.append(el('span','',label),el('b','',m?(name==='spend'?amount(m.sum,p.currency):count(m.sum)):'미확인'));
      if(r.kind!=='day')tile.append(el('small','',m?m.count+'/'+r.days.length+'일 포함':'비교 자료 없음'));
      grid.append(tile);
    }
    a.append(grid);
    const rs=el('p','har-rates');
    if(p.ctr)rs.append(el('span','','클릭률 '+count(p.ctr.value)+'%'+(r.kind==='day'?'':' · '+p.ctr.count+'일')));
    if(p.roas)rs.append(el('span','','구매 수익률 '+count(p.roas.value)+'%'+(r.kind==='day'?'':' · '+p.roas.count+'일')));
    if(rs.childNodes.length)a.append(rs);
  });
  const memo=s.rows.findLast(x=>x.note);
  if(memo)note(a,(r.kind==='day'?'':short(memo.day)+' · ')+memo.note);
  const last=s.rows.map(x=>x.asOf).sort((a,b)=>Date.parse(a)-Date.parse(b)).at(-1);
  if(last)a.append(el('small','har-clock','확인 '+clock(last)+' (KST)'));
}
let unit='day',selected=null;
export function mountHomeAdReports(host){
  let closed=false,epoch=0,abort,auth,user,off=()=>{},rows=[],phase='auth',showSignError=false;
  const bar=el('div','har-bar'),tabs=el('div','har-tabs'),dates=el('div','har-date-controls'),period=el('span','har-period');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','집계 단위');period.setAttribute('aria-live','polite');
  const choices=[['일간','day'],['주간','week'],['월간','month']].map(([label,v])=>{const b=button(label);b.onclick=()=>{unit=v;load();};tabs.append(b);return [b,v];});
  const prior=button('‹'),next=button('›'),today=button('오늘'),date=el('input','har-date');
  prior.setAttribute('aria-label','이전 기간');next.setAttribute('aria-label','다음 기간');date.type='date';date.setAttribute('aria-label','기준 날짜');
  dates.append(prior,date,next,today);bar.append(tabs,dates,period);
  const status=el('div','har-status'),slot=el('div','har-cards');status.setAttribute('role','status');
  host.replaceChildren(bar,status,slot);
  if(!selected)selected=dayAdd(kstDay(),-1);
  const refresh=button('다시 불러오기');refresh.onclick=()=>load();
  const signIn=button('구글 로그인');signIn.onclick=async()=>{try{await auth.signIn();}catch{showSignError=true;show();}};
  function controls(){
    const r=windowFor(selected,unit);date.max=kstDay();date.value=r.anchor;next.disabled=!r.next;
    period.textContent=(unit==='day'?r.anchor+(r.anchor===dayAdd(kstDay(),-1)?' · 어제':''):unit==='month'?r.anchor.slice(0,7):r.start+' ~ '+r.end)+' · KST';
    choices.forEach(([b,v])=>b.setAttribute('aria-pressed',String(v===unit)));return r;
  }
  prior.onclick=()=>{selected=controls().previous;load();};next.onclick=()=>{const n=controls().next;if(n){selected=n;load();}};
  today.onclick=()=>{selected=kstDay();unit='day';load();};date.onchange=()=>{if(Number.isFinite(parseDay(date.value))){selected=date.value;load();}else controls();};
  function show(){
    const r=controls();
    const text={auth:'로그인 상태를 확인 중이에요.',signedout:showSignError?'로그인 연결이 끝나지 않았어요. 다시 로그인해 주세요.':'승인된 계정으로 로그인하면 광고 보고서를 볼 수 있어요.',load:'선택한 기간의 보고서를 불러오는 중이에요.',denied:'이 계정은 광고 보고서 접근 권한이 없어요.',error:'보고서를 불러오지 못했어요. 연결을 확인해 주세요.'}[phase];
    status.replaceChildren();status.hidden=!text;
    if(text)status.append(el('span','',text));
    if(phase==='signedout')status.append(signIn);
    if(phase==='error')status.append(refresh);
    slot.replaceChildren();
    for(const [name,hint,icon,theme,sources] of channels){
      const article=el('article','har-card har-'+theme),head=el('div','har-card-head'),brand=el('span','har-icon',icon),title=el('div');
      brand.setAttribute('aria-hidden','true');title.append(el('h2','',name),el('p','',hint));head.append(brand,title);article.append(head);
      if(phase==='ready')sources.forEach(id=>sourceCard(article,id,rows,r));slot.append(article);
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
