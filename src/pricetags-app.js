import {catalogRows,rowMatches,groupPrice} from './catalog-groups.mjs';
import {priceProduct,itemErrors,duplicateProducts,queueErrors,addItem,pricePayload} from './pricetags-core.mjs';
const $=id=>document.getElementById(id),names={card:'카드 앞·뒤',sticker:'스티커'};
export function initPricetags(printPosition){
 let groupsConfig={},catalog=[],items=[],candidate=null,rules=null,authed=false,mode='labels',version=0,readyVersion=-1,worker=null,busy=false,files=[],selected=0,page=0,serial=0,paintSeq=0;
 const rulesReady=fetch(new URL('./pricetags-rules.json',import.meta.url),{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();});rulesReady.catch(()=>{});
 function show(){const price=mode==='prices';$('mode-labels').setAttribute('aria-selected',String(!price));$('mode-prices').setAttribute('aria-selected',String(price));$('label-workspace').hidden=!authed||price;$('pricetag-workspace').hidden=!authed||!price;document.querySelector('.paper-spec').hidden=price;document.querySelector('.intro p').textContent=price?'상품을 담고 카드·스티커 가격표를 만들어 주세요.':'종이에서 칸을 고르고, 붙일 상품을 넣어 주세요.';}
 $('mode-labels').onclick=()=>{mode='labels';show();};$('mode-prices').onclick=()=>{mode='prices';show();};
 function products(){
  const root=$('price-products');root.replaceChildren();const q=$('price-search').value,all=$('price-all').checked;
  const rows=catalogRows(catalog,groupsConfig).map(row=>({row,p:groupPrice(row,priceProduct,rules||{})})).filter(({row,p})=>rowMatches(row,q,all,p.name)).slice(0,40);
  for(const {row,p}of rows){const b=document.createElement('button');b.type='button';b.className='product-choice';b.dataset.productId=p.productId;if(row.isGroup)b.dataset.groupId=row.id;
   const h=document.createElement('strong'),small=document.createElement('small');h.textContent=p.name;
   small.textContent=row.isGroup?(p.memberCount+'종 공용 · '+(p.price===''?'가격 직접 입력':Number(p.price).toLocaleString('ko-KR')+'원')):(p.barcode||'바코드 없음')+(p.productName!==p.name?' · 상품 이름: '+p.productName:'');
   b.append(h,small);if(p.priceConflict||p.priceMissing){b.classList.add('needs-info');const t=document.createElement('small');t.className='missing';t.textContent=p.priceConflict?'가격 다름 · 직접 입력':'매장가 미입력 · 직접 입력';b.append(t);}b.onclick=()=>edit(p);root.append(b);
  }
  if(!root.children.length)root.textContent='검색 결과가 없어요. 판매 외 상품도 보거나 직접 적어 주세요.';
 }
 function edit(p){candidate={...p};for(const [key,id] of [['name','name'],['english','english'],['sub','sub'],['price','amount'],['kind','kind']])$('price-'+id).value=p[key]??'';$('price-product-name').textContent=(p.isGroup?p.memberCount+'종 공용 · ':'')+'상품 이름: '+(p.productName||'직접 입력');$('price-price-source').textContent=p.priceSource||'이 작업에서만 입력';$('price-price-source').classList.toggle('price-warning',!!p.priceConflict||!!p.priceMissing);$('price-shape-source').textContent=p.shapeSource||'이 작업에서만 선택';$('price-form-errors').textContent='';}
 function value(){return {...candidate,name:$('price-name').value.trim(),english:$('price-english').value.trim(),sub:$('price-sub').value.trim(),price:$('price-amount').value===''?'':Number($('price-amount').value),kind:$('price-kind').value};}
 const backInputs = [$('price-back-x'), $('price-back-y')];
 function backAdjustment() {
  return {x: backInputs[0].valueAsNumber, y: backInputs[1].valueAsNumber};
 }
 function validBackAdjustment() {
  return backInputs.every(input => input.value !== '' && input.validity.valid);
 }
 for (const input of backInputs) input.addEventListener('input', () => {
  changed();
  $('price-status').textContent = validBackAdjustment()
   ? '뒷면 위치를 조정했어요. 가격표 PDF를 다시 만들어 주세요.'
   : '뒷면 위치는 −3부터 +3 mm까지 0.5 mm 단위로 입력해 주세요.';
 });
 function discard(){for(const f of files){URL.revokeObjectURL(f.url);f.pdf?.destroy?.();}files=[];$('price-docs').replaceChildren();$('price-downloads').replaceChildren();$('price-preview-empty').hidden=false;const c=$('price-canvas');c.getContext('2d').clearRect(0,0,c.width,c.height);$('price-page-label').textContent='';$('price-prev').disabled=$('price-next').disabled=true;}
 function pricePageLabel(file, index){
  const side = index % 2 === 0 ? '카드 앞면' : '카드 뒷면';
  const label = file.key === 'card' ? side : names[file.key];
  return `${label} · ${index + 1} / ${file.pdf.numPages}쪽`;
 }
 function changed(){version++;readyVersion=-1;discard();render();}
 function render(){const duplicate=duplicateProducts(items),root=$('price-items');root.replaceChildren();const card=items.filter(p=>p.kind==='card').length;$('price-count').textContent=`${items.length}개 · 카드${card} / 스티커${items.length-card}`;for(const [i,p]of items.entries()){const li=document.createElement('li');if(duplicate.has(p.productId)||itemErrors(p).length)li.className='needs-info';const badge=document.createElement('span');badge.className='price-kind-badge';badge.textContent=p.kind==='card'?'카드':'스티커';const box=document.createElement('div'),h=document.createElement('strong'),s=document.createElement('small');h.textContent=p.name+' · '+Number(p.price||0).toLocaleString('ko-KR')+'원';s.textContent=[p.english||'영어 줄 없음',p.sub,p.productName!==p.name?'상품 이름: '+p.productName:''].filter(Boolean).join(' / ');box.append(h,s);const change=document.createElement('button');change.textContent='수정';change.onclick=()=>{edit(p);$('price-form').scrollIntoView({block:'center'});};const remove=document.createElement('button');remove.textContent='빼기';remove.setAttribute('aria-label',p.name+' '+badge.textContent+' 빼기');remove.onclick=()=>{items.splice(i,1);changed();};li.append(badge,box,change,remove);root.append(li);}const errs=queueErrors(items);$('price-queue-errors').textContent=[...new Set(errs)].join(' ');$('price-back-adjustment').hidden=!card;$('price-generate').disabled=!items.length||!!errs.length||busy||(card>0&&!validBackAdjustment());$('price-clear').disabled=!items.length||busy;}
 $('price-search').oninput=products;$('price-all').onchange=products;
 $('price-manual').onclick=()=>edit({productId:'manual-'+(++serial),productName:'직접 입력',name:'',english:'',sub:'',price:'',kind:'card'});
 $('price-form').onsubmit=e=>{e.preventDefault();if(!candidate){$('price-form-errors').textContent='상품을 고르거나 직접 적기를 눌러 주세요.';return;}const p=value(),errors=itemErrors(p);$('price-form-errors').textContent=errors.join(' ');if(errors.length)return;if(items.length>=300){$('price-form-errors').textContent='한 번에300개까지 담을 수 있어요.';return;}items=addItem(items,p);changed();$('price-status').textContent='가격표를 담았어요. 다 담은 뒤 PDF를 만들어 주세요.';};
 $('price-name').addEventListener('change',()=>{if(!candidate?.productId?.startsWith('manual-'))return;const name=$('price-name').value.trim(),norm=s=>String(s).replace(/\s+/g,'');if(!(rules?.rules||[]).some(r=>[r.name,...r.aliases].some(v=>norm(v)===norm(name))))return;const p=priceProduct({id:candidate.productId,productName:name},rules);$('price-kind').value=p.kind;if(!$('price-english').value)$('price-english').value=p.english;if(!$('price-sub').value)$('price-sub').value=p.sub;if($('price-amount').value===''&&p.price!=='')$('price-amount').value=p.price;$('price-shape-source').textContent=p.shapeSource;});
 document.querySelector('.maker-tabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const b=$((e.key==='Home'||e.key==='ArrowLeft')?'mode-labels':'mode-prices');b.click();b.focus();});
 $('price-clear').onclick=()=>{items=[];changed();$('price-status').textContent='담은 가격표를 비웠어요.';};
 async function paint(){if(!files.length)return;const seq=++paintSeq,f=files[selected],p=await f.pdf.getPage(page+1),vp=p.getViewport({scale:1.7}),off=document.createElement('canvas');off.width=Math.ceil(vp.width);off.height=Math.ceil(vp.height);await p.render({canvasContext:off.getContext('2d'),viewport:vp,intent:'print'}).promise;if(seq!==paintSeq||!files.includes(f))return;const c=$('price-canvas');c.width=off.width;c.height=off.height;c.getContext('2d').drawImage(off,0,0);$('price-preview-empty').hidden=true;$('price-page-label').textContent=pricePageLabel(f,page);$('price-prev').disabled=page===0;$('price-next').disabled=page+1===f.pdf.numPages;for(const b of $('price-docs').children)b.setAttribute('aria-pressed',String(+b.dataset.index===selected));}
 $('price-prev').onclick=()=>{page--;paint();};$('price-next').onclick=()=>{page++;paint();};
 $('price-generate').onclick=()=>{if(!authed||$('price-generate').disabled)return;busy=true;render();$('price-status').textContent='가격표 도구를 준비하고 있어요.';if(!worker){const url=new URL('./pricetags-worker.js',import.meta.url);url.searchParams.set('v',document.body.dataset.build||'');worker=new Worker(url);worker.onmessage=receive;worker.onerror=()=>{busy=false;worker?.terminate();worker=null;render();$('price-status').textContent='도구 연결을 확인한 뒤 PDF 만들기를 다시 눌러 주세요.';};}worker.postMessage({id:version,items:pricePayload(items),offset:printPosition(),backAdjustment:backAdjustment()});};
 async function receive(e){const r=e.data;if(r.type==='status'){if(busy)$('price-status').textContent=r.text;return;}busy=false;if(r.id!==version||!authed){render();return;}if(r.type==='error'){$('price-status').textContent=r.message;render();return;}if(r.type!=='result')return;const job=version;try{const lib=await import('../assets/vendor/labels/pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc=new URL('../assets/vendor/labels/pdf.worker.min.mjs',import.meta.url).href;const made=[];for(const f of r.files){const pdf=await lib.getDocument({data:f.bytes.slice(),isEvalSupported:false,disableFontFace:true}).promise;made.push({...f,pdf,url:URL.createObjectURL(new Blob([f.bytes],{type:'application/pdf'}))});}if(job!==version||!authed){for(const f of made){URL.revokeObjectURL(f.url);f.pdf.destroy();}return;}discard();files=made;selected=0;page=0;for(const [i,f]of files.entries()){const b=document.createElement('button');b.textContent=names[f.key];b.dataset.index=i;b.onclick=()=>{selected=i;page=0;paint();};$('price-docs').append(b);const a=document.createElement('a');a.textContent=names[f.key]+' PDF 내려받기';a.href=f.url;a.download='무무토리_가격표_'+names[f.key].replace(' ','_')+'.pdf';$('price-downloads').append(a);}await paint();if(job!==version||!authed)return;readyVersion=version;$('price-status').textContent=`가격표${items.length}개 · PDF${files.length}개가 준비됐어요. 미리보기와 내려받기는 같은 PDF예요.`;render();}catch{$('price-status').textContent='미리보기를 불러오지 못했어요. PDF 만들기를 다시 눌러 주세요.';render();}}
 function reset(){serial++;authed=false;catalog=[];groupsConfig={};items=[];candidate=null;version++;worker?.terminate();worker=null;busy=false;discard();$('price-products').replaceChildren();for(const id of ['name','english','sub','amount'])$('price-'+id).value='';$('price-product-name').textContent='';$('price-form-errors').textContent='';$('price-status').textContent='상품을 골라 가격표를 담아 주세요.';$('price-price-source').textContent='';$('price-shape-source').textContent='';render();show();}
 if(['127.0.0.1','localhost'].includes(location.hostname)&&window.__MMT_TEST_AUTH__)window.__pricetagsQA={snapshot:()=>({items:items.map(p=>({...p})),ready:readyVersion===version,busy,files:files.map(f=>({key:f.key,pages:f.pdf.numPages,bytes:f.bytes.length})),errors:queueErrors(items)}),load(p){items=p.map(r=>({...r}));changed();},async exportTo(url){if(readyVersion!==version)throw Error('not ready');for(const f of files)await fetch(url+'/'+f.key,{method:'POST',body:f.bytes});}};
 function positionChanged(){
  if(!items.length)return;
  changed();
  $('price-status').textContent='인쇄 위치가 바뀌었어요. 가격표 PDF를 다시 만들어 주세요.';
 }
 render();return {reset,positionChanged,async setCatalog(p,config={}){const seq=++serial;try{rules=await rulesReady;if(seq!==serial)return;catalog=p;groupsConfig=config;authed=true;products();show();}catch{$('price-status').textContent='가격표 기본값을 읽지 못했어요. 새로고침해 주세요.';}}};
}
