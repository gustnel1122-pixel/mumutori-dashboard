
export const CHECKLIST_SCOPE='연남 매장 전날 실판매 · 온라인 제외';
const localDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const collator=new Intl.Collator('ko',{numeric:true});
export function krDate(epoch=Date.now()){
  const p=Object.fromEntries(localDate.formatToParts(epoch).map(({type,value})=>[type,value]));
  return [p.year,p.month,p.day].join('-');
}
export function nextKstDayDelay(epoch=Date.now()){
  return 86400000-((epoch+32400000)%86400000)+30;
}

export function priorDay(day){
  const d=Date.parse(day+'T00:00:00+09:00');
  if(!Number.isFinite(d)||krDate(d)!==day)throw Error('기준 날짜를 확인해 주세요.');
  return krDate(d-86400000);
}
const units=n=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
const text=v=>typeof v==='string'?v.trim():'';
const fields=v=>v&&typeof v==='object'?Object.values(v).filter(Boolean):[];
const normalized=v=>text(v).normalize('NFKC').toLowerCase().replace(/\s+/g,'');
function dayFor(v){
  if(!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(v??''))return '';
  const at=Date.parse(v);return Number.isFinite(at)?krDate(at):'';
}
export function readPosClose(source,day,now=Date.now()){
  if(typeof source!=='string'||source.length>300000)throw Error('POS 마감 파일이 너무 크거나 형식이 맞지 않아요.');
  const raw=source.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n');
  const main=raw.split(/^## 판매 시각별 수량[ \t]*$/m)[0];
  if(main.split('\n',1)[0].trim()!=='# '+day+' 상품별 판매')throw Error('전날('+day+') 매장 상품별 판매 파일을 골라 주세요.');
  const at=main.match(/^- 마감 시각 — (.+)$/m)?.[1]?.trim(), windowStart=Date.parse(day+'T00:00:00+09:00');
  const date=Date.parse(at);
  if(!/^- 확인 상태 — 마감 확정[ \t]*$/m.test(main)||!dayFor(at)||date!==windowStart+86400000||date>now){
    throw Error('중간 자료는 제외해요. 마감 확정된 POS 파일이 필요해요.');
  }
  const total=/^- 상품 판매 (\d+)개?[ \t]*$/m.exec(main),
        cancels=/^- 일별 취소 (\d+)건[ \t]*$/m.exec(main),
        explicitNet=/^- POS 수량 기준 — 취소 제외 실판매[ \t]*$/m.test(main);
  const table=main.split('\n').filter(l=>l.startsWith('| ')&&l.endsWith(' |')).map(l=>l.slice(1,-1).split('|').map(cell=>cell.trim()));
  if(!total||!cancels||!table.some(a=>a[0]==='상품'&&a[1]==='바코드'&&/판매 수량/.test(a[2]??'')))throw Error('상품별 판매·취소 확정 숫자를 확인하지 못했어요.');
  const rows=[];let wasZero=false;
  for(const [name,barcode,amount,cancel] of table){
    if(name==='상품')continue;
    if(name==='판매 0'&&amount==='0'){wasZero=true;continue;}
    if(!name||!/^\d+$/.test(amount??'')||!Number.isSafeInteger(Number(amount))||(barcode&&barcode!=='—'&&!/^\d+$/.test(barcode))||
      (!explicitNet&&(Number(cancels[1])!==0||cancel!=='0'))||(explicitNet&&!/^\d+$/.test(cancel??''))){
      throw Error('취소를 뺀 실제 판매 수량을 확인하지 못했어요.');
    }
    if(Number(amount)>0)rows.push({name,barcode:barcode==='—'?'':barcode,quantity:Number(amount)});
  }
  if(rows.reduce((n,r)=>n+r.quantity,0)!==Number(total[1])||(!rows.length&&!wasZero)||
    (Number(cancels[1])!==0&&!explicitNet))throw Error('POS 상품별 합계 또는 취소 내역이 달라요.');
  return {day,closed:true,rows};
}
export const POS_CLOSE_PATH='hub/productStoreCloseV1';
const posKeys=Object.freeze(['version','date','source','closed','closedAt','rowCount','totalQuantity','rows']);
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
export function readPublishedPosClose(value,day,now=Date.now()){
  if(!isRecord(value)||Object.keys(value).some(k=>!posKeys.includes(k))||
     value.version!==1||value.date!==day||value.source!=='toss_pos_yeonnam_closed'||value.closed!==true||
     !int(value.rowCount,500)||!int(value.totalQuantity,1000000)||
     !/^20\d{2}-\d{2}-\d{2}T00:00:00\+09:00$/.test(value.closedAt??''))return null;
  const from=Date.parse(day+'T00:00:00+09:00'), until=Date.parse(value.closedAt);
  if(!Number.isFinite(from)||krDate(from)!==day||until!==from+86400000||until>now)return null;
  const incoming=value.rows===undefined&&value.rowCount===0?[]:value.rows;
  if(!Array.isArray(incoming)||incoming.length!==value.rowCount)return null;
  const rows=[], keys=new Set();
  for(const row of incoming){
    if(!isRecord(row)||Object.keys(row).some(k=>!['name','quantity','barcode'].includes(k))||
       !text(row.name)||row.name.length>150||/[\x00-\x1f\x7f]/.test(row.name)||
       !units(row.quantity)||row.quantity>1000000||
       (row.barcode!==undefined&&(typeof row.barcode!=='string'||!/^\d{1,32}$/.test(row.barcode))))return null;
    const barcode=row.barcode??'', key=JSON.stringify([text(row.name).toLowerCase(),barcode]);
    if(keys.has(key))return null;
    keys.add(key);
    rows.push({name:text(row.name),barcode,quantity:row.quantity});
  }
  if(rows.reduce((n,r)=>n+r.quantity,0)!==value.totalQuantity)return null;
  return {day,closed:true,rows};
}
export function previousStoreSales(products,basketData,day,report,{basketOptions,assignedBaskets}){
  // People see the place name only; an old unnamed basket reads '바구니 N'.
  const placeNames=new Map((basketData?.baskets??[]).map(b=>[b.number,(typeof b.name==='string'&&b.name.trim())||'바구니 '+b.number]));
  const basketText=n=>n.length?n.map(x=>placeNames.get(x)??'바구니 '+x).join(' · '):'미정';
  const codes=new Map(),names=new Map();
  function index(map,key,p,option=null){
    if(!key)return;
    if(!map.has(key))map.set(key,[]);
    const list=map.get(key);
    if(!list.some(v=>v.p.id===p.id&&v.option?.key===option?.key))list.push({p,option});
  }
  const byId=new Map(products.map(p=>[p.id,p]));
  for(const p of products){
    index(names,normalized(p.name),p);
    for(const c of [p.sale?.barcode,p.barcode,p.goods?.barcode])index(codes,normalized(c),p);
    for(const opt of basketOptions(p)){
      index(codes,normalized(opt.barcode),p,opt);
      if(opt.name){index(names,normalized(p.name+' '+opt.name),p,opt);index(names,normalized(p.name+' · '+opt.name),p,opt);}
    }
  }
  function match(keyMap,key){
    const l=keyMap.get(normalized(key))??[];
    const ids=new Set(l.map(i=>i.p.id));
    const distinctOptions=l.filter(i=>i.option!==null);
    return ids.size===1?(distinctOptions.length===1?distinctOptions[0]:{p:l[0].p,option:null}):null;
  }
  const selected=new Map(), recordedIds=new Set();let unknownManual=0;
  const onBook=(p,opt)=>{
    const numbers=opt?assignedBaskets(basketData,p.id,opt.key):[...new Set(basketOptions(p).flatMap(o=>assignedBaskets(basketData,p.id,o.key)))].sort((a,b)=>a-b);
    return {name:[p.name,opt?.name].filter(Boolean).join(' · '),basket:basketText(numbers)};
  };
  const mark=(p,opt)=>{const id=p.id+'#'+(opt?.key??'');selected.set(id,{...onBook(p,opt),pId:p.id,option:opt!==null});};
  const reportConfirmed=report?.closed===true&&report.day===day;
  if(reportConfirmed){
    for(const sale of report.rows){
      if(!units(sale.quantity))continue;
      const record=sale.barcode ? (match(codes,sale.barcode)??(!codes.has(normalized(sale.barcode))?match(names,sale.name):null)) : match(names,sale.name);
      if(record)mark(record.p,record.option);
      else selected.set('unmatched#'+(sale.barcode||normalized(sale.name)),{name:sale.name,basket:'미정'});
    }
  }
  const manualProducts=new Set();
  for(const p of products){
    for(const event of fields(p.lotHistory)){
      if(event.eventType!=='manual_store_sale'||!units(event.quantity))continue;
      if(event.eventId&&recordedIds.has(event.eventId))continue;
      if(event.eventId)recordedIds.add(event.eventId);
      const sold=dayFor(event.saleAt);
      if(sold===day)manualProducts.add(p.id);
      else if(!sold&&dayFor(event.at??event.recordedAt)===day)unknownManual++;
    }
  }
  for(const id of manualProducts){
    if(![...selected.values()].some(row=>row.pId===id))mark(byId.get(id),null);
  }
  const optionProducts=new Set([...selected.values()].filter(x=>x.option).map(x=>x.pId));
  const rows=[...selected.values()].filter(x=>!x.pId||!optionProducts.has(x.pId)||x.option)
    .map(({name,basket})=>({name,basket})).sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(a.basket,b.basket));
  return {rows,reportConfirmed,unknownManual};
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
export function checklistSvg(date,rows,info=CHECKLIST_SCOPE){
  const y0=192;
  const content=rows.length?rows:[{name:'확인된 실판매 품목 없음',basket:''}];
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
    '<text x="54" y="108" font-size="24" fill="#6b4326">'+xml(date)+' 판매분 · '+xml(info)+'</text>'+
    '<path d="M38 122H682" stroke="#bf8b48" stroke-width="2" stroke-dasharray="4 5"/>'+
    '<rect x="35" y="137" width="650" height="55" rx="8" fill="#f6dfaa"/>'+
    '<text x="55" y="173" font-size="28" font-weight="800">상품명</text><text x="505" y="173" font-size="28" font-weight="800">바구니</text>'+
    '<g font-size="30">'+body+'</g></g></svg>';
}

export function mountChecklist({root,view,locate,readLatest,readPublished=null,now=Date.now}) {
  if(!root)return null;
  const doc=root.ownerDocument;
  const photo=root.querySelector('[data-checklist-picture]');
  const dateText=root.querySelector('[data-checklist-date]');
  const download=root.querySelector('[data-checklist-download]');
  const status=root.querySelector('[data-checklist-status]');
  const readable=root.querySelector('[data-checklist-readable]');
  const options=root.querySelector('[data-checklist-locate]');
  const importFile=root.querySelector('[data-checklist-pos-report]');
  const checked=root.querySelector('[data-checklist-status-copy]');
  let currentDate='',signature='',choices='',timer=null,request=null,failedDay='',report=null,latest=null;
  let published=null, feedRequest=null, feedState='', attemptedAt=null, feedTimer=null;
  const refreshMs=5*60*1000;
  function resetFeed(){
    clearTimeout(feedTimer);feedTimer=null;feedRequest=null;feedState='';attemptedAt=null;report=null;published=null;
  }
  function clearImage(){
    photo.hidden=true;photo.removeAttribute('src');photo.alt='';
    download.hidden=true;download.removeAttribute('href');readable.replaceChildren();signature='';
  }
  function show(snapshot,day){
    if(!root.isConnected)return;
    const sourceDay=priorDay(day);
    if(report?.day!==sourceDay)report=null;
    if(published?.day!==sourceDay)published=null;
    const output=view(snapshot,sourceDay,published??report);
    const notes=[];
    if(!output.reportConfirmed){
      if(feedState==='loading')notes.push(sourceDay+' POS 마감 자료를 확인하고 있어요.');
      else notes.push(sourceDay+' POS 마감 자료 확인 필요. 매장 판매 전체를 확인하지 못했어요.');
      if(feedState==='error')notes.push('자동 조회를 잠시 후 다시 시도해요.');
    }
    if(output.unknownManual)notes.push('판매 시각을 입력하지 않은 수기 기록은 날짜 확인이 필요해요.');
    if(!output.reportConfirmed&&output.rows.length)notes.push('판매 시각이 확인된 현장 수기 판매만 먼저 표시해요.');
    if(output.reportConfirmed&&!output.rows.length&&!output.unknownManual)notes.push('전날 확인된 매장 실판매 품목이 없어요.');
    status.textContent=notes.join(' ');
    checked.textContent=output.reportConfirmed?sourceDay+' POS 마감 확인':'';
    if(importFile)importFile.parentElement.hidden=Boolean(published);
    dateText.textContent=sourceDay+' 판매분 · '+CHECKLIST_SCOPE;
    if(output.rows.length||output.reportConfirmed){
      const mark=JSON.stringify([day,sourceDay,output.reportConfirmed,output.rows,output.unknownManual]);
      if(mark!==signature){
        const info=(output.reportConfirmed?'POS 마감 확인':'수기 확인분 · POS 미확인')+(output.unknownManual?' · 수기 일자 확인 필요':'');
        const url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(checklistSvg(sourceDay,output.rows,info));
        photo.src=url;
        photo.alt='오늘 채울 체크리스트 · '+sourceDay+' 판매분 · '+output.rows.length+'줄. '+info;
        download.href=url;download.download='무무토리-체크리스트-'+day+'.svg';
        const ol=doc.createElement('ul');
        for(const row of output.rows){
          const li=doc.createElement('li');li.textContent=row.name+' — '+row.basket;ol.appendChild(li);
        }
        if(!output.rows.length){const p=doc.createElement('p');p.textContent=output.unknownManual?'일자를 확인할 수기 기록이 있어요.':'전날 확인된 실판매 품목이 없어요.';readable.replaceChildren(p);}
        else readable.replaceChildren(ol);
        signature=mark;
      }
      photo.hidden=false;download.hidden=false;
    } else clearImage();
    const unique=[...new Set(output.labels??[])];
    const key=JSON.stringify(unique);
    if(key!==choices){
      const make=(label,value)=>{const b=doc.createElement('button');b.type='button';b.className='daily-location-btn';b.dataset.dailyLocation=value;b.textContent=label;return b;};
      options.replaceChildren(make('전체',''),...unique.map(name=>make(name,name)),make('미정','위치 미정'));
      choices=key;
    }
    currentDate=day;latest=snapshot;failedDay='';
  }
  function setTimer(){
    clearTimeout(timer);
    if(root.isConnected)timer=setTimeout(onDate,nextKstDayDelay(now()));
  }
  function scheduleFeed(){
    clearTimeout(feedTimer);feedTimer=null;
    if(root.isConnected&&!published&&readPublished)feedTimer=setTimeout(()=>{if(doc.visibilityState==='visible')checkFeed();},refreshMs);
  }
  function checkFeed(){
    const day=krDate(now());
    if(!readPublished||!root.isConnected||!latest||day!==currentDate||published||feedRequest||
       (attemptedAt!==null&&now()-attemptedAt<refreshMs))return;
    const sourceDay=priorDay(day),owner={day};
    feedRequest=owner;attemptedAt=now();feedState='loading';show(latest,day);
    Promise.resolve().then(()=>readPublished(sourceDay)).then(value=>{
      if(!root.isConnected||feedRequest!==owner||krDate(now())!==day||currentDate!==day)return;
      published=readPublishedPosClose(value,sourceDay,now());
      feedState=value!==null&&value!==undefined&&!published?'error':'ready';
    }).catch(()=>{
      if(root.isConnected&&feedRequest===owner&&krDate(now())===day&&currentDate===day)feedState='error';
    }).finally(()=>{
      if(feedRequest!==owner)return;
      feedRequest=null;
      if(root.isConnected&&krDate(now())===day&&currentDate===day){show(latest,day);scheduleFeed();}
    });
  }
  async function onDate(){
    const day=krDate(now());
    if(!root.isConnected||!currentDate||currentDate===day||failedDay===day||request)return;
    resetFeed();clearImage();checked.textContent='';
    dateText.textContent=priorDay(day)+' 판매분 · '+CHECKLIST_SCOPE;
    status.textContent='새 날짜의 매장 판매 기록을 확인하고 있어요.';
    request=Promise.resolve().then(readLatest);
    try {
      const snapshot=await request;
      show(snapshot,krDate(now()));checkFeed();
    } catch {
      failedDay=day;
      status.textContent='전날 매장 판매 자료 확인 필요. 상품홈을 새로고침해 주세요.';
    } finally {request=null;setTimer();}
  }
  importFile?.addEventListener('change',async()=>{
    const file=importFile.files?.[0];const captured=krDate(now());importFile.value='';
    if(!file||!latest||published)return;
    try{
      if(file.size>900000)throw Error('전날 상품별 POS 마감 파일을 골라 주세요(900KB 이하).');
      const candidate=readPosClose(await file.text(),priorDay(captured),now());
      if(!root.isConnected||krDate(now())!==captured||currentDate!==captured||published)return;
      report=candidate;show(latest,captured);
    }catch(error){status.textContent=(error instanceof Error?error.message:'POS 마감 파일을 읽지 못했어요.');}
  });
  options.addEventListener('click',e=>{
    const b=e.target.closest('[data-daily-location]');if(b)locate(b.dataset.dailyLocation);
  });
  doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible'){
    if(currentDate&&krDate(now())!==currentDate){failedDay='';onDate();}else checkFeed();
  }});
  return {
    update(snapshot){
      const day=krDate(now());
      if(currentDate&&currentDate!==day){onDate();return;}
      show(snapshot,day);checkFeed();setTimer();
    }
  };
}
