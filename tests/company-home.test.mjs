import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {renderCompany,teamState,summary} from '../src/company-home.js';
import {renderAdsDaily} from '../src/ads-daily.js';
import {DEPARTMENTS,menuGroups,hrefFor} from '../src/departments.js';
const row=(state,at='9:00',line='')=>({name:'일',at,state,line});
const team=(id,now,extra={})=>({id,name:id+'팀',face:'rice',job:'',links:[],num:null,now,last:[],did:[],lastDid:[],week:[['2025-01-03',1,2]],next:{day:'2025-01-04',at:'17:50',name:'마감'},people:false,...extra});
const doc={version:1,at:'2025-01-04T12:00:00+09:00',day:'2025-01-04',yday:'2025-01-03',board:'javascript:alert(1)',asks:[{text:'<b>정하기',why:'까닭',say:'올려',link:'javascript:alert(1)'}],proposals:[{team:'store',title:'양 키링',text:'',link:'https://drive.google.com/x',say:'양',day:'2025-01-02'}],
 teams:[team('store',[row('done'),row('wait','17:50')]),team('ads',[row('stuck','9:00','로그인이 풀려 못 함')]),team('letter',[],{people:true})],
 home:{month:'2025-01',sales:[{name:'매장',won:3000,through:'2025-01-02',est:500},{name:'자사몰',won:1000,through:'2025-01-03'}],spend:{r:{amountKrw:500},needs:0},spendThrough:'2025-01-03',stock:{out:[{name:'가',left:0,sold:4}],soon:[]},best:[{name:'나',sold:9,left:30}],soldThrough:'2025-01-03'}};
const at=m=>Date.parse(doc.at)+m*6e4;
test('부서 상태: 출근 전 · 일하는 중 · 막힘 · 끝',()=>{
  const s=rows=>teamState(team('x',rows),doc.day).text;
  assert.equal(s([row('wait','17:50')]),'17:50 출근');assert.equal(s([row('done'),row('wait')]),'다음 일 17:50');assert.equal(s([row('run')]),'일하는 중');
  assert.equal(s([row('done'),row('miss')]),'1개 막힘');assert.equal(s([row('done'),row('part')]),'오늘 일 끝');
});
test('첫 줄은 끝낸 것과 막힌 것을 나눠 세고, 아침 전에는 어제를 말한다',()=>{
  assert.equal(summary(doc),'오늘 할 일 3개 중 1개를 끝냈고 1개는 막혔어요.');
  assert.equal(summary({teams:[team('x',[row('wait')],{last:[row('done'),row('part')]})]}),'아직 출근 전이에요. 어제 할 일 2개 중 1개를 끝냈고 1개는 일부만 했어요.');
});
test('막힌 일이 앞에 오고, 돈은 셈한 값이면 약이라 쓰고, 글자와 주소를 안전하게 넣는다',()=>{
  const html=renderCompany(doc,at(1));
  assert.match(html,/로그인이 풀려 못 함/);assert.match(html,/<em>약<\/em> 4,500<em>원/);assert.match(html,/약 3,500원/);assert.match(html,/&lt;b&gt;정하기/);assert.doesNotMatch(html,/javascript:/);assert.match(html,/https:\/\/drive\.google\.com\/x/);
});
test('답하기 단추는 말을 복사할 수 있게 담고 보고판을 연다',()=>{
  const html=renderCompany({...doc,board:'https://claude.ai/artifact/x',asks:[{text:'세기',why:'',say:'고추  식빵 ',label:'개수 답하기'},{text:'정하기',why:'',say:'재주문'},{text:'보기만',why:'',say:''}]},at(1));
  assert.match(html,/data-word="고추  식빵 " href="https:\/\/claude\.ai\/artifact\/x"[^>]*>개수 답하기</);assert.match(html,/data-word="재주문"[^>]*>&quot;재주문&quot; 답하기</);assert.match(html,/co-how/);
  assert.equal(html.split('co-answer').length-1,3);
});
test('저장소가 빈 목록과 빈 값을 지우고 돌려줘도 똑같이 그린다',()=>{
  const prune=v=>{if(Array.isArray(v)){const a=v.map(prune);return a.length?a:undefined;}if(v&&typeof v==='object'){const o=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,prune(x)]).filter(([,x])=>x!==undefined&&x!==null));return Object.keys(o).length?o:undefined;}return v;};
  for(const d of [doc,{...doc,asks:[],proposals:[],home:{...doc.home,best:[],stock:{out:[],soon:[]}}}])assert.equal(renderCompany(prune(d),at(1)),renderCompany(d,at(1)));
});
test('자료가 30분 넘게 안 오면 멈췄다고 알린다',()=>{
  assert.doesNotMatch(renderCompany(doc,at(29)),/멈췄어요/);assert.match(renderCompany(doc,at(31)),/co-stale">자료가 멈췄어요/);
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
