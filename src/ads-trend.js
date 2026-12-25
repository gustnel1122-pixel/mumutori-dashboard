// 트렌드 → 광고 칸(광고 페이지) — 읽기만. hub/trendDaily/<날짜> · hub/adsAutoAdd/<날짜> (사장님 구글 로그인 전용 hub 칸, ads-private.js와 같은 길).
// 이 칸에는 원 단위 금액을 두지 않는다(검색 수만). 쓰기는 하지 않는다.
import { kstToday } from './ads-private.js';

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n;}

// Firebase는 빈 배열을 지우고, 구멍 난 배열은 객체로 돌려준다.
export const list=v=>(Array.isArray(v)?v:v&&typeof v==='object'?Object.values(v):[]).filter(x=>x!=null);
export function lastDays(today,n=7){
  const base=Date.parse(today+'T00:00:00Z');
  return Array.from({length:n},(_,i)=>new Date(base-i*86400e3).toISOString().slice(0,10));
}
const number=v=>v!=null&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const shown=v=>number(v)!=null?number(v).toLocaleString('ko-KR'):(v?String(v):'미확인');
export function monthlyText(row){
  const pc=number(row?.monthlyPc),mobile=number(row?.monthlyMobile);
  if(pc!=null&&mobile!=null)return (pc+mobile).toLocaleString('ko-KR');
  if(row?.monthlyPc==null&&row?.monthlyMobile==null)return '미확인';
  return 'PC '+shown(row.monthlyPc)+' · 폰 '+shown(row.monthlyMobile);
}
// 자유 글(까닭·메모)에 금액이 섞여 와도 화면에는 내지 않는다. 검색어 자체는 바꾸지 않는다.
export const noMoney=v=>String(v??'').replace(/(₩\s*[\d,]+|\d[\d,.]*\s*(?:억|만|천)?(?:\s*\d+\s*(?:만|천))?\s*원)/g,'(금액 가림)');
export const intentLabel=v=>({shopping:'사려는 말',info:'알아보려는 말',mixed:'둘 다'})[v]||'미확인';
export const confidenceLabel=v=>({high:'확신 높음',medium:'확신 중간',low:'확신 낮음'})[v]||'확신 미확인';
export const statusLabel=v=>({registered:'등록됨',paused:'등록 · 꺼짐',none:'아직 없음'})[v]||'미확인';
const competitionLabel=v=>({high:'높음',mid:'중간',medium:'중간',low:'낮음'})[String(v).toLowerCase()]||(v!=null&&v!==''?String(v):'미확인');
const md=date=>{const m=/^\d{4}-(\d\d)-(\d\d)$/.exec(date||'');return m?Number(m[1])+'/'+Number(m[2]):String(date||'');};

function block(title,sub){
  const s=el('section','panel trend-panel'),head=el('div','panelhead'),body=el('div','panelbody');
  head.append(el('h3','',title));if(sub)head.append(el('small','muted',sub));
  s.append(head,body);return [s,body];
}
const none=text=>el('p','trend-none',text);

function watchTable(rows){
  const table=el('table','table trend-table'),thead=el('thead'),trh=el('tr');
  const heads=['말','월 검색','경쟁','뜻','상품','광고'];
  for(const h of heads)trh.append(el('th','',h));
  thead.append(trh);table.append(thead);
  const tbody=el('tbody');
  rows.forEach((r,i)=>{
    const tr=el('tr');
    const word=el('td','trend-word');word.append(el('span','trend-rank',i+1),el('b','',r.keyword||''));
    const product=el('td');
    if(r.product?.name){product.append(el('span','',r.product.name),el('small','muted',' '+confidenceLabel(r.product.confidence)));}
    else product.textContent='연결 없음';
    const status=el('td');status.append(el('span','badge'+(r.adStatus==='registered'?' green':r.adStatus==='paused'?' amber':''),statusLabel(r.adStatus)));
    const cells=[word,el('td','',monthlyText(r)),el('td','',competitionLabel(r.competition)),el('td','',intentLabel(r.intent)),product,status];
    cells.forEach((td,j)=>{td.dataset.label=heads[j];tr.append(td);});
    tbody.append(tr);
  });
  table.append(tbody);
  const wrap=el('div','tablewrap');wrap.append(table);return wrap;
}

function chips(words){
  const ul=el('ul','trend-chips');
  for(const w of words)ul.append(el('li','',typeof w==='string'?w:w?.keyword||''));
  return ul;
}
function reasonList(items,key){
  const ul=el('ul','trend-reasons');
  for(const it of items){
    const li=el('li');li.append(el('b','',it[key]||''));
    const why=[it.group,noMoney(it.reason)].filter(Boolean).join(' · ');
    if(why)li.append(el('span','muted',why));
    ul.append(li);
  }
  return ul;
}

// days: 최신 날짜부터 [{date, data|null}]
export function renderTrend(host,{today,trend}){
  host.replaceChildren(el('h2','trend-title','오늘 뜨는 말'));
  const waiting='오늘 조사 전(10:15 뒤 생김)';
  const watch=list(trend?.watchlist).slice(0,10);

  const [top,topBody]=block('위 10',md(today));
  if(watch.length)topBody.append(watchTable(watch));else topBody.append(none(trend?'오늘 뜨는 말이 없어요.':waiting));
  const season=list(trend?.season),excluded=list(trend?.excluded);
  if(season.length||excluded.length){
    const d=el('details','trend-more');d.append(el('summary','',`시즌 말 ${season.length} · 뺀 말 ${excluded.length}`));
    if(season.length){
      const ul=el('ul','trend-reasons');
      for(const s of season){const li=el('li');li.append(el('b','',s.word||''),el('span','muted',[s.delta!=null?'최근 2주 '+(number(s.delta)!=null?(number(s.delta)>0?'+':'')+number(s.delta)+'%':s.delta):'',noMoney(s.note)].filter(Boolean).join(' · ')));ul.append(li);}
      d.append(el('h4','','시즌 말'),ul);
    }
    if(excluded.length)d.append(el('h4','','뺀 말'),reasonList(excluded,'word'));
    topBody.append(d);
  }
  host.append(top);

  const pair=el('div','trend-pair');
  for(const [title,sub,key] of [['광고 후보','사려는 말','adCandidates'],['콘텐츠 후보','인스타 · 블로그 글감','contentCandidates']]){
    const [s,body]=block(title,sub),words=list(trend?.[key]);
    body.append(words.length?chips(words):none(trend?'없어요.':waiting));pair.append(s);
  }
  host.append(pair);
}

export function mountAdsTrend(host){
  let closed=false,epoch=0,abort=null,unsubscribe=()=>{};
  const active=v=>!closed&&host.isConnected&&epoch===v;
  function message(text,retry){
    host.replaceChildren(el('h2','trend-title','오늘 뜨는 말'));
    const p=el('p','note',text);p.setAttribute('role','status');host.append(p);
    if(retry){const b=el('button','','다시 불러오기');b.type='button';b.onclick=retry;host.append(b);}
  }
  async function begin(auth,user){
    const version=++epoch;abort?.abort();abort=null;
    // 로그인 버튼은 위 광고 칸에 이미 있다.
    if(!user?.uid){message('로그인하면 보여요.');return;}
    message('불러오는 중이에요.');
    const controller=new AbortController();abort=controller;const timer=setTimeout(()=>controller.abort(),10000);
    const read=async path=>{
      const url=await auth.dbUrl(path);
      const response=await fetch(url,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
      if(!response.ok)throw Object.assign(Error('load'),{status:response.status});
      return response.json();
    };
    try{
      const [now,before]=lastDays(kstToday(),2);
      let today=now,trend=await read('hub/trendDaily/'+now);
      if(!trend){today=before;trend=await read('hub/trendDaily/'+before);}   // 오늘 조사(10:15) 전에는 어제 것
      if(!active(version)||auth.current()?.uid!==user.uid)return;
      renderTrend(host,{today,trend});
    }catch(e){
      if(!active(version))return;
      if(e.status===401||e.status===403)message('이 계정의 접근 권한을 확인해 주세요.');
      else message('불러오지 못했어요. 연결을 확인해 주세요.',()=>begin(auth,auth.current()));
    }
    finally{clearTimeout(timer);if(abort===controller)abort=null;}
  }
  import('./fbauth.js?v=access20261028').then(auth=>{if(closed||!host.isConnected)return;unsubscribe=auth.onAuth(user=>begin(auth,user));}).catch(()=>{if(!closed&&host.isConnected)message('로그인 연결을 확인해 주세요.');});
  return ()=>{closed=true;++epoch;abort?.abort();unsubscribe();host.replaceChildren();};
}
