import test from 'node:test';
import assert from 'node:assert/strict';
import F from '../src/fin-core.js';
import {validRange, bookSpendingForRange} from '../src/fin-spend-range.mjs';
const now=new Date('2027-05-17T00:00:01+09:00');
const e=(id,date,kind,category,amount,status='active')=>({id,date,kind,category,amount,status});
test('inclusive date sums use unchanged daily canonical expenses, received refunds, no void/transfer/owner draws or today',()=>{
 const entries=[
  e('a','2027-05-01','out','광고비',3000),e('b','2027-05-16','out',F.OWNER_MEAL,550),e('c','2027-05-16','in','환불 받음',430),
  e('void','2027-05-16','out','광고비',8000,'void'),e('draw','2027-05-16','out',F.OWNER_OUT,9000),
  e('move','2027-05-15','move','이체',12000),e('hold','2027-05-14','out','소모품',8800),e('late','2027-05-17','out','배송비',50000),
 ];
 const book={entries:Object.fromEntries(entries.map(x=>[x.id,x])),transferReviews:{x:{status:'REVIEW',rows:[{id:'hold'}]}}, sales:{},meta:{}};
 assert.deepEqual(bookSpendingForRange(F,book,'2027-05-01','2027-05-16',now),{start:'2027-05-01',end:'2027-05-16',amountKrw:3120,refundKrw:430,ownerMealKrw:550,hasAdEntry:true});
 assert.equal(F.summarize(book,'month',now).spend,53120);
 assert.equal(bookSpendingForRange(F,book,'2027-05-15','2027-05-15',now).amountKrw,0);
});
test('invalid date, across months, reversed, future or current KST day are refused',()=>{
 for(const [s,e] of [['2027-05-01','2027-05-17'],['2027-04-01','2027-05-16'],['2027-05-16','2027-05-01'],['2027-02-29','2027-02-29']]){
  assert.equal(validRange(F,s,e,now),false);
  assert.equal(bookSpendingForRange(F,{},s,e,now),null);
 }
 assert.equal(validRange(F,'2027-05-16','2027-05-16',new Date('2027-05-16T14:59:59Z')),false);
 assert.equal(validRange(F,'2027-05-16','2027-05-16',new Date('2027-05-16T15:00:01Z')),true);
});
