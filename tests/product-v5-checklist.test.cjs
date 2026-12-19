'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test');
const now=Date.parse('2026-12-16T19:22:00+09:00'),day='2026-12-15';
const fixture=(opts={})=>[
 '# '+(opts.day??day)+' 상품별 판매',
 '- 확인 상태 — '+(opts.state??'마감 확정'),
 '- 마감 시각 — '+(opts.close??'2026-12-16T00:00:00+09:00'),
 '- 상품 판매 '+(opts.total??2)+'개',
 '- 일별 취소 '+(opts.cancel??1)+'건',
 opts.net===false?'':'- POS 수량 기준 — 취소 제외 실판매',
 '| 상품 | 바코드 | POS 판매 수량 | 상품별 취소 |','|---|---|---:|---:|',
 ...(opts.rows??['| 가상 밤 | 002 | 1 | 1 |','| 미매칭 실판매 | 999 | 1 | 0 |','| 전부 취소 | 004 | 0 | 1 |']),
 '## 판매 시각별 수량','고객/시간 시뮬레이션은 읽지 않음'
].join('\n');
test('KST D-1, year rollover, prior boundary',async()=>{
 const {krDate,priorDay,nextKstDayDelay}=await import('../preview-v5/daily-checklist.mjs');
 const a=Date.UTC(2026,11,16,14,59,59,999);
 assert.equal(krDate(a),'2026-12-16');assert.equal(krDate(a+1),'2026-12-17');
 assert.equal(priorDay(krDate(a)),'2026-12-15');assert.equal(priorDay(krDate(a+1)),'2026-12-16');
 assert.equal(priorDay('2027-01-01'),'2026-12-31');assert.ok(nextKstDayDelay(a)<100);
});
test('POS report must be closed, right date and balanced net-sales; only confirmed zero is zero',async()=>{
 const {readPosClose}=await import('../preview-v5/daily-checklist.mjs');
 const s=readPosClose(fixture(),day,now);
 assert.equal(s.closed,true);assert.deepEqual(s.rows.map(r=>r.name),['가상 밤','미매칭 실판매']);
 assert.throws(()=>readPosClose(fixture({state:'당일 중간자료'}),day,now),/마감 확정/);
 assert.throws(()=>readPosClose(fixture({close:'2026-12-15T23:59:59+09:00'}),day,now),/마감 확정/);
 assert.throws(()=>readPosClose(fixture({day:'2026-12-14'}),day,now),/전날/);
 assert.throws(()=>readPosClose(fixture({net:false}),day,now),/취소/);
 assert.throws(()=>readPosClose(fixture({total:0}),day,now),/합계/);
 assert.deepEqual(readPosClose(fixture({total:0,cancel:0,rows:['| 판매 0 | — | 0 | — |']}),day,now).rows,[]);
});
test('no stock/sale-status filter, excludes online and returns for actual D-1, preserves uncatalogued purchases',async()=>{
 const {previousStoreSales,readPosClose,checklistSvg}=await import('../preview-v5/daily-checklist.mjs');
 const {basketOptions,assignedBaskets,normalizeBaskets}=await import('../preview-v5/baskets.mjs');
 const list=[
 {id:'stopped',name:'가상 밤',stock:0,sale:{decision:'보류',barcode:'002'}},
 {id:'full-ref',name:'전부 취소',sale:{barcode:'004'}},
 {id:'online',name:'온라인 전용',sale:{decision:'판매'},lotHistory:[{eventType:'sixshop_order',saleAt:'2026-12-15T10:00:00+09:00',quantity:2}]},
 {id:'manual',name:'현장 <수기>',lotHistory:[{eventType:'manual_store_sale',saleAt:'2026-12-15T14:59:59Z',at:'2026-12-16T09:00:00+09:00',quantity:1,stockApplied:false,eventId:'manual-a'}]},
 {id:'next',name:'오늘 결제',lotHistory:[{eventType:'manual_store_sale',saleAt:'2026-12-15T15:00:00Z',quantity:1},{eventType:'manual_store_sale',at:'2026-12-15T09:02:00+09:00',quantity:2}]},
 {id:'not',name:'안 팔린 품목',sale:{decision:'판매',barcode:'008'},lotHistory:[{eventType:'pos_stock_reconciliation',saleDate:day,stockDelta:-1}]}
 ];
 const baskets=normalizeBaskets({baskets:[{number:2}],assignments:[{productId:'stopped',optionKey:'product',baskets:[2]}]});
 const helpers={basketOptions,assignedBaskets};
 const partial=previousStoreSales(list,baskets,day,null,helpers);
 assert.equal(partial.reportConfirmed,false);assert.equal(partial.unknownManual,1);
 assert.deepEqual(partial.rows,[{name:'현장 <수기>',basket:'미정'}]);
 const full=previousStoreSales(list,baskets,day,readPosClose(fixture(),day,now),helpers);
 assert.deepEqual(full.rows,[{name:'가상 밤',basket:'바구니 2'},{name:'미매칭 실판매',basket:'미정'},{name:'현장 <수기>',basket:'미정'}]);
 assert.match(checklistSvg(day,full.rows),/&lt;수기&gt;/);
 assert.doesNotMatch(checklistSvg(day,full.rows),/바코드|008|2026-12-16|안 팔린 품목/);
});

test('automated private close must be exact KST D-1 and explicit complete/zero',async()=>{
 const {readPublishedPosClose,POS_CLOSE_PATH}=await import('../preview-v5/daily-checklist.mjs');
 assert.equal(POS_CLOSE_PATH,'hub/productStoreCloseV1');
 const positive={version:1,date:day,source:'toss_pos_yeonnam_closed',closed:true,
   closedAt:'2026-12-16T00:00:00+09:00',rowCount:1,totalQuantity:3,rows:[{name:'가상 컵',quantity:3,barcode:'001'}]};
 assert.deepEqual(readPublishedPosClose(positive,day,now).rows,positive.rows);
 const {rows,...empty}=positive;
 assert.deepEqual(readPublishedPosClose({...empty,rowCount:0,totalQuantity:0},day,now).rows,[]);
 for(const v of [null,{...positive,date:'2026-12-14'},{...positive,source:'online'},{...positive,closed:false},
   {...positive,closedAt:'2026-12-15T23:50:00+09:00'},{...positive,totalQuantity:4},{...empty,rowCount:0},
   empty,{...positive,rows:[{name:'가상 컵',quantity:3,customer:'synthetic'}]},
   {...positive,rows:[{name:'가상 컵',quantity:3,barcode:123}]}]){
   assert.equal(readPublishedPosClose(v,day,now),null);
 }
 assert.equal(readPublishedPosClose(positive,day,Date.parse('2026-12-15T23:59:59+09:00')),null);
});
