import {catalogRows,rowMembers,rowMatches} from './catalog-groups.mjs';
import {readCatalog} from './labels-core.mjs';
export const PHOTO_SLOTS=['thumbnail','hero','detail','large'];
export const FIELD_NAMES={name:'상품명',price:'판매가',caption:'관찰일기 한 줄',hero_title:'첫 칸 제목',subtitle:'첫 칸 소개',hero_footer:'첫 칸 끝 문장',detail_title:'확대 칸 제목',detail_note:'확대 칸 안내',photo_title:'큰 사진 제목',photo_caption:'큰 사진 아래 글',photo_footer:'큰 사진 끝 문장',type:'유형',composition:'구성',size:'크기',material:'소재',origin:'제조국',seller:'판매원',size_source:'크기 근거',info_title:'상품 정보 제목',notice_title:'마지막 칸 제목',care_title:'사용 안내 제목',care:'사용 안내',shipping_title:'배송 제목',shipping:'배송 안내',shipping_extra:'추가 배송 안내',exchange_title:'교환 제목',exchange:'교환·반품 안내',color_notice:'색상 안내'};
export const EMPTY_ZOOMS=[[.25,.25,.65,.65],[.1,.05,.65,.45],[.3,.5,.8,.95]];
const trim=v=>String(v??'').trim();
export function detailRows(catalog,groups,query='',all=false){return catalogRows(catalog,groups).filter(row=>rowMatches(row,query,all));}
export function productDetails(row){
 const members=rowMembers(row,true),prices=[...new Set(members.map(p=>p.storePrice))],validPrices=[...new Set(members.map(p=>p.storePrice).filter(p=>Number.isFinite(p)&&p>=0))],missing=members.some(p=>!Number.isFinite(p.storePrice)||p.storePrice<0),price=!missing&&validPrices.length===1?String(validPrices[0]):'';
 const name=trim(row.isGroup?row.name:row.productName||row.name),barcodes=members.map(p=>p.barcode).filter(Boolean);
 // Group keys identify a draft, never invent or replace a product barcode.
 const key=row.isGroup?'group_'+row.id.replace(/^group:/,'').replace(/[^a-zA-Z0-9_-]/g,'_'):barcodes[0];
 if(!key||!/^(?:\d{8}|group_[a-zA-Z0-9_-]{1,90})$/.test(key))throw Error('기존 바코드가 있는 상품을 골라 주세요.');
 return {key,name,price,barcodes,productIds:members.map(p=>p.id),isGroup:!!row.isGroup,priceConflict:validPrices.length>1,priceMissing:missing};
}
export function defaultFields(product){return {name:product.name,price:product.price,caption:'',hero_title:'오늘 만난\n'+product.name,subtitle:'가까이서 천천히 살펴봐요',hero_footer:'가까이서, 천천히 구경해요.',detail_title:'가까이서\n천천히',detail_note:'가까이서 천천히 살펴봐요.\n봉제 모양은 제품마다 조금씩 다를 수 있어요.',photo_title:'사진 속에서\n만난 작은 모습',photo_caption:'우리 사진으로 살펴보기',photo_footer:product.name+' 1개 구성 ㆍ 다른 촬영 소품은 제외예요.',type:'',composition:'',size:'',material:'',origin:'',seller:'무무토리',seller_note:true,size_source:'',info_title:'데려가기 전에\n한 번만 확인해요',notice_title:'받기 전에도,\n받은 뒤에도',care_title:'사용할 때',care:'',shipping_title:'배송 안내 ㆍ 자사몰',shipping:'배송비 3,000원\n20,000원 이상 구매 시 무료배송',shipping_extra:'도서산간 추가 비용은 판매처 안내를 확인해 주세요.',exchange_title:'교환ㆍ반품',exchange:'교환·반품은 구매한 판매처로 접수해 주세요.\n보내시기 전에 해당 판매처의 절차와\n비용 안내를 먼저 확인해 주세요.',color_notice:'화면과 조명에 따라 색이 다르게 보일 수 있어요.',zoom_labels:['','',''],zooms:EMPTY_ZOOMS.map(b=>[...b])};}
export function captionGuidance(value){const text=String(value??'');return [text.includes('자수')?'자수는 쓰지 않아요':'',text.includes('표정')?'표정은 되도록 빼요':''].filter(Boolean);}
export function cleanFields(input={}){
 const fields={};for(const key of Object.keys(FIELD_NAMES))fields[key]=trim(input[key]).slice(0,['care','shipping','exchange'].includes(key)?240:120);
 fields.price=/^\d{1,9}$/.test(fields.price)?fields.price:'';fields.seller_note=input.seller_note===true;
 fields.zoom_labels=Array.from({length:3},(_,i)=>trim(input.zoom_labels?.[i]).slice(0,40));
 fields.zooms=Array.from({length:3},(_,i)=>clampBox(input.zooms?.[i]||EMPTY_ZOOMS[i]));return fields;
}
export function clampBox(box){
 let [x1,y1,x2,y2]=Array.from({length:4},(_,i)=>Number.isFinite(+box?.[i])?Math.max(0,Math.min(1,+box[i])):EMPTY_ZOOMS[0][i]);
 if(x2<x1)[x1,x2]=[x2,x1];if(y2<y1)[y1,y2]=[y2,y1];x1=Math.min(.98,x1);y1=Math.min(.98,y1);x2=Math.max(x1+.02,x2);y2=Math.max(y1+.02,y2);return [x1,y1,x2,y2];
}
export function moveBox(box,cx,cy){const [x1,y1,x2,y2]=clampBox(box),w=x2-x1,h=y2-y1,x=Math.max(0,Math.min(1-w,cx-w/2)),y=Math.max(0,Math.min(1-h,cy-h/2));return [x,y,x+w,y+h];}
export function missingFields(fields,photos={}){
 fields=cleanFields(fields);
 const missing=[];for(const key of ['name','price','caption','hero_title','type','composition','size','material','care'])if(!trim(fields[key]))missing.push({key,label:FIELD_NAMES[key]});
 for(let i=0;i<3;i++)if(!trim(fields.zoom_labels?.[i]))missing.push({key:'zoom_'+i,label:'확대 설명 '+(i+1)});
 for(const key of PHOTO_SLOTS)if(!photos[key])missing.push({key:'photo_'+key,label:({thumbnail:'섬네일',hero:'첫 칸',detail:'확대 칸',large:'큰 사진'})[key]+' 누끼 사진'});
 return missing;
}
export async function readDetailCatalog({auth,fetchImpl=fetch,rules}){
 const rows=await readCatalog({auth,fetchImpl,rules});return rows.map(({id,productName,name,barcode,storePrice,decision})=>({id,productName,name,barcode,storePrice,decision}));
}
export function draftPath(key){if(!/^(?:\d{8}|group_[a-zA-Z0-9_-]{1,90})$/.test(key))throw Error('초안 주소를 확인해 주세요.');return 'hub/mallDetailDrafts/'+key;}
function sameUser(auth,uid){if(!uid||auth.current()?.uid!==uid)throw Error('로그인이 바뀌었어요. 다시 열어 주세요.');}
export function cloudDocument(draft,uid){
 const photoManifest={};for(const key of PHOTO_SLOTS){const p=draft.photoManifest?.[key];if(p&&/^[a-f0-9]{64}$/.test(p.id))photoManifest[key]={id:p.id,name:trim(p.name).slice(0,100),width:+p.width||0,height:+p.height||0,storage:'device-only'};}
 const result={schema:1,key:draft.key,fields:cleanFields(draft.fields),photoManifest,updatedAt:Date.now(),updatedBy:uid};
 if(draft.product)result.product={name:trim(draft.product.name).slice(0,120),barcodes:(draft.product.barcodes||[]).filter(code=>/^\d{8}$/.test(code)),storePrice:/^\d{1,9}$/.test(draft.product.price)?Number(draft.product.price):null,isGroup:!!draft.product.isGroup};
 if(draft.aiRequest){const allowed=new Set(missingFields(draft.fields,{}).map(p=>p.key).concat(Object.keys(FIELD_NAMES),['zoom_0','zoom_1','zoom_2']));const fields=(draft.aiRequest.fields||[]).filter(f=>allowed.has(f.key)).map(f=>({key:f.key,label:trim(f.label).slice(0,80)}));result.aiRequest={at:Number(draft.aiRequest.at)||Date.now(),fields,status:'requested'};}
 return result;
}
export async function loadCloud({auth,key,fetchImpl=fetch,signal}){
 const uid=auth.current()?.uid;sameUser(auth,uid);const url=await auth.dbUrl(draftPath(key));sameUser(auth,uid);
 const r=await fetchImpl(url,{method:'GET',headers:{'X-Firebase-ETag':'true'},cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});sameUser(auth,uid);
 if(!r.ok)throw Error(r.status===401||r.status===403?'공유 초안을 읽을 권한이 없어요. 이 기기의 초안은 계속 쓸 수 있어요.':'공유 초안을 읽지 못했어요. 연결을 확인하고 다시 열어 주세요.');
 const value=await r.json();sameUser(auth,uid);const etag=r.headers.get('ETag');if(!etag)throw Error('공유 초안의 버전을 확인하지 못했어요. 다시 열어 주세요.');
 return {value,etag};
}
export async function saveCloud({auth,draft,etag,fetchImpl=fetch,signal}){
 if(!etag)throw Error('공유 초안을 먼저 불러와 주세요.');const uid=auth.current()?.uid;sameUser(auth,uid);const body=cloudDocument(draft,uid);const url=await auth.dbUrl(draftPath(draft.key));sameUser(auth,uid);
 const r=await fetchImpl(url,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':etag,'X-Firebase-ETag':'true'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});sameUser(auth,uid);
 if(r.status===412)throw Error('다른 곳에서 이 초안이 바뀌었어요. 이 기기의 내용은 보관했어요. 공유 초안을 다시 열어 비교해 주세요.');
 if(!r.ok)throw Error(r.status===401||r.status===403?'공유 초안 저장 권한을 확인하지 못했어요. 이 기기에는 보관했어요.':'공유 저장에 실패했어요. 이 기기에는 보관했어요.');
 const next=r.headers.get('ETag');if(!next)throw Error('공유 저장 응답의 버전을 확인하지 못했어요. 공유 초안을 다시 열어 주세요.');return {etag:next,value:body};
}
export function openDeviceDB(indexedDB=globalThis.indexedDB){return new Promise((resolve,reject)=>{if(!indexedDB)return reject(Error('이 브라우저에서는 사진 보관을 사용할 수 없어요.'));const request=indexedDB.open('mumutori-mall-detail-v1',1);request.onupgradeneeded=()=>{request.result.createObjectStore('drafts');request.result.createObjectStore('photos');};request.onerror=()=>reject(Error('이 기기의 보관함을 열지 못했어요.'));request.onsuccess=()=>resolve(request.result);});}
export function deviceKey(uid,key){return uid+'|'+draftPath(key);}
export function deviceRead(db,store,key){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),r=tx.objectStore(store).get(key);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(Error('이 기기의 저장 내용을 읽지 못했어요.'));});}
export function deviceWrite(db,store,key,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value,key);tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(Error('기기 저장 공간이 부족하거나 보관이 차단됐어요. 사진을 내려받아 보관해 주세요.'));});}
