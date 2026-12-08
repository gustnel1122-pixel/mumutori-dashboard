import {createFinSession} from './fin-session.js?v=access20261028';
// 운영 홈 '다음으로 챙길 일 · 이번 달'을 공용 장부 기준으로(총괄 검수 2번 — 장부 여는 방식은 구글 로그인으로 정해짐, 사장님 10/20 01:17 폰 로그인).
// 로그인돼 있으면 재무 화면과 같은 공용 장부(hub/financeV1)를 읽기만 해서 이번 달 매출 · 지출 · 돈 흐름(매출 연결 뒤엔 남는 돈)과
// 확인 필요 건수를 #home-need-line · #home-month-body에 넣는다. 로그인 전이면 overview.js의 기본 글 아래에 '구글로 로그인' 버튼.
// ERP가 홈을 자주 다시 그리므로, 계산한 글을 기억했다가 자리가 새로 생길 때마다 다시 넣는다(fin-panel.js와 같은 방식).
import { onAuth, signIn } from './fbauth.js?v=access20261028';
import { openFinStore } from './fin-hub.js?v=incomegroup20261209';
import { rememberNeeds, esc, won } from './fin-form.js';

let view = null, store = null, signedIn = false;

function compute(book) {
  const F = window.FinCore;
  const s = F.summarize(book, 'month'), pcReviews=Object.values(book.meta?.pcCollectorReviews||{}).filter(r=>r?.status==='REVIEW').length;
  const n = s.needs + ['bankReviews','alertReviews','importReviews','transferReviews'].reduce((total,key)=>total+Object.values(book[key] || {}).filter(r=>r?.status==='REVIEW').length,0)+pcReviews;
  rememberNeeds(n);
  const key = [s.sales, JSON.stringify(s.groups), s.spend, s.cashFlow, s.net, n, pcReviews].join('|');
  const [label, value] = s.salesConnected ? ['남는 돈(추정)', s.net] : ['돈 흐름(들어온 돈 − 나간 돈)', s.cashFlow];
  const basis = window.__MMT_DEMO__ ? '시연 자료' : '공용 장부 · 지금';
  view = {
    key,
    need: `<a class="task-link${n ? ' task-hot' : ''}" id="home-need-line" data-live="${esc(key)}" href="finance.html${n ? '#fin-needs' : ''}"><span class="task-dept tone-blue">재무</span>`
      + `<b>${pcReviews ? '매출·정산 자동 갱신 보류 · 기존 자료 보존' : n ? '확인 필요 결제 · 분류 · 알림 · 가져오기' : '확인 필요 없음'}<small class="task-basis">${basis}</small></b><strong>${won(n)}<em>건</em></strong><span class="task-arrow">↗</span></a>`,
    month: `<div class="mini-row"><span>매출</span><strong>${won(s.sales)}원</strong></div>` + Object.entries(s.groups).map(([name, v]) => `<div class="mini-row"><span>${esc(name)} 수입(따로)</span><strong>${won(v)}원</strong></div>`).join('')
      + `<div class="mini-row"><span>지출</span><strong>${won(s.spend)}원</strong></div>`
      + `<div class="mini-row"><span>${label}</span><strong>${won(value)}원</strong></div>`
      + (s.salesConnected ? '' : `<p class="flow-note">= ${esc(F.flowNote(s))}</p>`)   // 검수 14: 매출 − 지출과 다른 까닭
      + `<p>${s.salesConnected ? '채널 매출 · 수수료 반영 추정' : '채널 매출 연결 전이라 실제 손익 아님'} · ${window.__MMT_DEMO__ ? '시연 자료' : '공용 장부(폰 · PC 같은 장부)'}</p>`
      + `<a class="inline-link" href="finance.html">재무에서 자세히 <span aria-hidden="true">↗</span></a>`
  };
  render();
}

function render() {
  const need = document.getElementById('home-need-line'), month = document.getElementById('home-month-body');
  if (!need || !month) return;
  if (view) {
    if (need.dataset.live !== view.key) need.outerHTML = view.need;
    if (month.dataset.live !== view.key) { month.innerHTML = view.month; month.dataset.live = view.key; }
  } else {
    const key=signedIn?'permission-wait':'login-needed';
    if(month.dataset.live!==key){month.dataset.live=key;month.innerHTML='<p>공용 장부는 서버 권한을 확인한 뒤 보여요.</p>'+(!signedIn?'<button type="button" class="btn primary" id="home-signin">Google 계정으로 로그인</button><p class="home-signin-msg" role="alert"></p>':'');}
    if(need.dataset.live!==key){need.dataset.live=key;need.innerHTML='<span class="task-dept tone-blue">재무</span><b>공용 장부 권한 확인<small class="task-basis">계정별 서버 확인 뒤 건수가 보여요</small></b><strong>재무<em>에서 보기</em></strong>';}

  }
}

document.addEventListener('click', async ev => {
  if (!ev.target.closest('#home-signin')) return;
  const msg = document.querySelector('.home-signin-msg');
  try { await signIn(); } catch (err) { if (msg) msg.textContent = err.message; }
});
const session=createFinSession({open:openFinStore,onBook:b=>{if(b)compute(b);else{view=null;render();}},onState:()=>render()});
onAuth(user=>{signedIn=!!user;store=session.setUser(user,!!window.__MMT_TEST_FIN__);render();});

new MutationObserver(render).observe(document.getElementById('root'), { childList: true, subtree: true });
render();
