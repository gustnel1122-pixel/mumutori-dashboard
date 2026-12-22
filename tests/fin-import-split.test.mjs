import test from 'node:test';
import a from 'node:assert/strict';
import F from '../src/fin-core.js';
import Status from '../src/fin-status.js';
import {spendingBreakdown} from '../src/fin-spend-structure.mjs';
import {bookSpendingForRange} from '../src/fin-spend-range.mjs';
const now=new Date('2027-05-15T03:00:00Z'), date='2027-05-13',e={id:'demo',kind:'out',status:F.NEEDS,method:'카뱅이체',bankSource:'kakaobank',bankDirection:'출금',date,amount:34567,evidence:'없음',memo:'sample'};
const p={duty:10001,warehouse:2000,importVat:22566},book=r=>({entries:{[r.id]:r},sales:{},meta:{}});
const apply=(r,op='set',parts=p)=>F.changeImportCharges(r,book(r),op,parts);
test('confirmed statement is stored on the original debit only; edits and undo preserve original fields and category presence',()=>{
 for (const prev of [e,{...e,category:'',vatTreatment:'review'}]) {
  const n=apply(prev);a.equal(F.importChargeAction(n,book(n)),'edit');a.deepEqual(F.importChargeParts(n),{...p,cost:12001});
  a.equal(F.cardPaymentAction(n,book(n)),'');a.deepEqual(apply(n,'undo'),prev);
  const changed=apply(n,'edit',{...p,warehouse:p.warehouse+1,duty:p.duty-1});a.deepEqual(apply(changed,'undo'),prev);
  a.throws(()=>apply(n));a.equal(n.amount,prev.amount);a.equal(n.status,prev.status);a.equal(n.vatTreatment,prev.vatTreatment);
 }
});
test('checked amount, source and business logic: no implicit conversions, split approval or duplicate settlement',()=>{
 for(const alt of [{duty:-1},{duty:'10001'},{duty:10001.5},{duty:10002},{importVat:0},{warehouse:null},{duty:Infinity}])a.throws(()=>apply(e,'set',{...p,...alt}));
 for(const alt of [{kind:'in'},{status:'void'},{kind:'move'},{method:'현대카드'},{id:'bad/row'},{bankSource:'tossbank'},{category:'식비'},{transferId:'x'},{duplicateOf:'x'},{refundOf:'x'},{vatAmount:1},{receiptVerified:true},{ai:{status:'pending'}},{cardSettlement:{version:1}}])a.throws(()=>apply({...e,...alt}));
 const n=apply(e);a.equal(F.importChargeParts({...n,bankSource:'tossbank'}),null);
 a.equal(F.importChargeParts({...n,importCharges:{...n.importCharges,duty:'10001'}}),null);
 a.equal(F.importChargeAction(e,{...book(e),transferReviews:{held:{status:'REVIEW',rows:[{id:e.id}]}}}),'');
});
test('management spending loses only import VAT; both VAT paths unclaimed; balance and cash flow use full original',()=>{
 const b=book(e),n=book(apply(e)),s=F.summarize(b,'month',now),z=F.summarize(n,'month',now);
 a.equal(s.spend-z.spend,p.importVat);a.equal(z.spend,12001);a.equal(z.importVatReview,p.importVat);a.equal(z.vatDeductible,0);
 for(const k of ['cashFlow','outReal','count','sales','refund','vat','vatDeductible'])a.equal(s[k],z[k],k);
 a.deepEqual(F.accountTotals(b),F.accountTotals(n));a.equal(Status.monthRow(n,'2027-05').spend,12001);
 const v=Status.vatPreview(n,now);a.equal(v.importVatReview,p.importVat);a.equal(v.buyVat,0);
 a.match(Status.view(n,now),/수입부가세 별도 검토 22,566원/);a.equal(F.reviewCounts(n).expense,0);
 a.equal(spendingBreakdown(F,n,date,date,now).net,12001);a.equal(bookSpendingForRange(F,n,date,date,now).amountKrw,12001);
});

