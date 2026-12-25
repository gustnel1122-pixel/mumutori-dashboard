// 운영 홈 첫 화면(2026-12-26). PC 프로그램이 하루 네 번 올리는 자료 한 장(hub/homeToday/current)만 읽는다. 쓰기 0.
// 자료가 멈추면 숨기지 않고 맨 위에 빨갛게 알린다(옛 홈은 12/16에 멈춘 숫자를 그대로 보여 줬다).
const PATH='hub/homeToday/current', STALE_HOURS=20;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v).toLocaleString('ko-KR');
const day=v=>{const [,m,d]=String(v).slice(0,10).split('-');return `${+m}/${+d}`;};
const time=v=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date(v));
const amount=(v,cur)=>cur==='USD'?'US$'+num(v):num(v)+'원';
export const staleHours=(doc,now)=>(now-Date.parse(doc.at))/36e5;
function todo(n,unit,label,sub,href){
  const inner=`<b>${n?num(n)+`<em>${unit}</em>`:'없음'}</b><span>${esc(label)}</span><small>${esc(n?sub:'')}</small>`;
  return href?`<a class="ht-todo${n?' on':''}" href="${href}">${inner}</a>`:`<div class="ht-todo${n?' on':''}">${inner}</div>`;
}
const list=(rows,cells)=>rows.length?`<ul class="ht-list">${rows.map(r=>`<li>${cells(r)}</li>`).join('')}</ul>`:'<p class="ht-none">없음</p>';
export function renderToday(doc,now=Date.now()){
  const {sales,spend,orders,stock,best,ads}=doc,total=sales.reduce((s,r)=>s+r.won,0),top=Math.max(1,...sales.map(r=>r.won));
  const today=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long'}).format(new Date(now));
  const stale=staleHours(doc,now)>STALE_HOURS;
  return `<header class="ht-head"><h1>${esc(today)}</h1><span class="${stale?'ht-stale':''}">${stale?'자료가 멈췄어요. 마지막 ':'자료 '}${esc(time(doc.at))}</span></header>
  <section class="ht-todos" aria-label="지금 할 일">
    ${todo(orders.wait,'건','보낼 자사몰 주문',orders.oldest?`${day(orders.oldest)} 결제부터`:'','')}
    ${todo(spend.needs,'건','장부 확인','분류 안 된 것','finance.html#fin-needs')}
    ${todo(stock.out.length,'개','품절','5개 이하로 남았어요','#ht-stock')}
    ${todo(stock.soon.length,'개','곧 품절','2주 안에 떨어져요','#ht-stock')}
  </section>
  <div class="ht-grid">
    <section class="ht-card"><h2>${+doc.month.slice(5)}월 매출</h2><p class="ht-big">${num(total)}<em>원</em></p>
      <ul class="ht-bars">${sales.map(r=>`<li><span>${esc(r.name)}<small>${day(r.through)}까지</small></span><i><u style="width:${Math.max(1,r.won/top*100).toFixed(1)}%"></u></i><b>${num(r.won)}원</b></li>`).join('')}</ul></section>
    <section class="ht-card"><h2>${+doc.month.slice(5)}월 쓴 돈</h2><p class="ht-big">${num(spend.r.amountKrw)}<em>원</em></p><p class="ht-sub">${day(doc.spendThrough)}까지 장부에 적힌 것</p>
      <h2 class="ht-second">어제 광고</h2><table class="ht-ads"><thead><tr><th>${ads.day?day(ads.day):''}</th><th>쓴 돈</th><th>클릭</th><th>구매</th></tr></thead><tbody>${ads.rows.map(r=>`<tr><th>${esc(r.name)}</th><td>${amount(r.spend,r.cur)}</td><td>${r.clicks==null?'모름':num(r.clicks)}</td><td>${r.buy==null?'모름':num(r.buy)}</td></tr>`).join('')||'<tr><td colspan="4">켜진 광고 없음</td></tr>'}</tbody></table></section>
    <section class="ht-card" id="ht-stock"><h2>품절<small>5개 이하 · 한 달 판매순</small></h2>${list(stock.out,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b class="${r.left?'':'zero'}">${num(r.left)}개</b>`)}
      <h2 class="ht-second">곧 품절</h2>${list(stock.soon,r=>`<span>${esc(r.name)}</span><small>한 달 ${num(r.sold)}개</small><b>${num(r.left)}개</b>`)}</section>
    <section class="ht-card"><h2>일주일 많이 팔린 것<small>${day(doc.soldThrough)}까지 · 매장과 온라인 합쳐서</small></h2>${list(best,r=>`<span>${esc(r.name)}</span><small>남은 것 ${num(r.left)}개</small><b>${num(r.sold)}개</b>`)}</section>
  </div>`;
}
export function mountHomeToday(host){
  let closed=false,off=()=>{},auth=null;
  const say=(text,action)=>{host.innerHTML=`<p class="ht-none" role="status">${esc(text)}</p>`;if(action){const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='구글 로그인';b.onclick=()=>auth.signIn().catch(()=>say('로그인하지 못했어요. 다시 눌러 주세요.',true));host.append(b);}};
  async function load(){
    try{
      const url=await auth.dbUrl(PATH);if(closed)return;
      const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(closed)return;
      if(r.status===401||r.status===403){say('이 계정으로는 볼 수 없어요. 운영홈에 등록된 계정으로 로그인해 주세요.',true);return;}
      const doc=r.ok?await r.json():null;if(closed)return;
      if(doc?.version!==1){say('오늘 자료를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.');return;}
      host.innerHTML=renderToday(doc);
    }catch{if(!closed)say('오늘 자료를 불러오지 못했어요. 인터넷을 확인하고 새로고침해 주세요.');}
  }
  const again=()=>{if(!document.hidden&&auth?.current())load();};
  document.addEventListener('visibilitychange',again);
  import('./fbauth.js?v=access20261028').then(a=>{if(closed)return;auth=a;off=a.onAuth(u=>{if(closed)return;u?load():say('로그인하면 오늘 숫자가 보여요.',true);});}).catch(()=>say('로그인 도구를 불러오지 못했어요. 새로고침해 주세요.'));
  return ()=>{closed=true;off();document.removeEventListener('visibilitychange',again);};
}
