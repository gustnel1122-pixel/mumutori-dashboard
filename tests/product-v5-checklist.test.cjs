
'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
test('KST day and explicit midnight, not viewer time or clock locale',async()=>{
 const {krDate,nextKstDayDelay}=await import('../preview-v5/daily-checklist.mjs');
 const a=Date.UTC(2026,11,16,14,59,59,999);
 assert.equal(krDate(a),'2026-12-16');
 assert.equal(krDate(a+1),'2026-12-17');
 assert.ok(nextKstDayDelay(a)<100);
});
test('includes selling zero stock, NFKC basket refs, option-level missing, sort without sales; no private metrics',async()=>{
 const {checklistRows,checklistSvg}=await import('../preview-v5/daily-checklist.mjs');
 const {basketOptions,assignedBaskets,normalizeBaskets}=await import('../preview-v5/baskets.mjs');
 const b=normalizeBaskets({baskets:[{number:1},{number:2}],assignments:[{productId:'a',optionKey:'id:red',baskets:[2]},{productId:'a',optionKey:'id:blue',baskets:[1,2]}]});
 const source=[{id:'a',name:'가상 키링',stock:0,metric:'private-sell-count',sale:{decision:'판매'},goods:{options:[{name:'빨강',id:'red'},{name:'파랑',id:'blue'},{name:'초록',id:'missing'}]}},
   {id:'b',name:'숨길 상품',stock:999,sale:{decision:'보류'}},{id:'z',name:'자료 <메모> & 특수문자',sale:{decision:'판매'}}];
 const out=checklistRows(source,b,{isSelling:p=>p.sale.decision==='판매',basketOptions,assignedBaskets});
 assert.deepEqual(out,[{name:'가상 키링 · 빨강',basket:'2번'},{name:'가상 키링 · 초록',basket:'미정'},{name:'가상 키링 · 파랑',basket:'1번 · 2번'},{name:'자료 <메모> & 특수문자',basket:'미정'}]);
 const svg=checklistSvg('2026-12-16',out);
 assert.match(svg,/오늘 채울 체크리스트/);assert.match(svg,/&lt;메모&gt; &amp;/);assert.match(svg,/미정/);
 assert.doesNotMatch(svg,/숨길 상품|private-sell-count|<메모>|https?:\/\/(?!www\.w3\.org)/);
 assert.match(checklistSvg('2026-12-17',[]),/판매 중 상품이 없어요/);
 assert.ok(fs.readFileSync(path.join(root,'products.html'),'utf8').includes('data-checklist-picture'));
});
