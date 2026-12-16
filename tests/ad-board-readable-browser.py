"""Synthetic screenshots only, both surfaces 360px, no credentials or records."""
from pathlib import Path
from datetime import datetime,timezone,timedelta
import http.server, socketserver,threading,sys,os,json
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parent.parent;os.chdir(root)
out=Path(os.environ['AD_BOARD_SCREENSHOTS']) if os.getenv('AD_BOARD_SCREENSHOTS') else None
if out:out.mkdir(exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
s=socketserver.ThreadingTCPServer(('127.0.0.1',0),H)
threading.Thread(target=s.serve_forever,daemon=True).start()
link=f'http://127.0.0.1:{s.server_address[1]}/'
brief={"version":1,"date":"2026-01-04","asOf":"2026-01-05T11:20:00+09:00",
 "summary":{"decision":"hold","reason":"테스트 자료예요. 인스타는 자연 반응, 네이버는 구매 기록을 확인해요."},
 "channels":{k:{"why":"클릭과 주문은 다른 수치예요.","action":f"{k=='meta' and '릴스 저장·공유' or '쇼핑검색 구매완료'}를 확인해요.",
 "owner":"예시 담당","where":('군호구마 강탈사건 → 인사이트' if k=='meta' else '운영 메뉴 → 조회'),"done":"비교하고 한 줄 기록."} for k in ('meta','naver')}}
metrics={k:{'scope':k,'status':'partial','period':'closed','asOf':brief['asOf'],'currency':('USD' if k=='meta' else 'KRW'),
 'spend':(2 if k=='meta' else 500),'impressions':71,'clicks':9,'note':'전일 1차 조회. 단지 검증용 예시예요.'} for k in ('meta','naver_powerlink','naver_shopping')}
metrics['naver_shopping'].update(conversions=0,purchaseRevenue=0,conversionScope='naver_purchase_complete')
legacy={'coupang':{'updatedAt':brief['asOf'],'yesterday':{'spend':850,'revenue':0,'roas':0},'d7':{'spend':8000,'revenue':12000,'roas':150}},
    'meta':{'updatedAt':brief['asOf'],'yesterday':{'spend':0,'currency':'USD'},'d7':{'spend':3,'currency':'USD'},'campaigns':[]},
    'naver':{'updatedAt':brief['asOf'],'status':'blocked','d7':{},'blockedReason':'예시 측정 확인이 필요해요.'}}
appauth="""const user={uid:'qa-only'};export const current=()=>user;export const onAuth=f=>{queueMicrotask(()=>f(user));return()=>{}};
export const signIn=async()=>{};export const dbUrl=async p=>'https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app/'+p+'.json?auth=test-only';"""
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,executable_path=str(Path(os.environ["ProgramFiles"])/"Google/Chrome/Application/chrome.exe"))
 for pth,label,ready in [('','home','.owner-card.owner-meta'),('ads.html','board','.ads-root .metrics')]:
  ctx=b.new_context(viewport={'width':360,'height':800},has_touch=True,is_mobile=True,service_workers='block')
  page=ctx.new_page();page.clock.install(time=datetime(2026,1,5,12,tzinfo=timezone(timedelta(hours=9))))
  def router(r):
   u=r.request.url
   if r.request.method!='GET':raise AssertionError('unexpected non-GET')
   if u.startswith(link+'src/fbauth.js'): return r.fulfill(content_type='text/javascript',body=appauth)
   if not u.startswith('https://mumutori-letter-default-rtdb.'): return r.continue_()
   if '/hub/adsDaily/' in u: d=legacy
   elif '/hub/adsHomeDailyV1.json' in u: d={brief['date']:metrics}
   elif '/hub/adsHomeBriefV1/' in u:d=brief
   else:d=None
   return r.fulfill(status=200,content_type='application/json',body=json.dumps(d),headers={'access-control-allow-origin':'*'})
  ctx.route('**/*',router)
  page.goto(link+pth,wait_until='domcontentloaded')
  expect(page.locator(ready).first).to_be_visible(timeout=10000)
  h=page.locator('#home-ad-reports' if label=='home' else '.content')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),label
  if label=='home':
   expect(page.locator('.owner-early-report')).to_contain_text('최종 정산이 아니며')
   expect(page.locator('.owner-meta')).to_contain_text('구매 0건이라는 뜻이 아니에요.')
   shopping=page.locator('[data-ad-source=naver_shopping]')
   expect(shopping.locator('.journal-purchase-values dd')).to_have_text(['0건','0원'])
   expect(page.locator('.owner-naver')).to_contain_text('구매 추적 확인 전')
   post=page.get_by_role('link',name='군호구마 릴스 원본 보기 ↗')
   expect(post).to_have_attribute('href','https://www.instagram.com/mumutori_shop/reel/Dg9x_8mzf1C/')
   for action in page.locator('.owner-next').all():
    body=action.inner_text()
    assert body.index('다음에 확인할 것') < body.index('왜 보나요?') < body.index('어디서')
   targets=['.owner-answer','.owner-reason','.owner-next-label','.owner-why','.owner-next-details dd','.owner-source dt','.owner-source .journal-state[data-ad-status=unknown]','.owner-metric-help','.owner-post-link','.ad-guide-term dd']
  else:
   expect(page.get_by_role('link',name='오늘 광고 보고와 할 일 보기 →')).to_have_attribute('href','index.html')
   expect(page.locator('.ad-guide')).to_contain_text('페이지가 열린 횟수도 구매도 아니에요.')
   summary=page.locator('.ad-dated-feed')
   expect(summary).to_contain_text('2026-01-04 실적 (어제)')
   expect(summary).to_contain_text('US$2')
   expect(summary.locator('[data-ad-source=naver_shopping] .journal-purchase-values dd')).to_have_text(['0건','0원'])
   expect(summary).to_contain_text('전일 1차 조회')
   expect(summary).to_contain_text('최종 정산이 아니에요')
   expect(summary).not_to_contain_text('8,000')
   assert summary.bounding_box()['y'] < page.locator('.ads-board-data').bounding_box()['y']
   expect(page.locator('.ads-root')).to_contain_text('전체 비용·매출을 합치지 않아요.')
   expect(page.locator('.ads-root')).to_contain_text('US$3')
   expect(page.locator('.ads-root')).not_to_contain_text('8,003')
   expect(page.get_by_role('button',name='7일',exact=True)).to_have_attribute('aria-pressed','true')
   page.get_by_role('button',name='어제',exact=True).click()
   expect(page.get_by_role('button',name='어제',exact=True)).to_have_attribute('aria-pressed','true')
   expect(page.locator('.ads-root')).to_contain_text('US$0')
   targets=['.ad-guide-title','.ad-guide-lead','.ad-guide-term dt','.ad-guide-term dd','.ad-guide-link','.ad-board-state','.ad-dated-note','.ad-dated-source dd','.ad-dated-source .journal-state[data-ad-status=unknown]','.ad-dated-source .journal-state[data-ad-status=observed]','.ads-root .metric small','.ads-root .metric strong','.ads-root .metric footer']
  journals=page.locator('.ad-journal')
  assert journals.count()==3
  for journal in journals.all():
   expect(journal.locator('.journal-values').first.locator('dt')).to_have_text(['광고비','링크 클릭' if journal.get_attribute('data-ad-source')=='meta' else '클릭'])
   expect(journal.locator('.journal-values').first.locator('dd').nth(1)).to_have_text('9회')
   title=journal.locator('h3')
   geometry=title.evaluate("n=>({height:n.getBoundingClientRect().height, line:parseFloat(getComputedStyle(n).lineHeight)})")
   assert geometry['height']<=geometry['line']*2.05
   expect(journal.locator('.journal-state')).to_have_text('기록 있음' if journal.get_attribute('data-ad-source')=='naver_shopping' else '미확인')
   assert journal.locator('.journal-values').first.bounding_box()['y'] < journal.locator('.journal-result').bounding_box()['y']
  assert page.locator('.ad-guide-term dd .journal-text-line').count()>=5
  ratios={q:page.evaluate(r"""(selector)=>{
 const el=document.querySelector(selector);
 if(!el)throw Error('missing '+selector);
 function parse(c){let m=c.match(/[\d.]+/g).map(Number);return m.length===3?[...m,1]:m;}
 let bg=[255,255,255],color=parse(getComputedStyle(el).color);
 const chain=[];for(let k=el;k;k=k.parentElement) chain.unshift(parse(getComputedStyle(k).backgroundColor));
 for(const q of chain)bg=bg.map((b,i)=>q[i]*q[3]+b*(1-q[3]));
 const luminance=x=>x.slice(0,3).map(z=>z/255).map(z=>z<=.04045?z/12.92:((z+.055)/1.055)**2.4).reduce((x,z,i)=>x+z*[.2126,.7152,.0722][i],0);
 const fg=bg.map((v,i)=>v*(1-color[3])+color[i]*color[3]);
 const l=[luminance(fg),luminance(bg)].sort((a,b)=>b-a);
 return (l[0]+.05)/(l[1]+.05);
}""",q) for q in targets}
  assert min(ratios.values())>=4.5,ratios
  print(f'{label} fixture 360px: {len(ratios)} contrasts; min={min(ratios.values()):.2f}',flush=True)
  if out:h.screenshot(path=out/f'after-{label}-360.png',animations='disabled')
  ctx.close()
 b.close()
s.shutdown()