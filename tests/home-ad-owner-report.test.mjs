import assert from 'node:assert/strict';
import test from 'node:test';
import {buildOwnerReport,ownerReportDates,ownerReportWake,readOwnerBrief} from '../src/home-ad-owner-report.mjs';
const day='2028-02-29',at=Date.parse('2028-03-01T11:50:00+09:00');
const task={why:'자료로 확인된 이유.',action:'실제 결제로 한 번 대조.',owner:'담당자',where:'화면 → 조회',done:'한 줄 기록 완료'};
const brief={version:1,date:day,asOf:'2028-03-01T10:00:00+09:00',summary:{decision:'hold',reason:'날짜별 판단'},channels:{meta:task,naver:task}};
const closed={day,source:'meta',status:'partial',period:'closed',metrics:{spend:0,clicks:0}};
test('publication and performance separation across Seoul midnight and leap month',()=>{
 assert.deepEqual(ownerReportDates(at),{publication:'2028-03-01',performance:'2028-02-29',nextCollection:'2028-03-01T11:40:00+09:00'});
 const before=Date.parse('2028-02-29T23:59:59+09:00');
 assert.equal(ownerReportDates(before).performance,'2028-02-28');assert.ok(ownerReportWake(before)<2000);
});
test('pending and late never display previous results or treat an old intraday as closed',()=>{
 const rows=[{...closed,day:'2028-02-28'},{...closed,period:'intraday',metrics:{spend:999}}];
 const waiting=buildOwnerReport(rows,null,Date.parse('2028-03-01T00:30:00+09:00'));
 assert.equal(waiting.phase,'waiting');assert.deepEqual(waiting.sources,{});
 const late=buildOwnerReport(rows,null,at);
 assert.equal(late.phase,'late');assert.equal(late.performance,day);assert.equal(late.count,0);
 assert.match(late.reason,/11:40/);assert.ok(ownerReportWake(at,true)<=300000);
});
test('own dated brief, exact purchase source and confirmed zero survive; facts cannot slip to tomorrow',()=>{
 const b=readOwnerBrief(brief,day,at);assert.ok(b);assert.equal(readOwnerBrief(brief,'2028-02-28',at),null);
 const r=buildOwnerReport([closed],b,at);
 assert.equal(r.sources.meta.metrics.spend,0);
 assert.equal(r.phase,'partial');assert.equal(r.authored,true);assert.equal(r.tasks.meta.done,task.done);
 assert.equal(buildOwnerReport([closed],b,at+86400000).authored,false);
 assert.equal(buildOwnerReport([],b,at).authored,false);
});
test('missing or unsafe brief fields and future timestamp do not become decisions',()=>{
 assert.equal(readOwnerBrief({...brief,channels:{meta:task}},day,at),null);
 assert.equal(readOwnerBrief({...brief,asOf:'2028-03-02T00:00:00+09:00'},day,at),null);
 assert.equal(readOwnerBrief({...brief,summary:{decision:'enable',reason:'example'}},day,at),null);
 assert.equal(readOwnerBrief({...brief,sourceRef:'https://evil.test/file/d/id/view'},day,at).sourceRef,null);
});
test('targeted home PWA version updates stale home without perpetual other-page prompt',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {runInNewContext}=await import('node:vm');
 const worker=await readFile(new URL('../sw.js',import.meta.url),'utf8'),html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const documents=JSON.parse(worker.match(/const DOCUMENTS = (\[[^\n]+\]);/)[1]);
 const scope='https://example.test/mumutori-dashboard/', handlers={};
 runInNewContext(worker,{URL,importScripts(){},self:{registration:{scope},addEventListener:(kind,fn)=>{handlers[kind]=fn;}}});
 function get(path){
  let version='';
  handlers.message({data:{type:'PWA_VERSION'},source:{url:new URL(path,scope).href,postMessage:m=>{version=m.version;}}});
  return version;
 }
 assert.equal(get(''),html.match(/data-build="([^"]+)"/)[1]);
 assert.equal(get('index.html?preview=stale'),get(''));
 for(const name of documents){
  const body=await readFile(new URL('../'+name,import.meta.url),'utf8');
  const tag=body.match(/data-build="([^"]+)"/);
  if(tag)assert.equal(get(name),tag[1],name);
 }
 assert.notEqual(get('ads.html'),get('index.html'));
 assert.notEqual(get('sales.html'),get('index.html'));
});
