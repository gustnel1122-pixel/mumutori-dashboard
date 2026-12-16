
export const CHECKLIST_SCOPE='판매 중 상품 전체 · 판매량과 무관';
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const collator=new Intl.Collator('ko',{numeric:true});
export function krDate(epoch=Date.now()){
  const p=Object.fromEntries(localDate.formatToParts(epoch).map(({type,value})=>[type,value]));
  return [p.year,p.month,p.day].join('-');
}
export function nextKstDayDelay(epoch=Date.now()){
  return 86400000-((epoch+32400000)%86400000)+30;
}
export function checklistRows(products,basketData,{isSelling,basketOptions,assignedBaskets}){
  return products.filter(isSelling).flatMap(product=>{
    const list=basketOptions(product).map(option=>({
      option:option.name,
      numbers:assignedBaskets(basketData,product.id,option.key)
    }));
    const basketText=n=>n.length?n.map(x=>x+'번').join(' · '):'미정';
    if(list.every(row=>basketText(row.numbers)===basketText(list[0].numbers))){
      return [{name:product.name,basket:basketText(list[0].numbers)}];
    }
    return list.map(row=>({name:[product.name,row.option].filter(Boolean).join(' · '),basket:basketText(row.numbers)}));
  }).sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(a.basket,b.basket));
}
const xml=value=>String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function lines(value,limit){
  const out=[];let line='',n=0;
  for(const c of String(value)){
    const w=/^[\u0000-\u007f]$/.test(c) ? (/^[MW@%]$/.test(c)?0.94:0.63) : 1;
    if(n+w>limit&&line.trim()){out.push(line.trim());line='';n=0;}
    line+=c;n+=w;
  }
  if(line.trim())out.push(line.trim());
  return out;
}
export function checklistSvg(date,rows){
  const y0=192;
  const content=rows.length?rows:[{name:'판매 중 상품이 없어요.',basket:''}];
  let y=y0;
  const body=content.map((row,i)=>{
    const a=lines(row.name,14.5),b=lines(row.basket,4.5);
    const h=20+Math.max(1,a.length,b.length)*37;
    const ink=row.basket==='미정'?'#784f3a':'#382316';
    const line=(text,x,dy,color,weight)=>'<text x="'+x+'" y="'+(y+38+dy)+'" fill="'+color+'" font-weight="'+weight+'">'+xml(text)+'</text>';
    const s='<rect x="35" y="'+y+'" width="650" height="'+h+'" fill="'+(i%2?'#fffaef':'#fff5de')+'"/>'+
      a.map((txt,j)=>line(txt,55,37*j,'#382316','600')).join('')+
      b.map((txt,j)=>line(txt,505,37*j,ink,'700')).join('')+
      '<path d="M36 '+(y+h)+'H684" stroke="#eedbb4" stroke-width="1"/>';
    y+=h;return s;
  }).join('');
  const height=y+36;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="'+height+'" viewBox="0 0 720 '+height+'" role="img">'+
    '<title>오늘 채울 체크리스트 '+xml(date)+'</title>'+
    '<rect width="720" height="'+height+'" rx="25" fill="#fffbf2"/><rect x="6" y="6" width="708" height="'+(height-12)+'" rx="20" fill="none" stroke="#d9ad64" stroke-width="2"/>'+
    '<g font-family="Malgun Gothic, Apple SD Gothic Neo, Noto Sans KR, sans-serif" fill="#382316">'+
    '<text x="52" y="69" font-size="45" font-weight="800">오늘 채울 체크리스트</text>'+
    '<text x="54" y="108" font-size="24" fill="#6b4326">'+xml(date)+' · '+CHECKLIST_SCOPE+'</text>'+
    '<path d="M38 122H682" stroke="#bf8b48" stroke-width="2" stroke-dasharray="4 5"/>'+
    '<rect x="35" y="137" width="650" height="55" rx="8" fill="#f6dfaa"/>'+
    '<text x="55" y="173" font-size="28" font-weight="800">상품명</text><text x="505" y="173" font-size="28" font-weight="800">바구니</text>'+
    '<g font-size="30">'+body+'</g></g></svg>';
}
export function mountChecklist({root,view,locate,readLatest,now=Date.now}) {
  if(!root)return null;
  const doc=root.ownerDocument;
  const photo=root.querySelector('[data-checklist-picture]');
  const dateText=root.querySelector('[data-checklist-date]');
  const download=root.querySelector('[data-checklist-download]');
  const status=root.querySelector('[data-checklist-status]');
  const readable=root.querySelector('[data-checklist-readable]');
  const options=root.querySelector('[data-checklist-locate]');
  let currentDate='',signature='',choices='',timer=null,request=null,failedDay='';
  function show(snapshot,day){
    if(!root.isConnected) return;
    const output=view(snapshot);
    const mark=JSON.stringify([day,output.rows]);
    if(mark!==signature){
      const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(checklistSvg(day,output.rows));
      photo.src=url;
      photo.alt='오늘 채울 체크리스트 '+day+' · '+output.rows.length+'줄. 텍스트 목록으로도 볼 수 있어요.';
      download.href=url;download.download='무무토리-체크리스트-'+day+'.svg';
      dateText.textContent=day+' · '+CHECKLIST_SCOPE;
      const ol=doc.createElement('ul');
      for(const row of output.rows){
        const li=doc.createElement('li');li.textContent=row.name+' — '+row.basket;ol.appendChild(li);
      }
      if(!output.rows.length){const p=doc.createElement('p');p.textContent='판매 중 상품이 없어요.';readable.replaceChildren(p);}
      else readable.replaceChildren(ol);
      signature=mark;
    }
    const unique=[...new Set(output.numbers)].sort((a,b)=>a-b);
    const key=JSON.stringify(unique);
    if(key!==choices){
      const make=(label,value)=>{const b=doc.createElement('button');b.type='button';b.className='daily-location-btn';b.dataset.dailyLocation=value;b.textContent=label;return b;};
      options.replaceChildren(make('전체',''),...unique.map(n=>make(n+'번','바구니 '+n+'번')),make('미정','위치 미정'));
      choices=key;
    }
    photo.hidden=false;download.hidden=false;status.textContent='';currentDate=day;failedDay='';
  }
  function setTimer(){
    clearTimeout(timer);
    if(root.isConnected)timer=setTimeout(onDate,nextKstDayDelay(now()));
  }
  async function onDate(force=false){
    const day=krDate(now());
    if(!root.isConnected||!currentDate||((currentDate===day||failedDay===day)&&!force)||request)return;
    photo.hidden=true;photo.removeAttribute('src');photo.alt='';download.hidden=true;download.removeAttribute('href');readable.replaceChildren();
    dateText.textContent=day+' · '+CHECKLIST_SCOPE;
    status.textContent='오늘 상품 위치를 다시 불러오고 있어요.';
    request=Promise.resolve().then(readLatest);
    try {
      const snapshot=await request;
      show(snapshot,krDate(now()));
    } catch {
      failedDay=day;
      status.textContent='오늘 목록을 확인하지 못했어요. 상품홈을 새로고침해 주세요.';
    } finally {request=null;setTimer();}
  }
  options.addEventListener('click',e=>{
    const b=e.target.closest('[data-daily-location]');if(b)locate(b.dataset.dailyLocation);
  });
  doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')onDate();});
  return {
    update(snapshot){
      const day=krDate(now());
      if(currentDate&&currentDate!==day){onDate();return;}
      show(snapshot,day);setTimer();
    }
  };
}
