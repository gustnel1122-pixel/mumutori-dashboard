import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {renderToday} from '../src/home-today.js';
import {renderAdsDaily} from '../src/ads-daily.js';
import {DEPARTMENTS,menuGroups,hrefFor} from '../src/departments.js';
const doc={version:1,at:'2025-01-04T09:00:00+09:00',month:'2025-01',sales:[{name:'매장',won:3000,through:'2025-01-02'},{name:'<b>몰',won:1000,through:'2025-01-03'}],
 spend:{r:{amountKrw:500},needs:0},spendThrough:'2025-01-03',orders:{wait:2,oldest:'2025-01-03'},stock:{out:[{name:'가',left:0,sold:4}],soon:[]},best:[{name:'나',sold:9,left:30}],soldThrough:'2025-01-03',
 ads:{day:'2025-01-03',rows:[{name:'파워링크',spend:100,cur:'KRW',clicks:3,buy:null}]}};
const at=h=>Date.parse(doc.at)+h*36e5;
test('첫 화면은 채널 합계와 날짜를 보여 주고 글자를 안전하게 넣는다',()=>{
  const html=renderToday(doc,at(1));
  assert.match(html,/4,000<em>원/);assert.match(html,/1\/2까지/);assert.match(html,/&lt;b&gt;몰/);assert.doesNotMatch(html,/<b>몰/);
  assert.match(html,/2<em>건<\/em><\/b><span>보낼 자사몰 주문/);assert.match(html,/<b>없음<\/b><span>장부 확인/);assert.match(html,/<td>모름<\/td>/);
});
test('자료가 20시간 넘게 안 오면 멈췄다고 알린다',()=>{
  assert.doesNotMatch(renderToday(doc,at(19)),/멈췄어요/);assert.match(renderToday(doc,at(21)),/ht-stale">자료가 멈췄어요/);
});
test('광고 표는 돈을 쓴 채널만, 0원과 자료 없음을 다르게 보여 준다',()=>{
  const html=renderAdsDaily({'2025-01-03':{naver_powerlink:{spend:100,clicks:3,currency:'KRW'}},'2025-01-02':{naver_powerlink:{spend:0,clicks:0}}},Date.parse('2025-01-04T03:00:00Z'));
  assert.match(html,/파워링크/);assert.doesNotMatch(html,/인스타/);assert.match(html,/>0원</);assert.match(html,/>·</);
  assert.match(renderAdsDaily(null,at(0)),/쓴 광고비가 없어요/);
});
test('메뉴는 일곱 개, 휴대폰 메뉴도 같은 화면이고 뺀 화면의 파일은 남아 있다',()=>{
  const {daily}=menuGroups(),read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
  assert.deepEqual(daily.map(d=>d.id),['overview','products','labels','finance','ads','letter-hub','settings']);
  const phone=read('src/mobile-nav.js').match(/const menus = \[[\s\S]*?\n  \];/)[0];
  for(const d of daily)assert.ok(phone.includes("'"+hrefFor(d.id)+"'"),d.id);
  for(const d of DEPARTMENTS)assert.ok(existsSync(new URL('../'+hrefFor(d.id),import.meta.url)),d.id);
});
test('다시 만들어도 실사 한 번에 맞추기와 채울 체크리스트가 남는다',()=>{
  const page=readFileSync(new URL('../products.html',import.meta.url),'utf8');
  for(const id of ['bulk-open','bulk-dialog','bulk-apply','daily-checklist','stock-dialog','basket-dialog'])assert.equal(page.split('id="'+id+'"').length,2,id);
  assert.match(page,/src\/stock-bulk\.js\?v=/);
});
