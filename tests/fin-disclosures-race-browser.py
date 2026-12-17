"""Actual finance entry: synthetic delayed authenticated snapshots only."""
import copy,http.server,json,os,socketserver,threading
from datetime import datetime,timedelta,timezone
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parent.parent)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=socketserver.TCPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
host=f'http://127.0.0.1:{srv.server_address[1]}/'
def row(i,cat,amt,date='2027-05-16'):
 return {'id':i,'kind':'out','category':cat,'amount':amt,'date':date,'status':'ok','method':'현대카드'}
cats=['매입','매입 부대비','배송비','광고비','수수료','구독료','소모품','식비']
data={'entries':{**{f'r{i}':row(f'r{i}',cat,(10-i)*1000) for i,cat in enumerate(cats)},'unknown':row('unknown','',999),'prior':row('prior','식비',1414,'2027-04-21')},'sales':{},'meta':{}}
pre=r"""
window.__MMT_TEST_AUTH__={uid:'isolated-synthetic',email:'fixture@example.test',token:'synthetic-not-valid'};
window._qa={book:FILLBOOK,fetches:[],queue:[],inboxGate:true,deny:false,rawDeny:false};
const originalFetch=window.fetch.bind(window);
window.fetch=(input,opts={})=>{
 const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);
 if(!u.hostname.endsWith('firebasedatabase.app'))return originalFetch(input,opts);
 const verb=opts.method||'GET';
 _qa.fetches.push([u.pathname,verb]);
 if(verb!=='GET')throw Error('Non-GET attempts are not allowed in this test');
 const resp=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{etag:'"fixture"', 'content-type':'application/json'}});
 if(u.pathname==='/hub/financeV1.json')return Promise.resolve(_qa.deny?resp(null,401):resp(_qa.book));
 if(u.pathname==='/hub/financeInbox.json'&&_qa.inboxGate)return new Promise(resolve=>_qa.queue.push(()=>resolve(resp(null))));
 if(u.pathname==='/financeRawInbox.json'&&_qa.rawDeny)return Promise.resolve(resp(null,403));
 return Promise.resolve(resp(null));
};
""".replace("FILLBOOK",json.dumps(data,ensure_ascii=False))
def check_width(browser,width):
 context=browser.new_context(viewport={'width':width,'height':860},is_mobile=width==360,has_touch=width==360,service_workers='block')
 context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(host) else r.abort())
 context.add_init_script(pre)
 page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.clock.install(time=datetime(2027,5,17,10,tzinfo=timezone(timedelta(hours=9))))
 page.goto(host+'finance.html')
 more=page.get_by_text('나머지 항목 2개',exact=True)
 proof=page.get_by_text('순지출 계산 보기',exact=True)
 unclassified=page.get_by_text('미분류 지출 1건 보기',exact=True)
 expect(more).to_be_visible(timeout=12000)
 page.wait_for_function('window._qa.queue.length===1')
 for element in (more,proof,unclassified):
  if width==360:element.tap()
  else:element.click()
 page.evaluate("""() => {
  const summary = ['나머지 항목 2개','순지출 계산 보기','미분류 지출 1건 보기'];
  _qa.details=summary.map(s=>Array.from(document.querySelectorAll('.fin-structure summary')).find(el=>el.textContent===s).parentElement);
  _qa.inboxGate=false;_qa.queue.splice(0).forEach(run=>run());
 }""")
 page.wait_for_function("""_qa.fetches.some(([path])=>path==='/financeRawInbox.json')
    && _qa.fetches.filter(([path])=>path==='/hub/financeV1.json').length>=2""")
 page.wait_for_timeout(180)
 stats=page.evaluate("""() => ({open:_qa.details.map(n=>n.open),connected:_qa.details.map(n=>n.isConnected),
   actualOpen:Array.from(document.querySelectorAll('.fin-structure-more,.fin-unclassified,.fin-structure-proof')).map(n=>n.open),
   inbox:_qa.fetches.filter(([u])=>u.includes('Inbox')).length})""")
 print('startup-proof',width,stats,flush=True)
 assert stats['actualOpen']==[True,True,True] and all(stats['connected']),stats
 more.focus()
 # Periodic refresh delivers a changed authorised book. Keep the same nodes and update the numbers.
 page.evaluate("""() => { _qa.book.entries.r7.amount=3210;_qa.rawDeny=true; }""")
 page.clock.run_for(60050)
 expect(page.locator('.fin-structure-more')).to_contain_text('3,210원',timeout=12000)
 assert page.evaluate('_qa.details.every(n=>n.isConnected && n.open) && _qa.details[0].firstElementChild===document.activeElement'), 'periodic refresh, including an optional raw inbox 403, must not collapse the shared summary'
 # An unrelated ERP shell re-render from another tab retains this authorised panel too.
 page.evaluate("""() => window.dispatchEvent(new StorageEvent('storage',{key:window.MumutoriERP.STORAGE_KEY,newValue:'{}'}))""")
 expect(page.locator('#toast')).to_contain_text('다른 창의 저장 내용을 반영했습니다.')
 assert page.evaluate('_qa.details.every(n=>n.isConnected && n.open)')
 # Return to the visible tab with fewer categories and no remaining unclassified rows.
 page.evaluate("""() => { delete _qa.book.entries.r7;delete _qa.book.entries.r6;delete _qa.book.entries.unknown;document.dispatchEvent(new Event('visibilitychange'));}""")
 expect(page.locator('.fin-structure-more')).to_contain_text('이 기간에 더 표시할 지출 항목이 없어요.')
 expect(page.locator('.fin-unclassified-content')).to_contain_text('이 기간에 더 표시할 미분류 지출이 없어요.')
 assert page.evaluate('_qa.details.every(n=>n.isConnected && n.open)')
 for detail in (page.locator('.fin-structure-more'),page.locator('.fin-structure-proof'),page.locator('.fin-unclassified')):
  detail.locator('summary').click()
  expect(detail).not_to_have_attribute('open','')
 expect(page.locator('.fin-structure-more')).not_to_be_visible()
 expect(page.locator('.fin-unclassified-item')).to_have_count(0)
 # Explicit month change discards old state and backtracking does not restore it.
 proof.click()
 page.get_by_label('지출 조회 월').fill('2027-04')
 expect(page.locator('[data-structure-total]')).to_contain_text('1,414원')
 expect(page.locator('.fin-structure-proof')).not_to_have_attribute('open','')
 page.get_by_label('지출 조회 월').fill('2027-05')
 expect(page.locator('[data-structure-total]')).not_to_contain_text('1,414원')
 expect(page.locator('.fin-structure-proof')).not_to_have_attribute('open','')
 proof.press('Enter')
 expect(page.locator('.fin-structure-proof')).to_have_attribute('open','')
 # Actual shared-book permission loss clears private content. Optional raw-inbox denial above does not.
 page.evaluate("() => { _qa.deny=true;document.dispatchEvent(new Event('visibilitychange')); }")
 expect(page.locator('.fin-login')).to_be_visible()
 expect(page.locator('.fin-structure-body,.fin-unclassified-item')).to_have_count(0)
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert page.evaluate("_qa.fetches.every(x=>x[1]==='GET')")
 assert not errors,errors
 print('same nodes open and focused on changed book; empty text; month/permission purge; zero external calls',width,flush=True)
 context.close()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',args=['--disable-background-networking','--disable-sync'])
 try:
  for w in (360,1280):check_width(b,w)
 finally:b.close();srv.shutdown()
