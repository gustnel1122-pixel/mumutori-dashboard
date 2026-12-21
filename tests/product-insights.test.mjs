import assert from 'node:assert/strict';
import test from 'node:test';
import {normalizeInsight, readProductInsight, previousInsightDay, nextInspection, shortAnalyticsBrief} from '../src/home-product-insights.mjs';
const DAY='2025-05-20';
function row(day=DAY) {return {
 version:1,status:'verified',dayKey:day,checkedAt:day+'T23:58:10+09:00',
 ga:{viewItemUsers:147,addToCartUsers:14,beginCheckoutUsers:6,purchaseUsers:3},
 orders:{day:{count:4,revenueKrw:77290},recent7:{start:'2025-05-14',end:DAY,count:19,revenueKrw:293230}},
 itemsPeriod:{start:'2025-05-14',end:DAY},
 items:[{name:'가상 달 엽서',views:84,adds:0,purchases:0,scope:'ga4_item_quantities'},{name:'가상 꽃 지갑',views:101,adds:8,purchases:2,scope:'ga4_item_quantities'}],
};}
const now=new Date('2025-05-21T04:33:00Z');
const resp=(status,json)=>({status,ok:status<400,json:async()=>json});
test('KST D-1 rolls over at 15:00 UTC, including year end and leap day',()=>{
 assert.equal(previousInsightDay(new Date('2025-05-20T14:59:59Z')),'2025-05-19');
 assert.equal(previousInsightDay(new Date('2025-05-20T15:00:00Z')),DAY);
 assert.equal(previousInsightDay(new Date('2024-02-29T15:00:00Z')),'2024-02-29');
 assert.equal(previousInsightDay(new Date('2024-12-31T15:00:00Z')),'2024-12-31');
});
test('separate scope and absent as unknown, matching exact validated date range',()=>{
 const fake=row();delete fake.ga.addToCartUsers;fake.items[0].purchases=null;
 const r=normalizeInsight(fake,DAY);
 assert.equal(r.ga.viewItemUsers,147);assert.equal(r.ga.addToCartUsers,null);assert.equal(r.dayOrders.count,4);
 assert.equal(r.seven.count,19);assert.equal(r.items.find(x=>x.name==='가상 달 엽서').adds,0);
 assert.equal(r.items.find(x=>x.name==='가상 달 엽서').purchases,null);
 assert.equal(nextInspection(r).name,'가상 달 엽서');
 fake.items[0].adds=null;assert.equal(nextInspection(normalizeInsight(fake,DAY)).name,null);
 fake.orders.recent7.start='2025-05-12';fake.itemsPeriod.end='2025-05-21';
 const stale=normalizeInsight(fake,DAY);assert.equal(stale.seven,null);assert.deepEqual(stale.items,[]);
});
test('schema and disclosure: wrong day, partial, invalid dates, strings-as-counts, wrong units',()=>{
 const fake=row();
 assert.equal(normalizeInsight({...fake,status:'partial'},DAY),null);
 assert.equal(normalizeInsight({...fake,dayKey:'2025-05-17'},DAY),null);
 assert.equal(normalizeInsight({...fake,checkedAt:'2025-05-18'},DAY),null);
 fake.ga.viewItemUsers='147';fake.items[0].scope='user_count';
 assert.equal(normalizeInsight(fake,DAY).ga.viewItemUsers,null);
 assert.equal(normalizeInsight(fake,DAY).items.length,1);
});
test('narrow exact GET, prevent credentials and HTTP caching on the private response',async()=>{
 const requests=[];
 const result=await readProductInsight({now,getUrl:async p=>'https://private.test/'+p,fetchImpl:async(u,p)=>{requests.push([u,p]);return resp(200,row());}});
 assert.equal(result.status,'ready');assert.equal(result.stale,false);assert.equal(requests.length,1);
 assert.match(requests[0][0],/\/hub\/productAnalyticsBriefV1\/2025-05-20$/);
 assert.equal(requests[0][1].method,'GET');assert.equal(requests[0][1].cache,'no-store');
 assert.equal(requests[0][1].credentials,'omit');assert.equal(requests[0][1].referrerPolicy,'no-referrer');assert.equal(requests[0][1].redirect,'error');
});
test('no fallback after denial, no request after destroyed session, and exactly 7-day-missing limit',async()=>{
 const calls=[];const getUrl=async p=>p;
 let r=await readProductInsight({now,getUrl,fetchImpl:async p=>{calls.push(p);return resp(401);}});
 assert.equal(r.status,'denied');assert.equal(calls.length,1);
 r=await readProductInsight({now,getUrl,valid:()=>false,fetchImpl:async()=>{throw Error('must not fetch');}});
 assert.equal(r.status,'cancelled');
 const days=[];
 r=await readProductInsight({now,getUrl,fetchImpl:async p=>{days.push(p.split('/').at(-1));return resp(200,null);}});
 assert.equal(r.status,'missing');assert.equal(days.length,7);assert.equal(days[0],DAY);assert.equal(days.at(-1),'2025-05-14');
});
test('fall back to date-stamped prior valid snapshot without treating blank as zero',async()=>{
 const firstDay=new Date('2025-05-22T04:33:00Z');let n=0;
 const r=await readProductInsight({now:firstDay,getUrl:async p=>p,fetchImpl:async()=>resp(200,++n===2?row():null)});
 assert.equal(r.status,'ready');assert.equal(r.stale,true);assert.equal(r.latest,'2025-05-21');assert.equal(r.report.dayKey,DAY);
});

test('compact copy is private dated data only, validates cohorts and defaults missing to unknown',()=>{
 const day='2025-05-20', source={version:1,status:'verified',dayKey:day,checkedAt:'2025-05-21T13:00:00+09:00',ga:{viewItemUsers:4}};
 const all={home:200,reached:40},paidSocial={home:50,reached:5},other={home:150,reached:35};
 const releaseDay='2025-05-21',pre={start:'2025-05-14',end:'2025-05-20',all,paidSocial,other};
 let report=normalizeInsight({...source,bannerComparison:{schema:1,releaseDay,pre}},day);
 assert.equal(report.banner.post,null);
 assert.match(shortAnalyticsBrief({status:'ready',report,stale:false}).current,/40 \/ 200 · 20.0%/);
 assert.match(shortAnalyticsBrief({status:'ready',report,stale:true}).current,/공유된 최신 분석 없음/);
 for(const invalid of [{...pre,start:'2025-05-13'},{...pre,other:{home:20,reached:2}}]){
  report=normalizeInsight({...source,bannerComparison:{schema:1,releaseDay,pre:invalid}},day);
  assert.equal(report.banner,null);
  assert.match(shortAnalyticsBrief({status:'ready',report}).current,/공유된 최신 분석 없음/);
 }
 assert.match(shortAnalyticsBrief({status:'missing'}).current,/공유된 최신 분석 없음/);
});
