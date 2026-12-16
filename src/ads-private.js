// 광고 통합 관리 — Firebase hub/adsDaily/<날짜> (사장님 구글 로그인 전용 칸, 보안 규칙은 hub 규칙을 그대로 물려받음 — fin-hub.js·coupang-private.js와 같은 길).
// 날짜 하나 안에 채널별(coupang·naver·meta·kakao·google) 칸이 있고, 각 칸이 어제·7일·30일 합계를 미리 계산해 담고 있다고 가정한다(여기서는 날짜 범위를 다시 더하지 않는다).
// 광고비·매출 같은 원 단위 숫자는 로그인 전에는 아예 요청하지 않는다. 쓰기는 이 화면이 하지 않는다(읽기만).
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n;}
export const observed=v=>v!==null&&v!==undefined&&((typeof v==='number')||(typeof v==='string'&&v.trim()!==''))&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const shortNumber=v=>Number(v).toLocaleString('ko-KR',{maximumFractionDigits:2});
const formatMoney=(v,c)=>v===null?'미확인':c==='USD'?'US$'+shortNumber(v):c==='KRW'?shortNumber(v)+'원':shortNumber(v)+' (통화 미확인)';
const won=v=>formatMoney(observed(v),'KRW');
const pct=v=>observed(v)===null?'미확인':Number(v).toLocaleString('ko-KR',{maximumFractionDigits:1})+'%';
const count=v=>observed(v)===null?'미확인':Number(v).toLocaleString('ko-KR');
const storedList=v=>Array.isArray(v)?v.filter(Boolean):v&&typeof v==='object'?Object.values(v).filter(Boolean):[];
const dateTime=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
// Date.getTime() is always UTC-absolute regardless of the OS's own timezone; shifting it by a
// fixed +9h and reading it back with UTC getters gives KST wall-clock date correctly on every
// machine — mixing in getTimezoneOffset() double-counts the shift when the OS is already KST
// (20261114_1823: 날짜가 하루 더 가 있던 버그, 한국 시간으로 맞춘 PC에서 재현됨).
export function kstToday(){return new Date(Date.now()+9*3600e3).toISOString().slice(0,10);}
export function kstWeek(){
  const kst=new Date(Date.now()+9*3600e3);
  const date=new Date(Date.UTC(kst.getUTCFullYear(),kst.getUTCMonth(),kst.getUTCDate()));
  const dayNum=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-dayNum+3);
  const firstThursday=new Date(Date.UTC(date.getUTCFullYear(),0,4));
  const weekNum=1+Math.round(((date-firstThursday)/86400000-3+((firstThursday.getUTCDay()+6)%7))/7);
  return date.getUTCFullYear()+'-W'+String(weekNum).padStart(2,'0');
}

export const CHANNELS=[['coupang','쿠팡'],['naver','네이버 검색광고'],['meta','메타(인스타·페북)'],['kakao','카카오'],['google','구글']];
export const PERIODS=[['yesterday','어제'],['d7','7일'],['d30','30일']];

function metric(label,value,sub){
  const d=el('div','metric');d.append(el('small','',label));const strong=el('strong','',value);d.append(strong);if(sub)d.append(el('footer','',sub));return d;
}

function validated(x){ if(!x||typeof x!=='object'||Array.isArray(x))throw Error('format'); return x; }

function inflowTable(label,rows){
  const wrap=el('div','tablewrap'),table=el('table','table'),thead=el('thead'),trh=el('tr');
  for(const h of [label,'방문','비중'])trh.append(el('th','',h));
  thead.append(trh);table.append(thead);
  const tbody=el('tbody');
  for(const r of rows){const tr=el('tr');tr.append(el('td','',r.route),el('td','',count(r.visits)),el('td','',r.sharePct!=null?pct(r.sharePct):'—'));tbody.append(tr);}
  table.append(tbody);wrap.append(table);return wrap;
}
function productsTable(rows){
  const wrap=el('div','tablewrap'),table=el('table','table'),thead=el('thead'),trh=el('tr');
  for(const h of ['상품','방문','결제'])trh.append(el('th','',h));
  thead.append(trh);table.append(thead);
  const tbody=el('tbody');
  for(const r of rows){const tr=el('tr');tr.append(el('td','',r.name),el('td','',count(r.visits)),el('td','',count(r.payments)));tbody.append(tr);}
  table.append(tbody);wrap.append(table);return wrap;
}
function keywordTable(rows){
  const wrap=el('div','tablewrap'),table=el('table','table'),thead=el('thead'),trh=el('tr');
  for(const h of ['채널','키워드','노출','클릭','주문','광고비','광고비 대비 매출'])trh.append(el('th','',h));
  thead.append(trh);table.append(thead);
  const tbody=el('tbody');
  for(const r of rows){
    const tr=el('tr');
    tr.append(el('td','',r.channelLabel||r.channel||''),el('td','',r.keyword||''),el('td','',count(r.impressions)),el('td','',count(r.clicks)),el('td','',count(r.orders)),el('td','',won(r.spend)),el('td','',r.roas!=null?pct(r.roas):'—'));
    tbody.append(tr);
  }
  table.append(tbody);wrap.append(table);return wrap;
}

function renderCard(host,data,keywords){
  host.replaceChildren();
  let period='d7';
  const updatedAt=CHANNELS.map(([id])=>data[id]?.updatedAt).filter(Boolean).sort().at(-1);
  const blocked=CHANNELS.some(([id])=>data[id]?.status==='blocked');
  const blockedReason=CHANNELS.map(([id])=>data[id]?.status==='blocked'?data[id].blockedReason:null).find(Boolean);

  const status=el('div','ad-board-state');
  status.textContent=(blocked?'일부 자료 확인 필요: '+(blockedReason||'원본에 아직 확인되지 않았어요.'):'저장된 참고 자료')+(updatedAt?' · 마지막 확인 '+dateTime(updatedAt)+' (한국시간)':' · 확인 시각 미확인');
  host.append(status);

  const tabs=el('div','ads-period-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','채널별 조회 기간');
  const periodBtns=PERIODS.map(([key,label])=>{
    const b=el('button','sub-tab'+(key===period?' active':''),label);b.type='button';b.onclick=()=>{period=key;draw();};return b;
  });
  periodBtns.forEach(b=>tabs.append(b));
  host.append(tabs);

  const body=el('div');
  host.append(body);

  function draw(){
    body.replaceChildren();
    periodBtns.forEach((b,i)=>{const active=PERIODS[i][0]===period;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    const periodName=PERIODS.find(p=>p[0]===period)[1];
    const note=el('div','ad-board-empty journal-proof');
    note.append(el('strong','',periodName+' 기준'),el('span','','원본에서 확인한 수치만 보여요.'),
      el('span','','통화와 구매 기준이 달라 전체 비용·매출을 합치지 않아요.'));
    body.append(note);
    const cards=el('div','metrics');
    for(const [id,label] of CHANNELS){
      const ch=data[id],p=ch?.[period];
      if(!p){const d=metric(label,'자료 없음','이 기간의 보고가 없어요. 쓴 돈이나 구매가 0이라는 뜻은 아니에요.');d.classList.add('is-muted');cards.append(d);continue;}
      const c=p.currency??ch.currency;
      const spend=observed(p.spend),revenue=observed(p.revenue),roas=observed(p.roas);
      const checks=storedList(ch.campaigns).filter(row=>typeof row?.on==='boolean');
      const state=checks.some(row=>row.on)?'기록에 켜진 캠페인 있음':checks.length?'기록에선 꺼짐':'켜짐·꺼짐 미확인';
      const d=metric(label,formatMoney(spend,c),'광고비');
      const detail=el('footer','ad-legacy-ref journal-proof');
      detail.append(el('span','ads-record-state',state),el('span','','광고에 잡힌 매출: '+formatMoney(revenue,c)));
      if(roas!==null)detail.append(el('span','','광고비 대비 매출: '+pct(roas)));
      d.append(detail);cards.append(d);
    }
    body.append(cards);

    const allCampaigns=CHANNELS.flatMap(([id,label])=>storedList(data[id]?.campaigns).map(c=>({...c,channelLabel:label})));
    if(allCampaigns.length){
      body.append(el('h3','','캠페인'));
      const wrap=el('div','tablewrap'),table=el('table','table'),thead=el('thead'),trh=el('tr');
      for(const h of ['채널','이름','상태','일예산','목표 광고비 대비 매출','진단'])trh.append(el('th','',h));
      thead.append(trh);table.append(thead);
      const tbody=el('tbody');
      for(const c of allCampaigns){
        const tr=el('tr');
        tr.append(el('td','',c.channelLabel),el('td','',c.name||''),el('td','',typeof c.on!=='boolean'?'기록 없음':c.on?'기록상 켜짐':'기록상 꺼짐'),el('td','',won(c.dailyBudget)),el('td','',pct(c.targetRoas)),el('td','',c.diagnosis||''));
        tbody.append(tr);
      }
      table.append(tbody);wrap.append(table);body.append(wrap);
    }

    const inflowRows=CHANNELS.flatMap(([id])=>storedList(data[id]?.topInflowRoutes30d));
    if(inflowRows.length){body.append(el('h3','','유입 경로(30일)'));body.append(inflowTable('경로',inflowRows));}

    const productRows=CHANNELS.flatMap(([id])=>storedList(data[id]?.topProducts30d));
    if(productRows.length){body.append(el('h3','','상품별 유입(30일)'));body.append(productsTable(productRows));}

    if(keywords?.length){body.append(el('h3','','키워드 통합'));body.append(keywordTable(keywords));}

    const decisions=CHANNELS.map(([id,label])=>data[id]?.decisions?[label,data[id].decisions]:null).filter(Boolean);
    if(decisions.length){
      body.append(el('h3','','이 기록에 남은 확인 메모'));
      for(const [label,text] of decisions){const p=el('p','note');p.textContent=label+' — '+text;body.append(p);}
    }
  }
  draw();
}

export function mountAdsHub(host){
  let closed=false,epoch=0,abort=null,unsubscribe=()=>{};
  const active=v=>!closed&&host.isConnected&&epoch===v;
  function message(text,retry,label){
    host.replaceChildren();
    const p=el('p','ad-board-empty',text);p.setAttribute('role','status');host.append(p);
    if(retry){const b=el('button','',label||'다시 불러오기');b.type='button';b.onclick=retry;host.append(b);}
  }
  async function begin(auth,user){
    const version=++epoch;abort?.abort();abort=null;
    if(!user?.uid){
      message('승인된 계정으로 로그인하면 채널별 비공개 숫자를 볼 수 있어요.',()=>{try{Promise.resolve(auth.signIn()).catch(()=>message('로그인 연결을 확인해 주세요.',()=>begin(auth,auth.current())));}catch(_){message('로그인 연결을 확인해 주세요.',()=>begin(auth,auth.current()));}},'로그인');
      return;
    }
    // 시험용 가짜 자료(QA 전용 · 화면 모양만 · 실제 자료 안 건드림): ?testads=1 일 때만, 로그인은 그대로 해야 보인다.
    const test=typeof window!=='undefined'&&window.__MMT_TEST_ADS__;
    if(test){renderCard(host,validated(test),Array.isArray(window.__MMT_TEST_ADS_KEYWORDS__)?window.__MMT_TEST_ADS_KEYWORDS__:null);return;}
    message('불러오는 중이에요.');
    const controller=new AbortController();abort=controller;const timer=setTimeout(()=>controller.abort(),10000);
    try{
      const url=await auth.dbUrl('hub/adsDaily/'+kstToday());
      if(!active(version)||auth.current()?.uid!==user.uid)return;
      const response=await fetch(url,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
      if(!active(version)||auth.current()?.uid!==user.uid)return;
      if(response.status===401||response.status===403){message('이 계정의 접근 권한을 확인해 주세요.');return;}
      if(!response.ok)throw Error('load');
      const raw=await response.json();
      if(!active(version)||auth.current()?.uid!==user.uid)return;
      if(raw==null){message('이 보드의 오늘 참고 자료는 아직 없어요. 구매 0건이나 광고 중단을 뜻하지 않아요. 위 ‘오늘 광고 보고와 할 일 보기’에서 어제 실적을 확인할 수 있어요.');return;}
      // 키워드 통합(hub/adsKeywords/<주>)은 아직 비어 있을 수 있음 — 없으면 조용히 생략(화면은 그대로 뜸).
      let keywords=null;
      try{
        const kurl=await auth.dbUrl('hub/adsKeywords/'+kstWeek());
        const kresp=await fetch(kurl,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
        if(kresp.ok){const kraw=await kresp.json();if(Array.isArray(kraw))keywords=kraw;}
      }catch(_){/* 키워드는 있으면 좋은 자료라 실패해도 전체 화면을 막지 않음 */}
      if(!active(version)||auth.current()?.uid!==user.uid)return;
      renderCard(host,validated(raw),keywords);
    }catch(_){if(active(version))message('불러오지 못했어요. 연결을 확인해 주세요.',()=>begin(auth,auth.current()));}
    finally{clearTimeout(timer);if(abort===controller)abort=null;}
  }
  import('./fbauth.js?v=access20261028').then(auth=>{if(closed||!host.isConnected)return;unsubscribe=auth.onAuth(user=>begin(auth,user));}).catch(()=>{if(!closed&&host.isConnected)message('로그인 연결을 확인해 주세요.');});
  return ()=>{closed=true;++epoch;abort?.abort();unsubscribe();host.replaceChildren();};
}
