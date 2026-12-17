"""Real finance read-only summary entry, synthetic GET. No real transaction data, no writes."""
from collections import Counter
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import http.server,json,os,socketserver,threading
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parent.parent)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=socketserver.ThreadingTCPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/finance.html?expense-summary=1'
EXE=r'C:\Program Files\Google\Chrome\Application\chrome.exe'
calls=Counter();errors=[]
rows={
 'one':{'id':'one','date':'2027-05-01','amount':3200,'kind':'out','category':'광고비','vendor':'FICTITIOUS_PRIVATE_ROW_MARKER','memo':'NEVER_RENDER'},
 'two':{'id':'two','date':'2027-05-16','amount':450,'kind':'in','category':'환불 받음'},
 'today':{'id':'today','date':'2027-05-17','amount':90000,'kind':'out','category':'배송비'},
}
def route(obj):
 req=obj.request
 u=urlparse(req.url);p=parse_qs(u.query)
 if not ('/hub/finance' in u.path):
  return obj.fulfill(status=401,body='null',headers={'access-control-allow-origin':'*'})
 calls[(req.method,u.path)]+=1
 assert req.method=='GET' and u.path=='/hub/financeV1.json' and p.get('auth')==['synthetic-finance-read-only'],(req.method,u.path,list(p))
 obj.fulfill(status=200,body=json.dumps({'entries':rows},ensure_ascii=False),content_type='application/json',headers={'access-control-allow-origin':'*','access-control-expose-headers':'ETag','etag':'"test-finance-only"'})
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=EXE,args=['--disable-background-networking','--disable-sync'])
 try:
  for width,authorized in [(360,False),(360,True),(1280,True)]:
   before=sum(calls.values())
   cx=b.new_context(viewport={'width':width,'height':820},is_mobile=width==360,has_touch=width==360,service_workers='block')
   cx.route('https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app/**',route)
   cx.add_init_script('window.__MMT_TEST_AUTH__='+('{"uid":"fake-finance-owner","email":"test@example.test","token":"synthetic-finance-read-only"}' if authorized else '{}')+';')
   q=cx.new_page();q.on('pageerror',lambda x:errors.append(str(x)))
   q.clock.install(time=datetime(2027,5,17,10,tzinfo=timezone(timedelta(hours=9))))
   q.goto(url)
   expect(q.get_by_role('heading',name='기간 장부 지출.',exact=True)).to_be_visible(timeout=12000)
   if authorized:
    expect(q.get_by_label('시작일')).to_have_value('2027-05-01')
    expect(q.get_by_label('종료일')).to_have_value('2027-05-16')
    q.get_by_role('button',name='기간 합계 보기').click()
    expect(q.locator('.fin-range output')).to_have_text('2,750원')
    expect(q.locator('.fin-range-basis')).to_contain_text('광고비로 분류한 장부 결제 포함')
    q.get_by_label('시작일').fill('2027-05-16')
    expect(q.locator('.fin-range output')).to_be_empty()
    q.get_by_role('button',name='기간 합계 보기').click()
    expect(q.locator('.fin-range output')).to_have_text('-450원')
    q.clock.run_for(20000)
    assert sum(calls.values())==before+1,calls
   else:
    expect(q.locator('.fin-range-login')).to_be_visible()
    expect(q.locator('.fin-range')).not_to_be_visible()
    assert sum(calls.values())==before
   expect(q.locator('body')).not_to_contain_text('FICTITIOUS_PRIVATE_ROW_MARKER')
   assert q.locator('.fin-cols,.legacy-ledger,.fin-chat,.fin-form').count()==0
   assert q.evaluate('document.documentElement.scrollWidth<=innerWidth')
   cx.close()
  assert not errors,errors
  print('Finance summary 360/1280: one existing signed GET, zero reads as guest, zero row DOM / inbox / writes and dates alter aggregate only')
 finally:b.close();srv.shutdown()
