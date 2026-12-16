"""Terms below are synthetic; server is loopback and intercepts every external request."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from datetime import datetime,timezone,timedelta
from urllib.parse import urlparse
import json,os,re
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    extensions_map={**SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.js':'text/javascript'}
    def log_message(self,*_):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
Thread(target=srv.serve_forever,daemon=True).start()
BASE=f'http://127.0.0.1:{srv.server_port}'
CHROME=os.environ.get('ERP_CHROME',r'C:\Program Files\Google\Chrome\Application\chrome.exe')
def product(id,name,barcode):
    return {'id':id,'name':name,'batch':'1차','kind':'소품','status':'판매 중','stock':6,'sale':{'decision':'판매','barcode':barcode},'links':[],'receipts':[]}
product_db={'schema':'product-v5-fresh-v1','products':[product('mock-a','가상 달 엽서','12340011'),product('mock-b','가상 구름 풍선','12340022')],'materials':[],'sets':[],
            'basketData':{'baskets':[{'number':1},{'number':2}],'assignments':[{'productId':'mock-a','optionKey':'product','baskets':[2]}]}}
def payload(day):
    return {'version':1,'status':'verified','dayKey':day,'checkedAt':'2025-05-21T01:53:00+09:00','ga':{'viewItemUsers':147,'beginCheckoutUsers':6,'purchaseUsers':3},
            'orders':{'day':{'count':4,'revenueKrw':77290},'recent7':{'start':'2025-05-14','end':day,'count':19,'revenueKrw':293230}},
            'itemsPeriod':{'start':'2025-05-14','end':day},'items':[{'name':'가상 달 엽서','views':84,'adds':0,'purchases':0,'scope':'ga4_item_quantities'},{'name':'가상 꽃 지갑','views':101,'adds':8,'purchases':2,'scope':'ga4_item_quantities'}]}
def answer(route,data=None,status=200):route.fulfill(status=status,content_type='application/json',headers={'ETag':'"fixture"','Cache-Control':'no-store'},body=json.dumps(data,ensure_ascii=False))
def open_case(b,width,start_uid,analytics,pin=False):
    cx=b.new_context(viewport={'width':width,'height':940},service_workers='block',is_mobile=width<500,has_touch=width<500)
    pg=cx.new_page(); ran=[]; wrong=[]; log=[];err=[]
    pg.set_default_timeout(6500)
    def route(r):
        url=r.request.url; method=r.request.method; path=urlparse(url).path
        if url.startswith(BASE+'/src/fbauth.js'):
            auth=jsauth.replace('INITIAL',json.dumps(start_uid))
            return r.fulfill(content_type='text/javascript',body=auth)
        if url.startswith(BASE+'/mock/'):
            if method!='GET':wrong.append(method+' '+path)
            log.append(path)
            if '/productAnalyticsBriefV1/' in path:
                ran.append(path.rsplit('/',1)[-1])
                if analytics=='deny':return answer(r,None,403)
                if analytics=='overnight' and ran[-1]=='2025-05-21':return answer(r,None)
                if ran[-1]=='2025-05-20':return answer(r,payload(ran[-1]))
                return answer(r,None)
            if '/productStoreCloseV1/' in path:
                day=path.rsplit('/',1)[-1]
                return answer(r,{'version':1,'date':day,'source':'toss_pos_yeonnam_closed','closed':True,'closedAt':(datetime.fromisoformat(day)+timedelta(days=1)).date().isoformat()+'T00:00:00+09:00','rowCount':1,'totalQuantity':2,'rows':[{'name':'가상 달 엽서','barcode':'12340011','quantity':2}]})
            if '/productCatalogPrivate/products_v5' in path:return answer(r,product_db)
            return answer(r)
        if url.startswith(BASE+'/'):return r.continue_()
        r.abort()
    pg.route('**/*',route)
    pg.on('pageerror',lambda e:err.append(str(e)))
    pg.clock.install(time=datetime(2025,5,21,2,2,tzinfo=timezone.utc))
    pg.goto(BASE+'/products.html',wait_until='domcontentloaded')
    if not start_uid:
        pg.get_by_text('상품 관리를 볼 계정으로 로그인해 주세요.').wait_for()
        assert not ran and not log and pg.locator('.product-insights').count()==0
        print('guest zero private requests and no analytics DOM',flush=True)
        cx.close()
        return
    card=pg.locator('.product-insights')
    card.wait_for()
    if analytics=='deny':
        card.get_by_text('이 계정은 상품 인사이트에 접근할 수 없어요.').wait_for()
        assert ran==['2025-05-20']
        assert '77,290' not in card.inner_text()
        assert pg.locator('#fresh-protected').is_visible()
        assert not wrong and not err,(wrong,err)
        print('denied analytics separate from product gate, no fallback',flush=True);cx.close();return
    card.get_by_role('heading',name='가상 달 엽서 먼저 보기').wait_for()
    assert card.get_by_text('최근 7일 조회된 상품 84개 · 담긴 상품 0개',exact=True).is_visible()
    assert pg.locator('#daily-checklist + .product-insights').count()==1
    assert pg.locator('.product-insights + .product-search').count()==1
    assert not card.get_by_text('77,290원',exact=False).is_visible()
    card.get_by_text('숫자와 출처 보기',exact=True).click()
    assert card.get_by_text('147명',exact=True).is_visible()
    assert card.get_by_text('미확인',exact=True).count()==1
    assert card.get_by_text('4건 · 77,290원',exact=True).is_visible()
    assert card.get_by_text('19건 · 293,230원',exact=True).is_visible()
    assert card.get_by_text('같은 사람이 순서대로 이동했다는 뜻은 아니에요.',exact=False).is_visible()
    assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth')
    s=pg.get_by_role('searchbox')
    s.fill('가상 달 엽서');assert pg.locator('[data-product="mock-a"]').count()==1
    assert pg.locator('[data-product="mock-b"]').count()==0
    s.fill('')
    pg.locator('[data-checklist-picture]').wait_for()
    assert '2025-05-20 판매분' in pg.locator('[data-checklist-picture]').get_attribute('alt')
    assert pg.get_by_role('button',name='실사 기록',exact=True).is_visible() and pg.get_by_role('button',name='POS 미등록 판매',exact=True).is_visible()
    if pin:card.screenshot(path=str(Path(os.environ['TEMP'])/f'product-insight-{width}.png'))
    if analytics=='overnight':
        pg.clock.set_system_time(datetime(2025,5,22,2,2,tzinfo=timezone.utc))
        pg.clock.run_for(46000)
        card.get_by_text('최근 확인 · 05/20',exact=True).wait_for()
        assert ran[-2:]==['2025-05-21','2025-05-20'],ran
    pg.evaluate('window.testLogout()')
    assert pg.locator('.product-insights').count()==0 and pg.locator('#fresh-protected').is_hidden()
    assert not wrong and not err,(wrong,err)
    print(width,'insight, footer sources, checklist, search, stock nav, rollover if requested, wipe pass',flush=True)
    cx.close()
jsauth="let who=INITIAL?{uid:INITIAL}:null;export const current=()=>who;const rows=new Set();export const onAuth=f=>{rows.add(f);queueMicrotask(()=>f(who));return()=>rows.delete(f);};export const signIn=async()=>{};export const dbUrl=async p=>location.origin+'/mock/'+p;window.testLogout=()=>{who=null;for(const f of rows)f(who);};"
try:
 with sync_playwright() as p:
    b=p.chromium.launch(headless=True,executable_path=CHROME,args=['--disable-background-networking','--disable-sync'])
    open_case(b,360,'fake-owner','overnight',True)
    open_case(b,1280,'fake-owner','ok',True)
    open_case(b,360,None,'deny')
    open_case(b,1280,'fake-ordinary','deny')
    b.close()
finally:srv.shutdown()
