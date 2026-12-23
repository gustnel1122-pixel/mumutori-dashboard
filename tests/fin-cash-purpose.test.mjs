import test from 'node:test';
import a from 'node:assert/strict';
import {bookPayee} from '../src/fin-spend-structure.mjs';
import F from '../src/fin-core.js';
const date='2027-03-09',now=new Date('2027-03-10T06:00:00Z');
test('statement categories classify existing cash inflow only; no sales, net, VAT or duplicate',()=>{
 const e={id:'fixture',kind:'in',bankDirection:'입금',bankSource:'tossbank',method:'토스이체',date,amount:34567,status:F.NEEDS,evidence:'없음'};
 const bk=x=>({entries:{fixture:x},meta:{},sales:{}});
 const old=F.summarize(bk(e),'month',now);
 for(const category of F.CASH_IN_PURPOSES){const n={...e,category,status:'ok'};
 a.doesNotThrow(()=>F.validateEntry(n));const s=F.summarize(bk(n),'month',now);
 for(const key of ['count','inflow','net','sales','vat','vatSales','spend','cashFlow','vatDeductible'])a.equal(s[key],old[key],key);
 a.equal(F.reviewCounts(bk(n)).income,0);a.equal(s.inflow,e.amount);a.equal(s.sales,0);a.equal(s.vatSales,0);
 a.throws(()=>F.validateEntry({...n,kind:'out'}));}}
);
test('decorated existing business labels emit only a canonical name, never suffix or identifying references',()=>{
 a.equal(bookPayee('쿠팡 · 가상 주문 자료'),'쿠팡 (장부 결제처)');a.equal(bookPayee('쿠팡(가상 자료)'),'쿠팡 (장부 결제처)');
 for(const v of ['상대: 쿠팡','미확인 거래','참고 쿠팡(가상)','쿠팡배송 담당','쿠팡\n개인정보'])a.equal(bookPayee(v),'결제 내용 확인 필요');
});
