"""Real local operating home, mock private test data only. Never query providers."""
from collections import Counter
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import http.server,json,os,socketserver,threading
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parent.parent
os.chdir(ROOT)
class Server(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
srv=socketserver.ThreadingTCPServer(('127.0.0.1',0),Server)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/index.html?demo=1'
EXE=os.getenv('CHROMIUM_PATH') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
D=lambda spend,currency,**kw:dict(status='complete',scope='test-'+currency,currency=currency,spend=spend,asOf='2027-03-04T01:00:00+09:00',**kw)
paid='naver_purchase_complete'
data={'2027-03-03':{'meta':D(12,'USD',clicks=23),'naver_powerlink':D(777,'KRW',clicks=8),'naver_shopping':D(200,'KRW',conversions=2,purchaseRevenue=100,conversionScope=paid)},
 '2027-03-02':{'naver_shopping':D(300,'KRW',conversions=0,purchaseRevenue=0,conversionScope=paid)},
 '2027-02-27':{'meta':D(2.3,'USD')},
 '2027-03-04':{'meta':D(90000,'USD')|{'status':'partial'}}}
sale={'version':1,'status':'verified','monthKey':'2027-03','start':'2027-03-01','end':'2027-03-03','checkedAt':'2027-03-04T01:55:00+09:00','sixshop':{'revenueKrw':280000,'orderCount':17,'scope':'sixshop_net_paid_orders','cancellationIncluded':True},
 'salesChannels':{'toss_pos':{'status':'verified','start':'2027-03-01','end':'2027-03-03','checkedAt':'2027-03-04T01:50:00+09:00','scope':'net_paid_sales_krw','currency':'KRW','revenueKrw':321900,'dedupKey':'physical_yeonnam'}},
 'observations':{'gaPeriodStart':'2027-02-25','gaPeriodEnd':'2027-03-03','igSocialPurchases':2,'igPaidPurchases':5}}
book={'version':1,'monthKey':'2027-03','status':'verified','start':'2027-03-01','end':'2027-03-03','checkedAt':'2027-03-04T01:58:00+09:00','scope':'business_book_expense_krw','currency':'KRW','amountKrw':83000,'personalExcluded':True,'excludedTransfers':True,'adPayments':'included'}
prior_book=book|{'monthKey':'2027-02','start':'2027-02-01','end':'2027-02-28','amountKrw':14800,'personalExcluded':False,'ownerWithdrawalsExcluded':True,'refundsDeducted':True}
rate={'version':1,'monthKey':'2027-03','status':'verified','periodStart':'2027-03-01','periodEnd':'2027-03-03','rateDate':'2027-03-03','checkedAt':'2027-03-04T01:58:00+09:00','rateKind':'end_day_reference','usdKrw':1300,'sourceLabel':'Test BOK daily rate','sourceUrl':'https://ecos.bok.or.kr/test'}
prior_sale={**sale,'monthKey':'2027-02','start':'2027-02-01','end':'2027-02-28','sixshop':sale['sixshop']|{'revenueKrw':11000},'salesChannels':{
 'toss_pos':{'status':'verified','scope':'net_paid_sales_krw','start':'2027-02-01','end':'2027-02-28','checkedAt':'2027-03-04T01:40:00+09:00','currency':'KRW','revenueKrw':123000,'dedupKey':'physical_yeonnam'},
 'smartstore':{'status':'verified','scope':'net_product_sales_krw','start':'2027-02-01','end':'2027-02-28','checkedAt':'2027-03-04T01:40:00+09:00','currency':'KRW','revenueKrw':0,'dedupKey':'naver_smartstore'}}}
prior_rate=rate|{'monthKey':'2027-02','periodStart':'2027-02-01','periodEnd':'2027-02-28','rateDate':'2027-02-28','usdKrw':1320.4}
official={'version':1,'monthKey':'2027-02','status':'verified','start':'2027-02-01','end':'2027-02-28','checkedAt':'2027-03-04T01:58:00+09:00','basis':'official_full_period_ad_accounts',
 'meta':{'scope':'meta_ad_account','currency':'USD','spend':15.25},'naver':{'scope':'naver_searchad_account_all_campaigns','currency':'KRW','spend':0}}
report={'version':1,'status':'verified','dayKey':'2027-03-03','checkedAt':'2027-03-04T01:30:00+09:00','ga':{'viewItemUsers':16},'itemsPeriod':{'start':'2027-02-25','end':'2027-03-03'},'items':[{'name':'테스트 열쇠고리','views':18,'adds':0,'scope':'ga4_item_quantities'}]}
errors=[]; requests=Counter(); hold={'mode':'ok','fx':False}
def handler(route):
 u=urlparse(route.request.url);p=parse_qs(u.query)
 path=u.path
 if not any(i in path for i in ('brandMonthlyBrief','brandMonthlyBookSpend','brandMonthlyFx','brandMonthlyAdSpend','adsHomeDaily','adsHomeBrief','productAnalyticsBrief')):
  route.fulfill(status=401,body='null',headers={'access-control-allow-origin':'*'});return
 assert route.request.method=='GET' and p.get('auth')==['fake-test-only'],(route.request.method,path,list(p))
 requests[path]+=1
 body=None
 if hold['mode']=='deny':status=401
 else:
  status=200
  if 'adsHomeDaily' in path:
   assert p['orderBy']==['"$key"'];start,end=(json.loads(p[k][0]) for k in ('startAt','endAt'))
   body={a:x for a,x in data.items() if start<=a<=end} or None
   if start!=end:
    assert end!='2027-03-04',(start,end)
  if path.endswith('brandMonthlyBriefV1/2027-03.json'):body=sale
  if path.endswith('brandMonthlyBriefV1/2027-02.json'):body=prior_sale
  if path.endswith('brandMonthlyFxV1/2027-02.json'):body=prior_rate
  if path.endswith('brandMonthlyAdSpendV1/2027-02.json'):body=official
  if path.endswith('brandMonthlyBookSpendV1/2027-03.json'):body=book
  if path.endswith('brandMonthlyBookSpendV1/2027-02.json'):body=prior_book
  if path.endswith('brandMonthlyFxV1/2027-03.json') and hold['fx']:body=rate
  if path.endswith('productAnalyticsBriefV1/2027-03-03.json'):body=report
 route.fulfill(status=status,body=json.dumps(body),content_type='application/json',headers={'access-control-allow-origin':'*'})
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=EXE,headless=True,args=['--disable-background-networking','--disable-sync'])
 try:
  for w,signed in [(360,False),(360,True),(1280,True)]:
   other=requests.copy()
   if w==1280:
    sale['salesChannels']['smartstore']={'status':'verified','scope':'net_product_sales_krw','start':'2027-03-01','end':'2027-03-03','checkedAt':'2027-03-04T01:50:00+09:00','revenueKrw':4310,'currency':'KRW','dedupKey':'naver_smartstore'}
   cx=b.new_context(viewport={'width':w,'height':820},is_mobile=w<400,has_touch=w<400,service_workers='block')
   cx.route('https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app/**', handler)
   cx.add_init_script('window.__MMT_TEST_AUTH__='+('{"email":"test@example.test","uid":"test-only","token":"fake-test-only"}' if signed else '{}')+';')
   q=cx.new_page();q.on('pageerror',lambda e:errors.append(str(e)))
   q.clock.install(time=datetime(2027,3,4,2,tzinfo=timezone(timedelta(hours=9))));q.goto(url)
   expect(q.get_by_role('heading',name='월간 운영 성적표')).to_be_visible(timeout=12000)
   if not signed:
    expect(q.locator('.ops-month-state')).to_contain_text('로그인')
    assert requests==other and q.locator('.product-insights').count()==0
   else:
    expect(q.locator('[data-kpi="revenue"]')).to_contain_text('280,000원')
    expect(q.locator('[data-kpi="revenue"]')).to_contain_text('결제 완료 17건')
    expect(q.locator('[data-kpi="revenue"] .ops-month-value')).to_have_text('606,210원' if w==1280 else '601,900원')
    expect(q.locator('[data-kpi="revenue"]')).to_contain_text('정산 매출 아님')
    expect(q.locator('[data-sales-channel="toss_pos"]')).to_contain_text('321,900원')
    if w==1280:
     expect(q.locator('[data-sales-channel="smartstore"]')).to_contain_text('4,310원')
     expect(q.locator('[data-sales-channel="smartstore"]')).to_contain_text('순상품매출 · 배송비·쿠폰 제외')
    else:expect(q.locator('[data-sales-channel="smartstore"]')).to_contain_text('미확인')
    expect(q.locator('[data-kpi="spend"]')).to_contain_text('83,000원')
    expect(q.locator('[data-kpi="spend"]')).to_contain_text('다시 더하지 않아요')
    expect(q.locator('[data-kpi="spend"]')).to_contain_text('사장님 인출·계좌 이동 제외 · 받은 환불 차감')
    expect(q.locator('[data-kpi="spend"]')).to_contain_text('개인성·미분류')
    expect(q.locator('[data-kpi="spend"]')).not_to_contain_text('개인 지출 제외')
    expect(q.locator('[data-kpi="spend"]')).not_to_contain_text('US$')
    expect(q.locator('[data-kpi="roas"]')).to_contain_text('US$12.00')
    expect(q.locator('[data-kpi="roas"]')).to_contain_text('1,277원')
    expect(q.locator('[data-kpi="roas"]')).to_contain_text('20%')
    expect(q.locator('[data-month-action="meta"]')).to_contain_text('ig/paid 5건')
    expect(q.locator('[data-month-action="shop"]')).to_contain_text('테스트 열쇠고리')
    expect(q.locator('.owner-daily-fold .owner-figures').first).not_to_be_visible()
    q.locator('.owner-daily-fold > summary').click()
    expect(q.locator('[data-owner-performance]')).to_contain_text('2027-03-03')
    expect(q.locator('.product-insights')).to_contain_text('자사몰 실제 구매와 상품 개선')
    q.locator('.owner-daily-fold > summary').click()
    assert q.evaluate('document.documentElement.scrollWidth===innerWidth')
    paths=[*requests]
    assert any('2027-03.json' in j for j in paths)
    out=Path(os.environ.get('TEMP','.'))/'mumutori-monthly-official-ad-fixture-qa';out.mkdir(exist_ok=True)
    q.screenshot(path=str(out/f'{w}.png'),full_page=True)
    if w==1280:
     expect(q.locator('.ops-month-roas-ratio .ops-month-value')).to_have_text('환율 확인 중')
     hold['fx']=True
     q.get_by_role('button',name='월간 자료 새로고침').click()
     expect(q.locator('.ops-month-roas-ratio')).to_contain_text('3,591.93%')
     expect(q.locator('.ops-month-roas-ratio')).to_contain_text('광고 귀속 ROAS 아님')
     q.get_by_role('button',name='이전 월').click()
     expect(q.get_by_label('월 선택')).to_have_value('2027-02')
     expect(q.locator('[data-kpi="revenue"]')).to_contain_text('134,000원')
     expect(q.locator('[data-kpi="roas"]')).to_contain_text('US$15.25')
     expect(q.locator('[data-kpi="roas"] .ops-month-row').last).to_contain_text('0원')
     expect(q.locator('[data-kpi="roas"]')).to_contain_text('연결된 네이버 검색광고 계정 전체 기준')
     expect(q.locator('[data-kpi="roas"]')).to_contain_text('665.47%')
     q.get_by_text('공식 월 합계와 일별 보고',exact=True).click()
     expect(q.locator('[data-kpi="roas"]')).to_contain_text('일간·주간 보고는 유지')
     expect(q.locator('[data-kpi="roas"]')).to_contain_text('메타 1일')
     assert q.evaluate('document.documentElement.scrollWidth===innerWidth')
     expect(q.locator('[data-kpi="spend"]')).to_contain_text('14,800원')
     expect(q.locator('[data-kpi="spend"]')).not_to_contain_text('83,000원')
     expect(q.locator('[data-kpi="spend"]')).to_contain_text('사장님 인출·계좌 이동 제외 · 받은 환불 차감')
     expect(q.locator('[data-kpi="roas"]')).not_to_contain_text('US$12')
     expect(q.locator('[data-month-action="meta"]')).to_have_count(0)
     assert any(k.endswith('brandMonthlyBookSpendV1/2027-02.json') for k in requests)
     q.get_by_role('button',name='이번 달').click()
     expect(q.locator('[data-kpi="revenue"] .ops-month-value')).to_have_text('606,210원')
     hold['mode']='deny'
     q.get_by_role('button',name='월간 자료 새로고침').click()
     expect(q.locator('.ops-month-state')).to_have_text('이 계정은 월간 자료를 볼 수 없어요.')
     expect(q.locator('.ops-month')).not_to_contain_text('280,000원')
     hold['mode']='ok'
     q.clock.set_system_time(datetime(2027,4,1,0,0,1,tzinfo=timezone(timedelta(hours=9))))
     q.evaluate("window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))")
     expect(q.locator('.ops-month-datestamp')).to_have_text('2027년 04월')
     expect(q.locator('[data-kpi="revenue"]')).to_contain_text('미확인')
     expect(q.locator('.ops-month')).not_to_contain_text('280,000원')
   cx.close()
  assert not errors,errors
  print('PASS local owners 360/1280, guest 0 private requests, date order, actual matched ROAS, native details, deny purge, month rollover, no overflow')
 finally:b.close();srv.shutdown()
