"""Serving isolated fixtures only. A queued mock bank alert must never be fetched or processed."""
from pathlib import Path
from urllib.parse import urlsplit
import json,os
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
out={'id':'sample','date':'2027-05-13','kind':'out','status':'needs-category','amount':34567,'method':'카뱅이체','bankSource':'kakaobank','bankDirection':'출금','memo':'synthetic evidence','category':'','evidence':'없음','source':'alert'}
entries={'sample':out,'in':dict(out,id='in',kind='in',bankDirection='입금',amount=800),'already':dict(out,id='already',category='통신비'),'other':dict(out,id='other',category='기타',check='기존 항목 확인'),'tax':dict(out,id='tax',category='소모품',vatTreatment='review',ai={'status':'applied'}),'paid':dict(out,id='paid',category='카드대금',cardSettlement={'version':1,'previous':'','hadCategory':True})}
def handle(r):
 u=urlsplit(r.request.url)
 if u.hostname!='ledger.test':return r.abort()
 f=root/u.path.lstrip('/')
 if not f.is_file():return r.fulfill(status=404,body='')
 mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'}.get(f.suffix,'application/octet-stream')
 return r.fulfill(status=200,content_type=mime,body=f.read_bytes())
init=r"""window.__MMT_TEST_AUTH__={uid:'test',email:'test@example.test',token:'synthetic'};window.fixed=BOOK;window.calls=[];
const original=window.fetch.bind(window);window.fetch=async(input,opts={})=>{
 const u=new URL(typeof input==='string'?input:input.url||input.href,location.href);
 if(!u.hostname.endsWith('firebasedatabase.app'))return original(input,opts);
 const p=u.pathname,m=opts.method||'GET';calls.push([p,m]);const resp=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{ETag:'"original"','Content-Type':'application/json'}});
 if(p==='/hub/financeV1.json'&&m==='GET')return resp(fixed);
 const row=p.match(/^\/hub\/financeV1\/entries\/(sample|in)\.json$/)?.[1];
 if(row&&m==='GET')return resp(fixed.entries[row]);
 if(row&&m==='PUT'&&opts.headers['if-match']==='"original"'){fixed.entries[row]=JSON.parse(opts.body);return resp(fixed.entries[row]);}
 if(p.includes('nbox'))throw Error('Review-only mode must not consume the queued event');
 return resp(null,403);
};"""
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=os.environ.get('ERP_CHROME') or r'C:\Program Files\Google\Chrome\Application\chrome.exe')
 for w,suffix in [(1280,'?review=1#fin-needs'),(390,'#fin-needs')]:
  cx=b.new_context(viewport={'width':w,'height':844},service_workers='block',has_touch=w==390);cx.route('**/*',handle)
  cx.add_init_script(init.replace('BOOK',json.dumps({'entries':entries,'bankReviews':{'s1':{'status':'REVIEW'}},'meta':{},'sales':{}},ensure_ascii=False)))
  page=cx.new_page();errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.goto('https://ledger.test/finance.html'+suffix)
  expect(page.get_by_role('heading',name='원장 확인 3건')).to_be_visible(timeout=15000)
  expect(page.locator('[data-review-breakdown]')).to_have_text('미분류 지출 1건 · 입금 용도 확인 1건 · 기타 확인 1건')
  expect(page.locator('[data-review-separate]')).to_contain_text('은행 알림 1건')
  expect(page.locator('[data-group=assigned] summary')).to_contain_text('1건')
  expect(page.locator('[data-group=tax] summary')).to_contain_text('1건')
  page.locator('[data-group=expense]').get_by_role('button',name='이 거래 분류 고르기').click();d=page.get_by_role('dialog')
  expect(d).to_contain_text('34,567원');expect(d.get_by_role('button',name='이 한 건 분류 저장')).to_be_disabled()
  d.get_by_role('button',name='취소').click();assert not page.evaluate("calls.some(x=>x[1]==='PUT')")
  page.locator('[data-group=expense]').get_by_role('button',name='이 거래 분류 고르기').click();d.get_by_role('combobox').select_option('매입 부대비');d.get_by_role('checkbox').check()
  d.get_by_role('button',name='이 한 건 분류 저장').click();expect(page.get_by_role('heading',name='원장 확인 2건')).to_be_visible();expect(page.locator('[data-group=vat-all] summary')).to_contain_text('2건')
  expect(page.locator('[role=status]').filter(has_text='저장 확인')).to_contain_text('매입 부대비')
  page.get_by_role('button',name='목록 새로 읽기').click();expect(page.locator('[data-review-breakdown]')).to_contain_text('미분류 지출 0건')
  page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  saved=page.evaluate('fixed.entries');assert saved['sample']['status']=='ok' and saved['sample']['vatTreatment']=='review' and saved['sample'].get('vatAmount') is None
  assert saved['sample']['memo']==out['memo'] and all(saved[k]==v for k,v in entries.items() if k!='sample')
  assert page.evaluate("calls.filter(x=>x[1]==='PUT').length===1 && !calls.some(x=>x[0].includes('nbox'))")
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not errs,errs
  page.locator('[data-group=income] summary').click()
  page.locator('[data-group=income]').get_by_role('button',name='이 거래 분류 고르기').click()
  category='정산입금(미대사)' if w==1280 else '은행 캐시백'
  d.get_by_role('combobox').select_option(category);d.get_by_role('checkbox').check();d.get_by_role('button',name='이 한 건 분류 저장').click()
  expect(page.locator('[data-cash-confirmed]')).to_contain_text(category+' 1건 · 800원')
  expect(page.locator('[data-review-breakdown]')).to_contain_text('입금 용도 확인 0건')
  page.get_by_role('button',name='목록 새로 읽기').click()
  persisted=page.evaluate('fixed.entries.in')
  assert {k:v for k,v in persisted.items() if k not in ('category','status','updatedAt')}=={k:v for k,v in entries['in'].items() if k not in ('category','status','updatedAt')}
  assert persisted['category']==category and persisted['status']=='ok'
  assert len(page.evaluate('Object.keys(fixed.entries)'))==len(entries)
  assert page.evaluate("calls.filter(x=>x[1]==='PUT').length===2 && !calls.some(x=>x[0].includes('nbox'))")
  print('PASS',w,'review totals; safe classification; original bank transaction and unrelated queue untouched')
  cx.close()
 b.close()
