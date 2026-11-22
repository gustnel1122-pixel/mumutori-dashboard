const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const modulePromise=import(pathToFileURL(path.join(root,'src/detail-maker-core.mjs')));
const zipPromise=import(pathToFileURL(path.join(root,'src/detail-maker-zip.mjs')));
const fakeAuth=()=>{let uid='owner';return {current:()=>uid?{uid}:null,dbUrl:async p=>'https://database.invalid/'+p+'.json',setUid:v=>uid=v};};
const product={key:'20000271',name:'고추 키링',price:'3000',barcodes:['20000271']};
test('새 상품 기본 글은 오늘 공통 안내를 쓰고 저장된 글은 그대로 보존한다',async()=>{
 const m=await modulePromise,defaults=m.defaultFields(product);
 assert.doesNotMatch(JSON.stringify(defaults),/자수|표정/);
 assert.equal(defaults.detail_note,'가까이서 천천히 살펴봐요.\n봉제 모양은 제품마다 조금씩 다를 수 있어요.');
 const saved={...defaults,caption:'매운 표정',detail_note:'봉제와 자수를 자세히 살펴봐요.\n봉제 · 자수 모양은 제품마다 조금씩 다를 수 있어요.'};
 const restored=m.cleanFields({...m.defaultFields(product),...saved});assert.deepEqual(restored,saved);
 assert.deepEqual(m.cloudDocument({key:product.key,fields:restored},'owner').fields,saved);
});
test('관찰일기 안내는 두 단어를 함께 알려 주며 글을 고치거나 저장을 막지 않는다',async()=>{
 const m=await modulePromise;
 for(const [caption,messages] of [['',[]],['그냥 빵이다',[]],['자수',['자수는 쓰지 않아요']],['매운 표정',['표정은 되도록 빼요']],['자수 표정',['자수는 쓰지 않아요','표정은 되도록 빼요']]]){
  assert.deepEqual(m.captionGuidance(caption),messages);
  assert.equal(m.cleanFields({...m.defaultFields(product),caption}).caption,caption);
 }
});
test('상세 목록은 기존 상품 읽기만 사용하고 원가와 사진을 버린다',async()=>{
 const m=await modulePromise,auth=fakeAuth(),calls=[];
 const rows=await m.readDetailCatalog({auth,rules:{},fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({products:[{id:'p1',name:'고추 키링',sale:{barcode:'20000271',storePrice:3000,decision:'판매'},unitCost:9876543,imageData:'https://seller.invalid/raw.jpg',goods:{stock:66}}]}));}});
 assert.equal(calls.length,1);assert.match(calls[0].url,/productCatalogPrivate\/products_v5.json$/);assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.redirect,'error');assert.deepEqual(Object.keys(rows[0]).sort(),['barcode','decision','id','name','productName','storePrice']);assert.ok(!JSON.stringify(rows).includes('9876543'));assert.ok(!JSON.stringify(rows).includes('seller.invalid'));
});
test('0041 묶음을 재사용하며 다른 가격이나 미입력을 임의로 고르지 않는다',async()=>{
 const m=await modulePromise,catalog=[{id:'a',name:'마늘새',barcode:'20000042',storePrice:5000,decision:'판매'},{id:'b',name:'마늘새',barcode:'20000059',storePrice:5000,decision:'판매'}],groups={groups:[{id:'group:garlic',name:'마늘새',memberIds:['a','b']}]};
 const row=m.detailRows(catalog,groups,'20000059')[0],p=m.productDetails(row);assert.equal(p.key,'group_garlic');assert.equal(p.price,'5000');assert.equal(p.barcodes.length,2);assert.equal(row.members.length,2);catalog[1].storePrice=6000;assert.equal(m.productDetails(m.detailRows(catalog,groups)[0]).price,'');catalog[1].storePrice=null;assert.equal(m.productDetails(m.detailRows(catalog,groups)[0]).price,'');
});
test('저장 주소는 새 초안 하위 경로만 허용한다',async()=>{
 const m=await modulePromise;assert.equal(m.draftPath('20000271'),'hub/mallDetailDrafts/20000271');assert.equal(m.draftPath('group_garlic'),'hub/mallDetailDrafts/group_garlic');for(const value of ['../products_v5','productCatalogPrivate/products_v5','hub','a.b','20000271/../../hub','20000271.json'])assert.throws(()=>m.draftPath(value));assert.notEqual(m.deviceKey('one','20000271'),m.deviceKey('two','20000271'));
});
test('글 초안은 허용한 문구와 사진 메타데이터만, 사진 바이트는 기기에 둔다',async()=>{
 const m=await modulePromise,fields=m.defaultFields(product);fields.unitCost=9876543;fields.price='3000';
 const doc=m.cloudDocument({key:product.key,fields,photoManifest:{thumbnail:{id:'a'.repeat(64),name:'누끼.png',width:1254,height:1254,bytes:'FORBIDDEN_PHOTO_BYTES',source:'https://seller.invalid'}},stock:123},'owner');
 const text=JSON.stringify(doc);assert.ok(!text.includes('9876543'));assert.ok(!text.includes('FORBIDDEN_PHOTO_BYTES'));assert.ok(!text.includes('seller.invalid'));assert.equal(doc.photoManifest.thumbnail.storage,'device-only');assert.equal(doc.fields.price,'3000');assert.equal(doc.fields.material,'');assert.equal(doc.updatedBy,'owner');
});
test('빈 칸은 실제 빈 내용·잘못된 가격·사진을 찾고 요청에는 이름과 시각만 남긴다',async()=>{
 const m=await modulePromise,f=m.defaultFields(product);f.price='abc';const missing=m.missingFields(f,{});assert.ok(missing.some(x=>x.key==='price'));assert.ok(missing.some(x=>x.key==='material'));assert.equal(missing.filter(x=>x.key.startsWith('photo_')).length,4);const d=m.cloudDocument({key:product.key,fields:f,aiRequest:{at:12345,fields:[...missing,{key:'unitCost',label:'금지'}],password:'NO'}},'owner');assert.equal(d.aiRequest.at,12345);assert.ok(!JSON.stringify(d.aiRequest).includes('unitCost'));assert.ok(!JSON.stringify(d.aiRequest).includes('password'));
});
test('공유 읽기는 ETag를 받고 조건부 PUT으로 초안 하나만 저장한다',async()=>{
 const m=await modulePromise,auth=fakeAuth(),calls=[];const fetchImpl=async(url,o)=>{calls.push({url,...o});return new Response(o.method==='GET'?'null':o.body,{status:200,headers:{ETag:o.method==='GET'?'"before"':'"after"'}});};
 const loaded=await m.loadCloud({auth,key:product.key,fetchImpl});assert.equal(loaded.etag,'"before"');const saved=await m.saveCloud({auth,draft:{key:product.key,fields:m.defaultFields(product)},etag:loaded.etag,fetchImpl});assert.equal(saved.etag,'"after"');assert.equal(calls[1].method,'PUT');assert.equal(calls[1].headers['If-Match'],'"before"');assert.ok(calls.every(c=>c.url.endsWith('/hub/mallDetailDrafts/20000271.json')));assert.equal(calls[1].redirect,'error');
});
test('로그아웃·권한 거절·동시 수정·버전 미확인은 성공으로 표시할 수 없다',async()=>{
 const m=await modulePromise,auth=fakeAuth(),draft={key:product.key,fields:m.defaultFields(product)};
 await assert.rejects(()=>m.saveCloud({auth,draft,etag:null,fetchImpl:()=>{throw Error('must not call');}}),/먼저/);
 for(const status of [403,412,500])await assert.rejects(()=>m.saveCloud({auth,draft,etag:'"v"',fetchImpl:async()=>new Response('no',{status})}),status===412?/다른 곳/:status===403?/권한/:/실패/);
 await assert.rejects(()=>m.loadCloud({auth,key:product.key,fetchImpl:async()=>new Response('null')}),/버전/);
 await assert.rejects(()=>m.loadCloud({auth,key:product.key,fetchImpl:async()=>{auth.setUid('other');return new Response('null',{headers:{ETag:'"v"'}});}}),/로그인/);
 auth.setUid('owner');await assert.rejects(()=>m.saveCloud({auth,draft,etag:'"v"',fetchImpl:async()=>{auth.setUid(null);return new Response('{}',{headers:{ETag:'"next"'}});}}),/로그인/);
});
test('확대 범위는 모서리에서도 이미지 안에 있고 이동 때 크기를 유지한다',async()=>{
 const m=await modulePromise;const box=[.3,.2,.7,.6],moved=m.moveBox(box,-100,100);assert.deepEqual(moved,[0,.6000000000000001,.39999999999999997,1]);for(const input of [[NaN,0,0,0],[1,1,0,0],[-2,-3,5,4]]){const [a,b,c,d]=m.clampBox(input);assert.ok(a>=0&&b>=0&&c<=1&&d<=1&&c>a&&d>b);}assert.equal(m.cleanFields({price:'-10'}).price,'');
});
test('정본 그리기 함수와 글꼴의 해시가 공급된 정본과 같다',()=>{
 const a=path.join(root,'assets/detail-maker'),manifest=JSON.parse(fs.readFileSync(path.join(a,'provenance.json')));for(const [name,item] of Object.entries(manifest.assets)){const bytes=fs.readFileSync(path.join(a,name));const digest=crypto.createHash('sha256').update(item.ast_sha256?bytes.toString('utf8').trimEnd():bytes).digest('hex');assert.equal(digest,item.ast_sha256||item.sha256,name);}assert.equal(manifest.assets['thumbnail_template.py'].ast_sha256,'d61748876d02fb7c473d8779111f75f6df8a0d8002f6606b3f18d6ccf19dbca6');assert.equal(manifest.assets['detail_template.py'].ast_sha256,'29be5c16c59b6d98a0b633ac519c70a48834678fd9cb496e0302be121bd1df8a');
});
test('5칸 ZIP은 PNG 원래 바이트와 UTF-8 이름·CRC를 보존한다',async()=>{
 const {pngZip,crc32}=await zipPromise;assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);const files=[{name:'01_소품.png',bytes:Uint8Array.from([137,80,78,71])},{name:'02_확대.png',bytes:Uint8Array.from([1,2,3,4,5])}],bytes=new Uint8Array(await pngZip(files).arrayBuffer()),v=new DataView(bytes.buffer);let pos=0;
 for(const f of files){assert.equal(v.getUint32(pos,true),0x04034b50);assert.equal(v.getUint16(pos+6,true),0x800);assert.equal(v.getUint32(pos+14,true),crc32(f.bytes));const size=v.getUint32(pos+18,true),length=v.getUint16(pos+26,true);assert.equal(new TextDecoder().decode(bytes.slice(pos+30,pos+30+length)),f.name);assert.deepEqual(bytes.slice(pos+30+length,pos+30+length+size),f.bytes);pos+=30+length+size;}assert.equal(v.getUint32(pos,true),0x02014b50);assert.equal(v.getUint32(bytes.length-22,true),0x06054b50);assert.equal(v.getUint16(bytes.length-12,true),2);
});
test('상세는 로그인한 새 페이지에만, 기존 라벨·가격표 작업 코드는 바꾸지 않는다',()=>{
 const shell=fs.readFileSync(path.join(root,'src/detail-maker-shell.html'),'utf8'),app=fs.readFileSync(path.join(root,'src/detail-maker-app.js'),'utf8'),build=fs.readFileSync(path.join(root,'build.py'),'utf8');assert.match(app,/누끼만/);assert.match(shell,/사진은 이 기기의 이 브라우저에만/);assert.match(shell,/\{\{AUTH_TAGS\}\}/);assert.match(app,/auth\.onAuth/);assert.match(build,/network_only_documents=.*'products-detail.html'/);assert.ok(!app.includes('openai'));assert.ok(!app.includes('imageData'));assert.ok(!app.includes('localStorage.clear'));
});
