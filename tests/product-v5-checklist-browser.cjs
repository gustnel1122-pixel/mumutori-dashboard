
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
   let reads=0,writes=0,live=0;
   const data={schema:'product-v5-fresh-v1',products:[set('예시 밤 키링','a'),set('예시 쌀 인형','b'),set('보류 상품','c','보류',42)],materials:[],sets:[],
     basketData:{baskets:[{number:1},{number:2}],assignments:[{productId:'a',optionKey:'product',baskets:[2]}]}};
   const reported=[];page.on('pageerror',e=>reported.push(e.message));page.on('console',s=>{if(s.type()==='error'&&s.text().includes('Content Security Policy'))reported.push(s.text());});
   await page.clock.install({time:day1});
   await page.clock.pauseAt(new Date(day1.getTime()+100));
   await page.route('**/*',async route=>{
    const req=route.request(),url=req.url();
    if(url.startsWith(base+'/src/fbauth.js')) return route.fulfill({status:200,contentType:'text/javascript',body:"let u={uid:'fake'}; export const current=()=>u; const c=new Set(); export const onAuth=f=>{c.add(f);queueMicrotask(()=>f(u));return()=>c.delete(f)}; export const signIn=async()=>{}; export const dbUrl=async p=>location.origin+'/mock/'+p; window.testLogout=()=>{u=null;c.forEach(f=>f(null));};"});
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
    assert.match(await img.getAttribute('alt'),/2026-12-16 · 2줄/);
    const decoded=decodeURIComponent((await img.getAttribute('src')).split(',').slice(1).join(','));
    assert.match(decoded,/예시 밤 키링/);assert.match(decoded,/예시 쌀 인형/);assert.match(decoded,/미정/);assert.doesNotMatch(decoded,/보류 상품/);
    await page.getByRole('button',{name:'2번',exact:true}).click();
    assert.equal(await page.getByRole('searchbox').inputValue(),'바구니 2번');
    assert.equal(await page.locator('[data-product="a"]').count(),1);assert.equal(await page.locator('[data-product="b"]').count(),0);
    await page.getByRole('button',{name:'미정',exact:true}).click();
    assert.equal(await page.locator('[data-product="a"]').count(),0);assert.equal(await page.locator('[data-product="b"]').count(),1);
    await page.getByRole('button',{name:'전체',exact:true}).first().click();
    assert.equal(await page.locator('#grid-p [data-product]').count(),2);
    const anchor=page.getByRole('link',{name:'이미지 저장'});
    const [download]=await Promise.all([page.waitForEvent('download'),anchor.click()]);
    assert.equal(download.suggestedFilename(),'무무토리-체크리스트-2026-12-16.svg');
    if(width===390 && process.env.CHECKLIST_PREVIEW){await page.locator('#daily-checklist').screenshot({path:process.env.CHECKLIST_PREVIEW,timeout:9000});}
    const readsBefore=reads;
    data.basketData.assignments.push({productId:'b',optionKey:'product',baskets:[1]});
    await page.clock.runFor(2500);
    await page.waitForFunction(()=>document.querySelector('[data-checklist-picture]')?.alt.includes('2026-12-17'));
    assert.equal(reads,readsBefore+1);
    const newSvg=decodeURIComponent((await img.getAttribute('src')).split(',').slice(1).join(','));
    assert.doesNotMatch(newSvg,/미정|2026-12-16/);assert.match(newSvg,/1번/);
    assert.equal(await anchor.getAttribute('download'),'무무토리-체크리스트-2026-12-17.svg');
    const sizing=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(sizing[0]<=sizing[1]);
    await page.evaluate(()=>window.testLogout());
    await page.getByText(/로그인이 바뀌었어요/).waitFor();assert.equal(await img.count(),0);
    assert.equal(writes,0);assert.equal(live,0);assert.deepEqual(reported,[]);
    console.log(version,width+'px', 'checklist / basket lookup / KST rollover / logout privacy PASS');
   }
   await page.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;server.close()});
