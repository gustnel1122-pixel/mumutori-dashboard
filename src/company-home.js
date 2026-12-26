// 운영 홈 첫 화면 = 회사(2026-12-26). 부서 일곱 곳이 오늘 한 일과 막힌 일을 PC 프로그램이 5분마다 한 장(hub/companyToday/current)에 올린다. 여기서는 읽기만.
// 자료가 30분 넘게 안 오면 숨기지 않고 맨 위에 빨갛게 알린다.
const PATH='hub/companyToday/current', STALE_MIN=30, BUILD=globalThis.document?.body?.dataset.build||'';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>typeof v==='string'?v:Number(v).toLocaleString('ko-KR');
const day=v=>{const [,m,d]=String(v).slice(0,10).split('-');return `${+m}/${+d}`;};
const weekday=v=>'일월화수목금토'[new Date(v+'T12:00:00Z').getUTCDay()];
const clock=v=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit',hourCycle:'h23'}).format(new Date(v));
const link=v=>/^https:\/\/|^[a-z-]+\.html(#[\w-]+)?$/.test(v||'')?v:'';
export const staleMinutes=(doc,now)=>(now-Date.parse(doc.at))/6e4;
const BAD=['stuck','miss'], isBad=r=>BAD.includes(r.state), isEnd=r=>r.state==='done'||r.state==='part';
const nextText=(t,today)=>t.next?(t.next.day===today?'':weekday(t.next.day)+'요일 ')+t.next.at:'';
export function teamState(t,today){
  if(t.people)return {key:'people',text:'다희 님'};
  const bad=t.now.filter(isBad).length,end=t.now.filter(isEnd).length;
  if(bad)return {key:'bad',text:`${bad}개 막힘`};
  if(t.now.some(r=>r.state==='run'))return {key:'on',text:'일하는 중'};
  if(!t.now.length)return {key:'off',text:t.next?nextText(t,today)+' 출근':'오늘 쉼'};
  if(end===t.now.length)return {key:'end',text:'오늘 일 끝'};
  return end?{key:'on',text:`다음 일 ${nextText(t,today)}`}:{key:'off',text:`${nextText(t,today)} 출근`};
}
export function summary(doc){
  const say=(when,rows)=>{const n=k=>rows.filter(k).length,part=n(r=>r.state==='part'),bad=n(isBad),rest=[part&&`${part}개는 일부만 했`,bad&&`${bad}개는 막혔`].filter(Boolean);
    return `${when} 할 일 ${rows.length}개 중 ${n(r=>r.state==='done')}개를 끝냈${rest.length?'고 '+rest.join('고 '):''}어요.`;};
  const rows=doc.teams.flatMap(t=>t.now);
  return rows.some(r=>r.state!=='wait')?say('오늘',rows):'아직 출근 전이에요. '+say('어제',doc.teams.flatMap(t=>t.last));
}
const face=(id,size,alt='')=>`<img src="src/company/${esc(id)}.webp?v=${esc(BUILD)}" width="${size}" height="${size}" alt="${esc(alt)}">`;
// 답은 보고판 대화방에 쓴다(사장님 12/26 "답은어디다하는데?"). 누르면 그 말을 복사하고 보고판을 연다. 여기서 바로 일을 시키지는 않는다.
const say=(r,board)=>!r.say?'':board?`<a class="co-answer" data-word="${esc(r.say)}" href="${esc(board)}" target="_blank" rel="noopener">${esc(r.label||`"${r.say}" 답하기`)}</a>`:`<span class="co-say">보고판에 <b>${esc(r.say)}</b></span>`;
const minutes=r=>{const [h,m]=r.at.split(':');return h*60+ +m;}, byTime=(a,b)=>minutes(a)-minutes(b);
const WORD={done:'끝',part:'일부',stuck:'막힘',miss:'안 됨',run:'하는 중',wait:'예정'};
const shift=r=>`<li class="${esc(r.state)}"><time>${esc(r.at)}</time><b>${esc(r.name)}</b><span>${esc(r.line)}</span><i>${WORD[r.state]||''}</i></li>`;
function team(t,doc,open){
  const state=teamState(t,doc.day),today=[...t.now,...t.did].sort(byTime),started=today.some(r=>r.state!=='wait'),rows=started?today.filter(r=>r.state!=='wait'):[...t.last,...t.lastDid].sort(byTime);
  const rank=r=>isBad(r)?0:r.state==='part'?1:r.state==='run'?2:3;
  const top=rows.map((r,i)=>[r,i]).sort((a,b)=>rank(a[0])-rank(b[0])||b[1]-a[1]).slice(0,3).map(x=>x[0]);
  const sum=t.week.reduce((s,w)=>[s[0]+w[1],s[1]+w[2]],[0,0]);
  const n=t.num;
  return `<section class="co-team" id="team-${esc(t.id)}">
    <header>${face(t.face,56)}<div><h3>${esc(t.name)}</h3><p>${esc(t.job)}</p></div><em class="${state.key}">${esc(state.text)}</em></header>
    <div class="co-work">${t.people?'<p class="co-none">사람이 쓰는 편지라 자동으로 도는 일은 없어요</p>':`${started?'':`<h4>어제 한 일</h4>`}<ul>${top.map(r=>`<li class="${esc(r.state)}"><b>${esc(r.name)}</b><span>${esc(r.line)}</span></li>`).join('')||'<li><span>어제는 할 일이 없었어요</span></li>'}</ul>
      ${today.length?`<details data-team="${esc(t.id)}"${open?.has(t.id)?' open':''}><summary>오늘 일정 다 보기</summary><ol>${today.map(shift).join('')}</ol></details>`:''}`}</div>
    <div class="co-side">${n?`<p class="co-num${n.hot?' hot':''}"><span>${esc(n.t)}</span><b>${n.about&&n.v!=='0'?'<small>약</small> ':''}${num(n.v)}<small>${esc(n.u)}</small></b>${n.s?`<em>${esc(n.s)}</em>`:''}</p>`:''}
      ${sum[1]?`<div class="co-week" role="img" aria-label="지난 7일 할 일 ${sum[1]}개 중 ${sum[0]}개 끝냄">${t.week.map(([d,a,b])=>`<i title="${day(d)} ${b?`${b}개 중 ${a}개 끝냄`:'쉬는 날'}" class="${!b?'none':a===b?'':a?'some':'zero'}">${weekday(d)}</i>`).join('')}<span>${sum[0]}/${sum[1]}</span></div>`:''}
      ${t.links.length?`<p class="co-links">${t.links.map(([x,h])=>link(h)?`<a href="${esc(h)}">${esc(x)}</a>`:'').join('')}</p>`:''}</div>
  </section>`;
}
const list=(rows,cells)=>rows.length?`<ul class="ht-list">${rows.map(r=>`<li>${cells(r)}</li>`).join('')}</ul>`:'<p class="ht-none">없음</p>';
// Firebase는 빈 목록([])을 저장하지 않고 지운다. 비어 있던 칸을 다시 채워 넣고 그린다.
const filled=doc=>({...doc,asks:doc.asks||[],proposals:doc.proposals||[],home:{...doc.home,sales:doc.home.sales||[],best:doc.home.best||[],stock:{out:doc.home.stock?.out||[],soon:doc.home.stock?.soon||[]}},
  teams:doc.teams.map(t=>({...t,links:t.links||[],now:t.now||[],last:t.last||[],did:t.did||[],lastDid:t.lastDid||[],week:t.week||[]}))});
export function renderCompany(raw,now=Date.now(),open){
  const doc=filled(raw);
  const {sales,spend,stock,best}=doc.home,total=sales.reduce((s,r)=>s+r.won+(r.est||0),0),about=sales.some(r=>r.est)?'<em>약</em> ':'',stale=staleMinutes(doc,now)>STALE_MIN,month=+doc.home.month.slice(5);
  const [,m,d]=doc.day.split('-').map(Number),faces=Object.fromEntries(doc.teams.map(t=>[t.id,t]));
  return `<header class="co-head"><h1>${m}월 ${d}일 ${weekday(doc.day)}요일</h1><p>${esc(summary(doc))}</p><span class="${stale?'co-stale':''}">${stale?`자료가 멈췄어요. 마지막 ${doc.day===new Date(now+324e5).toISOString().slice(0,10)?'':day(doc.at)+' '}`:''}${clock(doc.at)}${stale?'':' 기준'}</span>${link(doc.board)?`<a class="co-talk" href="${esc(doc.board)}" target="_blank" rel="noopener">총괄에게 말하기</a>`:''}</header>
  <nav class="co-floor" aria-label="부서">${doc.teams.map(t=>{const s=teamState(t,doc.day);return `<a href="#team-${esc(t.id)}" class="${s.key}">${face(t.face,104)}<b>${esc(t.name)}</b><span>${esc(s.text)}</span></a>`;}).join('')}</nav>
  <div class="co-top">
    <section class="co-asks"><h2>사장님 결재함<small>${doc.asks.length}건</small></h2>${link(doc.board)&&doc.asks.some(a=>a.say)?'<p class="co-how">답하기를 누르면 말이 복사되고 보고판이 열려요. 대화 칸에 붙여 넣고 보내면 돼요.</p>':''}${doc.asks.length?`<ol>${doc.asks.map(a=>`<li><b>${esc(a.text)}</b><p>${esc(a.why)}</p><div>${link(a.link)?`<a href="${esc(a.link)}" target="_blank" rel="noopener">보기</a>`:''}${link(a.href)?`<a href="${esc(a.href)}">열기</a>`:''}${say(a,link(doc.board))}</div></li>`).join('')}</ol>`:'<p class="ht-none">없음</p>'}</section>
    <section class="co-money"><h2>${month}월 매출</h2><p class="ht-big">${about}${num(total)}<em>원</em></p>
      <ul>${sales.map(r=>`<li><span>${esc(r.name)}<small>${r.est?`${day(r.through)} 뒤는 팔린 개수로 셈`:day(r.through)+'까지'}</small></span><b>${r.est?'약 ':''}${num(r.won+(r.est||0))}원</b></li>`).join('')}</ul>
      <h2>${month}월 쓴 돈</h2><p class="ht-big">${num(spend.r.amountKrw)}<em>원</em></p><small>${day(doc.home.spendThrough)}까지 장부에 적힌 것</small></section>
  </div>
  <h2 class="co-title">부서</h2><div class="co-teams">${doc.teams.map(t=>team(t,doc,open)).join('')}</div>
  <section class="co-props"><h2 class="co-title">올라온 제안<small>2주 안에 올라온 것</small></h2>${doc.proposals.length?`<ul>${doc.proposals.map(p=>`<li>${faces[p.team]?face(faces[p.team].face,40,faces[p.team].name):''}<div><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div><time>${day(p.day)}</time><div class="co-do">${link(p.link)?`<a href="${esc(p.link)}" target="_blank" rel="noopener">보기</a>`:''}${say(p,link(doc.board))}</div></li>`).join('')}</ul>`:'<p class="ht-none">없음</p>'}</section>
  <div class="ht-grid co-stock">
    <section class="ht-card" id="co-stock"><h2>품절<small>5개 이하, 한 달 판매순</small></h2>${list(stock.out,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b class="${r.left?'':'zero'}">${num(r.left)}개</b>`)}
      <h2 class="ht-second">곧 품절<small>2주 안</small></h2>${list(stock.soon,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b>${num(r.left)}개</b>`)}</section>
    <section class="ht-card"><h2>일주일 많이 팔린 것<small>${day(doc.home.soldThrough)}까지, 매장과 온라인</small></h2>${list(best.slice(0,10),r=>`<span>${esc(r.name)}</span><small>남은 것 ${num(r.left)}개</small><b>${num(r.sold)}개</b>`)}</section>
  </div>`;
}
export function mountCompany(host){
  let closed=false,off=()=>{},auth=null,timer=0,last='';
  const say=(text,action)=>{last='';host.innerHTML=`<p class="ht-none" role="status">${esc(text)}</p>`;if(action){const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='구글 로그인';b.onclick=()=>auth.signIn().catch(()=>say('로그인하지 못했어요. 다시 눌러 주세요.',true));host.append(b);}};
  async function load(){
    try{
      const url=await auth.dbUrl(PATH);if(closed)return;
      const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(closed)return;
      if(r.status===401||r.status===403){say('이 계정으로는 볼 수 없어요. 운영홈에 등록된 계정으로 로그인해 주세요.',true);return;}
      const doc=r.ok?await r.json():null;if(closed)return;
      if(doc?.version!==1){if(!last)say('오늘 자료를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.');return;}
      const open=new Set([...host.querySelectorAll('details[open]')].map(x=>x.dataset.team)),html=renderCompany(doc,Date.now(),open);
      if(html!==last){last=html;host.innerHTML=html;}
    }catch{if(!closed&&!last)say('오늘 자료를 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.');}
  }
  const copy=e=>{const a=e.target.closest?.('[data-word]');if(a)navigator.clipboard?.writeText(a.dataset.word).then(()=>{a.textContent='복사했어요';last='';}).catch(()=>{});};
  host.addEventListener('click',copy);
  const again=()=>{if(!document.hidden&&auth?.current())load();};
  document.addEventListener('visibilitychange',again);timer=setInterval(again,60000);
  import('./fbauth.js?v=access20261028').then(a=>{if(closed)return;auth=a;off=a.onAuth(u=>{if(closed)return;u?load():say('로그인하면 회사가 보여요.',true);});}).catch(()=>say('로그인 도구를 불러오지 못했어요. 새로고침해 주세요.'));
  return ()=>{closed=true;off();clearInterval(timer);host.removeEventListener('click',copy);document.removeEventListener('visibilitychange',again);};
}
