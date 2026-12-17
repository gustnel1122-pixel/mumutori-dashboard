import test from 'node:test';
import assert from 'node:assert/strict';
import F from '../src/fin-core.js';
import {paymentDisplayName,spendingBreakdown,structureMonthRange} from '../src/fin-spend-structure.mjs';
const now=new Date('2027-05-17T10:11:00+09:00');
const row=(id,kind,category,amount,m={})=>({id,kind,category,amount,method:'현대카드',status:'ok',date:'2027-05-16',...m});
const ledger=items=>({entries:Object.fromEntries(items.map(x=>[x.id,x])),transferReviews:{waiting:{status:'REVIEW',rows:[{id:'pending'}]}}});
test('groups/concerns/refunds reconcile exactly against the canonical amount; filtering is date-bounded and non-duplicative',()=>{
 const b=ledger([row('cost','out','매입',10000),row('meal','out','식비',2000),row('ownerMeal','out',F.OWNER_MEAL,1500),
  row('etc','out','기타',500),row('unknown','out','',1000),row('refund','in','환불 받음',3000),
  row('owner','out',F.OWNER_OUT,9000),row('move','move','내 계좌 이동',9999),row('capital','in',F.OWNER_IN,6450),
  row('void','out','배송비',11000,{status:'void'}),row('pending','out','배송비',2990),row('today','out','배달비',980,{date:'2027-05-17'})]);
 const v=spendingBreakdown(F,b,'2027-05-01','2027-05-16',now);
 assert.equal(v.status,'ready');assert.equal(v.net,12000);assert.equal(v.gross,15000);assert.equal(v.count,5);
 assert.deepEqual(v.groups,[{name:'매입',amount:10000,count:1},{name:'식비',amount:2000,count:1},{name:'기타',amount:500,count:1}]);
 assert.deepEqual(v.review,[{name:'개인성 확인',amount:1500,count:1},{name:'분류 미확인',amount:1000,count:1}]);
 assert.deepEqual(v.refund,{amount:3000,count:1});assert.deepEqual(v.excluded,{moves:1,owner:1,pending:1});
 assert.equal(v.groupAmount+v.reviewAmount-v.refund.amount,v.net);
 assert.deepEqual(Object.keys(v).includes('entries'),false);
});
test('missing records vs real zero, review counts only in the range, dates and reconcile fail closed',()=>{
 const a=ledger([row('in','in','매출',800,{date:'2027-05-16'}),row('draft','out','매입',700,{status:F.NEEDS,date:'2027-04-30'})]);
 assert.equal(spendingBreakdown(F,a,'2027-05-16','2027-05-16',now).status,'ready');
 assert.equal(spendingBreakdown(F,a,'2027-05-16','2027-05-16',now).net,0);
 assert.equal(spendingBreakdown(F,a,'2027-05-01','2027-05-15',now).status,'empty');
 assert.equal(spendingBreakdown(F,a,'2027-05-01','2027-05-17',now),null);
 const inconsistent={...F,summarize:(...args)=>({...F.summarize(...args),spend:2})};
 assert.equal(spendingBreakdown(inconsistent,a,'2027-05-16','2027-05-16',now).status,'mismatch');
 assert.deepEqual(structureMonthRange(F,'2027-04',now),{month:'2027-04',current:'2027-05',start:'2027-04-01',end:'2027-04-30',last:'2027-05-16'});
 assert.equal(structureMonthRange(F,null,new Date('2027-05-31T15:00:01Z')).end,null);
});

test('unclassified disclosure exposes only static reasons and date/amount of canonical included rows',()=>{
 const sensitive={vendor:'DENY_VENDOR',memo:'DENY_MEMO',check:'DENY_CHECK',inboxId:'DENY_INBOX',account:'DENY_ACCOUNT',time:'23:13'};
 const b=ledger([
  row('DENY_ROW_ID','out','',123,{...sensitive,date:'2027-05-16'}),
  row('DENY_UNKNOWN_CAT_ID','out','DENY_CATEGORY',345,{...sensitive,date:'2027-05-15'}),
  row('DENY_PENDING_CAT_ID','out','소모품',234,{...sensitive,status:F.NEEDS,date:'2027-05-15'}),
  row('ev-only','out','구독료',555,{check:'DENY_CHECK',method:''}),
  row('own-food','out',F.OWNER_MEAL,12300,{status:F.NEEDS}),
  row('pending','out','',777),row('void','out','',999,{status:'void'}),row('owner','out',F.OWNER_OUT,900,{status:F.NEEDS}),
  row('transfer','move','',900),row('refund','in','환불 받음',1000,{status:F.NEEDS}),
  row('prev-month','out','',99,{date:'2027-04-30'}),row('open-today','out','',98765,{date:'2027-05-17'})
 ]);
 const old=JSON.stringify(b);
 const v=spendingBreakdown(F,b,'2027-05-01','2027-05-16',now);
 assert.deepEqual(v.unclassified,[
  {date:'2027-05-16',amount:123,reason:'지출 분류가 비어 있어요.'},
  {date:'2027-05-15',amount:345,reason:'현재 장부에 없는 분류예요.'},
  {date:'2027-05-15',amount:234,reason:'지출 분류 확인이 끝나지 않았어요.'},
 ]);
 assert(!JSON.stringify(v).includes('DENY_'));
 assert.equal(v.groupAmount+v.reviewAmount-v.refund.amount,v.net);
 assert.equal(JSON.stringify(b),old);
 const partial=spendingBreakdown(F,b,'2027-05-15','2027-05-15',now);
 assert.deepEqual(partial.unclassified.map(x=>x.amount),[345,234]);
 const mismatch=spendingBreakdown({...F,summarize:()=>({spend:42,refund:0,byCategory:[]})},b,'2027-05-01','2027-05-16',now);
 assert.equal(mismatch.status,'mismatch');
 assert.equal('unclassified' in mismatch,false);
});

test('category payments reconcile to the exact shown bucket, projecting only date, safe vendor label and amount',()=>{
 const b=ledger([
  row('INTERNAL_ID_one','out','매입',1021,{vendor:'다이소',memo:'PRIVATE_MEMO',method:'현대카드'}),
  row('INTERNAL_ID_two','out','매입',3042,{vendor:'한진택배',date:'2027-05-15',account:'PRIVATE_ACCOUNT'}),
  row('INTERNAL_ID_three','out','매입',5002,{vendor:'홍길동',card:'9988',date:'2027-05-14'}),
  row('INTERNAL_ID_four','out','구독료',1700,{vendor:'ChatGPT Plus',time:'12:45'}),
  row('refund','in','환불 받음',42,{vendor:'PRIVATE_REFUND'}),
  row('owner','out',F.OWNER_OUT,4000,{vendor:'PRIVATE_OWNER'}),
  row('move','move','내 계좌 이동',555,{vendor:'PRIVATE_TRANSFER'}),
  row('draft','out','',900,{vendor:'PRIVATE_UNCLASSIFIED'}),
  row('review-only','out','매입',999,{vendor:'PRIVATE_EVIDENCE',check:'PRIVATE_CHECK'}),
  row('void','out','매입',500,{vendor:'PRIVATE_VOID',status:'void'}),
  row('prior','out','매입',450,{vendor:'PRIVATE_NEXT',date:'2027-04-30'})
 ]);
 const untouched=JSON.stringify(b);
 const view=spendingBreakdown(F,b,'2027-05-01','2027-05-16',now,{includePayments:true});
 assert.deepEqual(view.payments,{
  매입:[{date:'2027-05-16',amount:1021,label:'다이소'},{date:'2027-05-15',amount:3042,label:'한진택배'},{date:'2027-05-14',amount:5002,label:'결제 내용 확인 필요'}],
  구독료:[{date:'2027-05-16',amount:1700,label:'ChatGPT Plus'}],
 });
 for(const group of view.groups){
  assert.equal(view.payments[group.name].length,group.count);
  assert.equal(view.payments[group.name].reduce((sum,row)=>sum+row.amount,0),group.amount);
 }
 assert.doesNotMatch(JSON.stringify(view),/INTERNAL_ID|PRIVATE_|홍길동|9988|12:45/);
 assert.equal('payments' in spendingBreakdown(F,b,'2027-05-01','2027-05-16',now),false);
 assert.equal(JSON.stringify(b),untouched);
 const corrupt=ledger([row('corrupt','out','매입',null,{vendor:'다이소'})]);
 assert.deepEqual(spendingBreakdown(F,corrupt,'2027-05-01','2027-05-16',now,{includePayments:true}).payments,{매입:null});
});
test('merchant names are conservatively accepted; contact, payment coordinates and bare names are not projected',()=>{
 for(const v of ['','홍길동','Jane Doe','work@example.test','다이소 010-1234-5678','다이소 ****1234','오픈에이아이 거래 123-456','주식회사 라임카페\n홍길동','라임카페 예금주','https://merchant.test','<img src=x onerror=prompt(1)>','ChatGPT Plus · 메모 나열','홍길동 카페','김아무개공방','주식회사 홍길동','(주) 한결 인쇄소','좋은문구점']){
  assert.equal(paymentDisplayName(v),'결제 내용 확인 필요',v);
 }
 for(const v of ['다이소','GS25','Microsoft 365','ChatGPT Plus','우체국 택배','Sixshop']){
  assert.equal(paymentDisplayName(v),v,v);
 }
});
