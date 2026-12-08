// 운영 홈 '무무토리 언급' 칸 — 남이 우리를 말한 글을 모은 날짜별로 보여 준다. 읽기만(hub/mentions, 사장님 구글 로그인 전용).
// 모으기 · 판정은 PC 루틴(매일 10:20)이 한다. 글쓴이 이름 · 아이디는 자료에 없다.
// home-ops.js와 같은 방식: 로그인 뒤 읽고, ERP가 홈을 다시 그릴 때마다 #home-mentions 에 다시 넣는다.
import { onAuth, dbUrl } from './fbauth.js?v=access20261028';

const TONE={'좋음':'good','아쉬움':'bad','그냥':'plain'};
export const kstDay=(now=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now);
const md=day=>{const m=/^\d{4}-(\d\d)(?:-(\d\d))?$/.exec(day||'');return !m?'날짜 모름':m[2]?Number(m[1])+'/'+Number(m[2]):Number(m[1])+'월';};

// 모은 날 최신 순 · 같은 날 안에서는 아쉬움 먼저, 그다음 글 날짜 최신 순
export function groupByDay(items){
  const rows=Object.values(items||{}).filter(r=>r&&typeof r.summary==='string'&&/^https:\/\//.test(r.link||''));
  const days=new Map();
  for(const r of rows){const d=r.foundAt||'';if(!days.has(d))days.set(d,[]);days.get(d).push(r);}
  return [...days].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,list])=>[day,list.sort((a,b)=>
    (b.verdict==='아쉬움')-(a.verdict==='아쉬움')||String(b.date).localeCompare(String(a.date)))]);
}

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n;}
function outLink(href,text,cls){const a=el('a',cls,text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;}

function dayBlock(day,rows,today){
  const box=el('div','mention-day');
  box.append(el('h3','',(day===today?'오늘 ':'')+md(day)+' 모음 · '+rows.length+'개'));
  const ul=el('ul','mention-list');
  for(const r of rows){
    const li=el('li','mention-row mention-'+(TONE[r.verdict]||'plain'));
    const meta=el('span','mention-meta',md(r.date)+' · '+(r.place||''));
    li.append(el('span','mention-tag',r.verdict||'그냥'),meta,el('span','mention-text',r.summary),outLink(r.link,'글 보기 ↗','mention-open'));
    ul.append(li);
  }
  box.append(ul);return box;
}

function weeklyLine(today){
  const monday=new Date(today+'T00:00:00Z').getUTCDay()===1;
  const p=el('p','mention-weekly'+(monday?' mention-weekly-due':''));
  p.append(el('b','',monday?'오늘(월) 눈으로 볼 곳':'월요일에 눈으로 볼 곳'));
  const q=encodeURIComponent('무무토리');
  for(const [name,url] of [['인스타 태그','https://www.instagram.com/explore/tags/'+q+'/'],['유튜브','https://www.youtube.com/results?search_query='+q],
    ['지도 리뷰','https://map.naver.com/p/search/'+q],['X','https://x.com/search?q='+q]])p.append(outLink(url,name));
  return p;
}

export function draw(body,data,today=kstDay()){
  body.replaceChildren();
  const status=data?.status;
  if(status?.checkedAt){
    const failed=Array.isArray(status.failed)&&status.failed.length?' · 못 읽은 곳: '+status.failed.join(', '):'';
    body.append(el('p','mention-status','마지막 확인 '+md(status.checkedAt.slice(0,10))+' '+status.checkedAt.slice(11,16)+failed));
  }
  const days=groupByDay(data?.items);
  if(!days.length)body.append(el('p','mention-status','아직 모은 글이 없어요.'));
  for(const [day,rows] of days.slice(0,3))body.append(dayBlock(day,rows,today));
  if(days.length>3){
    const more=el('details','mention-more');more.append(el('summary','','지난 날 '+(days.length-3)+'일 더 보기'));
    for(const [day,rows] of days.slice(3))more.append(dayBlock(day,rows,today));
    body.append(more);
  }
  body.append(weeklyLine(today));
}

let data=null,message='로그인하면 보여요.',version=0;
function render(){
  const body=document.getElementById('home-mentions-body');
  if(!body||body.dataset.v===String(version))return;
  body.dataset.v=String(version);
  if(data)draw(body,data);else body.replaceChildren(el('p','mention-status',message));
}
// 언급 알림으로 들어오면(#home-mentions) 칸이 그려진 뒤 거기로 내린다. 위쪽 칸들이 늦게 채워지므로 한 번 더 맞춘다.
let wanted=false,until=0;
function jump(){
  if(!wanted||Date.now()>until)return;
  document.getElementById('home-mentions')?.scrollIntoView({block:'start'});
}
function goToPanel(){wanted=true;until=Date.now()+8000;for(const ms of [0,600,1500,3000])setTimeout(jump,ms);}
function show(next,text){data=next;message=text;version+=1;render();jump();}

async function load(){
  try{
    const r=await fetch(await dbUrl('hub/mentions'),{method:'GET',cache:'no-store'});
    if(!r.ok)return show(null,'불러오지 못했어요.');
    show((await r.json())||{},'');
  }catch(_){show(null,'불러오지 못했어요.');}
}

if(typeof document!=='undefined'){
  onAuth(user=>{if(user)load();else show(null,'로그인하면 보여요.');});
  new MutationObserver(render).observe(document.getElementById('root'),{childList:true,subtree:true});
  render();
  // 손님이 직접 움직이면 더는 끌어내리지 않는다
  for(const type of ['touchstart','wheel','keydown','pointerdown'])addEventListener(type,()=>{wanted=false;},{passive:true});
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type!=='SHOW_MENTIONS')return;event.ports[0]?.postMessage('ok');goToPanel();load();});
  navigator.serviceWorker?.startMessages?.();
  if(location.hash==='#home-mentions')goToPanel();
}
