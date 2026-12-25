// 광고 화면 위쪽: 최근 2주 하루별로 쓴 돈 · 클릭 · 구매(hub/adsHomeDailyV1, 읽기만).
const SOURCES=[['naver_powerlink','파워링크'],['naver_shopping','쇼핑검색'],['meta','인스타']];
const DAY=864e5,kst=ms=>new Date(ms+324e5).toISOString().slice(0,10);
const num=v=>Number(v).toLocaleString('ko-KR');
const money=(v,cur)=>cur==='USD'?'US$'+num(v):num(v)+'원';
const md=d=>`${+d.slice(5,7)}/${+d.slice(8,10)}`;
const has=m=>m&&typeof m.spend==='number';
export function renderAdsDaily(feed,now=Date.now()){
  const days=Array.from({length:14},(_,i)=>kst(now-(i+1)*DAY));
  const used=SOURCES.filter(([id])=>days.some(d=>has(feed?.[d]?.[id])&&feed[d][id].spend>0));
  if(!used.length)return '<h2>최근 2주</h2><p class="ht-none">쓴 광고비가 없어요.</p>';
  const cell=m=>!has(m)?'<td colspan="3" class="off">·</td>':m.spend===0&&!m.clicks?'<td colspan="3" class="off">0원</td>':`<td>${money(m.spend,m.currency)}</td><td>${m.clicks==null?'모름':num(m.clicks)}</td><td>${m.conversions==null?'모름':num(m.conversions)}</td>`;
  return `<h2>최근 2주</h2><div class="ad-scroll"><table class="ad-days"><thead><tr><th rowspan="2">날짜</th>${used.map(([,n])=>`<th colspan="3">${n}</th>`).join('')}</tr><tr>${used.map(()=>'<th>쓴 돈</th><th>클릭</th><th>구매</th>').join('')}</tr></thead><tbody>${days.map(d=>`<tr><th>${md(d)}</th>${used.map(([id])=>cell(feed?.[d]?.[id])).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export function mountAdsDaily(host){
  let closed=false,off=()=>{};
  const say=(text,sign)=>{host.innerHTML=`<h2>최근 2주</h2><p class="ht-none" role="status">${text}</p>`;if(sign){const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='구글 로그인';b.onclick=()=>sign().catch(()=>{});host.append(b);}};
  import('./fbauth.js?v=access20261028').then(auth=>{
    if(closed)return;
    off=auth.onAuth(async user=>{
      if(closed)return;if(!user){say('로그인하면 보여요.',auth.signIn);return;}
      try{
        const url=new URL(await auth.dbUrl('hub/adsHomeDailyV1'));url.searchParams.set('orderBy','"$key"');url.searchParams.set('startAt',JSON.stringify(kst(Date.now()-14*DAY)));
        const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(closed)return;
        if(!r.ok)throw Error('load');host.innerHTML=renderAdsDaily(await r.json());
      }catch{if(!closed)say('광고 숫자를 불러오지 못했어요. 새로고침해 주세요.');}
    });
  }).catch(()=>say('로그인 도구를 불러오지 못했어요. 새로고침해 주세요.'));
  return ()=>{closed=true;off();};
}
