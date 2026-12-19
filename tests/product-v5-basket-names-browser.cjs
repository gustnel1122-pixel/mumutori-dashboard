'use strict';
// Fictional data only: the private ledger and login are mocked in the browser.
// Checks that people add, choose and search baskets by place name, never by number.
// SHOT_DIR=<folder> saves the three phone (390) pictures.
const assert=require('node:assert/strict'), http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const shots=process.env.SHOT_DIR||'';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}); fs.createReadStream(file).pipe(res);
});
const item=(id,name,barcode)=>({id,name,batch:'3차',kind:'소품',status:'판매 준비',stock:40,sale:{decision:'판매',barcode},links:[],receipts:[]});
async function photo(page,name){if(!shots)return;await page.addStyleTag({content:'.pwa-notices{display:none!important}'});await page.screenshot({path:path.join(shots,name)});}
const numberText=/\d+\s*번|바구니\s*\d{3,}|\b10[0-9]\b/;
async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.ERP_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,serviceWorkers:'block'});
    let data={schema:'product-v5-fresh-v1',materials:[],sets:[],products:[item('rice','가상 주먹밥 브로치','900001'),item('bread','가상 식빵 브로치','900002'),item('duck','가상 오리튜브','900003')],
      basketData:{baskets:[1,2,3,4,5].map(number=>({number,name:''})).concat([{number:101,name:'1500원존 매대 선반안'}]),
        assignments:[{productId:'rice',optionKey:'product',baskets:[101]},{productId:'bread',optionKey:'product',baskets:[101]}]}};
    let etag=1, writes=[], outside=0;
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',async route=>{
      const req=route.request(),url=req.url();
      if(url.startsWith(base+'/src/fbauth.js')) return route.fulfill({status:200,contentType:'text/javascript',body:"const u={uid:'fake'}; export const current=()=>u; export const onAuth=f=>{queueMicrotask(()=>f(u));return()=>{}}; export const signIn=async()=>{}; export const dbUrl=async p=>location.origin+'/mock/'+p;"});
      if(url.startsWith(base+'/mock/hub/')) return route.fulfill({status:200,contentType:'application/json',body:'null'});
      if(url.startsWith(base+'/mock/productCatalogPrivate/products_v5')){
        if(req.method()==='PUT'){
          if(req.headers()['if-match']!==String(etag)) return route.fulfill({status:412,body:'null'});
          data=JSON.parse(req.postData());etag++;writes.push(structuredClone(data.basketData));
          return route.fulfill({status:200,contentType:'application/json',body:req.postData()});
        }
        return route.fulfill({status:200,contentType:'application/json',headers:{ETag:String(etag)},body:JSON.stringify(data)});
      }
      if(url.startsWith(base+'/')) return route.continue();
      outside++;return route.abort();
    });
    await page.goto(base+'/products.html',{waitUntil:'domcontentloaded'});
    const rice=page.locator('[data-product="rice"]');
    await rice.waitFor();
    // Product rows show the place name, never a number.
    assert.match(await rice.locator('.product-basket-labels').innerText(),/1500원존 매대 선반안/);
    assert.doesNotMatch(await page.locator('#grid-p').innerText(),numberText);
    assert.equal(await page.locator('#product-search').getAttribute('placeholder'),'상품명 · 바코드 · 바구니 이름');
    await photo(page,'0_상품목록_폰390.png');

    // 1) Add a basket: one name box only.
    await page.getByRole('button',{name:'바구니 목록'}).click();
    const dialog=page.locator('#basket-dialog');
    await dialog.getByRole('heading',{name:'1500원존 매대 선반안'}).waitFor();
    await dialog.getByRole('heading',{name:'바구니 1',exact:true}).waitFor();
    assert.doesNotMatch(await dialog.innerText(),numberText);
    await dialog.getByRole('button',{name:'바구니 추가'}).click();
    assert.equal(await dialog.locator('input[name="number"]').count(),0);
    assert.equal(await dialog.locator('#basket-editor input').count(),1);
    const nameBox=dialog.getByLabel('바구니 이름 (자리)');
    await nameBox.fill('계산대 옆 바구니');
    await photo(page,'1_바구니추가_폰390.png');
    await nameBox.fill('1500원존 매대 선반 안');
    await dialog.getByRole('button',{name:'저장'}).click();
    await dialog.getByText('같은 이름의 바구니가 이미 있어요.').waitFor();
    await photo(page,'1b_같은이름막힘_폰390.png');
    assert.equal(writes.length,0);
    await nameBox.fill('계산대 옆 바구니');
    await dialog.getByRole('button',{name:'저장'}).click();
    await dialog.getByRole('heading',{name:'계산대 옆 바구니'}).waitFor();
    assert.equal(writes.length,1);
    assert.deepEqual(writes[0].baskets.find(b=>b.name==='계산대 옆 바구니'),{number:102,name:'계산대 옆 바구니'});
    assert.doesNotMatch(await dialog.innerText(),numberText);
    await dialog.getByRole('button',{name:'닫기'}).click();

    // 2) Put a product in a basket by choosing its name.
    const duck=page.locator('[data-product="duck"]');
    await duck.locator('.product-row-toggle').click();
    await duck.getByRole('button',{name:'바구니 정하기'}).click();
    const choices=dialog.locator('.basket-choices label');
    await choices.first().waitFor();
    assert.deepEqual(await choices.allInnerTexts(),['바구니 1','바구니 2','바구니 3','바구니 4','바구니 5','1500원존 매대 선반안','계산대 옆 바구니']);
    await dialog.getByLabel('계산대 옆 바구니').check();
    await photo(page,'2_상품에바구니정하기_폰390.png');
    await dialog.getByRole('button',{name:'바구니 저장'}).click();
    await dialog.getByText('저장했어요.').waitFor();
    assert.deepEqual(writes.at(-1).assignments.find(a=>a.productId==='duck').baskets,[102]);
    await dialog.getByRole('button',{name:'닫기'}).click();

    // 3) Search by the place name gathers what is in it.
    const search=page.locator('#product-search');
    await search.fill('1500원존 매대 선반안');
    await page.locator('#view-p[data-basket-search]').waitFor();
    assert.deepEqual((await page.locator('#grid-p [data-product]').evaluateAll(n=>n.map(x=>x.dataset.product))).sort(),['bread','rice']);
    await photo(page,'3_이름검색_폰390.png');
    await search.fill('1500원존매대선반 안');
    assert.equal(await page.locator('#grid-p [data-product]').count(),2);
    await search.fill('1500원존');
    assert.deepEqual((await page.locator('#grid-p [data-product]').evaluateAll(n=>n.map(x=>x.dataset.product))).sort(),['bread','rice']);
    await search.fill('101');
    assert.equal(await page.locator('#view-p[data-basket-search]').count(),0);
    assert.equal(await page.locator('#grid-p [data-product]').count(),0);
    await search.fill('계산대 옆 바구니');
    assert.deepEqual(await page.locator('#grid-p [data-product]').evaluateAll(n=>n.map(x=>x.dataset.product)),['duck']);
    assert.match(await page.locator('[data-product="duck"] .product-basket-labels').innerText(),/계산대 옆 바구니/);
    assert.deepEqual(errors,[]);
    assert.equal(outside,0);
    console.log('basket names ok · writes',writes.length);
  } finally { await browser.close(); server.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
