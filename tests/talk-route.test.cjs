// 2026-12-28 사장님 12:53 "앱만들어 지금" — 총괄 답 알림을 누르면 대화 앱(/mumutori-talk/)이 열린다
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),test=require('node:test');
const root='https://example.invalid/mumutori-dashboard/';
const body='총괄 답 · 사장님 할 것: 얼굴만 봐 주세요';
const server={kind:'mumutori',uid:'owner',eventId:'event_1',title:'활동 알림 · 1건',body,route:'/mumutori-dashboard/index.html#notifications',intent:'detail'};
function setup(windows=[]){const handlers={},shown=[],opened=[];
 const auth={currentUser:{uid:'owner'},onAuthStateChanged(fn){queueMicrotask(()=>fn(auth.currentUser));return()=>{};}};
 const ctx={URL,AbortController,MessageChannel,setTimeout,clearTimeout,importScripts(...n){if(n.includes('src/notification-routes.js'))vm.runInContext(fs.readFileSync('src/notification-routes.js','utf8'),ctx);},
  firebase:{initializeApp(){},auth(){return auth;},messaging(){return{onBackgroundMessage(){}};}},
  self:{MumutoriNoticeState:{async write(){}},registration:{scope:root,showNotification:async(t,o)=>shown.push({title:t,...o})},addEventListener:(n,f)=>handlers[n]=f,clients:{matchAll:async()=>windows,openWindow:async u=>{opened.push(u);return{};}}}};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync('firebase-messaging-sw.js','utf8'),ctx);
 return{shown,opened,routes:ctx.self.MumutoriRoutes,async tap(data,change){let p;handlers.push({data:{json:()=>({data})},stopImmediatePropagation(){},waitUntil(x){p=x;}});await p;
  change?.(shown.at(-1));handlers.notificationclick({notification:{data:shown.at(-1).data,body:shown.at(-1).body,close(){}},stopImmediatePropagation(){},waitUntil(x){p=x;}});await p;}};}
const wanted='https://example.invalid/mumutori-talk/?notice=event_1&push=1';
test('총괄 답 알림 → 대화 앱 · 제목은 총괄이 답했어요',async()=>{const s=setup();await s.tap(server);assert.equal(s.shown[0].title,'총괄이 답했어요');assert.equal(s.shown[0].body,'사장님 할 것: 얼굴만 봐 주세요');assert.equal(s.opened[0],wanted);});
test('다른 일과 같이 묶여 와도 대화 앱',async()=>{const s=setup();await s.tap({...server,intent:'inbox',body:body+' 외 2건'});assert.equal(s.opened[0],wanted);});
test('다른 알림은 그대로 알림함',async()=>{const s=setup();await s.tap({...server,body:'총괄 · 업무 처리 완료'});assert.equal(new URL(s.opened[0]).pathname,'/mumutori-dashboard/index.html');assert.equal(s.shown[0].title,server.title);});
test('알림함 카드의 보러가기도 대화 앱 · 다른 바깥 주소는 여전히 막음',()=>{const R=setup().routes,i=R.destinationInfo({workId:R.work('talk'),eventId:'event_1',screen:'pc'});
 assert.equal(i.url,'/mumutori-talk/?notice=event_1');assert.equal(i.kind,'talk');assert.equal(R.safe(i.url),i.url);
 assert.equal(R.safe('/mumutori-talk/evil.html'),'/mumutori-dashboard/index.html');assert.equal(R.safe('https://evil.example/mumutori-talk/'),'/mumutori-dashboard/index.html');});
