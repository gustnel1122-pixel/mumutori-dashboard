// 20261208_1716: '커뮤니티 언급' 알림을 누르면 운영 홈 '무무토리 언급' 칸으로 간다
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),test=require('node:test');
const root='https://example.invalid/mumutori-dashboard/';
const body="커뮤니티 언급 · 새 언급 3개(아쉬움 0) — 운영홈 '무무토리 언급'";
const server={kind:'mumutori',uid:'owner',eventId:'event_1',title:'활동 알림 · 1건',body,route:'/mumutori-dashboard/index.html#notifications',intent:'detail'};
function setup(windows=[]){const handlers={},shown=[],opened=[];
 const auth={currentUser:{uid:'owner'},onAuthStateChanged(fn){queueMicrotask(()=>fn(auth.currentUser));return()=>{};}};
 const ctx={URL,AbortController,MessageChannel,setTimeout,clearTimeout,importScripts(...n){if(n.includes('src/notification-routes.js'))vm.runInContext(fs.readFileSync('src/notification-routes.js','utf8'),ctx);},
  firebase:{initializeApp(){},auth(){return auth;},messaging(){return{onBackgroundMessage(){}};}},
  self:{MumutoriNoticeState:{async write(){}},registration:{scope:root,showNotification:async(t,o)=>shown.push({title:t,...o})},addEventListener:(n,f)=>handlers[n]=f,clients:{matchAll:async()=>windows,openWindow:async u=>{opened.push(u);return{};}}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('firebase-messaging-sw.js','utf8'),ctx);
 return{shown,opened,routes:ctx.self.MumutoriRoutes,async tap(data,change){let p;handlers.push({data:{json:()=>({data})},stopImmediatePropagation(){},waitUntil(x){p=x;}});await p;
  change?.(shown.at(-1));handlers.notificationclick({notification:{data:shown.at(-1).data,body:shown.at(-1).body,close(){}},stopImmediatePropagation(){},waitUntil(x){p=x;}});await p;}};}
const wanted=root+'index.html?notice=event_1&push=1#home-mentions';
test('언급 알림 누름 → 언급 칸',async()=>{const s=setup();await s.tap(server);assert.equal(s.opened[0],wanted);});
test('다른 운영홈 알림과 묶음 알림은 그대로 알림함',async()=>{
 const a=setup();await a.tap({...server,body:'총괄 · 업무 처리 완료'});assert.equal(new URL(a.opened[0]).hash,'#notifications');assert.equal(new URL(a.opened[0]).searchParams.get('detail'),'1');
 const b=setup();await b.tap({...server,intent:'inbox',body:body+' 외 2건'});assert.equal(new URL(b.opened[0]).hash,'#notifications');});
test('앱이 열려 있고 답하면 그 창을 앞으로 + 칸 보여 달라고 알림',async()=>{
 const got=[];let focused=0;const client={url:root+'index.html',postMessage(m,[port]){got.push(m.type);port.postMessage('ok');port.close();},focus:async()=>{focused++;return{};}};
 const s=setup([client]);await s.tap(server);assert.deepEqual(got,['SHOW_MENTIONS']);assert.equal(focused,1);assert.equal(s.opened.length,0);});
test('열린 창이 답이 없으면(옛 화면) 새로 연다 · 다른 화면 창은 건드리지 않는다',async()=>{
 const never={url:root+'index.html',postMessage(){},focus:async()=>{throw Error('no');}},other={url:root+'finance.html',postMessage(){throw Error('no');},focus:async()=>{throw Error('no');}};
 const s=setup([other,never]);await s.tap(server);assert.equal(s.opened[0],wanted);});
test('알림함 카드의 보러가기도 언급 칸',()=>{const R=setup().routes;
 const info=R.destinationInfo({workId:'nav1_home_mentions-2026-12-08-abc123',eventId:'event_1',screen:'운영홈'});
 assert.equal(info.url,'/mumutori-dashboard/index.html?notice=event_1#home-mentions');assert.equal(info.inferred,false);
 assert.equal(R.safe(info.url),info.url);
 assert.equal(R.destinationInfo({workId:'nav1_home_',eventId:'e'}).kind,'inbox');
 assert.equal(R.safe('/mumutori-dashboard/finance.html#home-mentions'),'/mumutori-dashboard/finance.html');});
test('갈아끼우기 전에 떠 있던 언급 알림(옛 주소)도 누르면 언급 칸',async()=>{
 const s=setup();await s.tap(server,shown=>{shown.body=body;shown.data.route='/mumutori-dashboard/index.html?notice=event_1&detail=1#notifications';});
 assert.equal(s.opened[0],wanted);});
