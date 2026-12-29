import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {renderCompany,replyText,teamState,summary} from '../src/company-home.js';
import {renderInsight,renderStamp} from '../src/insight.js';
import {DEPARTMENTS,menuGroups,hrefFor} from '../src/departments.js';
const row=(state,at='9:00',line='')=>({name:'일',at,state,line});
const team=(id,now,extra={})=>({id,name:id+'팀',face:'rice',job:'',links:[],num:null,now,last:[],did:[],lastDid:[],week:[['2025-01-03',1,2]],next:{day:'2025-01-04',at:'17:50',name:'마감'},people:false,...extra});
const doc={version:1,at:'2025-01-04T12:00:00+09:00',day:'2025-01-04',yday:'2025-01-03',board:'javascript:alert(1)',asks:[{text:'<b>정하기',why:'까닭',say:'올려',link:'javascript:alert(1)'}],proposals:[{team:'store',title:'양 키링',text:'',link:'https://drive.google.com/x',say:'양',day:'2025-01-02'}],
 teams:[team('store',[row('done'),row('wait','17:50')]),team('ads',[row('stuck','9:00','로그인이 풀려 못 함')]),team('letter',[],{people:true})],
 home:{month:'2025-01',sales:[{name:'매장',won:3000,through:'2025-01-02',est:500},{name:'자사몰',won:1000,through:'2025-01-03'}],spend:{r:{amountKrw:500},needs:0},spendThrough:'2025-01-03',stock:{out:[{name:'가',left:0,sold:4}],soon:[]},best:[{name:'나',sold:9,left:30}],soldThrough:'2025-01-03'}};
const ui=(redo=[],free=[])=>({redo:new Set(redo),free:new Set(free)});
const at=m=>Date.parse(doc.at)+m*6e4;
const prune=v=>{if(Array.isArray(v)){const a=v.map(prune);return a.length?a:undefined;}if(v&&typeof v==='object'){const o=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,prune(x)]).filter(([,x])=>x!==undefined&&x!==null));return Object.keys(o).length?o:undefined;}return v;};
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
test('결재함에서 바로 고르고, 보낸 답과 총괄이 읽은 때를 그 자리에 보여 준다',()=>{
  const ask={id:'count',text:'세기',why:'',since:1000,fields:[{id:'a',label:'고추',hint:'50',type:'number'}],options:[{id:'send',label:'개수 보내기',use:true},{id:'no',label:'안 해',say:'안 해'}]},d={...doc,asks:[ask,{id:'b',text:'보기만',why:'',href:'finance.html'}]},sent=x=>({k:{ask:'count',text:'고추 <49>',at:2000,...x}});
  const html=renderCompany(d,at(1));
  assert.match(html,/data-f="count\.a" placeholder="50"/);assert.match(html,/class="co-pick main" data-pick="send">개수 보내기</);assert.match(html,/결재함<small>2건/);
  assert.match(renderCompany(d,at(1),null,sent()),/고추 &lt;49&gt;<\/b><span>[\d:]+에 보냈어요/);assert.match(renderCompany(d,at(1),null,sent()),/결재함<small>1건/);
  assert.match(renderCompany(d,at(1),null,sent({seen:3000})),/에 읽었어요/);assert.match(renderCompany(d,at(1),null,sent({seen:3000,reply:'재고에 넣었어요'})),/총괄: 재고에 넣었어요/);
  assert.match(renderCompany(d,at(1),null,sent(),ui(['count'])),/data-pick="send"/);
  assert.match(renderCompany(d,at(1),null,null,ui([],['b'])),/data-f="b\.say"/);assert.match(html,/data-f="talk\.say"/);assert.doesNotMatch(html,/data-f="count\.say"/);
  assert.match(renderCompany(d,at(1),null,{k:{ask:'talk',text:'<i>내일 쉬어',at:2000,reply:'네'}}),/&lt;i&gt;내일 쉬어<\/b><span>총괄: 네<\/span><button type="button" data-again>또 쓰기/);
  const pack=renderCompany({...d,asks:[{id:'pack-1',text:'빼 두기',why:'',goods:[{name:'토마토',qty:2,left:1},{name:'<땅콩>',qty:1}],options:[{id:'packed',label:'다 빼 뒀어',say:'다 빼 뒀어'}]}]},at(1));
  assert.match(pack,/class="short">토마토 <b>2<\/b> 매장에 1개뿐/);assert.match(pack,/&lt;땅콩&gt; <b>1<\/b><\/span>/);
  assert.match(renderCompany({...d,asks:[{...ask,since:2500}]},at(1),null,sent()),/data-pick="send"/);
  assert.equal(replyText(ask.options[0],[['고추','49'],['걍빵','50']]),'고추 49, 걍빵 50');assert.equal(replyText({say:'올려',use:true},[['아이디','x']]),'올려, 아이디 x');
});
test('저장소가 빈 목록과 빈 값을 지우고 돌려줘도 똑같이 그린다',()=>{
  for(const d of [doc,{...doc,asks:[],proposals:[],home:{...doc.home,best:[],stock:{out:[],soon:[]}}}])assert.equal(renderCompany(prune(d),at(1)),renderCompany(d,at(1)));
});
test('자료가 30분 넘게 안 오면 멈췄다고 알린다',()=>{
  assert.doesNotMatch(renderCompany(doc,at(29)),/멈췄어요/);assert.match(renderCompany(doc,at(31)),/co-stale">자료가 멈췄어요/);
});
const insight={version:1,at:new Date(at(0)).toISOString(),through:'2025-01-02',week:['2024-12-27','2025-01-02'],visits:{people:9,yday:3,free:30,freePrev:20,ad:0,adPrev:5,orders:1,ordersPrev:0,newPct:60,phonePct:80,region:[['서울',5]]},
  days:Array.from({length:28},(_,i)=>({d:new Date(Date.UTC(2024,11,6+i)).toISOString().slice(0,10),free:i+1,ad:0,orders:0})),from:[{name:'<b>인스타',n:20,prev:10,n4:100,buy4:2,ad:false}],funnel:[['들어옴',30],['상품을 봄',10]],goods:[{name:'감자',seen:5,cart:0,buy:0,left:null}],hours:Array(24).fill(0),words:[],
  ads:[{id:'nshop',name:'네이버 쇼핑검색',on:true,budget:10000,cur:'KRW',days:[{d:'2025-01-02',spend:0,seen:0,clicks:0}],buy7:null,dark:'2025-01-01',last:null},{id:'insta',name:'인스타 광고',on:false,cur:'USD',days:[],buy7:0,dark:null,last:'2024-12-16'}],paths:{enter:[{name:'첫 화면',n:20,gone:5,cart:1,buy:0}],rows:[{id:'/',name:'<b>첫 화면',n:50,out:20,n4:100,out4:30,next:[['소품상점',60]]},{id:'/cart',name:'장바구니',n:2,out:0,n4:9,out4:1,next:[]}]},
  changes:[{id:'c',title:'<i>띠배너',day:'2024-12-22',before:['2024-12-07','2024-12-20'],after:['2024-12-23','2024-12-25'],full:'2025-01-05',n:[610,77],verdict:'same',note:'',goal:[{t:'소품상점에 들어감',a:283,b:33,ap:46,bp:43}],seen:[]}],lines:[{id:'x',bad:true,t:'<i>안 보여요',why:'까닭',todo:'고치기',who:'마케팅팀'}]};
test('손님과 광고: 켜졌는데 안 보이는 광고와 못 센 구매를 그대로 말하고, 글자를 안전하게 넣는다',()=>{
  const html=renderInsight(insight,at(0));
  assert.match(html,/켜졌는데 안 보임/);assert.match(html,/아직 못 셈/);assert.match(html,/쉬는 중, 12\/16까지 씀/);assert.match(html,/마케팅팀이 할 일/);
  assert.match(html,/&lt;b&gt;인스타/);assert.match(html,/&lt;i&gt;안 보여요/);assert.doesNotMatch(html,/<b>인스타<|undefined|NaN/);
  const cols=html.match(/<table class="iv-from">([\s\S]*?)<\/table>/)[1].split('</tr>');
  assert.equal(cols[0].match(/<th[ >]/g).length,cols[1].match(/<t[hd][ >]/g).length,'머리와 줄의 칸 수');
  assert.equal(renderInsight(prune(insight),at(0)),html);
});
test('손님과 광고: 네이버와 인스타를 따로, 손님 길과 바꾼 뒤를 보여 준다',()=>{
  const html=renderInsight(insight,at(0)),piece=id=>html.split(`id="${id}"`)[1].split('</section>')[0];
  assert.match(piece('iv-naver'),/네이버 쇼핑검색/);assert.doesNotMatch(piece('iv-naver'),/인스타/);assert.match(piece('iv-insta'),/인스타 광고/);
  assert.match(piece('iv-path'),/20명<small>4주 평균 30%/);assert.match(piece('iv-path'),/소품상점 <b>60%/);assert.match(piece('iv-path'),/&lt;b&gt;첫 화면/);
  assert.match(piece('iv-change'),/아직 차이 없음/);assert.match(piece('iv-change'),/1\/5에 2주치/);assert.match(piece('iv-change'),/&lt;i&gt;띠배너/);
  for(const t of html.match(/<table class="iv-(leave|enter|vs|ad)">[\s\S]*?<\/table>/g)){const rows=t.split('</tr>').slice(0,-1).map(x=>x.match(/<t[hd][ >]/g).length);assert.equal(new Set(rows).size,1,'머리와 줄의 칸 수');}
  const old={...insight};delete old.paths;delete old.changes;assert.doesNotMatch(renderInsight(old,at(0)),/iv-path|iv-change|undefined/);
});
test('다시 여쭌 줄에는 지난번에 쓰신 말과 총괄 답이 같이 보인다',()=>{
  const ask={id:'q',text:'장부',why:'',options:[{id:'y',label:'네',say:'네'}]},row={...ask,since:1000},all={a:{ask:ask.id,text:'왜몰라?',at:900,reply:'<b>채웠어요',seen:950}};
  const html=renderCompany({...doc,asks:[row]},at(1),undefined,all);
  assert.match(html,/co-was"><b>왜몰라\?<\/b><span>총괄: &lt;b&gt;채웠어요/);assert.match(html,/data-pick/);
  assert.match(renderCompany({...doc,asks:[{...row,id:'new',was:ask.id,since:800}]},at(1),undefined,all),/co-was/);
  assert.doesNotMatch(renderCompany({...doc,asks:[{...row,since:1000+2592e5+1}]},at(1),undefined,all),/co-was/);
});
test('빠진 줄에 쓰신 말과 총괄 답은 이틀 동안 결재함 아래에 남는다',()=>{
  const one=x=>({ask:'gone',title:'광고 끄기',text:'<i>관리해',at:at(0)-1000,reply:'<b>했어요',...x}),html=(all,asks=[])=>renderCompany({...doc,asks,proposals:[]},at(1),undefined,all);
  assert.match(html({a:one()}),/답한 것 1건[\s\S]*광고 끄기<\/small><b>&lt;i&gt;관리해<\/b><span>총괄: &lt;b&gt;했어요/);
  assert.match(html({a:one(),b:one({text:'다시',at:at(0)})}),/답한 것 1건[\s\S]*다시/);
  for(const x of [{reply:undefined},{at:at(0)-1728e5-1e5},{title:undefined}])assert.doesNotMatch(html({a:one(x)}),/co-done/);
  assert.doesNotMatch(html({a:one()},[{id:'gone',text:'광고',why:'',options:[],since:0}]),/co-done/);
  assert.match(renderCompany({...doc,asks:[],proposals:[]},at(1),new Set(['done']),{a:one()}),/data-team="done" open/);
});
test('출석 도장: 이번 달 찍은 날과 모은 개수, 목표까지 남은 개수를 그리고 자료가 없으면 칸을 뺀다',()=>{
  const p=(id,days,safe=0)=>({id,days,stamps:days.length,safe,total:days.length+safe});
  const stamp={version:1,at:new Date(at(0)+9*36e5).toISOString().slice(0,19)+'+09:00',goals:[{n:15,won:3000},{n:30,won:6000}],months:[{month:'2025-01',people:[p('<b>1',[1,4],14),p('BB22',[4]),...Array.from({length:12},(_,i)=>p('C'+i,[2]))]},{month:'2024-12',people:[p('DD44',[1,2],13),p('EE55',[3],29)]}]};
  const html=renderInsight(insight,at(0),stamp),card=html.split('id="iv-stamp"')[1].split('</section>')[0];
  assert.match(html,/href="#iv-stamp">출석 도장/);assert.match(card,/1\/4 찍은 분<\/span><b>2<em>명/);assert.match(card,/1월에 찍은 분<\/span><b>14<em>/);
  assert.match(card,/&lt;b&gt;1/);assert.match(card,/도장 2, 세이프 14/);assert.match(card,/30개까지 14개/);assert.match(card,/15개까지 14개/);
  assert.match(card,/나머지 2명 보기/);assert.match(card,/12월 결과: 적립금 드릴 분 2명, 모두 9,000원/);assert.doesNotMatch(card,/undefined|NaN|자료가 멈췄/);
  assert.match(renderStamp(stamp,at(60*40)),/자료가 멈췄어요/);
  assert.match(renderStamp({...stamp,months:[{month:'2025-01'}]},at(0)),/아직 없어요/);
  for(const none of [undefined,null,{version:1}])assert.doesNotMatch(renderInsight(insight,at(0),none),/iv-stamp|undefined/);
});
test('손님과 광고: 자료가 8시간 넘게 안 오면 멈췄다고 알린다',()=>{
  assert.doesNotMatch(renderInsight(insight,at(0)),/멈췄어요/);assert.match(renderInsight(insight,at(60*9)),/자료가 멈췄어요/);
});
test('운영 홈에 손님과 광고 한 칸이 있고, 자료가 없으면 그리지 않는다',()=>{
  const look={through:'2025-01-02',yday:3,free:30,freePrev:20,orders:1,ordersPrev:0,lines:insight.lines};
  const html=renderCompany({...doc,look},at(1));
  assert.match(html,/id="co-look"/);assert.match(html,/href="ads.html">다 보기/);assert.match(html,/&lt;i&gt;안 보여요/);
  assert.doesNotMatch(renderCompany(doc,at(1)),/co-look/);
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
