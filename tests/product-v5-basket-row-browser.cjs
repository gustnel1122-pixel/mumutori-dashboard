'use strict';
// Fictional data only: the private ledger and login are mocked in the browser.
// Checks that basket names on product rows are shown whole (wrapping if needed) and are
// never covered by the tag checkbox, on a 390px phone and on a PC.
// SHOT_DIR=<folder> saves one picture per width.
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
const rows=[['rice','가상 주먹밥 브로치',101],['bread','가상 식빵 브로치',101],['bear','가상 무서운 북극곰',102],['butter','가상 버터스틱 말랑이',103],['duck','가상 카피바라 오리튜브',6]];
const baskets=[{number:6,name:'바구니 6'},{number:101,name:'1500원존 매대 선반안'},{number:102,name:'카운터'},{number:103,name:'S-1'}];

async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,executablePath:process.env.ERP_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  try{
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:2,serviceWorkers:'block'});
      const data={schema:'product-v5-fresh-v1',materials:[],sets:[],products:rows.map(([id,name],i)=>item(id,name,String(900001+i))),
        basketData:{baskets,assignments:rows.map(([productId,,number])=>({productId,optionKey:'product',baskets:[number]}))}};
      let writes=0,outside=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',async route=>{
        const req=route.request(),url=req.url();
        if(!['GET','HEAD'].includes(req.method())){writes++;return route.abort();}
        if(url.startsWith(base+'/src/fbauth.js')) return route.fulfill({status:200,contentType:'text/javascript',body:"const u={uid:'fake'}; export const current=()=>u; export const onAuth=f=>{queueMicrotask(()=>f(u));return()=>{}}; export const signIn=async()=>{}; export const dbUrl=async p=>location.origin+'/mock/'+p;"});
        if(url.startsWith(base+'/mock/hub/')) return route.fulfill({status:200,contentType:'application/json',body:'null'});
        if(url.startsWith(base+'/mock/productCatalogPrivate/products_v5')) return route.fulfill({status:200,contentType:'application/json',headers:{ETag:'1'},body:JSON.stringify(data)});
        if(url.startsWith(base+'/')) return route.continue();
        outside++;return route.abort();
      });
      await page.goto(base+'/products.html',{waitUntil:'domcontentloaded'});
      await page.locator('[data-product="duck"] .product-basket-labels strong').waitFor();
      await page.addStyleTag({content:'.pwa-notices{display:none!important}'});
      const result=await page.evaluate(ids=>ids.map(id=>{
        const card=document.querySelector(`[data-product="${id}"]`);card.scrollIntoView({block:'center'});
        const pick=card.querySelector('.tag-pick-row').getBoundingClientRect();
        const nameBox=card.querySelector('.product-row-name').getBoundingClientRect();
        const title=card.querySelector('.product-row-name > span');
        const strong=card.querySelector('.product-basket-labels strong');
        const range=document.createRange();range.selectNodeContents(strong);
        const lines=[...range.getClientRects()];
        const titleRange=document.createRange();titleRange.selectNodeContents(title);
        const first=titleRange.getClientRects()[0];
        const s=strong.getBoundingClientRect();
        const covering=document.elementFromPoint(s.left+2,s.top+s.height/2);
        return {id,text:strong.textContent,pickRight:pick.right,nameLeft:nameBox.left,nameRight:nameBox.right,
          titleStart:first.left,labelLeft:s.left,labelRight:s.right,
          linesInside:lines.every(r=>r.left>=nameBox.left-0.5&&r.right<=nameBox.right+0.5),lineCount:new Set(lines.map(r=>Math.round(r.top))).size,
          clipped:strong.scrollWidth>strong.clientWidth+1,labelOnTop:covering===strong||strong.contains(covering)};
      }),rows.map(([id])=>id));
      for(const row of result){
        assert.ok(row.labelLeft>=row.pickRight,`${width} ${row.text}: tag checkbox does not cover the basket name`);
        assert.ok(row.titleStart>=row.pickRight,`${width} ${row.id}: tag checkbox does not cover the product name start`);
        assert.ok(row.linesInside&&!row.clipped,`${width} ${row.text}: basket name is shown whole`);
        assert.ok(row.labelOnTop,`${width} ${row.text}: nothing sits on top of the basket name`);
      }
      assert.deepEqual(result.map(row=>row.text),['1500원존 매대 선반안','1500원존 매대 선반안','카운터','S-1','바구니 6']);
      for(const row of result.filter(row=>row.text!=='1500원존 매대 선반안')) assert.equal(row.lineCount,1,`${width} ${row.text}: short names stay on one line`);
      if(width===390){
        // The phone row keeps the product name column at least as wide as before.
        assert.ok(result.every(row=>row.nameRight-row.nameLeft>=80),'phone row keeps room for the product name');
        const box=await page.evaluate(()=>({checkbox:[...document.querySelectorAll('.tag-pick-row')].every(l=>{const r=l.getBoundingClientRect();return r.height>=44&&r.width>=24})}));
        assert.ok(box.checkbox,'tag checkbox stays at least 24px wide and 44px tall to tap');
        // The tag box sits over the small photo slot, so no sliver of the photo peeks out on tall rows.
        assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#grid-p .product-row')].every(card=>{const p=card.querySelector('.tag-pick-row').getBoundingClientRect(),i=card.querySelector('.product-row-photo').getBoundingClientRect();return i.top>=p.top-0.5&&i.bottom<=p.bottom+0.5&&i.right<=p.right+0.5})),'photo slot stays under the tag box');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'no sideways scroll');
      // The checkbox itself still works.
      await page.locator('[data-tag-pick="rice"]').check();
      assert.equal(await page.locator('[data-tag-pick="rice"]').isChecked(),true);
      await page.locator('[data-tag-pick="rice"]').uncheck();
      if(shots){await page.locator('#grid-p').screenshot({path:path.join(shots,width===390?'6_상품줄_바구니이름_폰390.png':'7_상품줄_바구니이름_PC.png')});}
      assert.equal(writes,0);assert.equal(outside,0);assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close();server.close();}
}
main().then(()=>console.log('basket row names: ok')).catch(error=>{console.error(error);process.exitCode=1;});
