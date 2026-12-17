"""Synthetic ledger only. Actual finance entry, aggregate-only path, memory save/approval; no provider writes."""
from collections import Counter
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import copy,http.server,json,os,socketserver,threading
from playwright.sync_api import sync_playwright,expect
os.chdir(Path(__file__).resolve().parent.parent)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=socketserver.ThreadingTCPServer(('127.0.0.1',0),Quiet)
threading.Thread(target=srv.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{srv.server_address[1]}/'
EXE=r'C:\Program Files\Google\Chrome\Application\chrome.exe'
def row(id,category,amount,kind='out',date='2027-05-16',**over):
 return dict(id=id,kind=kind,category=category,amount=amount,date=date,status='ok',method='현대카드')|over
items=[
 row('purchase','매입',10000,vendor='SYNTHETIC_ROW_ONLY'),
 row('meal','식비',2000),row('personal','식비(본인)',1500),row('misc','기타',500),row('SYNTHETIC_PRIVATE_ID','',1000,check='SYNTHETIC_PRIVATE_REASON',vendor='SYNTHETIC_PRIVATE_VENDOR',memo='SYNTHETIC_PRIVATE_MEMO',inboxId='SYNTHETIC_PRIVATE_INBOX'),
 row('credit','환불 받음',3000,kind='in'),row('vehicle','차량(주유·주차)',500,date='2027-04-28'),
 row('excluded','사장님 인출',999999),row('today','소모품',99999,date='2027-05-17'),
]
book={'entries':{x['id']:x for x in items},'sales':{},'meta':{}}
calls=Counter();errors=[]
def mockdb(route):
 req=route.request;u=urlparse(req.url);p=parse_qs(u.query)
 if '/hub/finance' not in u.path:return route.fulfill(status=401,body='null',headers={'access-control-allow-origin':'*'})
 calls[(req.method,u.path)]+=1
 assert req.method=='GET' and u.path=='/hub/financeV1.json' and p.get('auth')==['synthetic-finance-structure'],(req.method,u.path,list(p))
 route.fulfill(status=200,body=json.dumps(book,ensure_ascii=False),content_type='application/json',headers={'access-control-allow-origin':'*','access-control-expose-headers':'ETag','etag':'"synthetic"'})
fake='{"uid":"test-only","email":"test@example.test","token":"synthetic-finance-structure"}'
def check_readonly(b,w,authorized):
 before=sum(calls.values());c=b.new_context(viewport={'width':w,'height':870},is_mobile=w<400,has_touch=w<400,service_workers='block')
 c.route('https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app/**',mockdb)
 c.add_init_script('window.__MMT_TEST_AUTH__='+ (fake if authorized else '{}')+';')
 q=c.new_page();q.on('pageerror',lambda e:errors.append(str(e)))
 q.clock.install(time=datetime(2027,5,17,10,tzinfo=timezone(timedelta(hours=9))));q.goto(base+'finance.html?expense-structure=1')
 expect(q.get_by_role('heading',name='장부 지출 구조.',exact=True)).to_be_visible(timeout=12000)
 if authorized:
  expect(q.locator('[data-structure-total]')).to_contain_text('12,000원')
  expect(q.locator('.fin-structure-todo')).to_contain_text('2,500원')
  expect(q.locator('.fin-structure-todo')).to_contain_text('개인성 확인 1건')
  expect(q.locator('.fin-structure-todo')).to_contain_text('분류 미확인 1건')
  expect(q.locator('.fin-structure-chart')).to_contain_text('상품 매입')
  expect(q.locator('.fin-structure-chart')).to_contain_text('66.7%')
  details=q.locator('.fin-unclassified');item=q.locator('.fin-unclassified-item')
  expect(item).to_have_count(0)
  expect(details.locator('summary')).to_contain_text('미분류 지출 1건 보기')
  details.locator('summary').click()
  expect(item).to_have_count(1)
  expect(item.locator('time')).to_have_attribute('datetime','2027-05-16')
  expect(item.locator('strong')).to_have_text('1,000원')
  expect(item.locator('.fin-unclassified-reason')).to_have_text('지출 분류가 비어 있어요.')
  assert item.locator(':scope > *').count()==3
  assert 'SYNTHETIC_PRIVATE_' not in q.locator('body').inner_html()
  expect(details).to_contain_text('여기서는 분류를 바꾸지 않아요.')
  details.locator('summary').click()
  expect(item).to_have_count(0)
  details.locator('summary').click()
  expect(item).to_have_count(1)
  q.get_by_text('순지출 계산 보기',exact=True).click()
  expect(q.locator('.fin-structure-proof')).to_contain_text('받은 환불 차감 · 1건')
  expect(q.locator('.fin-structure-proof')).to_contain_text('−3,000원')
  assert q.evaluate("() => document.documentElement.scrollWidth<=innerWidth")
  out=Path(os.environ.get('TEMP','.'))/'mumutori-fin-unclassified-fixture';out.mkdir(exist_ok=True)
  q.screenshot(path=str(out/f'{w}.png'),full_page=True)
  q.get_by_label('지출 조회 월').fill('2027-04')
  expect(q.locator('[data-structure-total]')).to_contain_text('500원')
  expect(q.locator('.fin-structure-chart')).to_contain_text('차량 · 주유·주차')
  expect(q.locator('.fin-structure')).not_to_contain_text('12,000원')
  expect(details).not_to_be_visible()
  expect(item).to_have_count(0)
  q.get_by_label('지출 조회 월').fill('2027-03')
  expect(q.locator('[data-structure-total]')).to_contain_text('미확인')
  expect(q.locator('.fin-structure')).to_contain_text('지출 0원이라고 보는 건 아니에요')
  q.clock.run_for(25000)
  assert sum(calls.values())==before+1,calls
 else:
  expect(q.locator('.fin-range-login')).to_be_visible()
  expect(q.locator('.fin-structure')).not_to_be_visible()
  assert sum(calls.values())==before
  assert q.locator('.fin-unclassified-item,.fin-unclassified').count()==0
 assert q.locator('.fin-cols,.legacy-ledger,.fin-chat,.fin-form').count()==0
 expect(q.locator('body')).not_to_contain_text('SYNTHETIC_ROW_ONLY')
 c.close()

def check_memory_ops(b):
 c=b.new_context(viewport={'width':390,'height':850},service_workers='block')
 blocked=[]
 def route(route):
  if urlparse(route.request.url).hostname=='127.0.0.1':route.continue_()
  else:
   if '/hub/finance' in route.request.url:blocked.append(route.request.method)
   route.abort()
 c.route('**/*',route)
 bb=copy.deepcopy(book)
 a,b_name='카카오뱅크(사업자 통장)','토스뱅크(정산 통장)'
 common={'kind':'move','amount':777,'date':'2027-05-15','time':'12:01','method':'카뱅이체','category':'내 계좌 이동','evidence':'없음','from':a,'to':b_name}
 bb['entries']['match1']=common|{'id':'match1','status':'ok'}
 draft=common|{'id':'move_review_mock','source':'import','origin':'synthetic'}
 bb['importReviews']={'move_review_mock':common|{'status':'REVIEW','source':'import','reason':'NEEDS_IDENTITY','draft':draft}}
 c.add_init_script('window.__MMT_TEST_AUTH__='+fake+';window.__MMT_TEST_FIN__='+json.dumps(bb,ensure_ascii=False)+';')
 q=c.new_page();q.on('pageerror',lambda e:errors.append(str(e)))
 q.clock.install(time=datetime(2027,5,17,10,tzinfo=timezone(timedelta(hours=9))))
 q.goto(base+'finance.html?account='+__import__('urllib.parse',fromlist=['quote']).quote(a))
 expect(q.locator('[data-structure-total]')).to_contain_text('12,000원',timeout=12000)
 expect(q.locator('.fin-form')).to_be_visible()
 link=q.get_by_role('link',name='기존 거래와 필터 보기');expect(link).to_have_attribute('href','#fin-ledger');link.click()
 assert q.url.endswith('#fin-ledger') and '?account=' in q.url
 expect(q.locator('.fin-filter-box')).to_be_visible()
 q.locator('.fin-form .f-amt').fill('2345')
 q.locator('.fin-form .q-more summary').click()
 q.locator('.fin-form .f-date').fill('2027-05-16')
 q.locator('.fin-form .f-category').click()
 q.locator('.fin-category-sheet [data-category="소모품"]').click()
 q.locator('.fin-form .f-save').click()
 expect(q.locator('.fin-form .f-msg')).to_contain_text('저장했어요')
 expect(q.locator('[data-structure-total]')).to_contain_text('14,345원')
 q.locator('[data-match-id="move_review_mock"]').click()
 modal=q.locator('.fin-match-dialog')
 expect(modal.locator('input[value="same:match1"]')).to_be_visible()
 modal.locator('input[value="same:match1"]').check()
 modal.get_by_role('button',name='선택한 내용 확정').click()
 expect(modal).not_to_be_visible()
 assert q.evaluate("window.__MMT_TEST_FIN__.importReviews.move_review_mock.entryId")=='match1'
 expect(q.locator('[data-structure-total]')).to_contain_text('14,345원')
 expect(q.get_by_text('기존 재무 현황과 돈 흐름',exact=True)).to_be_visible()
 assert not blocked,blocked
 c.close()
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=EXE,args=['--disable-background-networking','--disable-sync'])
 try:
  for w,a in [(360,False),(360,True),(1280,True)]:check_readonly(b,w,a)
  check_memory_ops(b)
  assert not errors,errors
  print('360/1280 actual route fixture: daily-closed groups and reviews reconcile, historical date purge, only approved three fields on expansion, no raw rows or finance writes in readonly, normal finance keeps save/approval/prior filter')
 finally:b.close();srv.shutdown()
