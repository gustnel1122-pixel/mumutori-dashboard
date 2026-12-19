
'use strict';
const assert=require('node:assert/strict'), http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const day1=new Date('2026-12-16T14:59:58Z');
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}); fs.createReadStream(file).pipe(res);
});
function set(name,id,decision='판매',stock=0){return {id,name,batch:'1차',kind:'인형',status:'판매 준비',stock,sale:{decision,barcode:id==='a'?'000111':id==='b'?'000222':'000333'},links:[],receipts:[]};}
async function main(){
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.ERP_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:850},serviceWorkers:'block'});
   let reads=0,writes=0,live=0,autoInitial=false;const reportDays=[];
   const data={schema:'product-v5-fresh-v1',products:[set('팔린 밤 키링','a','보류'),set('안 팔린 상품','b'),set('미등록 현장 소품','c','보류',0)],materials:[],sets:[],
     basketData:{baskets:[{number:1},{number:2}],assignments:[{productId:'a',optionKey:'product',baskets:[2]}]}};
   data.products[2].lotHistory=[{eventType:'manual_store_sale',quantity:1,saleAt:'2026-12-15T23:59:59+09:00',at:'2026-12-16T02:00:00+09:00'}];
   const reported=[];page.on('pageerror',e=>reported.push(e.message));page.on('console',s=>{if(s.type()==='error'&&s.text().includes('Content Security Policy'))reported.push(s.text());});
   await page.clock.install({time:day1});
   await page.clock.pauseAt(new Date(day1.getTime()+100));
   await page.route('**/*',async route=>{
    const req=route.request(),url=req.url();
    if(url.startsWith(base+'/src/fbauth.js')) return route.fulfill({status:200,contentType:'text/javascript',body:"let u={uid:'fake'}; export const current=()=>u; const c=new Set(); export const onAuth=f=>{c.add(f);queueMicrotask(()=>f(u));return()=>c.delete(f)}; export const signIn=async()=>{}; export const dbUrl=async p=>location.origin+'/mock/'+p; window.testLogout=()=>{u=null;c.forEach(f=>f(null));};"});
    if(url.startsWith(base+'/mock/hub/productStoreCloseV1/')){
     if(req.method()!=='GET')writes++;
     const date=new URL(url).pathname.split('/').at(-1);reportDays.push(date);
     const rowCount=date==='2026-12-15'?2:0;
     const report={version:1,date,source:'toss_pos_yeonnam_closed',closed:true,
       closedAt:(date==='2026-12-15'?'2026-12-16':'2026-12-17')+'T00:00:00+09:00',rowCount,totalQuantity:rowCount?3:0};
     if(rowCount)report.rows=[{name:'팔린 밤 키링',barcode:'000111',quantity:2},{name:'가상 미등록 소품',quantity:1}];
     return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(!autoInitial&&date==='2026-12-15'?null:report)});
    }
    if(url.startsWith(base+'/mock/productCatalogPrivate/products_v5')){
     if(req.method()!=='GET')writes++;
     reads++;
     return route.fulfill({status:200,contentType:'application/json',headers:{ETag:'"fake"'},body:JSON.stringify(data)});
    }
    if(url.startsWith(base+'/')) return route.continue();
    live++;return route.abort();
   });
   for(const [version,url] of [['live entry','/products.html']]){
    await page.goto(base+url,{waitUntil:'domcontentloaded'});
    const img=page.locator('[data-checklist-picture]');
    await img.waitFor();
    await img.evaluate(node=>node.decode());
    assert.match(await img.getAttribute('alt'),/2026-12-15 판매분 · 1줄/);
    assert.match(await page.locator('[data-checklist-status]').innerText(),/마감 자료 확인 필요/);
    const payload=(state,day='2026-12-15')=>['# '+day+' 상품별 판매','- 확인 상태 — '+state,
      '- 마감 시각 — 2026-12-16T00:00:00+09:00','- 상품 판매 1개','- 일별 취소 0건',
      '| 상품 | 바코드 | POS 판매 수량 | 상품별 취소 |','|---|---|---:|---:|','| 팔린 밤 키링 | 000111 | 1 | 0 |'].join('\n');
    const load=async (state,day='2026-12-15')=>page.locator('[data-checklist-pos-report]').setInputFiles({name:'mock-pos.md',mimeType:'text/plain',buffer:Buffer.from(payload(state,day))});
    await load('당일 중간자료');
    await page.getByText(/중간 자료는 제외해요/).waitFor();
    await load('마감 확정','2026-12-14');
    await page.getByText(/2026-12-15.*파일을 골라/).waitFor();
    await load('마감 확정');
    await page.getByText('2026-12-15 POS 마감 확인',{exact:true}).waitFor();
    const decoded=decodeURIComponent((await img.getAttribute('src')).split(',').slice(1).join(','));
    assert.match(decoded,/팔린 밤 키링/);assert.match(decoded,/미등록 현장 소품/);assert.match(decoded,/미정/);
    assert.doesNotMatch(decoded,/안 팔린 상품/);
    await page.getByRole('button',{name:'바구니 2',exact:true}).click();
    assert.equal(await page.getByRole('searchbox').inputValue(),'바구니 2');
    assert.equal(await page.locator('[data-product="a"]').count(),1);
    const anchor=page.getByRole('link',{name:'이미지 저장'});
    const [download]=await Promise.all([page.waitForEvent('download'),anchor.click()]);
    assert.equal(download.suggestedFilename(),'무무토리-체크리스트-2026-12-16.svg');
    const readsBefore=reads;
    await page.clock.runFor(2500);
    await page.getByText('2026-12-16 POS 마감 확인',{exact:true}).waitFor();
    assert.equal(reads,readsBefore+1);
    assert.deepEqual(reportDays,['2026-12-15','2026-12-16']);
    assert.match(await img.getAttribute('alt'),/2026-12-16 판매분 · 0줄/);
    assert.doesNotMatch(decodeURIComponent(await img.getAttribute('src')),/팔린 밤 키링/);
    await page.getByText(/전날 확인된 매장 실판매 품목이 없어요/).waitFor();
    autoInitial=true;
    await page.clock.setSystemTime(day1);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.getByText('2026-12-15 POS 마감 확인',{exact:true}).waitFor();
    assert.deepEqual(reportDays,['2026-12-15','2026-12-16','2026-12-15']);
    assert.match(await img.getAttribute('alt'),/2026-12-15 판매분 · 3줄/);
    const auto=decodeURIComponent(await img.getAttribute('src'));
    assert.match(auto,/가상 미등록 소품/);
    assert.match(auto,/바구니 2/);
    assert.doesNotMatch(auto,/안 팔린 상품/);
    assert.equal(await page.locator('[data-checklist-pos-report]').isVisible(),false);
    const sizing=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sizing[0]<=sizing[1]);
    await page.evaluate(()=>window.testLogout());
    await page.getByText(/로그인이 바뀌었어요/).waitFor();assert.equal(await img.count(),0);
    assert.equal(writes,0);assert.equal(live,0);assert.deepEqual(reported,[]);
    console.log(version,width+'px', 'real D-1-only / refuses partial or wrong date / local fallback / auto private feed / midnight verified zero / logout PASS');
   }
   await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;server.close()});
