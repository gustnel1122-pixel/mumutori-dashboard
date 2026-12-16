import assert from 'node:assert/strict';
import test from 'node:test';
import {kstDay,dayAdd,windowFor,parseDay,readReports,normalizeReport,summaries} from '../src/home-ad-reports-core.mjs';
const a='2025-01-03';
const r=(p={})=>({status:'complete',asOf:'2025-01-04T01:00:00+09:00',scope:'test',currency:'USD',impressions:100,clicks:3,spend:4,...p});
test('KST boundary and strict dates',()=>{
  assert.equal(kstDay(Date.parse('2025-01-02T14:59:59Z')),'2025-01-02');
  assert.equal(kstDay(Date.parse('2025-01-02T15:00:00Z')),'2025-01-03');
  assert.ok(Number.isNaN(parseDay('2025-02-29')));
  assert.equal(dayAdd('2024-03-01',-1),'2024-02-29');
});
test('Monday to Sunday crosses year and limits current range',()=>{
  const w=windowFor(a,'week',a);
  assert.equal(w.start,'2024-12-30');assert.equal(w.end,'2025-01-05');
  assert.deepEqual(w.days,['2024-12-30','2024-12-31','2025-01-01','2025-01-02','2025-01-03']);
  assert.equal(w.next,null);assert.equal(w.previous,'2024-12-29');
  const m=windowFor('2024-02-23','month',a);assert.equal(m.days.length,29);assert.equal(m.end,'2024-02-29');
});
test('No dates reports unavailable; blocked and malformed distinguish',()=>{
  const w=windowFor(a,'day',a); assert.deepEqual(readReports(null,w),[]);
  const feed=readReports({[a]:{meta:r({status:'blocked'}),invented:r(),naver_shopping:r({status:'as-if'})}},w);
  assert.equal(feed.length,1);assert.deepEqual(feed[0].metrics,{});
  assert.equal(summaries(feed,'meta',w).blockedDays,1);
});
test('KST today snapshot never marked complete as-of same day',()=>{
  const x=normalizeReport(a,'meta',r({asOf:'2025-01-03T12:00:00+09:00'}));
  assert.equal(x.status,'partial');assert.equal(x.period,'intraday');
  assert.equal(normalizeReport(a,'meta',r({asOf:'2025-01-03T12:00:00'})),null);
});
test('True zero and unknown hold respective meaning',()=>{
  const x=normalizeReport(a,'meta',r({impressions:null,clicks:0,spend:0,conversions:0}));
  assert.deepEqual(x.metrics,{clicks:0,spend:0});
  assert.equal(normalizeReport(a,'meta',r({clicks:'2'})).metrics.clicks,undefined);
});
test('Rollups add comparable whole-day metrics with honest denominator',()=>{
  const w=windowFor(a,'week',a), rows=readReports({
    '2024-12-30':{meta:r({impressions:100,clicks:40})},
    '2025-01-01':{meta:r({impressions:300,clicks:20,spend:3})},
    '2025-01-02':{meta:r({impressions:900,clicks:42,status:'partial',asOf:'2025-01-02T17:00:00+09:00'})}
  },w),s=summaries(rows,'meta',w);
  assert.equal(s.closedDays,2);assert.equal(s.intradayDays,1);
  assert.equal(s.missingDays.length,2);assert.equal(s.blocks.length,1);
  assert.deepEqual(s.blocks[0].metrics.spend,{sum:7,count:2});
  assert.equal(s.blocks[0].ctr.value,15);
});
test('Separate currencies and scopes, never combine Naver subtypes',()=>{
  const w=windowFor(a,'week',a), rows=readReports({
    '2024-12-30':{meta:r()},'2024-12-31':{meta:r({currency:'KRW'}),'naver_powerlink':r()},
    '2025-01-01':{meta:r({scope:'different'}),naver_shopping:r()}
  },w);
  assert.equal(summaries(rows,'meta',w).blocks.length,3);
  assert.equal(summaries(rows,'naver_shopping',w).blocks[0].metrics.spend.sum,4);
});
test('ROAS and CTR only over jointly observed denominators',()=>{
  const w=windowFor(a,'week',a), rows=readReports({
    '2024-12-30':{meta:r({conversionScope:'p',conversions:1,purchaseRevenue:10})},
    '2024-12-31':{meta:r({conversionScope:'p',spend:8,impressions:0,clicks:null})},
  },w);
  const p=summaries(rows,'meta',w).blocks[0];assert.deepEqual(p.roas,{value:250,count:1});assert.equal(p.ctr.count,1);
});
