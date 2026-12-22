"""Serving isolated fixtures only. A queued mock bank alert must never be fetched or processed."""
from pathlib import Path
from urllib.parse import urlsplit
import json,os
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
out={'id':'sample','date':'2027-05-13','kind':'out','status':'needs-category','amount':34567,'method':'카뱅이체','bankSource':'kakaobank','bankDirection':'출금','memo':'synthetic evidence','category':'','evidence':'없음','source':'alert'}
entries={'sample':out,'in':dict(out,id='in',kind='in',amount=800),'already':dict(out,id='already',category='통신비'),'other':dict(out,id='other',category='기타',check='기존 항목 확인'),'tax':dict(out,id='tax',category='소모품',vatTreatment='review',ai={'status':'applied'}),'paid':dict(out,id='paid',category='카드대금',cardSettlement={'version':1,'previous':'','hadCategory':True})}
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
 if(p==='/hub/financeV1/entries/sample.json'&&m==='GET')return resp(fixed.entries.sample);
 if(p==='/hub/financeV1/entries/sample.json'&&m==='PUT'&&opts.headers['if-match']==='"original"'){
   fixed.entries.sample=JSON.parse(opts.body);return resp(fixed.entries.sample);}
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
  page.get_by_role('button',name='통관 비용 나누기').click();d=page.get_by_role('dialog')
  expect(d).to_contain_text('34,567원');d.get_by_role('button',name='취소').click()
  assert not page.evaluate("calls.some(x=>x[1]==='PUT')")
  page.get_by_role('button',name='통관 비용 나누기').click()
  for k,v in [('duty','10001'),('warehouse','2000'),('importVat','22565')]: d.locator('[data-part='+k+']').fill(v)
  yes=d.get_by_role('button',name='이 출금 명세 저장');d.get_by_role('checkbox').check();expect(yes).to_be_disabled()
  d.locator('[data-part=importVat]').fill('22566');expect(d).to_contain_text('원본 합계 일치');yes.click()
  expect(page.locator('[data-import-vat]')).to_contain_text('22,566원');expect(page.locator('[data-review-breakdown]')).to_contain_text('미분류 지출 0건')
  group=page.locator('[data-group=import-existing]');group.locator('summary').click();expect(group).to_contain_text('관세 10,001원')
  group.get_by_role('button',name='통관 명세 수정').click();d.locator('[data-part=warehouse]').fill('1999');d.locator('[data-part=duty]').fill('10002');d.get_by_role('checkbox').check();yes.click()
  expect(group).to_contain_text('관세 10,002원')
  group.get_by_role('button',name='통관 명세 되돌리기').click();d.get_by_role('checkbox').check();d.get_by_role('button',name='이 출금 명세 되돌리기').click()
  expect(page.locator('[data-review-breakdown]')).to_contain_text('미분류 지출 1건');assert page.evaluate('fixed.entries')==entries
  assert page.evaluate("calls.filter(x=>x[1]==='PUT').length===3 && !calls.some(x=>x[0].includes('nbox'))")
  assert not errs,errs;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print('PASS',w,'safe statement set/edit/restore, zero collection, inherited book unchanged')
  cx.close()
 b.close()
