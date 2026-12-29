// 손님과 광고(사장님 2026-12-26 11:03 "광고관련된 인사이트, 애널리틱스 인사이트 보는곳"): 알게 된 것 · 어디서 왔나 · 상품 앞에서 · 광고.
// PC 프로그램 insight_today.py가 3시간마다 hub/insightToday/current에 올린 한 장을 읽기만 한다. 숫자는 로그인해야 보인다.
const PATH='hub/insightToday/current', STAMP='hub/stampToday/current', STALE_H=8, WEEKDAY='일월화수목금토';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v).toLocaleString('ko-KR');
const day=v=>`${+v.slice(5,7)}/${+v.slice(8,10)}`;
const dated=v=>`${day(v)} ${WEEKDAY[new Date(v+'T12:00:00Z').getUTCDay()]}요일`;
const money=(v,cur)=>cur==='USD'?'$'+Number(v).toFixed(2):num(Math.round(v))+'원';
const kst=ms=>new Date(ms+324e5).toISOString().slice(0,10);
// Firebase는 빈 목록과 빈 값을 지운다. 지워진 칸을 다시 채우고 그린다.
export const filled=d=>({...d,lines:d.lines||[],days:d.days||[],from:d.from||[],goods:d.goods||[],words:d.words||[],ads:(d.ads||[]).map(a=>({...a,days:a.days||[]})),visits:{...d.visits,region:d.visits.region||[]},changes:(d.changes||[]).map(c=>({...c,seen:c.seen||[],goal:c.goal||[]})),paths:d.paths?{enter:d.paths.enter||[],rows:d.paths.rows||[]}:null});
export const adState=a=>a.on?a.dark?{key:'bad',text:'켜졌는데 안 보임'}:{key:'on',text:'켜짐'}:{key:'off',text:a.last?`쉬는 중, ${day(a.last)}까지 씀`:'쉬는 중'};
export const lineList=rows=>`<ol class="iv-lines">${rows.map(l=>`<li class="${l.bad?'bad':''}"><b>${esc(l.t)}</b><p>${esc(l.why)}</p>${l.todo?`<span><i>${esc(l.who||'총괄실')}이 할 일</i>${esc(l.todo)}</span>`:''}</li>`).join('')}</ol>`;
const compare=(now,before,unit)=>`그 전 7일 ${num(before)}${unit}`;
const ticks=max=>{const step=[5,10,20,50,100,200,500,1000,2000,5000].find(s=>max/s<=3)||10000;return Array.from({length:Math.ceil(max/step)+1},(_,i)=>i*step);};
export const readout=r=>`${dated(r.d)} <b>광고 없이 ${num(r.free)}번</b> <b>광고로 ${num(r.ad)}번</b> <b>주문 ${num(r.orders)}건</b>`;
function chart(days){
  const panel=(key,name,h)=>{const t=ticks(Math.max(1,...days.map(r=>r[key]))),top=t.at(-1);return `<div class="iv-panel ${key}"><h4><i></i>${name}</h4><div class="iv-plot" style="height:${h}px">${t.map(v=>`<span class="iv-tick" style="bottom:${v/top*100}%"><b>${num(v)}</b></span>`).join('')}<div class="iv-cols">${days.map((r,i)=>`<i data-i="${i}"><u style="height:${r[key]/top*100}%"></u></i>`).join('')}</div></div></div>`;};
  return `<div class="iv-chart" tabindex="0" role="group" aria-label="지난 4주 날마다 들어온 방문. 왼쪽 오른쪽 화살표로 날을 고릅니다."><p class="iv-read" role="status">${readout(days.at(-1))}</p>${panel('free','광고 없이 들어온 방문',132)}${days.some(r=>r.ad)?panel('ad','광고로 들어온 방문',74):''}<div class="iv-axis">${days.map((r,i)=>`<span>${(days.length-1-i)%7===0?`<b>${day(r.d)}</b>`:''}</span>`).join('')}</div></div>
  <details class="iv-table"><summary>숫자로 보기</summary><div class="ad-scroll"><table><thead><tr><th>날짜</th><th>광고 없이</th><th>광고로</th><th>주문</th></tr></thead><tbody>${[...days].reverse().map(r=>`<tr><th>${dated(r.d)}</th><td>${num(r.free)}</td><td>${num(r.ad)}</td><td>${num(r.orders)}</td></tr>`).join('')}</tbody></table></div></details>`;
}
const HINT={'바로 들어옴':'즐겨찾기, 주소, QR, 카톡 링크'};
function sources(rows){
  const show=rows.filter(f=>f.n||f.prev),top=Math.max(1,...show.map(f=>f.n));
  return `<div class="ad-scroll"><table class="iv-from"><thead><tr><th>어디서</th><th class="iv-bar"></th><th>7일 방문</th><th>그 전 7일</th><th>4주 동안 산 것</th></tr></thead><tbody>${show.map(f=>`<tr class="${f.ad?'ad':''}"><th>${esc(f.name)}${HINT[f.name]?`<small>${HINT[f.name]}</small>`:''}</th><td class="iv-bar"><i style="width:${f.n/top*100}%"></i></td><td>${num(f.n)}</td><td>${num(f.prev)}</td><td>${f.buy4?`${num(f.buy4)}번${f.n4>=60?`<small>${f.buy4/f.n4<.001?`${num(f.n4)}번 왔는데`:`100번 오면 ${+(f.buy4/f.n4*100).toFixed(1)}번`}</small>`:''}`:'0'}</td></tr>`).join('')}</tbody></table></div>`;
}
const funnel=rows=>`<ol class="iv-steps">${rows.map(([name,n],i)=>`<li><span>${esc(name)}</span><i><u style="width:${n/Math.max(1,rows[0][1])*100}%"></u></i><b>${num(n)}번</b>${i?`<small>${rows[i-1][1]?Math.round(n/rows[i-1][1]*100):0}%</small>`:'<small></small>'}</li>`).join('')}</ol>`;
const goods=rows=>rows.length?`<div class="ad-scroll"><table class="iv-goods"><thead><tr><th>상품</th><th>봄</th><th>담음</th><th>삼</th><th>남은 것</th></tr></thead><tbody>${rows.map(g=>`<tr><th>${esc(g.name)}</th><td>${num(g.seen)}</td><td class="${g.cart?'':'zero'}">${num(g.cart)}</td><td class="${g.buy?'':'zero'}">${num(g.buy)}</td><td>${g.left==null?'':num(g.left)+'개'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="ht-none">없음</p>';
const cells=(r,a)=>`<td>${money(r.spend,a.cur)}</td><td class="wide">${num(r.seen)}</td><td>${num(r.clicks)}</td><td class="wide">${r.clicks?money(r.spend/r.clicks,a.cur):''}</td><td>${r.gone==null?'':r.gone+'%'}</td><td>${r.cart==null?'':num(r.cart)}</td><td>${r.buy==null?'아직 못 셈':num(r.buy)}</td>`;
// 네이버와 인스타를 따로(사장님 12/26 14:53). 광고마다 7일과 4주를 같은 칸으로 견준다.
function adBoard(d,list){
  const rows=[...list].sort((a,b)=>b.on-a.on),used=rows.filter(a=>a.days.some(r=>r.spend)),dates=[...new Set(used.flatMap(a=>a.days.map(r=>r.d)))].sort().reverse();
  const week=a=>a.days.filter(r=>r.d>=d.week[0]).reduce((s,r)=>({...s,spend:s.spend+r.spend,seen:s.seen+r.seen,clicks:s.clicks+r.clicks}),{spend:0,seen:0,clicks:0,cart:a.cart7,gone:a.gone7,buy:a.buy7});
  return `<ul class="iv-ads">${rows.map(a=>{const s=adState(a),w=week(a),all=a.all?.clicks&&!(a.all.since>=d.week[0]&&w.clicks===a.all.clicks)?a.all:null;return `<li><header><b>${esc(a.name)}</b><em class="${s.key}">${esc(s.text)}</em></header>${a.on||w.spend||all?`<div class="ad-scroll"><table class="iv-ad"><thead><tr><th></th><th>쓴 돈</th><th class="wide">보임</th><th>누름</th><th class="wide">한 번 누를 때</th><th>바로 나감</th><th>담음</th><th>삼</th></tr></thead><tbody>${a.on||w.spend?`<tr><th>7일</th>${cells(w,a)}</tr>`:''}${all?`<tr><th>${all.since?day(all.since)+'부터':'4주'}</th>${cells({seen:0,...all},a)}</tr>`:''}</tbody></table></div>`:''}</li>`;}).join('')}</ul>
  ${dates.length?`<details class="iv-table"><summary>2주 날짜별로 보기</summary><div class="ad-scroll"><table class="ad-days"><thead><tr><th rowspan="2">날짜</th>${used.map(a=>`<th colspan="2">${esc(a.name)}</th>`).join('')}</tr><tr>${used.map(()=>'<th>쓴 돈</th><th>클릭</th>').join('')}</tr></thead><tbody>${dates.map(x=>`<tr><th>${day(x)}</th>${used.map(a=>{const r=a.days.find(r=>r.d===x);return r?`<td>${money(r.spend,a.cur)}</td><td>${num(r.clicks)}</td>`:'<td colspan="2" class="off">0</td>';}).join('')}</tr>`).join('')}</tbody></table></div></details>`:''}`;
}
const words=rows=>rows.length?`<h3>파워링크에서 7일 동안 누른 말</h3><ul class="iv-words">${rows.map(w=>`<li>${esc(w.word)} <b>${num(w.clicks)}번</b><small>${num(w.spend)}원</small></li>`).join('')}</ul>`:'';
const part=(n,all)=>all?Math.round(n/all*100):0;
// 손님 길: 처음 연 화면 → 화면마다 거기서 끝낸 사람과 다음에 간 곳.
const paths=p=>`<h3>처음 연 화면</h3><div class="ad-scroll"><table class="iv-enter"><thead><tr><th>화면</th><th>들어옴</th><th>바로 나감</th><th>담음</th><th>삼</th></tr></thead><tbody>${p.enter.map(r=>`<tr><th>${esc(r.name)}</th><td>${num(r.n)}</td><td>${num(r.gone)}<small>${part(r.gone,r.n)}%</small></td><td class="${r.cart?'':'zero'}">${num(r.cart)}</td><td class="${r.buy?'':'zero'}">${num(r.buy)}</td></tr>`).join('')}</tbody></table></div>
  <h3>화면마다 어디서 나갔나</h3><div class="ad-scroll"><table class="iv-leave"><thead><tr><th>화면</th><th>본 사람</th><th>여기서 나감</th><th class="iv-bar"></th><th>다음에 간 곳</th></tr></thead><tbody>${p.rows.map(r=>{const out=part(r.out,r.n);return `<tr><th>${esc(r.name)}</th><td>${num(r.n)}명</td><td class="${r.n>=40&&out>=25?'hot':''}">${num(r.out)}명<small>4주 평균 ${part(r.out4,r.n4)}%</small></td><td class="iv-bar"><i style="width:${out}%"></i><span>${out}%</span></td><td>${(r.next||[]).map(([n,c])=>`${esc(n)} <b>${c}%</b>`).join('<br>')||'없음'}</td></tr>`;}).join('')}</tbody></table></div>`;
const VERDICT={up:'늘었어요',down:'줄었어요',same:'차이 없음'};
export const changeCard=c=>{const wait=c.after[1]<c.full;return `<li><header><b>${esc(c.title)}</b><em class="${c.verdict}">${wait&&c.verdict==='same'?'아직 차이 없음':VERDICT[c.verdict]}</em></header>
  <table class="iv-vs"><thead><tr><th>100번 들어오면</th><th>바꾸기 전</th><th>바꾼 뒤</th></tr></thead><tbody>${c.goal.map(g=>`<tr><th>${esc(g.t)}</th><td>${num(g.ap)}번</td><td><b>${num(g.bp)}번</b></td></tr>`).join('')}</tbody></table>
  <p>바꾸기 전 ${day(c.before[0])}~${day(c.before[1])} ${num(c.n[0])}번, 바꾼 뒤 ${day(c.after[0])}~${day(c.after[1])} ${num(c.n[1])}번 들어온 것으로 셌어요. 광고로 온 방문은 뺐어요.${wait?` ${day(c.full)}에 2주치가 다 차요.`:''}${c.note?` ${esc(c.note)}.`:''}</p>
  ${c.seen.length?`<p>${c.seen.map(s=>`${esc(s.t)}: ${num(s.view)}번 보이고 ${num(s.click)}번 눌림`).join('<br>')}</p>`:''}</li>`;};
// 출석 도장(사장님 2026-12-29 13:14 "출석체크 현황표를 여기서볼수있게해줘"): 손님마다 찍은 날과 모은 개수.
// PC 프로그램 stamp_today.py가 올린 한 장을 읽기만 한다. 손님은 회원 번호 끝 네 자리로만 온다.
const STAMP_TOP=12;
export function renderStamp(doc,now=Date.now()){
  const today=kst(now),goals=doc.goals||[],won=n=>goals.reduce((w,g)=>n>=g.n?g.won:w,0);
  const left=n=>{const g=goals.find(g=>n<g.n);return g?`${g.n}개까지 ${g.n-n}개`:'다 채움';};
  const table=(m,upto)=>{
    const people=m.people||[],[y,mo]=m.month.split('-').map(Number),size=new Date(Date.UTC(y,mo,0)).getUTCDate(),cols=Array.from({length:size},(_,i)=>i+1);
    const by=cols.map(d=>people.filter(p=>p.days.includes(d)).length),top=Math.max(1,...by);
    const row=p=>`<li><b>${esc(p.id)}</b><span class="st-days" role="img" aria-label="${p.days.join('일, ')}일에 찍음">${cols.map(d=>`<i class="${p.days.includes(d)?'on':d>upto?'no':''}"></i>`).join('')}</span><span class="st-sum"><b>${num(p.total)}개</b>${p.safe?`<small>도장 ${num(p.stamps)}, 세이프 ${num(p.safe)}</small>`:''}</span><span class="st-left">${left(p.total)}</span></li>`;
    return `<ol class="st-list"><li class="st-head"><b>날마다</b><span class="st-days" role="img" aria-label="날마다 찍은 사람 수. 가장 많은 날 ${num(top)}명">${cols.map((d,i)=>`<i title="${mo}/${d} ${num(by[i])}명"><u style="height:${by[i]/top*100}%"></u><em>${d===1||d%5===0&&d<size?d:''}</em></i>`).join('')}</span></li>${people.slice(0,STAMP_TOP).map(row).join('')}</ol>${people.length>STAMP_TOP?`<details class="iv-table"><summary>나머지 ${num(people.length-STAMP_TOP)}명 보기</summary><ol class="st-list">${people.slice(STAMP_TOP).map(row).join('')}</ol></details>`:''}`;};
  const [m,before]=doc.months||[];if(!m)return '';
  const people=m.people||[],live=m.month===today.slice(0,7),d=+today.slice(8),first=goals[0]?.n||15;
  const nums=[[`${day(today)} 찍은 분`,live?people.filter(p=>p.days.includes(d)).length:0],[`${+m.month.slice(5)}월에 찍은 분`,people.length],['이틀 이상 찍은 분',people.filter(p=>p.stamps>1).length],[`${first}개 채운 분`,people.filter(p=>p.total>=first).length]];
  const late=now-Date.parse(doc.at)>30*36e5,paid=before?(before.people||[]).filter(p=>won(p.total)):[];
  return `<section class="ht-card" id="iv-stamp"><h2>출석 도장<small class="${late?'ht-stale':''}">${late?'자료가 멈췄어요. ':''}${day(doc.at.slice(0,10))} ${+doc.at.slice(11,13)}시 ${+doc.at.slice(14,16)}분에 읽음</small></h2>
    <ul class="iv-nums">${nums.map(([t,n])=>`<li><span>${t}</span><b>${num(n)}<em>명</em></b></li>`).join('')}</ul>
    ${people.length?table(m,live?d:99):'<p class="ht-none">이번 달에 찍은 분이 아직 없어요.</p>'}
    ${before?`<details class="iv-table"><summary>${+before.month.slice(5)}월 결과: 적립금 드릴 분 ${num(paid.length)}명${paid.length?`, 모두 ${num(paid.reduce((s,p)=>s+won(p.total),0))}원`:''}</summary>${table(before,99)}</details>`:''}
    <p class="iv-foot">손님은 회원 번호 끝 네 자리예요. 세이프는 결제한 주문 1건마다 3개씩 붙어요.</p></section>`;
}
export function renderInsight(raw,now=Date.now(),stamp=null){
  const d=filled(raw),v=d.visits,st=stamp?renderStamp(stamp,now):'',stale=now-Date.parse(d.at)>STALE_H*36e5||d.through<kst(now-2*864e5);
  return `<header class="ht-head"><h1>손님과 광고</h1><span class="${stale?'ht-stale':''}">${stale?'자료가 멈췄어요. ':''}${dated(d.through)}까지</span></header>
  <nav class="iv-jump" aria-label="이 화면에서 찾기"><a href="#iv-come">어디서 왔나</a>${st?'<a href="#iv-stamp">출석 도장</a>':''}${d.paths?'<a href="#iv-path">손님 길</a>':''}${d.changes.length?'<a href="#iv-change">바꾼 뒤</a>':''}<a href="#iv-naver">네이버 광고</a><a href="#iv-insta">인스타 광고</a></nav>
  <section class="ht-card iv-know"><h2>알게 된 것</h2>${lineList(d.lines)}</section>
  <section class="ht-card"><h2>자사몰에 들어온 손님</h2>
    <ul class="iv-nums"><li><span>${day(d.through)} 온 손님</span><b>${num(v.yday)}<em>명</em></b></li><li><span>7일 방문, 광고 빼고</span><b>${num(v.free)}<em>번</em></b><small>${compare(v.free,v.freePrev,'번')}</small></li><li><span>7일 방문, 광고로</span><b>${num(v.ad)}<em>번</em></b><small>${compare(v.ad,v.adPrev,'번')}</small></li><li><span>7일 주문</span><b>${num(v.orders)}<em>건</em></b><small>${compare(v.orders,v.ordersPrev,'건')}</small></li></ul>
    ${chart(d.days)}
    <p class="iv-who">7일 방문 중 <b>처음 온 방문 ${v.newPct}%</b>, <b>휴대폰 ${v.phonePct}%</b>. 많이 온 곳은 ${v.region.map(([n,c])=>`${esc(n)} ${num(c)}명`).join(', ')}.</p></section>
  <section class="ht-card" id="iv-come"><h2>어디서 왔나</h2>${sources(d.from)}</section>
  ${st}
  ${d.changes.length?`<section class="ht-card" id="iv-change"><h2>자사몰 바꾼 뒤<small>바꾸기 전과 견줌</small></h2><ul class="iv-changes">${d.changes.map(changeCard).join('')}</ul></section>`:''}
  ${d.paths?`<section class="ht-card" id="iv-path"><h2>손님 길<small>7일, 광고 빼고</small></h2>${paths(d.paths)}</section>`:''}
  <div class="ht-grid"><section class="ht-card"><h2>들어와서 살 때까지<small>7일 방문</small></h2>${funnel(d.funnel)}</section>
  <section class="ht-card"><h2>많이 본 상품<small>7일</small></h2>${goods(d.goods.slice(0,8))}</section></div>
  <section class="ht-card" id="iv-naver"><h2>네이버 광고</h2>${adBoard(d,d.ads.filter(a=>a.id!=='insta'))}${words(d.words)}</section>
  <section class="ht-card" id="iv-insta"><h2>인스타 광고</h2>${adBoard(d,d.ads.filter(a=>a.id==='insta'))}</section>
  <p class="iv-foot">구글 애널리틱스와 네이버 광고에서 읽은 숫자예요. 우리가 본 방문도 조금 섞여 있고, 하루 이틀 지나면 숫자가 조금 바뀔 수 있어요.</p>`;
}
// 그래프: 손가락 · 마우스 · 화살표로 날을 고르면 맨 위 한 줄이 그 날 숫자로 바뀐다.
function wire(host,days){
  const box=host.querySelector('.iv-chart');if(!box)return;
  let at=days.length-1;
  const pick=i=>{at=Math.max(0,Math.min(days.length-1,i));box.querySelector('.iv-read').innerHTML=readout(days[at]);box.querySelectorAll('.iv-cols>i').forEach(x=>x.classList.toggle('at',+x.dataset.i===at));};
  const from=e=>{const r=box.querySelector('.iv-cols').getBoundingClientRect();if(e.clientX>=r.left-4&&e.clientX<=r.right+4)pick(Math.floor((e.clientX-r.left)/r.width*days.length));};
  box.addEventListener('pointermove',from);box.addEventListener('pointerdown',from);
  box.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')pick(days.length-1);});
  box.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();pick(at+(e.key==='ArrowLeft'?-1:1));}});
  pick(at);
}
export function mountInsight(host){
  let closed=false,off=()=>{};
  const say=(text,sign)=>{host.innerHTML=`<header class="ht-head"><h1>손님과 광고</h1></header><p class="ht-none" role="status">${text}</p>`;if(sign){const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='구글 로그인';b.onclick=()=>sign().catch(()=>{});host.append(b);}};
  import('./fbauth.js?v=access20261028').then(auth=>{
    if(closed)return;
    off=auth.onAuth(async user=>{
      if(closed)return;if(!user){say('로그인하면 보여요.',auth.signIn);return;}
      try{
        const get=async p=>fetch(await auth.dbUrl(p),{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
        const [r,stamp]=await Promise.all([get(PATH),get(STAMP).then(s=>s.ok?s.json():null).catch(()=>null)]);if(closed)return;
        if(r.status===401||r.status===403){say('이 계정으로는 볼 수 없어요. 운영홈에 등록된 계정으로 로그인해 주세요.',auth.signIn);return;}
        const doc=r.ok?await r.json():null;if(closed)return;if(doc?.version!==1)throw Error('load');
        host.innerHTML=renderInsight(doc,Date.now(),stamp?.version===1?stamp:null);wire(host,doc.days);
        if(/^#iv-[a-z]+$/.test(location.hash))host.querySelector(location.hash)?.scrollIntoView();
      }catch{if(!closed)say('손님과 광고 숫자를 불러오지 못했어요. 새로고침해 주세요.');}
    });
  }).catch(()=>say('로그인 도구를 불러오지 못했어요. 새로고침해 주세요.'));
  return ()=>{closed=true;off();};
}
