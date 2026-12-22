import {createFinSession} from './fin-session.js?v=access20261028';
import {mountBankReviewUI} from './fin-review-ui.js?v=bankpairs20261029';
// 재무 빠른 장부(quick.html) — 휴대폰 화면. 위: 오늘 · 이번 달 요약, 가운데: 수기 입력(공용 부품 fin-form), 아래: 확인 필요 · 최근 기록.
// 장부는 Firebase hub/financeV1(사장님 로그인 전용). PC 재무 화면(fin-panel.js)과 같은 부품 · 같은 줄 모양을 쓴다.
import { onAuth, signIn } from './fbauth.js?v=access20261028';
import { openFinStore } from './fin-hub.js?v=import-parts-20261222';
import { mountEntryForm, renderLists, bindListActions, rememberNeeds, coupangCalendar, accountsView, esc, won } from './fin-form.js?v=import-parts-20261222';

const F = window.FinCore;
const $ = s => document.querySelector(s);
let store = null, book = { entries: {}, sales: {}, meta: {} }, period = 'month', form = null, loaded = false, recentCount = 10;
let activeUid='',reviewUI=null;
const CONN = { loading: '불러오는 중', ok: '연결됨', offline: '연결 끊김 · 다시 시도', denied: '권한 없음' };

function card(label, value, note, cls = '') {
  return `<div class="q-stat ${cls}"><span>${esc(label)}</span><strong class="amt">${won(value)}<em>원</em></strong><small>${esc(note)}</small></div>`;
}
function drawSummary() {
  const s = F.summarize(book, period);
  $('#q-sum').innerHTML =
    card('매출', s.sales, (s.salesConnected ? `채널 ${won(s.orders)}건 + 수기 입력` : '채널 매출 연결 전(수기 입력만)') + (s.outsideSales ? ` · 외주 매출 ${won(s.outsideSales)}원 포함` : '') + Object.entries(s.groups).map(([name, v]) => ` · ${name} 수입 ${won(v)}원 따로`).join('')) +
    card('지출', s.spend, (s.byCategory.slice(0, 3).map(r => r.category).join(' · ') || '기록 없음') + (s.importVatReview ? ` · 수입부가세 ${won(s.importVatReview)}원 별도(공제 미확정)` : '') + (s.cardPayment ? ` · 카드대금 ${won(s.cardPayment)}원 비용 제외` : '') + (s.refund ? ` · 환불 받음 ${won(s.refund)}원 뺌` : '')) +
    // 채널 매출 연결 전에는 손익 대신 돈 흐름(매출 없이 지출만 보여 적자로 오해하지 않게 — 검수 9)
    (s.salesConnected
      ? card('남는 돈(추정)', s.net, (s.feeKnown ? '매출 − 수수료 − 지출' : '수수료 정산 전 · 추정') + (s.stockBuy ? ' · 매입 포함' : ''), s.net < 0 ? 'minus' : '')
      : card('돈 흐름', s.cashFlow, F.flowNote(s) + ' · 매출 연결 전이라 손익 아님' + (s.stockBuy ? ' · 상품 매입은 재고로 남는 돈' : ''))) +   // 검수 14
    card('부가세 예상', s.vat, `확인된 매입세액만 반영 · 미확인 ${s.vatReview}건 · 신고는 세무 확인`, s.vat < 0 ? 'minus' : '');
  document.querySelectorAll('.q-tabs [data-period]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.period === period)));
}
function draw() {
  drawSummary();
  $('#q-settle').innerHTML = coupangCalendar(book.meta, book.entries);   // 쿠팡 돈 달력(왜 0원인지 · 언제 들어오는지)
  let n = renderLists({ book, needsRoot: $('#q-needs-list'), recentRoot: $('#q-recent'), recentCount, cardPayments:loaded && !!store });
  n+=reviewUI?.decorate($('#q-needs-list'),$('#q-recent'))||0;
  if ($('#q-accounts-body')) $('#q-accounts-body').innerHTML = accountsView(book);   // 계좌별(PC '계좌별'과 같은 말 — 총괄 #15)
  const rc=F.reviewCounts(book),nav=$('#q-needs');nav.hidden=!(n+rc.tax+rc.assigned);
  nav.innerHTML='원장 확인 <b>'+rc.action+'</b>건 · 은행 알림 '+rc.bank+'건 별도 →';
  if (loaded) rememberNeeds(rc.action);   // 홈 '챙길 일' 건수(건수 · 시각만)
}

function start() {
  reviewUI=mountBankReviewUI({host:$('#q-app'),getBook:()=>book,getStore:()=>store,getUid:()=>activeUid,onSuccess:(type,action)=>{$('#q-list-msg').textContent=type==='bank'?'은행 알림을 장부에 확인했어요.':type==='collector'?(action==='keep'?'기존 자료를 유지했어요.':'새 제안을 적용했어요.'):type==='transfer'?(action==='keep'?'기존 짝을 유지했어요. 늦은 후보는 확인 대기에 남아요.':'선택한 계좌 이동 짝을 반영했어요.'):'확인한 내용을 장부에 반영했어요.';}});
  document.addEventListener('click', async ev => {
    const t = ev.target.closest('button'); if (!t) return;
    if (t.dataset.period) { period = t.dataset.period; drawSummary(); }
    else if (t.id === 'q-signin') { $('#q-login-msg').textContent = ''; try { await signIn(); } catch (err) { $('#q-login-msg').textContent = err.message; } }
  });
  const session=createFinSession({open:openFinStore,processInbox:true,onBook:b=>{
    book=b||{entries:{},sales:{},meta:{}};loaded=!!b;
    if(!b){const old=$('#q-form'),fresh=old.cloneNode(false);old.replaceWith(fresh);form=mountEntryForm(fresh,{store:()=>store,book:()=>book,source:'phone'});}
    draw();
  },onState:(state,allowed)=>{
    $('#q-login').hidden=allowed;$('#q-app').hidden=!allowed;
    $('#q-conn').textContent=state==='signed-out'?'로그인 필요':CONN[state]||state;$('#q-conn').dataset.state=state;
    $('#q-login-msg').textContent=state==='loading'?'서버 권한을 확인하고 있어요.':state==='denied'?'이 계정의 공용 장부 접근을 확인하지 못했어요.':'';
  }});
  bindListActions($('#q-app'),{store:()=>store,book:()=>book,onError:m=>{$('#q-list-msg').textContent=m;},onRedraw:draw,canCardPayment:()=>session.allowed && loaded && !!store,onMore:()=>{recentCount+=20;draw();}});
  onAuth(user=>{const uid=user?.uid||'';if(uid!==activeUid)reviewUI?.accountChanged();activeUid=uid;store=session.setUser(user,!!window.__MMT_TEST_FIN__);});

}
start();
