import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// 브라우저 전용 import 한 줄을 빼고 순수 함수만 읽는다
const source=(await readFile(new URL('../src/home-mentions.js',import.meta.url),'utf8')).replace(/^import .*fbauth.*$/m,'');
const {groupByDay,kstDay}=await import('data:text/javascript,'+encodeURIComponent(source));
const row=(foundAt,verdict,date,link='https://example.com/'+date)=>({foundAt,verdict,date,link,summary:'s',place:'p'});

test('모은 날 최신 순, 같은 날은 아쉬움 먼저',()=>{
  const got=groupByDay({a:row('2026-12-07','좋음','2026-12-07'),b:row('2026-12-08','좋음','2026-12-08'),c:row('2026-12-08','아쉬움','2026-11-01')});
  assert.deepEqual(got.map(([d])=>d),['2026-12-08','2026-12-07']);
  assert.equal(got[0][1][0].verdict,'아쉬움');
});
test('https가 아닌 주소와 빈 자료는 버린다',()=>{
  assert.deepEqual(groupByDay({a:row('2026-12-08','그냥','2026-12-08','javascript:alert(1)')}),[]);
  assert.deepEqual(groupByDay(undefined),[]);
});
test('날짜는 한국 시간',()=>assert.equal(kstDay(new Date('2026-12-07T15:30:00Z')),'2026-12-08'));
