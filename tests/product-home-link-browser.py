"""Real browser on local and published ERP routes. Private API traffic always intercepted."""
import http.server,json,os,socketserver,threading,urllib.parse
from collections import Counter
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parent.parent)
SCOPE='/mumutori-dashboard/'
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):
  if self.path.startswith(SCOPE):
   self.path=self.path.removeprefix(SCOPE)
   return super().do_GET()
  self.send_error(404)
class Server(socketserver.ThreadingTCPServer):
 daemon_threads=True
 def handle_error(self,request,client_address):
  import sys
  if not isinstance(sys.exception(),(ConnectionAbortedError,ConnectionResetError,BrokenPipeError)):
   super().handle_error(request,client_address)
srv=Server(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
local=f'http://127.0.0.1:{srv.server_address[1]}{SCOPE}'
live='https://gustnel1122-pixel.github.io'+SCOPE
expected='07cd29039174'
def product(id,name,stock):
 return dict(id=id,name=name,stock=stock,barcode='20000000'+str(stock),salePrice=1000,sale={'decision':'판매'},channels=[],links=[],receipts=[])
catalog={'schema':'product-v5-fresh-v1','products':[product('synthetic-a','테스트 연필',4),product('synthetic-b','테스트 노트',8)],'materials':[],'sets':[]}
def check(b,width,base,authorized):
 c=b.new_context(viewport={'width':width,'height':850},is_mobile=width==360,has_touch=width==360)
 c.add_init_script("window.__MMT_TEST_AUTH__="+('{"uid":"synthetic-product","email":"owner@example.test","token":"not-a-real-token"}' if authorized else '{}')+";")
 hits=Counter();fails=[]
 def respond(r):
  req=r.request
  u=urllib.parse.urlparse(req.url)
  if u.netloc==urllib.parse.urlparse(base).netloc:return r.continue_()
  if u.hostname and u.hostname.endswith('.firebasedatabase.app'):
   hits[(req.method,u.path)]+=1
   if req.method!='GET':
    fails.append(req.method);return r.abort()
   v=catalog if u.path=='/productCatalogPrivate/products_v5.json' else None
   return r.fulfill(status=200 if authorized else 401,body=json.dumps(v,ensure_ascii=False),content_type='application/json',headers={'access-control-allow-origin':'*','access-control-expose-headers':'ETag','etag':'"synthetic"'})
  return r.abort()
 c.route('**/*',respond)
 page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(base+'products.html',wait_until='domcontentloaded')
 expect(page.locator('body')).to_have_attribute('data-build',expected)
 link=page.get_by_role('link',name='운영홈',exact=True)
 if not authorized:
  expect(page.get_by_text('상품 관리를 볼 계정으로 로그인해 주세요.')).to_be_visible()
  expect(page.locator('#fresh-protected')).not_to_be_visible()
  expect(link).not_to_be_visible()
  assert not hits,hits
 else:
  expect(page.get_by_role('heading',name='상품 관리',exact=True)).to_be_visible(timeout=15000)
  expect(page.get_by_role('region',name='오늘 채울 체크리스트')).to_be_visible()
  expect(page.get_by_role('link',name='옛 상품 화면',exact=True)).to_be_visible()
  expect(link).to_have_count(1);expect(link).to_have_attribute('href','index.html')
  assert link.bounding_box()['y']<page.locator('#daily-checklist').bounding_box()['y']
  assert link.bounding_box()['height']>=44 and link.bounding_box()['width']>=44
  assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
  find=page.get_by_role('searchbox',name='상품 검색')
  find.fill('테스트 연필')
  expect(page.locator('#grid-p')).to_contain_text('테스트 연필')
  expect(page.locator('#grid-p')).not_to_contain_text('테스트 노트')
  find.fill('')
  expect(page.locator('#grid-p')).to_contain_text('테스트 노트')
  expect(page.locator('#stock-dialog')).not_to_be_visible()
  for _ in range(70):
   if page.evaluate('Boolean(navigator.serviceWorker.controller)'):break
   page.wait_for_timeout(200)
  else:raise AssertionError('PWA controller not active')
  worker=page.evaluate("""() => new Promise((resolve,reject)=>{const w=navigator.serviceWorker.controller;
   navigator.serviceWorker.addEventListener('message',e=>{if(e.source===w&&e.data?.type==='PWA_VERSION')resolve(e.data.version);});
   w.postMessage({type:'PWA_VERSION'});setTimeout(()=>reject(Error('PWA version missing')),4000);})""")
  assert worker==expected,worker
  page.get_by_role('button',name='실사 기록',exact=True).click()
  expect(page.locator('#stock-dialog')).to_be_visible()
  page.locator('#stock-dialog-close').click()
  expect(page.locator('#stock-dialog')).not_to_be_visible()
  if width==360:link.tap()
  else:link.press('Enter')
  page.wait_for_url(base+'index.html',wait_until='load')
  expect(page.get_by_role('region',name='운영 홈 광고 보고서')).to_be_visible(timeout=15000)
  expect(page.locator('[data-page="overview"]')).to_have_attribute('data-build','452355d99fcb')
  assert page.evaluate("location.origin")==urllib.parse.urlunparse(urllib.parse.urlparse(base)._replace(path=''))
  page.go_back(wait_until='domcontentloaded')
  expect(page.get_by_role('heading',name='상품 관리',exact=True)).to_be_visible(timeout=15000)
  expect(link).to_be_visible()
  expect(page.get_by_role('region',name='오늘 채울 체크리스트')).to_be_visible()
  expect(page.locator('#grid-p')).to_contain_text('테스트 연필')
  assert hits[('GET','/productCatalogPrivate/products_v5.json')]>=1
 assert not fails and not errors,(fails,errors)
 print(base,width,('mock-authorized native link, index, back, checklist and search' if authorized else 'guest hidden/no private requests'),flush=True)
 c.close()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe',args=['--disable-background-networking','--disable-sync'])
 try:
  import sys
  base=live if '--live' in sys.argv else local
  for width in (360,1280):
   for authorized in (False,True):check(b,width,base,authorized)
 finally:b.close();srv.shutdown()
