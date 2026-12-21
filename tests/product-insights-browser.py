"""Synthetic values only. Actual local index.html, ads.html and products.html."""
from pathlib import Path
from threading import Thread
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from datetime import datetime,timezone,timedelta
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import sync_playwright,expect
import os,json
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
 extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.js':'text/javascript'}
 def log_message(self,*_):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
Thread(target=srv.serve_forever,daemon=True).start()
BASE=f'http://127.0.0.1:{srv.server_port}'
EXE=os.environ.get('ERP_CHROME',r'C:\Program Files\Google\Chrome\Application\chrome.exe')
DAY='2025-05-20'
def interval(day):
 t=datetime.fromisoformat(day)
 return {'start':(t-timedelta(days=6)).date().isoformat(),'end':day}
def insight(day):
 return {'version':1,'status':'verified','dayKey':day,'checkedAt':'2025-05-21T01:53:00+09:00',
 'ga':{'viewItemUsers':147,'beginCheckoutUsers':6,'purchaseUsers':3},
 'orders':{'day':{'count':4,'revenueKrw':77290},'recent7':{**interval(day),'count':19,'revenueKrw':293230}},'itemsPeriod':interval(day),
 'items':[{'name':'가상 달 엽서','views':84,'adds':0,'purchases':0,'scope':'ga4_item_quantities'}]}
item=lambda id,name,bar:{'id':id,'name':name,'batch':'1차','kind':'소품','status':'판매 중','stock':6,'sale':{'decision':'판매','barcode':bar},'links':[],'receipts':[]}
catalog={'schema':'product-v5-fresh-v1','products':[item('test-a','가상 달 엽서','12340011'),item('test-b','가상 구름 풍선','12340022')],'materials':[],'sets':[]}
def metrics(day):
 return {n:{'scope':n,'status':'partial','period':'closed','asOf':(datetime.fromisoformat(day)+timedelta(days=1)).date().isoformat()+'T00:12:00+09:00','currency':'USD' if n=='meta' else 'KRW','spend':2 if n=='meta' else 940,'impressions':61,'clicks':8} for n in ['meta','naver_powerlink','naver_shopping']}
auth_mock="""let who=INITIAL?{uid:INITIAL}:null;export const BASE=location.origin;export const current=()=>who;const rows=new Set();export const onAuth=f=>{rows.add(f);queueMicrotask(()=>f(who));return()=>rows.delete(f);};export const signIn=async()=>{};export const signOut=async()=>window.testUser(null);export const idToken=async()=>who?.uid||'';export const dbUrl=async p=>location.origin+'/mock/'+p+'.json?auth='+encodeURIComponent(who?.uid||'');window.testUser=id=>{who=id?{uid:id}:null;for(const f of rows)f(who);};"""
def page(b,width,sign):
 cx=b.new_context(viewport={'width':width,'height':935},is_mobile=width<500,has_touch=width<500,service_workers='block')
 q=cx.new_page();q.set_default_timeout(8500);log=[];err=[];bad=[]
 def route(r):
  u=r.request.url;path=urlsplit(u).path
  if u.startswith(BASE+'/src/fbauth.js'):return r.fulfill(content_type='text/javascript',body=auth_mock.replace('INITIAL',json.dumps(sign)))
  if u.startswith(BASE+'/mock/'):
   if r.request.method!='GET':bad.append(r.request.method+' '+path)
   who=parse_qs(urlsplit(u).query).get('auth',[''])[0]
   log.append(path)
   st=200;d=None
   if not who:bad.append('empty credential '+path);st=401
   elif '/productAnalyticsBriefV1/' in path:
    if who!='owner':st=401
    elif path.endswith(DAY+'.json'):d=insight(DAY)
   elif '/adsHomeDailyV1.json' in path:
    if who=='not-an-admin':st=403
    else:d={DAY:metrics(DAY)}
   elif '/productCatalogPrivate/products_v5' in path:d=catalog
   elif '/productStoreCloseV1/' in path:
    day=path.rsplit('/',1)[-1].replace('.json','')
    d={'version':1,'date':day,'source':'toss_pos_yeonnam_closed','closed':True,'closedAt':(datetime.fromisoformat(day)+timedelta(days=1)).date().isoformat()+'T00:00:00+09:00','rowCount':1,'totalQuantity':2,'rows':[{'name':'가상 달 엽서','barcode':'12340011','quantity':2}]}
   return r.fulfill(status=st,content_type='application/json',headers={'cache-control':'no-store','etag':'"only-fixture"'},body=json.dumps(d,ensure_ascii=False))
  if u.startswith(BASE+'/'):return r.continue_()
  r.abort()
 q.route('**/*',route)
 q.on('pageerror',lambda e:err.append(str(e)))
 q.clock.install(time=datetime(2025,5,21,2,2,tzinfo=timezone.utc))
 return cx,q,log,err,bad
def ensure(log):return [u for u in log if 'productAnalyticsBriefV1' in u]
def local_card(q,card):
 import hashlib
 src={'version':1,'publication':'queued','date_kst':DAY,'snapshot_sha256':'a'*64,
      'current':'가상 검수 신호','action':'가상 할 일','next':'가상 다음 확인'}
 src['report_sha256']=hashlib.sha256(json.dumps(src,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()
 card.get_by_text('이 브라우저에서 검수 파일 보기',exact=True).click()
 # File never reaches a request handler; same authenticated page only.
 control=card.locator('input[type=file]')
 control.set_input_files({'name':'private-review.json','mimeType':'application/json','buffer':json.dumps(src,ensure_ascii=False).encode()})
 expect(card.locator('.product-insights-compact')).to_contain_text('가상 검수 신호')
 expect(card.locator('.product-insights-local-stamp')).to_contain_text('이 브라우저 · 1차 검수')
 assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')

def check_home(b,w):
 cx,q,log,err,bad=page(b,w,'owner')
 q.goto(BASE+'/index.html',wait_until='domcontentloaded')
 own=q.locator('#home-ad-reports')
 card=own.locator('.product-insights')
 expect(own.get_by_role('heading',name='자사몰 실제 구매와 상품 개선')).to_be_visible()
 expect(card.locator('.product-insights-compact')).to_contain_text('공유된 최신 분석 없음')
 assert '가상 달 엽서' not in card.locator('.product-insights-compact').inner_text()
 expect(card.locator('.product-insights-compact')).to_be_visible()
 if own.locator('.owner-daily-fold').get_attribute('open') is None:own.locator('.owner-daily-fold > summary').click()
 expect(own.locator('.owner-meta')).to_contain_text('US$2')
 expect(own.locator('.owner-naver')).to_contain_text('940원')
 expect(own.locator('[data-owner-action=naver]')).to_be_visible()
 assert own.locator('.owner-daily-fold + .owner-shop-insights .product-insights').count()==1
 assert ensure(log)==['/mock/hub/productAnalyticsBriefV1/'+DAY+'.json'],log
 assert '다음 확인' not in card.locator('.product-insights-compact').inner_text()
 assert not card.get_by_text('77,290원',exact=False).is_visible()
 card.get_by_text('이전 상품 분석 · 05/20',exact=True).click()
 for text in ['147명','미확인','4건 · 77,290원','19건 · 293,230원']:
  expect(card.get_by_text(text,exact=True)).to_be_visible()
 assert q.evaluate('document.documentElement.scrollWidth <= innerWidth')
 incoming_before=list(log)
 local_card(q,card)
 assert log==incoming_before
 if w<500:
  q.clock.set_system_time(datetime(2025,5,22,2,2,tzinfo=timezone.utc))
  q.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  expect(card.get_by_text('이전 상품 분석 · 05/20',exact=True)).to_be_attached()
  fold=own.locator('.owner-daily-fold')
  if fold.get_attribute('open') is None:fold.locator('summary').first.click()
  expect(card.get_by_text('이전 상품 분석 · 05/20',exact=True)).to_be_visible()
  seen=ensure(log);assert any(x.endswith('2025-05-21.json') for x in seen)
 account_reads=len(ensure(log))
 q.evaluate("window.testUser('not-an-admin')")
 expect(own).to_contain_text('이 계정은 어제 실적을 볼 수 없어요.')
 assert card.count()==0 and len(ensure(log))==account_reads
 q.evaluate("window.testUser(null)")
 expect(own).to_contain_text('승인된 계정으로 로그인하면')
 assert card.count()==0 and len(ensure(log))==account_reads and not err and not bad,(err,bad)
 cx.close()
 print(w,'home-only card, dated metrics, source separation, account switch and log-out denial',flush=True)
def check_moved(b):
 cx,q,log,err,bad=page(b,360,'owner')
 q.goto(BASE+'/products.html',wait_until='domcontentloaded')
 expect(q.locator('[data-checklist-picture]')).to_have_attribute('alt',__import__('re').compile(DAY+' 판매분'))
 assert q.locator('.product-insights').count()==0 and not ensure(log)
 q.get_by_role('searchbox').fill('가상 달 엽서')
 assert q.locator('[data-product="test-a"]').count()==1 and q.locator('[data-product="test-b"]').count()==0
 assert q.get_by_role('button',name='실사 기록',exact=True).is_visible()
 q.goto(BASE+'/ads.html',wait_until='domcontentloaded')
 expect(q.locator('.ad-dated-feed')).to_contain_text('US$2')
 assert q.locator('.product-insights').count()==0 and not ensure(log)
 assert not err and not bad,(err,bad)
 cx.close()
 cx,q,log,err,bad=page(b,360,None)
 q.goto(BASE+'/index.html',wait_until='domcontentloaded')
 expect(q.locator('#home-ad-reports')).to_contain_text('승인된 계정으로 로그인하면')
 assert not ensure(log) and not log and q.locator('.product-insights').count()==0
 assert not err and not bad,(err,bad)
 cx.close()
 print('product checklist, search and stock intact; ad board unchanged; guest zero private requests',flush=True)
try:
 with sync_playwright() as p:
  b=p.chromium.launch(headless=True,executable_path=EXE,args=['--disable-background-networking','--disable-sync'])
  check_home(b,360)
  check_home(b,1280)
  check_moved(b)
  b.close()
finally:srv.shutdown()
