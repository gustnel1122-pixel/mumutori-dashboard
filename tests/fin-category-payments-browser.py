"""Browser integration on the existing finance routes; all provider records are synthetic."""
import http.server,json,os,shutil,socketserver,threading
from datetime import datetime,timedelta,timezone
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parent.parent)
SCOPE='/mumutori-dashboard/'
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if not self.path.startswith(SCOPE):return self.send_error(404)
  self.path=self.path.removeprefix(SCOPE)
  try:return super().do_GET()
  except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
class Server(socketserver.ThreadingTCPServer):
 daemon_threads=True
srv=Server(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
local=f'http://127.0.0.1:{srv.server_address[1]}{SCOPE}'
live='https://gustnel1122-pixel.github.io'+SCOPE
cats=['매입','구독료','배송비','광고비','수수료','매입 부대비','소모품','식비']
def row(i,cat,amt,vendor='',date='2027-05-16',**fields):
 return {'id':i,'kind':'out','category':cat,'amount':amt,'date':date,'status':'ok','method':'현대카드','vendor':vendor}|fields
book={'entries':{f'r{i}':row(f'r{i}',cat,(10-i)*1000, ['다이소','ChatGPT Plus','한진택배','Meta Ads','네이버페이','NEVER_COPY_김아무개 공방','우체국 택배','라임카페'][i]) for i,cat in enumerate(cats)},'sales':{},'meta':{}}
book['entries'].update({
 'second':row('second','매입',2283,'김아무개','2027-05-15',memo='NEVER_COPY_MEMO',account='NEVER_COPY_ACCOUNT'),
 'third':row('third','매입',1825,'private-person@example.test','2027-05-14',card='99882233'),
 'unknown':row('unknown','',3167,'NEVER_COPY_UNKNOWN'), 'prior':row('prior','식비',1414,'스타벅스','2027-04-21'),
 'review':row('review','매입',7758,'NEVER_COPY_REVIEW',check='NEVER_COPY_CHECK'),
 'refund':row('refund','환불 받음',5210,'NEVER_COPY_REFUND',kind='in'),
})
init=r"""
window.__MMT_TEST_AUTH__=FAKEAUTH;
window._qa={book:BOOK,methods:[],queue:[],inboxGate:true,denied:false};
const realFetch=window.fetch.bind(window);
window.fetch=(input,opts={})=>{
 const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);
 if(!u.hostname.endsWith('firebasedatabase.app'))return realFetch(input,opts);
 const verb=opts.method||'GET';
 _qa.methods.push([u.pathname,verb]);
 if(verb!=='GET')throw Error('No mutation allowed in this fixture.');
 const voice=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{etag:'"synthetic"', 'content-type':'application/json'}});
 if(!AUTHORISED)return Promise.resolve(voice(null,401));
 if(u.pathname==='/hub/financeV1.json')return Promise.resolve(_qa.denied?voice(null,401):voice(_qa.book));
 if(u.pathname==='/hub/financeInbox.json'&&_qa.inboxGate)return new Promise(resolve=>_qa.queue.push(()=>resolve(voice(null))));
 if(u.pathname==='/financeRawInbox.json')return Promise.resolve(voice(null,403));
 return Promise.resolve(voice(null));
};
"""
def new_page(b,w,mode,base):
 cx=b.new_context(viewport={'width':w,'height':850},is_mobile=w==360,has_touch=w==360,service_workers='block')
 cx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base) else r.abort())
 cx.add_init_script(init.replace('FAKEAUTH','{"uid":"fake","email":"fixture@example.test","token":"synthetic"}' if mode!='guest' else '{}').replace('AUTHORISED','true' if mode!='guest' else 'false').replace('BOOK',json.dumps(book,ensure_ascii=False)))
 q=cx.new_page();errors=[];q.on('pageerror',lambda e:errors.append(str(e)))
 q.clock.install(time=datetime(2027,5,17,10,tzinfo=timezone(timedelta(hours=9))))
 q.goto(base+'finance.html'+('?expense-structure=1' if mode!='normal' else ''))
 return cx,q,errors
def smoke(b,width,base):
 cx,q,errors=new_page(b,width,'normal',base)
 container=q.locator('.fin-structure')
 records=q.locator('.fin-category-payment')
 top=q.locator('.fin-category').filter(has_text='상품 매입')
 top_summary=top.locator('summary')
 expect(top_summary).to_contain_text('3건 보기',timeout=15000)
 expect(top_summary).to_contain_text('14,108원')
 expect(records).to_have_count(0)
 def press(control):
  if width==360:control.tap()
  else:control.press('Enter')
 press(top_summary)
 expect(top.locator('.fin-category-payment')).to_have_count(3)
 expect(top.locator('time').first).to_have_attribute('datetime','2027-05-16')
 expect(top.locator('.fin-category-payee').first).to_have_text('다이소')
 expect(top.locator('.fin-category-payee').last).to_have_text('상품 매입 · 거래처 미표시')
 assert top.locator('.fin-category-payment').first.locator(':scope > *').count()==3
 assert all(v not in container.inner_html() for v in ['private-person','NEVER_COPY_','김아무개','99882233','data-id='])
 assert q.evaluate('document.documentElement.scrollWidth<=innerWidth')
 fallback=top.get_by_role('link',name='기존 거래 목록 보기',exact=True)
 expect(fallback).to_have_attribute('href','#fin-ledger')
 fallback.click()
 assert q.url.endswith('finance.html#fin-ledger')
 expect(q.locator('#fin-ledger')).to_be_visible()

 q.evaluate('''() => {
   _qa.old=document.querySelector('.fin-category');
   _qa.inboxGate=false; _qa.queue.splice(0).forEach(run=>run());
 }''')
 q.wait_for_function("_qa.methods.some(([path])=>path==='/financeRawInbox.json')")
 expect(top.locator('.fin-category-payment')).to_have_count(3)
 assert q.evaluate('_qa.old===document.querySelector(".fin-category") && _qa.old.open')
 more=q.locator('.fin-structure-more')
 press(more.locator(':scope > summary'))
 low=more.locator('.fin-category').filter(has_text='소모품')
 press(low.locator('summary'))
 expect(low.locator('.fin-category-payee')).to_have_text('우체국 택배')
 expect(records).to_have_count(4)
 press(more.locator(':scope > summary'))
 expect(records).to_have_count(3)
 # Real watcher emits a different book and reorder: child rows must update, not collapse.
 q.evaluate('''() => { _qa.book.entries.r0.amount=11800;document.dispatchEvent(new Event('visibilitychange')); }''')
 expect(top_summary).to_contain_text('15,908원')
 expect(top.locator('.fin-category-payment').first).to_contain_text('11,800원')
 assert q.evaluate('_qa.old.isConnected && _qa.old.open')
 press(top_summary);expect(records).to_have_count(0)
 press(top_summary)
 expect(records).to_have_count(3)
 q.get_by_label('지출 조회 월').fill('2027-04')
 expect(q.locator('[data-structure-total]')).to_contain_text('1,414원')
 expect(records).to_have_count(0)
 assert q.evaluate('_qa.old.querySelector(".fin-category-payment")===null && !_qa.old.open')
 q.get_by_label('지출 조회 월').fill('2027-05')
 expect(top_summary).to_contain_text('15,908원')
 expect(records).to_have_count(0)
 press(top_summary)
 expect(records).to_have_count(3)
 q.evaluate("() => {_qa.denied=true;document.dispatchEvent(new Event('visibilitychange'));}")
 expect(q.locator('.fin-login')).to_be_visible()
 expect(records).to_have_count(0)
 assert not errors,errors
 assert q.evaluate("_qa.methods.every(x=>x[1]==='GET')")
 cx.close()
 for mode in ('read-only','guest'):
  cx,q,errors=new_page(b,width,mode,base)
  if mode=='read-only':
   expect(q.locator('.fin-structure-chart')).to_contain_text('상품 매입',timeout=15000)
   expect(q.locator('.fin-structure-chart')).to_contain_text('3건')
   q.locator('.fin-unclassified summary').click()
   expect(q.locator('.fin-unclassified-item')).to_have_count(1)
   assert q.evaluate("_qa.methods.filter(x=>x[0].includes('finance')).length===1")
  else:
   expect(q.locator('.fin-range-login')).to_be_visible()
   assert q.evaluate('_qa.methods.length===0')
  assert q.locator('.fin-category,.fin-category-payment,.fin-cols').count()==0
  assert 'NEVER_COPY' not in q.locator('body').inner_html()
  q.goto(base+'finance.html?expense-details=1')
  if mode=='read-only':
   group=q.locator('.fin-category').filter(has_text='상품 매입');group.locator('summary').click()
   expect(group.locator('.fin-category-payment')).to_have_count(3)
   expect(group.locator('.fin-category-payee').last).to_have_text('상품 매입 · 거래처 미표시')
   assert not q.locator('.fin-form').count() and q.evaluate("_qa.methods.filter(x=>x[0].includes('finance')).every(x=>x[1]==='GET' && x[0]==='/hub/financeV1.json')")
  else:
   expect(q.locator('.fin-range-login')).to_be_visible();assert not q.locator('.fin-category-payment').count()
  assert 'NEVER_COPY' not in q.locator('body').inner_html()
  assert not errors,errors
  cx.close()
 print(width,'normal ledger matching/masked payment detail and refresh; older group; access/date clearing; guest 0; prior read-only aggregate untouched',flush=True)
if __name__=='__main__':
 import sys
 with sync_playwright() as p:
  exe=os.environ.get('ERP_CHROME') or shutil.which('chromium') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
  browser=p.chromium.launch(headless=True,executable_path=exe,args=['--no-sandbox','--disable-background-networking','--disable-sync','--disable-dev-shm-usage'])
  try:
   for w in (360,1280):smoke(browser,w,live if '--live' in sys.argv else local)
  finally:browser.close();srv.shutdown()

