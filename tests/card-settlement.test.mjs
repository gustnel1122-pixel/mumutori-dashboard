import test from 'node:test';
import a from 'node:assert/strict';
import F from '../src/fin-core.js';
import {bookSpendingForRange} from '../src/fin-spend-range.mjs';
import {spendingBreakdown} from '../src/fin-spend-structure.mjs';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),Status=require('../src/fin-status.js');
const day='2027-05-15',now=new Date('2027-05-17T04:00:00Z');
const row={id:'example',kind:'out',date:day,amount:76543,method:'토스이체',bankDirection:'출금',status:F.NEEDS,bankSource:'tossbank',memo:'유지',evidence:'없음'};
const other={...row,id:'purchase',method:'현대카드',bankSource:undefined,category:'소모품',status:'ok',amount:9123};
const book=e=>({entries:{[e.id]:e,purchase:other},sales:{},meta:{}});
test('only a confirmed bank settlement is reversible; unknown markers, holds and automated rules do not classify it',()=>{
 for(const e of [row,{...row,category:''},{...row,category:'기타'}]){
   const b=book(e);a.equal(F.cardPaymentAction(e,b),'mark');const n=F.changeCardPayment(e,b,'mark');
   a.deepEqual(F.changeCardPayment(n,book(n),'undo'),e);a.equal(F.cardPaymentAction(n,b),'undo');a.throws(()=>F.changeCardPayment(n,b,'mark'));
 }
 for(const alt of [{kind:'in'},{kind:'move'},{status:'void'},{bankSource:'kakaobank'},{bankDirection:'입금'},{amount:0},{method:'카뱅체크'},{method:'현대카드'},{method:'현금'},{category:F.CARD_PAYMENT},{cardSettlement:{}},{refundOf:'other'},{transferId:'move'},{duplicateOf:'other'},{ai:{status:'pending'}}]){
    const e={...row,...alt};a.equal(F.cardPaymentAction(e,book(e)),'');
 }
 a.equal(F.cardPaymentAction(row,{...book(row),transferReviews:{x:{status:'REVIEW',rows:[{id:row.id}]}}}),'');
 a.equal(F.OUT_CATEGORIES.includes(F.CARD_PAYMENT),false);
});
test('cash account, card use, counts, refunds, and deductible evidence stay distinct from spending',()=>{
 const b=book(row),next=book(F.changeCardPayment(row,b,'mark')),s=F.summarize(b,'month',now),n=F.summarize(next,'month',now);
 a.equal(s.spend-n.spend,row.amount);a.equal(n.spend,other.amount);a.equal(n.cardPayment,row.amount);
 for(const k of ['cashFlow','outReal','count','sales','refund','vat','deductibleVat','ownerOut'])a.equal(n[k],s[k],k);
 a.equal(n.vatReview,s.vatReview-1);a.deepEqual(F.accountTotals(b),F.accountTotals(next));
 a.equal(Status.monthRow(next,'2027-05').spend,n.spend);
 a.equal(bookSpendingForRange(F,next,day,day,now).amountKrw,other.amount);
 const v=spendingBreakdown(F,next,day,day,now);a.equal(v.status,'ready');a.equal(v.net,other.amount);a.equal(v.count,1);
});
test('authenticated single row ETag, stale rejection and readback mismatch are checked',async()=>{
 const src=fs.readFileSync(new URL('../src/fin-hub.js',import.meta.url),'utf8');
 const asModule=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
 const module=await import(asModule(src.replace("import { dbUrl } from './fbauth.js?v=access20261028';","const dbUrl=async p=>'https://fixture.invalid/'+p;").replace("'./fin-classify.js?v=undo-20261027'",JSON.stringify(asModule(fs.readFileSync(new URL('../src/fin-classify.js',import.meta.url),'utf8'))))));
 const origFetch=globalThis.fetch,origWindow=globalThis.window;globalThis.window={FinCore:F};
 let saved=structuredClone(row),writes=0,tag='"fixture"',conflict=false,corrupt=false;
 globalThis.fetch=async(u,opt={})=>{a.ok(u.endsWith('/entries/example'));if(opt.method==='PUT'){
  a.equal(opt.headers['if-match'],tag);if(conflict)return {status:412,ok:false};
  writes++;saved=JSON.parse(opt.body);if(corrupt)saved.memo='concurrent edit';}
  return {status:200,ok:true,headers:{get:()=>tag},json:async()=>structuredClone(saved)};};
 try{const store=module.openFinStore();
  await a.rejects(()=>store.setCardPayment(row,'mark',false));await a.rejects(()=>store.setCardPayment({...row,memo:'stale'},'mark',true));
  tag='';await a.rejects(()=>store.setCardPayment(row,'mark',true));a.equal(writes,0);
  tag='"fixture"';conflict=true;await a.rejects(()=>store.setCardPayment(row,'mark',true));a.equal(writes,0);
  conflict=false;const marked=await store.setCardPayment(row,'mark',true);a.equal(writes,1);a.equal(marked.category,F.CARD_PAYMENT);
  await a.rejects(()=>store.setCardPayment(row,'mark',true));a.equal(writes,1);
  a.deepEqual(await store.setCardPayment(marked,'undo',true),row);a.equal(writes,2);
  corrupt=true;await a.rejects(()=>store.setCardPayment(row,'mark',true),/결과/);a.equal(writes,3);
 }finally{globalThis.fetch=origFetch;if(origWindow===undefined)delete globalThis.window;else globalThis.window=origWindow;}
});
