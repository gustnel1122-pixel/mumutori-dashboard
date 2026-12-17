import test from 'node:test';
import assert from 'node:assert/strict';
import {monthWindow,readMonthSnapshot,readBookSpend,summarizeMonthAds,nextActions} from '../src/home-brand-monthly.mjs';
const now=Date.parse('2027-03-04T02:00:00+09:00');
const r=monthWindow(now);
const snap={version:1,status:'verified',monthKey:'2027-03',start:'2027-03-01',end:'2027-03-03',checkedAt:'2027-03-04T01:55:00+09:00',sixshop:{orderCount:17,revenueKrw:280000,scope:'sixshop_net_paid_orders',cancellationIncluded:true}};
const row=(source,day,metrics,opts={})=>({source,day,scope:source+'-fixture',currency:source==='meta'?'USD':'KRW',period:'closed',status:'complete',metrics,conversionScope:source==='naver_shopping'?'naver_purchase_complete':null,...opts});
test('Seoul rollover and first day show the new empty calendar, not prior month as a fallback',()=>{
 assert.equal(r.month,'2027-03');assert.equal(r.through,'2027-03-03');assert.equal(r.closedEligible.length,3);
 const first=monthWindow(Date.parse('2027-03-01T00:00:03+09:00'));
 assert.equal(first.month,'2027-03');assert.deepEqual(first.days,[]);assert.equal(first.through,null);
 assert.equal(readMonthSnapshot(snap,first,now).sale,null);
});
test('verified Sixshop actual payments and refund definition, wrong scope/date/future, unknown not treated as zero',()=>{
 assert.equal(readMonthSnapshot(snap,r,now).sale.revenueKrw,280000);
 assert.equal(readMonthSnapshot({...snap,end:r.today},r,now).sale,null);
 assert.equal(readMonthSnapshot({...snap,monthKey:'2027-02'},r,now),null);
 assert.equal(readMonthSnapshot({...snap,sixshop:{...snap.sixshop,cancellationIncluded:false}},r,now).sale,null);
 assert.equal(readMonthSnapshot({...snap,checkedAt:'2027-03-04T03:00:00+09:00'},r,now),null);
 assert.equal(readMonthSnapshot({...snap,sixshop:{...snap.sixshop,revenueKrw:0}},r,now).sale.revenueKrw,0);
 const o={gaPeriodStart:'2027-02-25',gaPeriodEnd:'2027-03-03',igSocialPurchases:2,igPaidPurchases:5};
 const partial=readMonthSnapshot({...snap,status:'partial',observations:o},r,now);assert.equal(partial.sale,null);assert.equal(partial.observations.paid,5);
});
test('private dated monthly ad rows: compatible scopes and separate units; same-day Naver purchase proof only',()=>{
 const x=summarizeMonthAds([
  row('meta','2027-03-01',{spend:12,purchaseRevenue:500}),
  row('meta','2027-03-03',{spend:0}),
  row('meta','2027-03-04',{spend:900}),
  row('meta','2027-03-02',{spend:700},{period:'intraday'}),
  row('naver_powerlink','2027-03-01',{spend:600,purchaseRevenue:400}),
  row('naver_shopping','2027-03-01',{spend:10,purchaseRevenue:100}),
  row('naver_shopping','2027-03-02',{spend:200}),
  row('naver_shopping','2027-03-03',{spend:990,purchaseRevenue:0}),
 ],r);
 assert.equal(x.meta.spend,12);assert.equal(x.meta.days,2);assert.equal(x.meta.roas,null);
 assert.equal(x.naver_powerlink.spend,600);assert.equal(x.naver_powerlink.roas,null);
 assert.equal(x.naver_shopping.spend,1200);assert.deepEqual(x.naver_shopping.roas,{percent:10,spend:1000,revenue:100,days:2,dates:['2027-03-01','2027-03-03']});
});
test('unconfirmed tracking, incomparable scopes, and zero denominator never report ROAS',()=>{
 const s='naver_shopping',x=summarizeMonthAds([
  row(s,'2027-03-01',{spend:0,purchaseRevenue:50}),row(s,'2027-03-02',{spend:600,purchaseRevenue:11},{conversionScope:null}),
  row('meta','2027-03-01',{spend:10}),row('meta','2027-03-02',{spend:200},{scope:'different-scope'}),
  row('naver_powerlink','2027-03-01',{spend:200},{currency:'USD'}),
 ],r);
 assert.equal(x[s].roas,null);assert.equal(x.meta.spend,null);assert.equal(x.meta.conflict,true);assert.equal(x.naver_powerlink.spend,null);
});
test('Actions stay actionable for untracked ads and item exit is described as a hypothesis',()=>{
 const product={items:[{name:'Test key ring',views:18,adds:0}],period:{start:'2027-02-25',end:'2027-03-03'}};
 const x=nextActions({meta:{metrics:{clicks:23}}},{social:2,paid:5},product);
 assert.match(x.meta.fact,/23회.*미확인/);assert.match(x.meta.inference,/구분 못/);assert.match(x.meta.action,/랜딩페이지/);assert.match(x.meta.social,/광고가 만든 구매라는 뜻은 아니/);
 assert.match(x.shop.fact,/Test key ring.*18개.*0개/);assert.match(x.shop.inference,/가능성.*아직 몰라/);
 assert.match(nextActions({},null,null).meta.inference,/추정 근거가 부족/);
});

const neighbor=(scope='net_paid_sales_krw',status='verified',dedupKey='physical_yeonnam',end='2027-03-03')=>({
 status,start:'2027-03-01',end,checkedAt:'2027-03-04T01:58:00+09:00',scope,revenueKrw:5500,currency:'KRW',dedupKey,
});
const proof={status:'verified',basis:'same_paid_net_period_and_no_duplicate',start:'2027-03-01',end:'2027-03-03',checkedAt:'2027-03-04T01:58:00+09:00'};
test('three independent channels display separately, no total without explicit comparable dated reconciliation',()=>{
 const salesChannels={toss_pos:neighbor(),smartstore:neighbor('net_paid_sales_krw','verified','naver_smartstore')};
 let g=readMonthSnapshot({...snap,salesChannels},r,now).sales;
 assert.equal(g.channels.sixshop.revenueKrw,280000);assert.equal(g.channels.toss_pos.revenueKrw,5500);assert.equal(g.channels.smartstore.revenueKrw,5500);
 assert.equal(g.total,null);
 const x={...snap,salesChannels,salesReconciliation:proof};
 assert.equal(readMonthSnapshot(x,r,now).sales.total.revenueKrw,291000);
 g=readMonthSnapshot({...x,salesChannels:{...salesChannels,smartstore:{...salesChannels.smartstore,scope:'gross_paid_sales_krw'}}},r,now).sales;
 assert.equal(g.channels.smartstore.revenueKrw,5500);assert.equal(g.total,null);
 const items=readMonthSnapshot({...x,salesChannels:{...salesChannels,smartstore:{...salesChannels.smartstore,scope:'net_product_sales_krw'}}},r,now).sales;
 assert.equal(items.channels.smartstore.revenueKrw,5500);assert.equal(items.total,null);
 for(const difference of [{status:'partial'},{end:'2027-03-02'},{dedupKey:'bad'}]){
  assert.equal(readMonthSnapshot({...x,salesChannels:{...salesChannels,smartstore:{...salesChannels.smartstore,...difference}}},r,now).sales.total,null);
 }
 assert.equal(readMonthSnapshot({...x,salesChannels:{...salesChannels,smartstore:{...salesChannels.smartstore,currency:'USD'}}},r,now).sales.channels.smartstore,null);
 g=readMonthSnapshot({...x,salesChannels:{...salesChannels,smartstore:{...salesChannels.smartstore,revenueKrw:0}}},r,now).sales;
 assert.equal(g.total.revenueKrw,285500);
});
test('ledger spending honors signed period, business classification, transfers and ads overlap without deriving profit',()=>{
 const x={version:1,monthKey:r.month,status:'verified',start:r.start,end:'2027-03-03',checkedAt:'2027-03-04T01:58:00+09:00',
  scope:'business_book_expense_krw',currency:'KRW',amountKrw:5200,personalExcluded:true,excludedTransfers:true,adPayments:'included'};
 const g=readBookSpend(x,r,now);assert.equal(g.amountKrw,5200);assert.equal(g.adPayments,'included');
 for(const invalid of [{personalExcluded:false},{excludedTransfers:false},{currency:'USD'},{end:'2027-03-04'},{amountKrw:-1},{adPayments:'EUR'}]){
  assert.equal(readBookSpend({...x,...invalid},r,now),null);
 }
 assert.equal(readBookSpend({...x,status:'partial'},r,now).status,'partial');
 assert.equal(readBookSpend({...x,amountKrw:0},r,now).amountKrw,0);
});
