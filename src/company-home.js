// 운영 홈 첫 화면 = 회사(2026-12-26). 부서 일곱 곳이 오늘 한 일과 막힌 일을 PC 프로그램이 5분마다 한 장(hub/companyToday/current)에 올린다.
// 결재함과 제안함은 여기서 바로 누른다(사장님 12/26). 고른 답 한 줄만 hub/companyAnswers에 저장되고, PC의 총괄이 읽고 판단한다.
// 자료가 30분 넘게 안 오면 숨기지 않고 맨 위에 빨갛게 알린다.
import {lineList} from './insight.js';
const PATH='hub/companyToday/current', ANSWERS='hub/companyAnswers', STALE_MIN=30, BUILD=globalThis.document?.body?.dataset.build||'';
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
// 그 줄이 생긴 뒤에 누른 마지막 답. 다시 여쭌 줄(since가 새로움)은 다시 비어 보인다.
export const answersFor=(all,rows)=>Object.fromEntries(rows.flatMap(r=>{const a=Object.values(all||{}).filter(a=>a?.ask===r.id&&a.at>(r.since||0)).sort((x,y)=>y.at-x.at)[0];return a?[[r.id,a]]:[];}));
// 다시 여쭌 줄에는 지난번에 쓰신 말과 총괄 답을 사흘 동안 같이 보여 준다. 답만 하고 사라지면 읽었는지 알 수 없다(사장님 12/26 "너가 언제 어떻게 보는거야?").
export const pastFor=(all,rows)=>Object.fromEntries(rows.flatMap(r=>{const a=Object.values(all||{}).filter(a=>a?.reply&&(a.ask===r.id?a.at<=(r.since||0):r.was&&a.ask===r.was)&&a.at>(r.since||a.at)-2592e5).sort((x,y)=>y.at-x.at)[0];return a?[[r.id,a]]:[];}));
// 끝나서 빠진 줄에 쓰신 말과 총괄 답은 이틀 동안 결재함 아래에 남긴다. 줄이 빠지면 답도 같이 사라져 볼 자리가 없었다(12/26 파워링크, 부모님 주문).
export const doneFor=(all,rows,now)=>{const here=new Set(rows.flatMap(r=>[r.id,r.was])),last={};Object.values(all||{}).filter(a=>a?.reply&&a.title&&!here.has(a.ask)&&a.at>now-1728e5).sort((x,y)=>x.at-y.at).forEach(a=>{last[a.ask]=a;});return Object.values(last).sort((x,y)=>y.at-x.at);};
const doneList=(rows,open)=>rows.length?`<details class="co-done" data-team="done"${open?.has('done')?' open':''}><summary>총괄이 답한 것 ${rows.length}건</summary><ul>${rows.map(a=>`<li><small>${esc(a.title)}</small><b>${esc(a.text)}</b><span>총괄: ${esc(a.reply)}</span></li>`).join('')}</ul></details>`:'';
export function replyText(option,got){return [option.say,option.use&&got.map(([l,v])=>`${l} ${v}`).join(', ')].filter(Boolean).join(', ').slice(0,200);}
// 고를 말이 마땅치 않을 때 어느 줄에서나 직접 쓴다(사장님 12/26). 맨 아래 한 줄은 아무 말이나 남기는 칸이다.
const TALK={id:'talk',text:'총괄에게 하실 말',options:[],fields:[]};
const status=a=>a.reply?`총괄: ${esc(a.reply)}`:a.seen?`총괄이 ${clock(a.seen)}에 읽었어요`:`${clock(a.at)}에 보냈어요`;
function reply(r,a,ui,past){
  const again=ui?.redo.has(r.id),talk=r===TALK,open=talk||ui?.free.has(r.id);
  if(a&&!again)return `<p class="co-sent"><b>${esc(a.text)}</b><span>${status(a)}</span><button type="button" data-again>${talk?'또 쓰기':'고쳐 답하기'}</button></p>`;
  return `${past?`<p class="co-was"><b>${esc(past.text)}</b><span>총괄: ${esc(past.reply)}</span></p>`:''}${r.fields.length?`<fieldset class="co-in"><legend>${esc(r.text||r.title)}</legend>${r.fields.map(f=>`<label class="${f.type==='text'?'long':''}">${esc(f.label)}<input type="text" ${f.type==='text'?'autocapitalize="none" maxlength="60"':'inputmode="decimal" maxlength="5"'} data-f="${esc(r.id)}.${esc(f.id)}" placeholder="${esc(f.hint)}"></label>`).join('')}</fieldset>`:''}${r.options.map((o,i)=>`<button type="button" class="co-pick${i?'':' main'}" data-pick="${esc(o.id)}">${esc(o.label)}</button>`).join('')}${talk?'':`<button type="button" class="co-free" data-free aria-expanded="${!!open}">직접 쓰기</button>`}${open?`<span class="co-say"><textarea data-f="${esc(r.id)}.say" rows="2" maxlength="500" aria-label="${esc(r.text||r.title)} 직접 쓰기"></textarea><button type="button" class="co-pick main" data-pick="say">보내기</button></span>`:''}<span class="co-note" role="alert"></span>`;
}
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
// 손님과 광고(사장님 12/26 11:03): 어제까지의 손님 수와 알게 된 것 세 줄. 나머지는 광고 화면에.
const look=v=>v?`<section class="co-look" id="co-look"><h2 class="co-title">손님과 광고<a href="ads.html">다 보기</a></h2><div><ul class="iv-nums"><li><span>${day(v.through)} 온 손님</span><b>${num(v.yday)}<em>명</em></b></li><li><span>7일 방문</span><b>${num(v.free)}<em>번</em></b><small>그 전 ${num(v.freePrev)}번, 광고 뺌</small></li><li><span>7일 주문</span><b>${num(v.orders)}<em>건</em></b><small>그 전 ${num(v.ordersPrev)}건</small></li></ul>${lineList(v.lines||[])}${v.change?`<p class="co-change"><b>${esc(v.change.t)}</b> ${esc(v.change.why)}</p>`:''}</div></section>`:'';
// Firebase는 빈 목록([])을 저장하지 않고 지운다. 비어 있던 칸을 다시 채워 넣고 그린다.
const choice=r=>({...r,options:r.options||[],fields:r.fields||[]});
const filled=doc=>({...doc,asks:(doc.asks||[]).map(choice),proposals:(doc.proposals||[]).map(choice),home:{...doc.home,sales:doc.home.sales||[],best:doc.home.best||[],stock:{out:doc.home.stock?.out||[],soon:doc.home.stock?.soon||[]}},
  teams:doc.teams.map(t=>({...t,links:t.links||[],now:t.now||[],last:t.last||[],did:t.did||[],lastDid:t.lastDid||[],week:t.week||[]}))});
export function renderCompany(raw,now=Date.now(),open,all,ui){
  const doc=filled(raw),got=answersFor(all,[...doc.asks,...doc.proposals,TALK]),was=pastFor(all,[...doc.asks,...doc.proposals]),answer=r=>reply(r,got[r.id],ui,was[r.id]),wide=a=>was[a.id]||a.fields.length||a.goods?.length||got[a.id]||ui?.free.has(a.id)||ui?.redo.has(a.id),left=doc.asks.filter(a=>!got[a.id]).length;
  const {sales,spend,stock,best}=doc.home,total=sales.reduce((s,r)=>s+r.won+(r.est||0),0),about=sales.some(r=>r.est)?'<em>약</em> ':'',stale=staleMinutes(doc,now)>STALE_MIN,month=+doc.home.month.slice(5);
  const [,m,d]=doc.day.split('-').map(Number),faces=Object.fromEntries(doc.teams.map(t=>[t.id,t]));
  return `<header class="co-head"><h1>${m}월 ${d}일 ${weekday(doc.day)}요일</h1><p>${esc(summary(doc))}</p><span class="${stale?'co-stale':''}">${stale?`자료가 멈췄어요. 마지막 ${doc.day===new Date(now+324e5).toISOString().slice(0,10)?'':day(doc.at)+' '}`:''}${clock(doc.at)}${stale?'':' 기준'}</span>${link(doc.board)?`<a class="co-talk" href="${esc(doc.board)}" target="_blank" rel="noopener">보고판 열기</a>`:''}</header>
  <nav class="co-floor" aria-label="부서">${doc.teams.map(t=>{const s=teamState(t,doc.day);return `<a href="#team-${esc(t.id)}" class="${s.key}">${face(t.face,104)}<b>${esc(t.name)}</b><span>${esc(s.text)}</span></a>`;}).join('')}</nav>
  <div class="co-top">
    <section class="co-asks"><h2>사장님 결재함<small>${left}건</small></h2><ol>${doc.asks.map(a=>`<li data-ask="${esc(a.id)}" class="${wide(a)?'wide':''}"><b>${esc(a.text)}</b><p>${esc(a.why)}</p>${a.goods?.length?`<p class="co-goods">${a.goods.map(g=>`<span class="${g.left<g.qty?'short':''}">${esc(g.name)} <b>${num(g.qty)}</b>${g.left<g.qty?` 매장에 ${num(g.left)}개뿐`:''}</span>`).join('')}</p>`:''}<div>${answer(a)}${link(a.link)?`<a href="${esc(a.link)}" target="_blank" rel="noopener">${esc(a.linkLabel||'보기')}</a>`:''}${link(a.href)?`<a href="${esc(a.href)}">열기</a>`:''}</div></li>`).join('')}<li data-ask="talk" class="wide"><b>${TALK.text}</b><div>${answer(TALK)}</div></li></ol>${doneList(doneFor(all,[...doc.asks,...doc.proposals,TALK],now),open)}</section>
    <section class="co-money"><h2>${month}월 매출</h2><p class="ht-big">${about}${num(total)}<em>원</em></p>
      <ul>${sales.map(r=>`<li><span>${esc(r.name)}<small>${r.est?`${day(r.through)} 뒤는 팔린 개수로 셈`:day(r.through)+'까지'}</small></span><b>${r.est?'약 ':''}${num(r.won+(r.est||0))}원</b></li>`).join('')}</ul>
      <h2>${month}월 쓴 돈</h2><p class="ht-big">${num(spend.r.amountKrw)}<em>원</em></p><small>${day(doc.home.spendThrough)}까지 장부에 적힌 것</small></section>
  </div>
  ${look(doc.look)}
  <h2 class="co-title">부서</h2><div class="co-teams">${doc.teams.map(t=>team(t,doc,open)).join('')}</div>
  <section class="co-props"><h2 class="co-title">올라온 제안<small>2주 안에 올라온 것</small></h2>${doc.proposals.length?`<ul>${doc.proposals.map(p=>`<li data-ask="${esc(p.id)}">${faces[p.team]?face(faces[p.team].face,40,faces[p.team].name):''}<div><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div><time>${day(p.day)}</time><div class="co-do">${link(p.link)?`<a href="${esc(p.link)}" target="_blank" rel="noopener">보기</a>`:''}${answer(p)}</div></li>`).join('')}</ul>`:'<p class="ht-none">없음</p>'}</section>
  <div class="ht-grid co-stock">
    <section class="ht-card" id="co-stock"><h2>품절<small>5개 이하, 한 달 판매순</small></h2>${list(stock.out,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b class="${r.left?'':'zero'}">${num(r.left)}개</b>`)}
      <h2 class="ht-second">곧 품절<small>2주 안</small></h2>${list(stock.soon,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b>${num(r.left)}개</b>`)}</section>
    <section class="ht-card"><h2>일주일 많이 팔린 것<small>${day(doc.home.soldThrough)}까지, 매장과 온라인</small></h2>${list(best.slice(0,10),r=>`<span>${esc(r.name)}</span><small>남은 것 ${num(r.left)}개</small><b>${num(r.sold)}개</b>`)}</section>
  </div>`;
}
export function mountCompany(host){
  let closed=false,off=()=>{},auth=null,timer=0,last='',doc=null,all=null;
  const ui={redo:new Set(),free:new Set()};
  const say=(text,action)=>{last='';doc=null;host.innerHTML=`<p class="ht-none" role="status">${esc(text)}</p>`;if(action){const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='구글 로그인';b.onclick=()=>auth.signIn().catch(()=>say('로그인하지 못했어요. 다시 눌러 주세요.',true));host.append(b);}};
  const read=async(path,query='')=>fetch(await auth.dbUrl(path)+query,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  // 숫자를 적는 중에는 화면을 갈아 끼우지 않는다. 적어 둔 숫자는 새로 그린 뒤에도 남긴다.
  function draw(now){
    if(!doc||(!now&&document.activeElement?.matches?.('[data-f]')&&host.contains(document.activeElement)))return;
    const open=new Set([...host.querySelectorAll('details[open]')].map(x=>x.dataset.team)),typed=new Map([...host.querySelectorAll('[data-f]')].map(x=>[x.dataset.f,x.value])),html=renderCompany(doc,Date.now(),open,all,ui);
    if(html===last)return;
    last=html;host.innerHTML=html;host.querySelectorAll('[data-f]').forEach(x=>{x.value=typed.get(x.dataset.f)||'';});
  }
  async function load(){
    try{
      const [r,a]=await Promise.all([read(PATH),read(ANSWERS,'&orderBy=%22%24key%22&limitToLast=60').catch(()=>null)]);if(closed)return;
      if(r.status===401||r.status===403){say('이 계정으로는 볼 수 없어요. 운영홈에 등록된 계정으로 로그인해 주세요.',true);return;}
      const next=r.ok?await r.json():null;if(a?.ok)all=await a.json();if(closed)return;
      if(next?.version!==1){if(!last)say('오늘 자료를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.');return;}
      doc=next;draw();
    }catch{if(!closed&&!last)say('오늘 자료를 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.');}
  }
  async function pick(button){
    const li=button.closest('[data-ask]'),{asks,proposals}=filled(doc),r=[...asks,...proposals,TALK].find(x=>x.id===li.dataset.ask),o=button.dataset.pick==='say'?{id:'say',use:true}:r?.options.find(x=>x.id===button.dataset.pick),me=auth?.current();if(!o||!me)return;
    const note=t=>{li.querySelector('.co-note').textContent=t;},busy=v=>li.querySelectorAll('button,input,textarea').forEach(x=>{x.disabled=v;});
    const got=r.fields.map(f=>[f.label,li.querySelector(`[data-f="${r.id}.${f.id}"]`).value.trim()]).filter(([,v])=>v);
    if(o.use&&o.id!=='say'&&!got.length){note(r.fields[0].type==='text'?`${r.fields[0].label}를 적어 주세요`:'숫자를 적어 주세요');li.querySelector('[data-f]').focus();return;}
    let text=replyText(o,got);
    if(o.id==='say'){const box=li.querySelector('textarea'),v=box.value.trim();if(!v){note('하실 말을 적어 주세요');box.focus();return;}text=[text,v].filter(Boolean).join(' / ');}
    busy(true);note('보내는 중');
    try{
      const key='a'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
      const res=await fetch(await auth.dbUrl(`${ANSWERS}/${key}`),{method:'PUT',credentials:'omit',referrerPolicy:'no-referrer',body:JSON.stringify({ask:r.id,title:r.title||r.text,pick:o.id,text,at:{'.sv':'timestamp'},uid:me.uid,email:me.email})});
      if(!res.ok)throw Error(String(res.status));
      all={...all,[key]:await res.json()};ui.redo.delete(r.id);ui.free.delete(r.id);li.querySelectorAll('[data-f]').forEach(x=>{x.value='';});draw(true);
    }catch{busy(false);note('보내지 못했어요. 다시 눌러 주세요.');}
  }
  const click=e=>{const b=e.target.closest?.('button');if(!b||b.disabled)return;if('pick' in b.dataset)pick(b);else{const id=b.closest('[data-ask]')?.dataset.ask;if('again' in b.dataset){ui.redo.add(id);draw(true);}else if('free' in b.dataset){ui.free.has(id)?ui.free.delete(id):ui.free.add(id);draw(true);if(ui.free.has(id))host.querySelector(`[data-f="${id}.say"]`).focus();}}};
  const input=e=>{if(e.target.matches('[data-f][inputmode=decimal]'))e.target.value=e.target.value.replace(/[^0-9.]/g,'');};
  host.addEventListener('click',click);host.addEventListener('input',input);
  const again=()=>{if(!document.hidden&&auth?.current())load();};
  document.addEventListener('visibilitychange',again);timer=setInterval(again,60000);
  import('./fbauth.js?v=access20261028').then(a=>{if(closed)return;auth=a;off=a.onAuth(u=>{if(closed)return;u?load():say('로그인하면 회사가 보여요.',true);});}).catch(()=>say('로그인 도구를 불러오지 못했어요. 새로고침해 주세요.'));
  return ()=>{closed=true;off();clearInterval(timer);host.removeEventListener('click',click);host.removeEventListener('input',input);document.removeEventListener('visibilitychange',again);};
}
