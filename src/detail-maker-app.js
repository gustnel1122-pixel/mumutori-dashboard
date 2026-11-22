import * as auth from './fbauth.js?v=access20261028';
import {PHOTO_SLOTS,FIELD_NAMES,detailRows,productDetails,defaultFields,captionGuidance,cleanFields,clampBox,moveBox,missingFields,readDetailCatalog,loadCloud,saveCloud,openDeviceDB,deviceKey,deviceRead,deviceWrite} from './detail-maker-core.mjs';
import {pngZip} from './detail-maker-zip.mjs';
const $=id=>document.getElementById(id);
const state={uid:'',catalog:[],groups:{},product:null,fields:null,photos:{},manifest:{},blobs:new Map(),urls:new Map(),stored:new Set(),etag:null,baseEtag:null,aiRequest:null,aiAck:0,version:0,readyVersion:-1,worker:null,busy:false,sent:new Set(),files:[],fileUrls:[],meta:null,zoom:0,format:'detail',actual:false,deviceOK:false,cloudOK:false,opening:false};
let dbPromise,renderTimer,saveTimer,toastTimer,authSeq=0,openSeq=0,abortCloud=null,authInitialized=false;
const say=text=>{$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5000);};
const message=error=>error?.name==='AbortError'?'공유 저장 연결 시간이 길어지고 있어요. 연결을 확인해 주세요.':error?.message||'다시 시도해 주세요.';
const db=()=>dbPromise??=openDeviceDB().catch(error=>{dbPromise=null;throw error;});
function mobile(preview){$('workbench').classList.toggle('show-preview',preview);$('mobile-preview').setAttribute('aria-pressed',String(preview));$('mobile-edit').setAttribute('aria-pressed',String(!preview));}
$('mobile-edit').onclick=()=>mobile(false);$('mobile-preview').onclick=()=>mobile(true);
function openPicker(){if(!state.uid||state.opening)return;$('product-dialog').showModal();$('product-search').focus();}
$('choose-product').onclick=$('choose-first').onclick=openPicker;$('close-picker').onclick=()=>$('product-dialog').close();
$('product-dialog').addEventListener('click',event=>{if(event.target===$('product-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});

function renderProducts(){
 const root=$('product-results');root.replaceChildren();const rows=detailRows(state.catalog,state.groups,$('product-search').value,$('all-products').checked);$('catalog-status').textContent=rows.length+'개 상품 · 묶음은 색과 모양을 함께 불러와요.';
 for(const row of rows){const b=document.createElement('button');b.type='button';b.className='product-option';const left=document.createElement('span'),name=document.createElement('b');name.textContent=row.isGroup?row.name:row.productName||row.name;left.append(name);
  if(row.isGroup){const badge=document.createElement('small');badge.className='group-badge';badge.textContent=row.members.length+'종 묶음';name.append(badge);}
  const small=document.createElement('small'),price=document.createElement('span');let product;
  try{product=productDetails(row);small.textContent=product.barcodes.join(' · ');price.textContent=product.price!==''?Number(product.price).toLocaleString('ko-KR')+'원':product.priceConflict?'가격 다름':'가격 미입력';}catch(error){small.textContent=error.message;b.disabled=true;}
  left.append(small);b.append(left,price);b.onclick=()=>{if(!state.opening)selectProduct(product).catch(error=>say(message(error)));};root.append(b);
 }
 if(!rows.length){const p=document.createElement('p');p.className='hint';p.textContent='이름이나 바코드를 바꿔 찾아 주세요.';root.append(p);}
}
$('product-search').oninput=renderProducts;$('all-products').onchange=renderProducts;
async function catalog(){
 const seq=authSeq,uid=state.uid;$('retry-catalog').hidden=true;$('catalog-status').textContent='상품 목록을 불러오고 있어요.';
 try{const responses=await Promise.all([fetch('src/labels-specs.json',{cache:'no-store'}),fetch('src/catalog-groups.json',{cache:'no-store'})]);if(responses.some(r=>!r.ok))throw Error('상품 기준을 불러오지 못했어요.');const [rules,groups]=await Promise.all(responses.map(r=>r.json()));const rows=await readDetailCatalog({auth,rules});if(seq!==authSeq||uid!==state.uid)return;state.catalog=rows;state.groups=groups;renderProducts();}catch(error){if(seq!==authSeq)return;$('catalog-status').textContent=message(error);$('retry-catalog').hidden=false;}
}
$('retry-catalog').onclick=catalog;

const groups={
 'story-fields':['caption','name','hero_title','subtitle','hero_footer','photo_title','photo_caption','photo_footer'],
 'detail-fields':['detail_title','detail_note'],
 'info-fields':['type','composition','price','size','material','origin','seller','size_source','info_title'],
 'notice-fields':['notice_title','care_title','care','shipping_title','shipping','shipping_extra','exchange_title','exchange','color_notice']
};
const multiline=new Set(['hero_title','detail_title','photo_title','info_title','notice_title','detail_note','care','shipping','exchange']);
for(const [section,keys] of Object.entries(groups))for(const key of keys){const label=document.createElement('label');label.textContent=FIELD_NAMES[key];const el=document.createElement(multiline.has(key)?'textarea':'input');el.id='field-'+key;el.name=key;el.maxLength=['care','shipping','exchange'].includes(key)?240:120;if(el.tagName==='TEXTAREA'){el.rows=['care','exchange'].includes(key)?3:2;}else{el.type='text';el.autocomplete='off';}if(key==='price'){el.inputMode='numeric';el.maxLength=9;}if(key==='size_source'){const helper=document.createElement('small');helper.className='field-help';helper.textContent='URL나 확인한 자료를 적어 주세요. 이 줄은 그림에 나오지 않아요.';label.append(helper);}label.append(el);$(section).append(label);el.addEventListener('input',()=>{if(!state.fields)return;state.fields[key]=el.value;changed();});}
const captionInput=$('field-caption'),captionHint=document.createElement('small');
captionInput.placeholder='기분이 담긴 짧은 말 — 예: 그냥 빵이다 · 이게 뭐지?';
captionHint.id='caption-guidance';captionHint.className='caption-guidance';captionHint.setAttribute('role','status');captionHint.setAttribute('aria-live','polite');captionHint.hidden=true;captionInput.after(captionHint);captionInput.setAttribute('aria-describedby',captionHint.id);
function renderCaptionGuidance(){const messages=captionGuidance(captionInput.value);captionHint.textContent=messages.join(' · ');captionHint.hidden=!messages.length;}
captionInput.addEventListener('input',renderCaptionGuidance);
const noteLabel=document.createElement('label');noteLabel.className='check';const note=document.createElement('input');note.type='checkbox';note.id='field-seller_note';noteLabel.append(note,document.createTextNode('크기 아래 ‘판매처 표기’ 넣기'));$('field-size').parentElement.after(noteLabel);note.onchange=()=>{if(state.fields){state.fields.seller_note=note.checked;changed();}};
for(let i=0;i<3;i++){const b=document.createElement('button');b.type='button';b.textContent=String(i+1);b.setAttribute('aria-label','확대 '+(i+1)+' 위치 고르기');b.onclick=()=>{state.zoom=i;drawCrop();};$('zoom-choices').append(b);const l=document.createElement('label');l.textContent='확대 설명 '+(i+1);const input=document.createElement('input');input.id='field-zoom_'+i;input.name='zoom_'+i;input.autocomplete='off';input.maxLength=40;l.append(input);$('zoom-fields').append(l);input.oninput=()=>{state.fields.zoom_labels[i]=input.value;changed();};}

const slotNames={thumbnail:'섬네일',hero:'① 첫 만남',detail:'② 확대 사진',large:'③ 큰 사진'};
for(const key of PHOTO_SLOTS){
 const label=document.createElement('label');label.className='photo-slot';label.dataset.slot=key;label.htmlFor='photo-'+key;
 const title=document.createElement('b');title.textContent=slotNames[key];const img=document.createElement('img');img.alt=slotNames[key]+' 누끼';img.width=75;img.height=65;img.hidden=true;const hint=document.createElement('span');hint.textContent='끌어놓거나 선택';const tag=document.createElement('em');tag.textContent='누끼만';const input=document.createElement('input');input.id='photo-'+key;input.name='photo-'+key;input.type='file';input.accept='image/png,.png';input.setAttribute('aria-label',slotNames[key]+' 누끼 PNG 넣기');const fileName=document.createElement('span');fileName.className='photo-name';label.append(title,img,hint,tag,input,fileName);$('photo-slots').append(label);
 input.onchange=()=>{const file=input.files?.[0];if(file)addPhoto(key,file).catch(error=>say(message(error)));input.value='';};
 label.ondragover=e=>{e.preventDefault();label.classList.add('drag-over');};label.ondragleave=()=>label.classList.remove('drag-over');label.ondrop=e=>{e.preventDefault();label.classList.remove('drag-over');const file=e.dataTransfer.files?.[0];if(file)addPhoto(key,file).catch(error=>say(message(error)));};
}
async function addPhoto(slot,file){
 if(!state.product||!state.uid)return;const seq=openSeq,uid=state.uid;
 if(file.size>20*1024*1024)throw Error('누끼 PNG를 20MB 이하로 줄여 주세요.');const bytes=new Uint8Array(await file.arrayBuffer());
 if([137,80,78,71,13,10,26,10].some((b,i)=>bytes[i]!==b))throw Error('누끼 PNG 파일만 넣어 주세요.');
 if(bytes.length<24)throw Error('PNG 파일을 읽지 못했어요. 다시 저장한 누끼를 넣어 주세요.');const header=new DataView(bytes.buffer),sourceWidth=header.getUint32(16),sourceHeight=header.getUint32(20);if(sourceWidth>6000||sourceHeight>6000||sourceWidth*sourceHeight>18000000)throw Error('누끼를 6000px 이하, 1800만 화소 이하로 줄여 주세요.');
 const blob=new Blob([bytes],{type:'image/png'}),bitmap=await createImageBitmap(blob);const {width,height}=bitmap;bitmap.close();
 if(width<40||height<40||Math.max(width,height)>6000||width*height>18000000)throw Error('누끼를 40px 이상, 6000px 이하, 1800만 화소 이하로 넣어 주세요.');
 const id=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');if(seq!==openSeq||uid!==state.uid)return;
 const meta={id,name:file.name,width,height,storage:'device-only'};state.blobs.set(id,blob);if(!state.urls.has(id))state.urls.set(id,URL.createObjectURL(blob));
 const targets=Object.keys(state.photos).length?[slot]:PHOTO_SLOTS;
 for(const key of targets){state.photos[key]=id;state.manifest[key]={...meta};}
 try{const database=await db();await deviceWrite(database,'photos',uid+'|'+id,blob);if(seq!==openSeq||uid!==state.uid)return;state.stored.add(id);state.deviceOK=true;}catch(error){if(seq!==openSeq||uid!==state.uid)return;state.deviceOK=false;say(message(error));}
 if(seq!==openSeq||uid!==state.uid)return;renderPhotos();drawCrop();changed();say(targets.length>1?'네 사진 칸에 같은 누끼를 넣었어요.':'누끼를 바꿨어요.');
}
function renderPhotos(){for(const key of PHOTO_SLOTS){const root=document.querySelector('[data-slot="'+key+'"]'),id=state.photos[key],img=root.querySelector('img');img.hidden=!id;if(id)img.src=state.urls.get(id)||'';else img.removeAttribute('src');root.querySelector('.photo-name').textContent=id?state.manifest[key]?.name||'저장한 누끼':'';root.querySelector('span:not(.photo-name)').textContent=id?'누르면 바꾸기':'끌어놓거나 선택';}}
let cropBitmap=null,cropImageId='',cropDrag=false;
async function drawCrop(){
 const canvas=$('crop-canvas'),ctx=canvas.getContext('2d'),id=state.photos.detail,seq=openSeq;
 if(id&&cropImageId!==id){const image=await createImageBitmap(state.blobs.get(id));if(seq!==openSeq||id!==state.photos.detail){image.close();return;}cropBitmap?.close();cropBitmap=image;cropImageId=id;}
 ctx.clearRect(0,0,640,640);const image=cropBitmap;if(image&&id){const scale=Math.min(640/image.width,640/image.height),w=image.width*scale,h=image.height*scale,x=(640-w)/2,y=(640-h)/2;ctx.drawImage(image,x,y,w,h);
  state.fields.zooms.forEach((box,i)=>{const [x1,y1,x2,y2]=clampBox(box),active=i===state.zoom;ctx.strokeStyle=active?'#174d3c':'#a56d20';ctx.lineWidth=active?5:2;ctx.setLineDash(active?[]:[9,6]);ctx.strokeRect(x+x1*w,y+y1*h,(x2-x1)*w,(y2-y1)*h);ctx.setLineDash([]);ctx.fillStyle=active?'#174d3c':'#a56d20';ctx.beginPath();ctx.arc(x+x1*w+16,y+y1*h+16,15,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff';ctx.font='bold 20px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1),x+x1*w+16,y+y1*h+16);});
 }
 [...$('zoom-choices').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===state.zoom)));
 if(state.fields){const b=state.fields.zooms[state.zoom];$('crop-size').value=Math.max(b[2]-b[0],b[3]-b[1])*100;if(cropBitmap){const values=[b[0]*cropBitmap.width,b[1]*cropBitmap.height,(b[2]-b[0])*cropBitmap.width,(b[3]-b[1])*cropBitmap.height];['x','y','w','h'].forEach((key,i)=>{if(document.activeElement!==$('crop-'+key))$('crop-'+key).value=Math.round(values[i]);});}}
}
function positionCrop(event){if(!cropBitmap||!state.fields)return;const rect=$('crop-canvas').getBoundingClientRect(),x=(event.clientX-rect.left)*640/rect.width,y=(event.clientY-rect.top)*640/rect.height,scale=Math.min(640/cropBitmap.width,640/cropBitmap.height),w=cropBitmap.width*scale,h=cropBitmap.height*scale;state.fields.zooms[state.zoom]=moveBox(state.fields.zooms[state.zoom],(x-(640-w)/2)/w,(y-(640-h)/2)/h);drawCrop();}
$('crop-canvas').onpointerdown=e=>{if(!state.photos.detail)return;e.preventDefault();cropDrag=true;e.currentTarget.setPointerCapture(e.pointerId);positionCrop(e);};$('crop-canvas').onpointermove=e=>{if(cropDrag)positionCrop(e);};$('crop-canvas').onpointerup=()=>{if(cropDrag){cropDrag=false;changed();}};$('crop-canvas').onpointercancel=()=>{if(cropDrag){cropDrag=false;changed();}};
$('crop-canvas').onkeydown=e=>{const moves={ArrowLeft:[-.005,0],ArrowRight:[.005,0],ArrowUp:[0,-.005],ArrowDown:[0,.005]},move=moves[e.key];if(!move||!state.fields||!state.photos.detail)return;e.preventDefault();const b=state.fields.zooms[state.zoom],n=e.shiftKey?5:1;state.fields.zooms[state.zoom]=moveBox(b,(b[0]+b[2])/2+move[0]*n,(b[1]+b[3])/2+move[1]*n);drawCrop();changed();};
$('crop-size').oninput=()=>{if(!state.fields)return;const b=state.fields.zooms[state.zoom],size=+$('crop-size').value/100,cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;state.fields.zooms[state.zoom]=moveBox([0,0,size,size],cx,cy);drawCrop();changed();};
for(const key of ['x','y','w','h'])$('crop-'+key).onchange=()=>{if(!cropBitmap||!state.fields)return;const [x,y,w,h]=['x','y','w','h'].map(k=>+$('crop-'+k).value);state.fields.zooms[state.zoom]=clampBox([x/cropBitmap.width,y/cropBitmap.height,(x+w)/cropBitmap.width,(y+h)/cropBitmap.height]);drawCrop();changed();};

function populate(){for(const key of Object.keys(FIELD_NAMES))$('field-'+key).value=state.fields[key]??'';note.checked=!!state.fields.seller_note;for(let i=0;i<3;i++)$('field-zoom_'+i).value=state.fields.zoom_labels[i]||'';renderCaptionGuidance();renderPhotos();drawCrop();renderMissing();}
function renderMissing(){const missing=state.fields?missingFields(state.fields,state.photos):[];$('missing-list').replaceChildren(...missing.map(({label})=>{const li=document.createElement('li');li.textContent=label;return li;}));if(!missing.length){const li=document.createElement('li');li.textContent='주요 빈 칸은 없어요.';$('missing-list').append(li);}$('request-ai').disabled=!missing.length;$('request-status').textContent=state.aiAck&&state.aiAck===state.aiRequest?.at?'총괄에게 요청됨 · '+new Date(state.aiAck).toLocaleString('ko-KR'):state.aiRequest?'요청을 이 기기에 보관했어요. 초안을 공유 저장하면 총괄에게 전달돼요.':'';}
function snapshot(){return {schema:1,key:state.product.key,product:structuredClone(state.product),fields:cleanFields(state.fields),photoManifest:structuredClone(state.manifest),updatedAt:Date.now(),baseEtag:state.baseEtag,aiRequest:state.aiRequest,aiAck:state.aiAck};}
async function persistLocal(){if(!state.uid||!state.product||!state.fields)return;const uid=state.uid,seq=openSeq,version=state.version,key=deviceKey(uid,state.product.key),draft=snapshot(),photos=new Map([...new Set(Object.values(state.photos))].filter(id=>!state.stored.has(id)).map(id=>[id,state.blobs.get(id)])),database=await db();for(const [id,blob] of photos){if(blob)await deviceWrite(database,'photos',uid+'|'+id,blob);if(uid===state.uid&&seq===openSeq)state.stored.add(id);}await deviceWrite(database,'drafts',key,draft);if(uid===state.uid&&seq===openSeq&&version===state.version){state.deviceOK=true;$('detail-form').dataset.busy='0';window.MumutoriMobileNav?.markSaved?.($('detail-form'));}}
function scheduleLocal(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>persistLocal().catch(error=>{state.deviceOK=false;$('save-status').textContent=message(error);}),500);}
function changed(){state.version++;state.readyVersion=-1;state.cloudOK=false;state.deviceOK=false;$('detail-form').dataset.busy='1';$('save-status').textContent='수정 중 · 이 기기에 자동 보관';renderMissing();setExports(false);$('preview-stage').classList.add('pending');scheduleLocal();clearTimeout(renderTimer);renderTimer=setTimeout(generate,350);}

async function selectProduct(product,{sharedOnly=false}={}){
 if(!product)return;const selectedUid=state.uid;clearTimeout(saveTimer);if(state.product&&!sharedOnly){try{await persistLocal();}catch(error){say(message(error));return;}}if(!selectedUid||selectedUid!==state.uid)return;
 state.opening=true;const seq=++openSeq,uid=state.uid;abortCloud?.abort();const controller=new AbortController();abortCloud=controller;const timeout=setTimeout(()=>controller.abort(),12000);
 clearRender();releasePhotos();state.product=product;const draftUrl=new URL(location.href);draftUrl.searchParams.set('draft',product.key);history.replaceState(history.state,'',draftUrl);state.fields=defaultFields(product);state.photos={};state.manifest={};state.etag=null;state.baseEtag=null;state.aiRequest=null;state.aiAck=0;state.version++;state.cloudOK=false;
 $('product-dialog').close();$('product-name').textContent=product.name;$('product-meta').textContent=(product.isGroup?'묶음 · ':'')+product.barcodes.join(' · ')+(product.priceConflict?' · 매장가가 달라 판매가를 직접 적어 주세요.':'');$('save-status').textContent='초안을 불러오고 있어요.';$('cloud-error').textContent='';$('detail-form').hidden=true;$('empty-editor').hidden=false;$('empty-editor').querySelector('h2').textContent='초안을 불러오고 있어요.';$('choose-first').hidden=true;$('save-draft').disabled=true;
 try{
  const [localResult,remoteResult]=await Promise.allSettled([sharedOnly?Promise.resolve(null):db().then(database=>deviceRead(database,'drafts',deviceKey(uid,product.key))),loadCloud({auth,key:product.key,signal:controller.signal})]);if(seq!==openSeq||uid!==state.uid)return;
  const local=localResult.status==='fulfilled'?localResult.value:null,remote=remoteResult.status==='fulfilled'?remoteResult.value:null;state.etag=remote?.etag||null;let chosen=remote?.value;
  if(local&&(!chosen||local.updatedAt>chosen.updatedAt))chosen=local;
  state.baseEtag=chosen===local?(local?.baseEtag||remote?.etag||null):remote?.etag||null;
  if(chosen){state.fields=cleanFields({...defaultFields(product),...chosen.fields});state.manifest=chosen.photoManifest||{};state.aiRequest=chosen.aiRequest||null;state.aiAck=chosen===local?chosen.aiAck||0:chosen.aiRequest?.at||0;}
  if(remoteResult.status==='rejected')$('cloud-error').textContent=message(remoteResult.reason);
  if(localResult.status==='rejected')$('cloud-error').textContent=message(localResult.reason);
  if(local&&remote&&chosen===local&&local.baseEtag&&local.baseEtag!==remote.etag){state.etag=null;$('cloud-error').textContent='공유 초안과 이 기기의 버전이 달라요. 현재 내용은 이 기기에 보관했어요. 공유 초안을 다시 열어 비교해 주세요.';}
  for(const key of PHOTO_SLOTS){const info=state.manifest[key];if(!info||!/^[a-f0-9]{64}$/.test(info.id))continue;try{const blob=await deviceRead(await db(),'photos',uid+'|'+info.id);if(seq!==openSeq||uid!==state.uid)return;if(blob instanceof Blob){state.blobs.set(info.id,blob);state.stored.add(info.id);state.photos[key]=info.id;if(!state.urls.has(info.id))state.urls.set(info.id,URL.createObjectURL(blob));}}catch(error){$('cloud-error').textContent=message(error);}}
  if(seq!==openSeq||uid!==state.uid)return;
  $('detail-form').hidden=false;$('empty-editor').hidden=true;$('save-draft').disabled=false;$('save-status').textContent=chosen===local?'이 기기의 초안을 열었어요.':chosen?'공유 초안을 열었어요.':'새 초안이에요.';populate();renderMissing();generate();
  try{await persistLocal();await deviceWrite(await db(),'drafts',uid+'|last-product',{key:product.key});}catch(error){say(message(error));}
 }finally{clearTimeout(timeout);if(seq===openSeq){state.opening=false;$('choose-first').hidden=false;}}
}
$('reload-cloud').onclick=()=>{if(!state.product||state.opening)return;if(confirm('이 기기의 글이 공유 초안의 내용으로 바뀌어요. 공유 초안을 다시 열까요?'))persistLocal().then(()=>selectProduct(state.product,{sharedOnly:true})).catch(error=>say(message(error)));};
async function saveDraft(request=false){
 if(!state.product||state.opening||!state.uid)return;const seq=openSeq,uid=state.uid,version=state.version;
 if(request){const fields=missingFields(state.fields,state.photos);if(!fields.length)return;state.aiRequest={at:Date.now(),fields};state.aiAck=0;renderMissing();}
 $('save-draft').disabled=$('request-ai').disabled=true;$('save-status').textContent='초안을 저장하고 있어요.';
 const draft=snapshot();const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);
 try{
  await persistLocal();if(seq!==openSeq||uid!==state.uid)return;if(!state.etag)throw Error('공유 초안을 불러오지 못했어요. 이 기기에는 보관했어요. 공유 초안을 다시 열어 주세요.');
  const result=await saveCloud({auth,draft,etag:state.etag,signal:controller.signal});if(seq!==openSeq||uid!==state.uid)return;state.etag=state.baseEtag=result.etag;state.cloudOK=true;if(draft.aiRequest)state.aiAck=draft.aiRequest.at;await persistLocal();if(seq!==openSeq||uid!==state.uid)return;
  $('cloud-error').textContent='';$('save-status').textContent=version===state.version?'글 공유 저장 · 사진 이 기기 보관 완료':'글 공유 저장 완료 · 새 수정은 아직 이 기기에 있어요.';say(request?'총괄에게 요청됨':'초안을 저장했어요.');
 }catch(error){if(seq!==openSeq||uid!==state.uid)return;$('cloud-error').textContent=message(error);$('save-status').textContent=state.deviceOK?'이 기기에 보관 · 공유 저장 미완료':'저장하지 못했어요.';if(request)say('요청을 아직 공유하지 못했어요. 아래 저장 안내를 확인해 주세요.');}
 finally{clearTimeout(timeout);if(seq===openSeq&&uid===state.uid){$('save-draft').disabled=false;renderMissing();}}
}
$('save-draft').onclick=()=>saveDraft();$('request-ai').onclick=()=>saveDraft(true);$('detail-form').onsubmit=e=>e.preventDefault();

function releasePhotos(){for(const url of state.urls.values())URL.revokeObjectURL(url);state.urls.clear();state.blobs.clear();state.stored.clear();cropBitmap?.close();cropBitmap=null;cropImageId='';}
function clearRender(){clearTimeout(renderTimer);state.worker?.terminate();state.worker=null;state.busy=false;state.sent.clear();clearFiles();state.meta=null;state.readyVersion=-1;}
function clearFiles(){for(const url of state.fileUrls)URL.revokeObjectURL(url);state.fileUrls=[];state.files=[];$('preview-image').hidden=true;$('preview-image').removeAttribute('src');$('preview-empty').hidden=false;$('panel-downloads').replaceChildren();setExports(false);}
function setExports(on){for(const key of ['download-detail','download-thumbnail','download-sections'])$(key).disabled=!on;for(const a of $('panel-downloads').querySelectorAll('a')){a.hidden=!on;}}
async function generate(){
 if(!state.uid||!state.fields||state.busy)return;
 if(PHOTO_SLOTS.some(key=>!state.photos[key])){$('render-status').textContent='누끼 PNG를 넣어 주세요. 첫 사진이 네 칸에 함께 들어가요.';$('render-size').textContent='';return;}
 const version=state.version,seq=openSeq;state.busy=true;$('render-status').textContent='미리보기를 만들고 있어요.';
 try{
 const ids=[...new Set(Object.values(state.photos))],uploads=[];for(const id of state.sent)if(!ids.includes(id))state.sent.delete(id);for(const id of ids)if(!state.sent.has(id))uploads.push({id,bytes:await state.blobs.get(id).arrayBuffer()});if(seq!==openSeq)return;
  if(!state.worker){const url=new URL('./detail-maker-worker.js',import.meta.url);url.searchParams.set('v',document.body.dataset.build);const worker=new Worker(url);state.worker=worker;worker.onmessage=receive;worker.onerror=()=>{if(worker!==state.worker)return;state.busy=false;state.worker.terminate();state.worker=null;state.sent.clear();$('render-status').textContent='그림틀을 불러오지 못했어요. 연결을 확인하고 글을 한 번 수정해 주세요.';};}
  for(const p of uploads)state.sent.add(p.id);state.worker.postMessage({id:version,fields:cleanFields(state.fields),photos:{...state.photos},uploads},uploads.map(p=>p.bytes));
 }catch(error){if(seq!==openSeq)return;state.busy=false;$('render-status').textContent=message(error);}
}
function receive(event){
 const r=event.data;if(r.type==='status'){$('render-status').textContent=r.text;return;}state.busy=false;if(r.id!==state.version){generate();return;}if(!state.uid)return;
 if(r.type==='error'){state.worker?.terminate();state.worker=null;state.sent.clear();$('render-status').textContent='그림을 만들지 못했어요. '+r.message;setExports(false);return;}if(r.type!=='result')return;
 clearFiles();state.files=r.files;state.meta=r.meta;for(const file of r.files){file.url=URL.createObjectURL(new Blob([file.bytes],{type:file.name.endsWith('.jpg')?'image/jpeg':'image/png'}));state.fileUrls.push(file.url);}
 state.readyVersion=r.id;$('preview-empty').hidden=true;$('preview-image').hidden=false;$('preview-stage').classList.remove('pending');showPreview();
 const stem=safeName(state.fields.name);for(const file of state.files.filter(f=>/^0[1-5]_/.test(f.name))){const a=document.createElement('a');a.href=file.url;a.download=stem+'_'+file.name;a.textContent=file.name.slice(0,-4).replace('_',' · ');$('panel-downloads').append(a);}
 setExports(true);$('render-status').textContent='다섯 칸이 준비됐어요. 글을 바꾸면 그림도 바뀌어요.';
}
function showPreview(){const file=state.files.find(f=>f.name===(state.format==='detail'?'detail.png':'thumbnail.jpg'));if(file){const image=$('preview-image');image.src=file.url;const dimensions=state.format==='detail'?state.meta.detail:state.meta.thumbnail;image.width=dimensions[0];image.height=dimensions[1];$('render-size').textContent=dimensions.join(' × ')+'px';}$('preview-stage').classList.toggle('thumbnail',state.format==='thumbnail');$('preview-stage').classList.toggle('actual',state.actual);$('show-detail').setAttribute('aria-pressed',String(state.format==='detail'));$('show-thumbnail').setAttribute('aria-pressed',String(state.format==='thumbnail'));$('section-jump').disabled=state.format!=='detail';}
$('show-detail').onclick=()=>{state.format='detail';showPreview();$('preview-stage').scrollTop=0;};$('show-thumbnail').onclick=()=>{state.format='thumbnail';showPreview();$('preview-stage').scrollTop=0;};$('actual-size').onclick=()=>{state.actual=!state.actual;$('actual-size').setAttribute('aria-pressed',String(state.actual));$('actual-size').textContent=state.actual?'화면에 맞추기':'100% 보기';showPreview();};
$('section-jump').onchange=()=>{if(!state.meta)return;const index=+$('section-jump').value,y=state.meta.sections.slice(0,index).reduce((sum,p)=>sum+p.px[1],0),image=$('preview-image');$('preview-stage').scrollTop=y*image.getBoundingClientRect().width/860;};
const safeName=name=>(name||'무무토리').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,80);
function downloadFile(name){if(state.readyVersion!==state.version)return;const file=state.files.find(f=>f.name===name);if(!file)return;const a=document.createElement('a');a.href=file.url;a.download=safeName(state.fields.name)+'_'+(name==='detail.png'?'상세_전체판_860.png':'섬네일_가_1000.jpg');a.click();}
$('download-detail').onclick=()=>downloadFile('detail.png');$('download-thumbnail').onclick=()=>downloadFile('thumbnail.jpg');$('download-sections').onclick=()=>{if(state.readyVersion!==state.version)return;const url=URL.createObjectURL(pngZip(state.files.filter(f=>/^0[1-5]_/.test(f.name))));const a=document.createElement('a');a.href=url;a.download=safeName(state.fields.name)+'_상세_5칸.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
window.addEventListener('pagehide',()=>{clearTimeout(saveTimer);persistLocal().catch(()=>{});});
window.addEventListener('beforeunload',event=>{if(state.product&&!state.deviceOK){event.preventDefault();event.returnValue='';}});
auth.onAuth(async user=>{
 if(authInitialized&&(user?.uid||'')===state.uid)return;authInitialized=true;const seq=++authSeq;++openSeq;clearTimeout(saveTimer);abortCloud?.abort();clearRender();releasePhotos();state.uid=user?.uid||'';state.product=null;state.fields=null;state.catalog=[];state.photos={};state.manifest={};state.opening=false;$('product-results').replaceChildren();$('product-dialog').close();$('workspace').hidden=!state.uid;$('choose-product').disabled=!state.uid;$('save-draft').disabled=true;
 if(!state.uid){$('auth-status').hidden=false;$('auth-status').replaceChildren();const p=document.createElement('p');p.textContent='운영홈 계정으로 로그인하고 소품을 골라 주세요.';const b=document.createElement('button');b.textContent='운영홈 로그인';b.className='primary';b.onclick=()=>auth.signIn().catch(error=>say(message(error)));$('auth-status').append(p,b);return;}
 $('auth-status').hidden=true;$('detail-form').hidden=true;$('empty-editor').hidden=false;$('empty-editor').querySelector('h2').textContent='첫 소품을 골라 볼까요?';$('choose-first').hidden=false;$('product-name').textContent='상품을 골라 주세요';$('product-meta').textContent='';$('save-status').textContent='';$('render-status').textContent='상품을 고른 뒤 누끼 PNG를 넣어 주세요.';$('render-size').textContent='';state.deviceOK=false;await catalog();if(seq!==authSeq)return;try{const last=await deviceRead(await db(),'drafts',state.uid+'|last-product');if(seq!==authSeq)return;const wanted=new URL(location.href).searchParams.get('draft')||last?.key;if(wanted){const row=detailRows(state.catalog,state.groups,'',true).find(row=>{try{return productDetails(row).key===wanted;}catch{return false;}});if(row)await selectProduct(productDetails(row));}}catch(error){if(seq===authSeq)say(message(error));}
});
