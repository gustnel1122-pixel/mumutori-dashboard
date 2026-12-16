"""Exercise real local index.html; synthetic RTDB responses only; no private data."""
from collections import Counter
import http.server, json, os, pathlib, socketserver, sys, threading
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright,expect

os.chdir(pathlib.Path(__file__).resolve().parent.parent)
srv=socketserver.ThreadingTCPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_address[1]}/index.html?demo=1'
exe=os.getenv('CHROMIUM_PATH')
errors=[]
def report(scope,currency,spend,**metrics):
 return dict(status='complete',scope=scope,currency=currency,spend=spend,asOf='2025-01-04T07:00:00+09:00',**metrics)
data={
 '2025-01-03':{
  'meta':report('test-meta','USD',2,impressions=600,clicks=12),
  'naver_powerlink':report('test-power','KRW',500,impressions=300,clicks=7),
  'naver_shopping':report('test-shopping','KRW',100,impressions=800,clicks=13,conversions=0,conversionScope='naver_purchase_complete')
 },
 '2025-01-02':{'meta':report('test-meta','USD',11,impressions=500,clicks=11)},
 '2025-01-01':{'meta':report('test-meta','USD',800,impressions=500,clicks=11)|{'status':'partial','asOf':'2025-01-01T11:00:00+09:00'}}
}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=exe,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 mode={'value':'ok'}; requests=Counter()
 def handler(route):
  assert route.request.method=='GET'
  u=route.request.url
  if '/hub/adsHomeDailyV1.json' not in u:
   route.fulfill(status=401,body='null',headers={'access-control-allow-origin':'*'})
   return
  p=parse_qs(urlparse(u).query); requests['feed']+=1
  assert p['auth']==['fake-report-test'] and p['orderBy']==['"$key"']
  a,e=json.loads(p['startAt'][0]),json.loads(p['endAt'][0])
  route.fulfill(status=401 if mode['value']=='deny' else 200,body=json.dumps({d:v for d,v in data.items() if a<=d<=e} or None),content_type='application/json',headers={'access-control-allow-origin':'*'})
 def page(w,h,signed):
  context=b.new_context(viewport={'width':w,'height':h},service_workers='block')
  context.route('https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app/**', handler)
  context.add_init_script("Object.defineProperty(navigator,'clipboard',{value:undefined});Date.now = ()=>new Date('2025-01-04T07:00:00+09:00').getTime();window.__MMT_TEST_AUTH__="+('{"email":"example@example.test","uid":"test-only","token":"fake-report-test"}' if signed else '{}')+';')
  p=context.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(url);return p
 anon=page(1280,800,False)
 expect(anon.locator('#home-ad-reports')).to_contain_text('승인된 계정')
 assert requests['feed']==0
 expect(anon.locator('.har-template')).not_to_be_visible()
 expect(anon.get_by_role('button',name='일간')).to_have_attribute('aria-pressed','true')
 p=page(1280,800,True)
 expect(p.locator('.har-meta')).to_contain_text('US$2')
 expect(p.locator('.har-period')).to_contain_text('2025-01-03 · 어제')
 p.get_by_role('button',name='이전 기간').click()
 expect(p.locator('.har-period')).to_contain_text('2025-01-02')
 expect(p.locator('.har-meta')).to_contain_text('US$11')
 p.get_by_role('button',name='다음 기간').click()
 expect(p.locator('.har-meta')).to_contain_text('US$2')
 p.get_by_label('기준 날짜').fill('2025-01-01')
 expect(p.locator('.har-meta')).to_contain_text('US$800')
 expect(p.locator('.har-meta')).to_contain_text('잠정 집계')
 p.get_by_role('button',name='어제',exact=True).click()
 expect(p.locator('.har-meta')).to_contain_text('US$2')
 p.get_by_text('보고서 작성 틀',exact=True).click()
 p.get_by_role('button',name='선택 기간 실측값 포함 복사').click()
 draft=p.get_by_role('textbox',name='복사용 보고서 초안')
 expect(draft).to_be_visible()
 copied=draft.input_value()
 assert all(x in copied for x in ('2025-01-03','US$2','요약','미작성','인스타 자연 릴스','파워링크','쇼핑검색','전체/대체 전환','재가동 금지'))
 p.get_by_role('button',name='빈 틀 복사').click()
 assert 'US$2' not in draft.input_value()
 p.get_by_role('button',name='이전 기간').click()
 expect(draft).not_to_be_visible()
 p.get_by_role('button',name='어제',exact=True).click()
 expect(p.locator('.har-meta')).to_contain_text('US$2')
 expect(p.locator('.har-naver')).to_contain_text('500원')
 expect(p.locator('.har-naver')).to_contain_text('쇼핑검색')
 expect(p.locator('.har-naver')).to_contain_text('미확인')
 expect(p.locator('#home-ad-reports')).not_to_contain_text('다음으로 챙길 일')
 expect(p.locator('.sidebar')).to_be_visible()
 p.get_by_role('button',name='주간').click()
 expect(p.locator('.har-meta')).to_contain_text('US$13')
 expect(p.locator('.har-meta')).not_to_contain_text('US$813')
 expect(p.locator('.har-meta')).to_contain_text('중간 집계 1일')
 expect(p.locator('.har-meta')).to_contain_text('오늘 01/04은 아직 마감일 계산에서 제외')
 p.get_by_role('button',name='월간').click()
 expect(p.locator('.har-period')).to_contain_text('2025-01')
 expect(p.locator('.har-meta')).to_contain_text('US$13')
 p.get_by_role('button',name='오늘').click()
 expect(p.locator('.har-meta')).to_contain_text('올라온 보고서가 없어요')
 mode['value']='deny';p.get_by_role('button',name='이전 기간').click()
 expect(p.locator('#home-ad-reports')).to_contain_text('접근 권한이 없어요')
 mode['value']='ok'
 phone=page(390,844,True)
 expect(phone.locator('.har-meta')).to_contain_text('US$2')
 assert phone.evaluate('document.documentElement.scrollWidth===window.innerWidth')
 phone.get_by_text('보고서 작성 틀',exact=True).click()
 assert phone.evaluate('document.documentElement.scrollWidth===window.innerWidth')
 assert phone.locator('.har-meta').bounding_box()['y']<phone.locator('.har-naver').bounding_box()['y']
 expect(phone.get_by_role('navigation',name='모바일 주요 메뉴')).to_be_visible()
 if errors:raise AssertionError(errors)
 print('OK: desktop/mobile auth-gated feed; day by default; previous/next/date picker; copied draft; week/month and missing-day states; denied; no horizontal overflow; nav retained')
 b.close()
srv.shutdown()
