"""Run both real finance entry points using isolated fixtures and deny all external requests."""
from pathlib import Path
import os,json
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
row={'id':'example_a','kind':'out','date':'2027-05-15','time':'10:00','amount':76543,'method':'토스이체','account':'토스뱅크(정산 통장)','vendor':'합성 납부','status':'needs-category','memo':'유지','category':'','evidence':'없음'}
book={'entries':{row['id']:row,'purchase':dict(row,id='purchase',method='현대카드',account='현대카드',amount=9123,status='ok',category='소모품')},'meta':{},'sales':{}}
def route(r):
 u=urlsplit(r.request.url)
 if u.hostname!='ledger.test':return r.abort()
 f=root/u.path.lstrip('/')
 if not f.is_file():return r.fulfill(status=404,body='')
 mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}.get(f.suffix,'application/octet-stream')
 return r.fulfill(status=200,content_type=mime,body=f.read_bytes())
with sync_playwright() as p:
 exe=os.environ.get('ERP_CHROME') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
 b=p.chromium.launch(headless=True,executable_path=exe,args=['--disable-background-networking','--disable-sync'])
 for w,route_name in [(1280,'finance'),(390,'quick')]:
  cx=b.new_context(viewport={'width':w,'height':880},service_workers='block',has_touch=w==390);cx.route('**/*',route)
  cx.add_init_script('window.__MMT_TEST_AUTH__={email:"fixture@example.test",uid:"fixture",token:"synthetic"};window.__MMT_TEST_FIN__='+json.dumps(book,ensure_ascii=False))
  page=cx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.goto('https://ledger.test/'+route_name+'.html')
  mark=page.locator('[data-card-settlement="example_a"][data-action="mark"]').first
  mark.wait_for(timeout=18000);assert not page.locator('[data-card-settlement="purchase"]').count()
  mark.click();dialog=page.get_by_role('dialog');expect(dialog).to_contain_text('76,543원');dialog.get_by_role('button',name='취소',exact=True).click()
  assert page.evaluate('window.__MMT_TEST_FIN__.entries.example_a')==row
  mark.click();dialog.get_by_role('button',name='카드대금이 맞아요 · 저장',exact=True).click()
  page.wait_for_function("window.__MMT_TEST_FIN__.entries.example_a.category==='카드대금'")
  saved=page.evaluate('window.__MMT_TEST_FIN__.entries');assert len(saved)==2 and saved['purchase']==book['entries']['purchase']
  assert {k for k in set(saved['example_a'])|set(row) if saved['example_a'].get(k)!=row.get(k)}=={'category','cardSettlement'}
  undo=page.locator('[data-card-settlement="example_a"][data-action="undo"]').first;undo.click()
  dialog.get_by_role('button',name='이전 분류로 복원',exact=True).click()
  page.wait_for_function("!window.__MMT_TEST_FIN__.entries.example_a.cardSettlement")
  assert page.evaluate('window.__MMT_TEST_FIN__.entries')==book['entries']
  assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');assert not errs,errs
  print('PASS',route_name,w,'cancel, mark, exact restore, credit untouched, no overflow')
  cx.close()
 b.close()
