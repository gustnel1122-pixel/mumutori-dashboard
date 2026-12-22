// 재무 '수기 입력' 부품 — 휴대폰(quick.html)과 PC 재무 화면(finance.html)이 같은 칸 · 같은 저장을 쓴다.
// 칸: 날짜 · 금액 · 수단 · 분류 · 거래처 · 메모 · 부가세 · 증빙 · 영수증 사진(+ 들어온 돈). 저장하면 hub/financeV1/entries 한 줄.
// '확인 필요' 목록: 분류가 비어 있는 줄(휴대폰 결제 알림이 채운 초안 · AI 기록 포함) — 분류 버튼 한 번으로 저장.
// 입력 경로(수기 · 알림 · AI)가 달라도 줄 모양은 하나이고 '출처(source)' 칸만 다르다.
import { shrinkPhoto, canSetOnlyExpenseCategory } from './fin-hub.js?v=import-parts-20261222';
import { chooseCategory, confirmCardPayment } from './fin-picker.js?v=import-parts-20261222';
import { AI_LABEL, VAT_LABEL } from './fin-classify.js';

const F = () => window.FinCore;
const activity=(action,id='')=>window.MumutoriActivity?.record({screen:'장부',action,workId:window.MumutoriRoutes?.work('finance',id)});
async function humanWrite(store,method,...args){const result=await store[method](...args);activity(({setCategory:'분류 변경',requestAi:'분류 요청',undoAi:'분류 되돌리기',addRule:'규칙 저장',patch:'상태 변경'})[method]||'기록 저장',method==='addRule'?'':String(args[0]?.id||args[0]||''));return result;}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const won = n => (Number(n) || 0).toLocaleString('ko-KR');
const PREF = 'mumutori-fin-quick-pref';   // 이 브라우저에는 마지막 수단 · 최근 거래처 5곳만 기억(금액은 저장하지 않음)
// 마지막에 고른 수단 기억(이 기기). 시연 모드(src/demo.js)면 메모리에만 둔다.
const prefStore = () => (typeof window !== 'undefined' && window.__MMT_DEMO_STORAGE__) || localStorage;
const pref = (() => { try { return JSON.parse(prefStore().getItem(PREF) || '{}'); } catch { return {}; } })();
const savePref = () => { try { prefStore().setItem(PREF, JSON.stringify(pref)); } catch { /* 저장 공간 없음 */ } };
// 홈 '다음으로 챙길 일'에 보일 확인 필요 건수와 시각만 이 브라우저에 남긴다(금액 · 줄 내용은 남기지 않음, 시연이면 메모리). 홈은 장부를 직접 열지 않는다.
export function rememberNeeds(n) { try { prefStore().setItem('mmt-fin-needs-v1', JSON.stringify({ n, at: new Date().toISOString() })); } catch { /* 저장 공간 없음 */ } }
// 들어온 길 표시: 수기 입력은 표시 안 함
export const SOURCE = s => !s || s === 'phone' || s === 'manual' ? '' : s === 'alert' ? '알림' : s === 'import' ? '가져옴' : s.startsWith('ai') ? 'AI' : s;

// 한 줄: 제목(거래처 · 이동이면 '보낸 곳 → 받는 곳') · 날짜 · 계좌(없으면 수단) · 분류 · 들어온 길. 이동은 ↔(손익 아님).
export function entryRow(e, actions = '') {
  const src = SOURCE(e.source), acct = F().accountOf(e), move = e.kind === 'move';
  const title = move ? `${e.from || acct || '?'} → ${e.to || '받는 통장 확인'}` : (e.vendor || e.category || '분류 필요');
  const where = (acct || e.method || '수단 미기록') + (e.card ? ` · 카드 상품 ${e.card}` : '');
  const parts=F().importChargeParts(e);
  const cat = parts?'매입 부대비: 관세 '+won(parts.duty)+'원 + 창고료 '+won(parts.warehouse)+'원 · 수입부가세 '+won(parts.importVat)+'원 별도(공제 미확정)':move ? '내 계좌 이동' : F().isCardPayment(e)?'카드대금 · 비용 제외 · 통장 출금 유지':(e.category || '분류 필요') + (e.tag ? ' · ' + e.tag : '');
  return `<div class="q-line${e.status === 'void' ? ' void' : ''}${move ? ' move' : ''}" data-id="${esc(e.id)}"><div><b>${esc(title)}</b><small>${esc(e.date)}${e.time ? ' ' + esc(e.time) : ''} · ${esc(where)} · ${esc(cat)}${src ? ' · ' + esc(src) : ''}</small></div><strong class="amt ${e.kind === 'in' ? 'plus' : move ? 'move' : ''}">${e.kind === 'in' ? '+' : move ? '↔' : '−'}${won(e.amount)}</strong>${actions}</div>`;
}

const FORM = `
  <label class="q-amount"><span class="sr">금액</span><input class="f-amt" inputmode="numeric" pattern="[0-9,]*" placeholder="금액" aria-label="금액(원)"><em>원</em></label>
  <div class="q-row f-methods" role="radiogroup" aria-label="결제 수단"></div>
  <button class="q-category f-category" type="button" aria-haspopup="dialog">분류 고르기 <span aria-hidden="true">⌄</span></button>
  <details class="q-more"><summary>더보기 (날짜 · 거래처 · 메모 · 영수증 · 부가세)</summary>
    <label>날짜 <input class="f-date" type="date"></label>
    <label>거래처 <input class="f-vendor" maxlength="60" placeholder="예: 아이템스카우트" autocomplete="off"></label>
    <label>메모 <input class="f-memo" maxlength="300" autocomplete="off"></label>
    <label>증빙 <select class="f-evid"></select></label>
    <label class="q-check"><input class="f-vat" type="checkbox" checked> 부가세 포함 금액</label>
    <label class="q-check"><input class="f-in" type="checkbox"> 들어온 돈(매출 · 자금 충전 등)</label>
    <label>영수증 사진 <input class="f-photo" type="file" accept="image/*" capture="environment"></label>
  </details>
  <button class="q-btn q-primary q-save f-save" type="submit">저장</button>
  <p class="q-msg f-msg" role="alert"></p>`;

// root: <form>. ctx: {store(), book(), source:'phone'|'manual'}
export function mountEntryForm(root, ctx) {
  const F_ = F(), $ = s => root.querySelector(s);
  root.innerHTML = FORM;
  let method = pref.method || F_.METHODS[0], category = '', saving = false;
  const chips = (el, list, cur, name) => { el.innerHTML = list.map(v => `<button type="button" role="radio" class="q-chip" data-${name}="${esc(v)}" aria-checked="${v === cur}">${esc(v)}</button>`).join(''); };
  const draw = () => {
    chips($('.f-methods'), F_.METHODS, method, 'method');
    const cats = $('.f-in').checked ? F_.IN_CATEGORIES : F_.OUT_CATEGORIES;
    if (!cats.includes(category)) category = '';
    $('.f-category').innerHTML = esc(category || '분류 고르기') + '<span aria-hidden="true">⌄</span>';
  };
  $('.f-evid').innerHTML = '<option value="">자동(수단 따라)</option>' + F_.EVIDENCE.map(v => `<option>${esc(v)}</option>`).join('');
  $('.f-date').value = F_.kstDate();
  const vendors = document.createElement('datalist'); vendors.id = 'fin-vendors-' + Math.random().toString(36).slice(2, 7);
  vendors.innerHTML = (pref.vendors || []).map(v => `<option value="${esc(v)}">`).join(''); root.append(vendors); $('.f-vendor').setAttribute('list', vendors.id);
  draw();
  root.addEventListener('click', ev => {
    const t = ev.target.closest('button'); if (!t || !root.contains(t)) return;
    if (t.dataset.method) { method = t.dataset.method; draw(); }
    else if (t.classList.contains('f-category')) chooseCategory({categories:$('.f-in').checked?F_.IN_CATEGORIES:F_.OUT_CATEGORIES,value:category,onSelect:c=>{category=c;draw();}});
  });
  $('.f-in').addEventListener('change', draw);
  $('.f-amt').addEventListener('input', e => { const n = F_.toWon(e.target.value); if (Number.isFinite(n) && n > 0) e.target.value = won(n); });
  root.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (saving) return;
    const msg = $('.f-msg'); msg.textContent = ''; msg.className = 'q-msg f-msg';
    try {
      const amount = F_.toWon($('.f-amt').value);
      if (!(amount > 0)) throw Error('금액을 넣어 주세요.');
      const vendor = $('.f-vendor').value.trim(), book = ctx.book();
      const matched = !category && vendor ? F_.classify(vendor, book.meta?.rules) : '';
      const auto = method === '현대카드' && matched === '사장님 인출' ? '' : matched;
      const entry = F_.validateEntry(F_.normEntry({
        kind: $('.f-in').checked ? 'in' : 'out', amount, method, category: category || auto, vendor, memo: $('.f-memo').value.trim(),
        date: $('.f-date').value || F_.kstDate(), vatIncluded: $('.f-vat').checked, evidence: $('.f-evid').value || undefined, source: ctx.source || 'manual'
      }));
      saving = true; $('.f-save').disabled = true; $('.f-save').textContent = '저장 중…';
      const photo = $('.f-photo').files?.[0];
      if (photo) { entry.receiptId = entry.id; await ctx.store().saveReceipt(entry.id, await shrinkPhoto(photo)); activity('파일 첨부',entry.id); }
      await ctx.store().add(entry); activity('기록 저장',entry.id);   // 저장 → 다시 읽어 같은지 확인한 뒤에 '저장했어요'
      pref.method = method; if (vendor) pref.vendors = [vendor, ...(pref.vendors || []).filter(v => v !== vendor)].slice(0, 5); savePref();
      root.reset(); $('.f-vat').checked = true; $('.f-date').value = F_.kstDate(); category = ''; draw();
      msg.textContent = `저장했어요 · ${entry.category || '분류 필요'} ${won(entry.amount)}원`; msg.className = 'q-msg f-msg ok';
      $('.f-amt').focus();
    } catch (err) { msg.textContent = err.message; }
    finally { saving = false; $('.f-save').disabled = false; $('.f-save').textContent = '저장'; }
  });
  return { focus: () => $('.f-amt').focus() };
}

// 쿠팡 정산 예정 칸 — 쿠팡 담당이 매일 아침 읽는 윙 정산현황(rg_settle_7d)을 AI 기록(fin_hub settle)이 meta/coupangSettle에 둔다.
// 사장님 질문 "팔리는데 왜 돈이 안 들어와?"의 답: 다음 정산일 · 예상 지급액 · 0원이면 이유(이번 주 비용 > 매출).
export function settleCard(meta) {
  const c = meta && meta.coupangSettle;
  if (!c) return `<div class="f-settle"><div class="f-settle-top"><b>쿠팡 정산 예정</b></div><p>쿠팡 담당이 매일 아침 읽는 정산 값이 아직 장부에 연결되지 않았어요.</p></div>`;
  const md = d => { const m = String(d || '').match(/\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}/${+m[2]}` : esc(d); };
  const zero = !(Number(c.nextAmount) > 0);
  const why = !zero ? '판매대금에서 광고 · 물류 · 수수료를 먼저 뺀 금액이에요.'
    : Number(c.cost) > Number(c.revenue)
      ? `이번 주 비용 ${won(c.cost)}원(광고 ${won(c.ads)} · 물류 ${won(c.fulfillment)} · 수수료 ${won(c.fee)})이 매출 ${won(c.revenue)}원보다 커서, 남는 돈이 없어 0원이에요.`
      : '이번 정산에 들어갈 남는 돈이 없어 0원이에요.';
  return `<div class="f-settle${zero ? ' zero' : ''}"><div class="f-settle-top"><b>쿠팡 정산 예정</b><strong class="amt">${md(c.nextDate)} · ${won(c.nextAmount)}원</strong></div><p>${why}</p><small>${esc(c.period)} 윙 정산현황 · ${esc(c.readAt)} 읽음 · 팔고 첫 지급까지 약 4~5주(화면 일정 기준)</small></div>`;
}

// 쿠팡 돈 달력(사장님 21:43 "어떻게 관리해야 할까") — 판매 주마다 팔린 돈 · 빠지는 돈 · 받을 돈 · 70% / 30% 받는 날 · 실제 입금.
// 값: 장부 meta/coupangCal(AI 기록 fin_hub settle — 쿠팡 담당 매일 아침 값 + 윙 '정산 일정 확인'). 모르는 칸은 0이 아니라 '확인 필요'.
// 실제 입금 ✓: 장부의 들어온 돈 중 '쿠팡'이 들어간 줄(토스 입금 알림 · 수기)이 받는 날 −1 ~ +5일 안에 있으면.
export function coupangCalendar(meta, entries) {
  const cal = meta && meta.coupangCal;
  const list = cal && (Array.isArray(cal.weeks) ? cal.weeks : Object.values(cal.weeks || {}));
  if (!list || !list.length) return settleCard(meta);
  const F_ = F(), today = F_.kstDate();
  const unk = '<span class="cc-unk">확인 필요</span>';
  const md = d => { const m = String(d || '').match(/\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}/${+m[2]}` : ''; };
  const has = v => v !== null && v !== undefined && v !== '';
  const amt = v => has(v) ? `${won(v)}원` : unk;
  const shift = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const ins = Object.values(entries || {}).filter(e => e && e.kind === 'in' && e.status !== 'void' && /쿠팡/.test(`${e.vendor || ''} ${e.memo || ''}`));
  const payCell = p => p && p.date ? `${md(p.date)}<small>${has(p.amount) ? `약 ${won(p.amount)}원` : '금액 확인 필요'}</small>` : unk;
  const paidCell = w => {
    if (has(w.payout) && Number(w.payout) <= 0) return '<span class="cc-none">받을 돈 없음</span>';
    const pays = [['70%', w.pay70], ['30%', w.pay30]].filter(([, p]) => p && p.date);
    if (!pays.length) return unk;
    return pays.map(([k, p]) => {
      const got = ins.filter(e => e.date >= shift(p.date, -1) && e.date <= shift(p.date, 5));
      if (got.length) return `<span class="cc-ok">✓ ${k} ${md(got[0].date)} ${won(got[0].amount)}원</span>`;
      return p.date > today ? `<span class="cc-wait">${k} 기다리는 중</span>` : `<span class="cc-unk">${k} 입금 확인 필요</span>`;
    }).join('<br>');
  };
  const rows = list.slice().sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 8).map(w => {
    const minus = has(w.payout) && Number(w.payout) <= 0;
    const cost = has(w.cost) ? `${won(w.cost)}원` : unk;
    const parts = [['광고', w.ads], ['물류', w.fulfillment], ['수수료', w.fee]].filter(([, v]) => has(v)).map(([k, v]) => `${k} ${won(v)}`).join(' · ');
    return `<tr class="${minus ? 'cc-minus' : ''}"><th scope="row">${md(w.start)}~${md(w.end)}${w.label || w.note ? `<small>${esc([w.label, w.note].filter(Boolean).join(' · '))}</small>` : ''}</th><td>${amt(w.sales)}</td><td>${cost}${parts ? `<small>${parts}</small>` : ''}</td>`
      + `<td class="cc-pay">${has(w.payout) ? `${won(w.payout)}원` : unk}${minus ? '<small>광고 · 물류비가 매출보다 큼</small>' : ''}</td><td>${payCell(w.pay70)}</td><td>${payCell(w.pay30)}</td><td>${paidCell(w)}</td></tr>`;
  }).join('');
  const n = cal.next || (meta.coupangSettle && { date: meta.coupangSettle.nextDate, amount: meta.coupangSettle.nextAmount });
  const head = !n || !n.date ? '다음 입금: 확인 필요'
    : has(n.amount) && Number(n.amount) > 0 ? `다음 입금: ${md(n.date)} · 약 ${won(n.amount)}원`
      : `다음 정산 ${md(n.date)} · ${has(n.amount) ? '0원 — 이번엔 들어올 돈이 없어요' : '금액 확인 필요'}`;
  return `<div class="f-settle cc"><div class="f-settle-top"><b>쿠팡 돈 달력</b><strong>${head}</strong></div>`
    + `<p class="cc-lead">쿠팡 돈은 판매 약 4~5주 뒤에 들어와요. 광고 · 물류 · 수수료를 먼저 빼고, 한 주 판매분의 70%를 먼저 · 30%는 1주쯤 뒤에 줘요.</p>`
    + `<div class="cc-wrap"><table class="cc-table"><thead><tr><th scope="col">판매 주</th><th scope="col">팔린 돈</th><th scope="col">빠지는 돈</th><th scope="col">받을 돈</th><th scope="col">70% 받는 날</th><th scope="col">30% 받는 날</th><th scope="col">실제 입금</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + `<small>${esc(cal.source || '윙 정산현황')} · ${esc(cal.readAt || '')} 읽음 · 받는 날 · 70/30 금액은 윙 '정산 일정 확인' 화면 값(모르면 '확인 필요')</small></div>`;
}

// 취소됨 줄은 기본으로 숨긴다(검수 기준 4: 시험 흔적 없음). '취소 포함 보기'를 누른 화면에서만 보인다.
let showVoid = false;

// Review summaries are deliberately separate from financial entries and have no classification actions.
function bankReviewRow(review) {
  const bank = review.src === 'kakaobank' ? '카카오뱅크 사업자 통장' : review.src === 'tossbank' ? '토스뱅크 사업자 통장' : '은행';
  const date = Number.isFinite(review.ts) && review.ts > 0 ? new Date(review.ts) : null;
  const time = date && Number.isFinite(date.getTime()) ? date.toLocaleString('ko-KR', {timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}) : '시각 미상';
  const direction = review.direction === 'in' ? '입금 후보' : review.direction === 'out' ? '출금 후보' : '방향 미상';
  const amount = typeof review.amount === 'number' && Number.isFinite(review.amount) && review.amount >= 0 ? `${won(review.amount)}원` : '금액 미상';
  return `<div class="q-line q-bank-review"><div><b>은행 알림 확인 필요</b><small>${esc(time)} · ${esc(bank)} · ${direction}<br>확인 전에는 장부 합계에 반영되지 않습니다.</small></div><strong class="amt">${amount}</strong></div>`;
}

// '확인 필요' 목록 + 장부(최근 기록). needsRoot · recentRoot 중 하나는 비워도 된다.
// filter: {account, method} — 장부 목록만 거른다(계좌별 '이 계좌 줄 보기'). 반환: 확인 필요 건수.
export function renderLists({ book, needsRoot, recentRoot, recentCount = 10, filter = {}, chatBox = false, categoryOnly = false, cardPayments = categoryOnly }) {
  const F_ = F();
  aiChatOn = chatBox && book?.meta?.aiChat?.on === true;   // 위 채팅창이 있는 화면(PC 재무)에서 켜졌으면 줄마다 'AI에게 물어보기'는 숨김 · 폰 빠른 장부는 그대로
  [needsRoot,recentRoot].forEach(r=>r?.querySelectorAll?.('details.q-ai-editor[data-ai-open]').forEach(d=>{if(d.open)aiOpen.add(d.dataset.aiOpen);else aiOpen.delete(d.dataset.aiOpen);}));   // 지금 화면의 열림 상태를 먼저 기억(확인 필요 n: · 최근 r: 따로)
  const bankReviews = Object.values(book.bankReviews || {}).filter(r => r && r.status === 'REVIEW').sort((a,b) => (Number(b.ts)||0)-(Number(a.ts)||0));
  // Keep an active note editor alive during timer/onChange redraws.
  if ([needsRoot,recentRoot].some(r=>r?.contains(document.activeElement) && document.activeElement.matches('[data-ai-note]'))) return F_.reviewCounts(book).action + bankReviews.length;
  const every = Object.values(book.entries || {}).sort((a, b) => ((b.date || '') + (b.time || '') + (b.createdAt || '')).localeCompare((a.date || '') + (a.time || '') + (a.createdAt || '')));
  const voids = every.filter(e => e.status === 'void').length;
  const all = showVoid ? every : every.filter(e => e.status !== 'void');
  const targetId=new URLSearchParams(location.search).get('entry');
  const target=every.find(e=>e.id===targetId);
  const shown = all.filter(e => (!filter.account || (F_.accountOf(e) || '계좌 모름') === filter.account || e.from === filter.account || e.to === filter.account) && (!filter.method || e.method === filter.method));
  // 확인 필요 = 분류 없음 또는 나간 돈의 수단 없음(fin-core checkReasons). 이유마다 고르는 버튼을 단다.
  const isAction=e=>['expense','income','other'].includes(F_.reviewGroup(e));
  const needs=all.filter(isAction), info=all.filter(e=>['tax','assigned'].includes(F_.reviewGroup(e)));
  const rc=F_.reviewCounts(book);
  const reviewLead='<p class="q-msg">원장 확인 '+rc.action+'건: 미분류 지출 '+rc.expense+' · 입금 용도 '+rc.income+' · 기타 '+rc.other+
    ' / 별도 은행 알림 '+rc.bank+' · 다른 자료 검토 '+rc.extra+'</p><a class="inline-link" href="finance.html?review=1#fin-needs">확인 목록만 열기 (자동수집 없음)</a>';
  const advice=info.length?'<details><summary>이미 분류된 기록 '+rc.assigned+' · AI 세무 확인 '+rc.tax+' (원장 확인 건수 제외)</summary>'+info.map(e=>entryRow(e,'')).join('')+'</details>':'';
  const cardTools=e=>{
    const action=cardPayments&&F_.cardPaymentAction(e,book);
    if(!action)return '';
    return '<button type="button" class="q-link" data-card-settlement="'+esc(e.id)+'" data-action="'+action+'" aria-haspopup="dialog">'+(action==='mark'?'카드대금으로 분류':'카드대금 분류 되돌리기')+'</button>';
  };
  if (needsRoot) {
    needsRoot.hidden = !(needs.length + bankReviews.length + info.length);
    const rows = needsRoot.querySelector('.f-needs-rows') || needsRoot;
    rows.innerHTML = reviewLead + needs.map(e => {
      const why = F_.checkReasons(e);
      const cat = `<div class="q-fix q-tools"><button type="button" class="q-category" data-pick="${esc(e.id)}" aria-haspopup="dialog">${esc(e.category || '분류 고르기')} <span aria-hidden="true">⌄</span></button></div>`;
      const met = why.includes('수단') ? `<div class="q-row q-fix"><span class="q-why">결제 수단</span>${F_.METHODS.map(m => `<button type="button" class="q-chip" data-fixmethod="${esc(e.id)}" data-method="${esc(m)}">${esc(m)}</button>`).join('')}</div>` : '';
      // 가져올 때 적어 둔 '확인할 것'(받는 통장 등) — 확인했으면 '확인함'으로 지운다(줄 내용은 그대로)
      const chk = why.includes('확인') ? `<div class="q-row q-fix"><span class="q-why">확인</span><span class="q-checktext">${esc(e.check)}</span><button type="button" class="q-chip" data-checkdone="${esc(e.id)}">확인함</button></div>` : '';
      const one = categoryOnly && canSetOnlyExpenseCategory(e,book,F_) ?
        `<div class="q-fix"><button type="button" class="q-category" data-category-only="${esc(e.id)}" aria-haspopup="dialog">이 거래의 분류만 저장</button></div>` : '';
      const kept = categoryOnly && e.category && e.status===F_.NEEDS ?
        '<small class="q-why">분류는 입력됨 · 기존 확인 상태는 유지 중</small>' : '';
      return entryRow(e, F_.isCardPayment(e)?cardTools(e):cat + one + kept + met + chk + cardTools(e) + aiControl(e,'n:'));
    }).join('') + advice + bankReviews.map(bankReviewRow).join('');
  }
  if (recentRoot) {
    const toggle = voids ? `<button type="button" class="q-link q-void-toggle" data-togglevoid="1" aria-pressed="${showVoid}">${showVoid ? '취소된 줄 숨기기' : `취소 포함 보기 (${voids})`}</button>` : '';
    const more = shown.length > recentCount ? `<p class="q-more-line">${won(shown.length)}줄 중 ${won(recentCount)}줄 <button type="button" class="q-link" data-more="1">더 보기</button></p>` : '';
    const testNote = book.inboxTestCount ? `<p class="q-msg ok" role="status">알림 연결 시험 ${won(book.inboxTestCount)}건 수신 · 장부 합계에서 제외</p>` : '';
    recentRoot.innerHTML = (target ? '<p class="q-msg">알림에서 연 기록</p>'+entryRow(target,F_.importChargeParts(target)?'<a class="q-link" href="finance.html?review=1#fin-needs">통관 명세 보기·수정</a>':cardTools(target)+(F_.isCardPayment(target)?'':aiControl(target,'r:'))) : targetId?'<p class="q-msg">알림의 기록을 찾지 못했어요. 삭제 여부와 접근 권한을 확인해 주세요.</p>':'') + testNote + (shown.filter(e=>e.id!==targetId).slice(0, recentCount).map(e => entryRow(e, F_.importChargeParts(e)?'<a class="q-link" href="finance.html?review=1#fin-needs">통관 명세 보기·수정</a>':e.status === 'void' ? '<span class="q-void">취소됨</span>' : F_.isCardPayment(e)?cardTools(e):`${cardTools(e)}${e.kind==='move'?'':`<button type="button" class="q-link" data-pick="${esc(e.id)}" aria-haspopup="dialog">분류 고르기</button>`}<button type="button" class="q-link" data-void="${esc(e.id)}">취소</button>${aiControl(e,'r:')}`)).join('') || `<p class="q-empty">${filter.account || filter.method ? '고른 계좌 · 수단의 줄이 없어요.' : '아직 기록이 없어요. 위에서 첫 줄을 넣어 보세요.'}</p>`) + more + toggle;
  }
  if(target&&recentRoot){const row=Array.from(recentRoot.querySelectorAll('[data-id]')).find(n=>n.dataset.id===targetId);if(row){row.classList.add('mmt-notice-target');if(!recentRoot.dataset.focusedNotice){recentRoot.dataset.focusedNotice=targetId;row.tabIndex=-1;requestAnimationFrame(()=>{row.focus({preventScroll:true});row.scrollIntoView({block:'center'});});}}}
  return needs.length + bankReviews.length;
}

// Drafts stay in memory through redraws and failed saves; no financial notes in localStorage.
const aiDrafts = new Map();
// Open 'AI에게 물어보기' boxes stay open through the 60s refresh and other redraws (사장님 11/2: 토글이 계속 닫힘).
const aiOpen = new Set();
function aiControl(e, where='') {
  if(e.kind==='move') return '';
  const status=AI_LABEL[e.ai?.status]||'', decision=['applied','review'].includes(e.ai?.status)?e.ai.decision:null;
  const note=aiDrafts.has(e.id)?aiDrafts.get(e.id):e.ai?.note||'';
  const capitalIn=e.kind==='in'&&e.category==='자금 충전';
  const vat=capitalIn?'해당 없음':(e.vatTreatment?(VAT_LABEL[e.vatTreatment]||'확인 필요'):'');
  return `<div class="q-ai"><div class="q-ai-state">${status?`<span class="q-ai-badge">${esc(status)}</span>`:''}${vat?`<span>부가세 ${esc(vat)}</span>`:''}${e.ai?.status==='applied'?`<button type="button" class="q-link" data-ai-undo="${esc(e.id)}">한 번에 되돌리기</button>`:''}</div>
    ${decision?`<p class="q-ai-reason">${e.ai.status==='review'?`제안: ${esc(decision.category||'분류 확인')} · 부가세 ${esc(VAT_LABEL[decision.vatTreatment])} — `:''}${esc(decision.reason)}</p>`:''}
    ${aiChatOn?'':`<details class="q-ai-editor" data-ai-open="${esc(where+e.id)}"${aiOpen.has(where+e.id)?' open':''}><summary>AI에게 물어보기</summary><label>이건 이런 거야<input type="text" maxlength="300" data-ai-note="${esc(e.id)}" value="${esc(note)}" placeholder="예: 포장할 때 쓰는 상자를 샀어" autocomplete="off"></label><small>이름·카드번호·결제 알림 원문은 적지 마세요. 설명만 저장해도 분류를 맡길 수 있어요.</small><button type="button" class="q-btn" data-ai-save="${esc(e.id)}">설명 저장 · AI에게 맡기기</button><p class="q-msg" role="status" data-ai-msg="${esc(e.id)}"></p></details>`}</div>`;
}

// 장부 거르기(계좌 · 수단) — PC 재무 '장부' 위. 고른 값은 onChange({account, method})로.
export function ledgerFilter(cur = {}) {
  const F_ = F();
  const opt = (v, label, sel) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(label)}</option>`;
  return `<div class="fin-filter" role="group" aria-label="장부 거르기"><label>계좌 <select data-ledger="account">${opt('', '전체', cur.account || '')}${F_.ACCOUNTS.map(a => opt(a.name, a.name, cur.account)).join('')}${opt('계좌 모름', '계좌 모름', cur.account)}</select></label>`
    + `<label>수단 <select data-ledger="method">${opt('', '전체', cur.method || '')}${F_.ALL_METHODS.map(m => opt(m, m, cur.method)).join('')}</select></label></div>`;
}

// 계좌별(같은 장부에서) + '사장님 돈' 표 — 재무 '계좌별'(bank.html)과 폰 빠른 장부가 같이 쓴다. 금액은 장부에서만 읽어 그린다.
const TYPE_LABEL = { bank: '통장', debit: '체크카드', credit: '신용카드', wallet: '쿠팡 정산(통장 밖)', cash: '현금' };
export function accountsView(book, { compact = false } = {}) {
  const F_ = F();
  const checks = Object.values(book?.meta?.accountChecks || {});
  const totals = F_.accountTotals(book);
  const md = s => { const m = String(s || '').match(/\d{4}-(\d{2})-(\d{2})(?: (\d{2}:\d{2}))?/); return m ? `${+m[1]}/${+m[2]}${m[3] ? ' ' + m[3] : ''}` : esc(s); };
  const cards = totals.filter(a => a.count || a.cardOut || checks.some(c => c.account === a.account)).map(a => {
    const chk = checks.find(c => c.account === a.account);
    const r = chk ? F_.accountCheck(book, chk) : null;
    const value = a.balance == null ? a.out : r ? r.got : a.balance;
    const label = a.type === 'credit' || a.type === 'debit' ? '쓴 돈' : r ? (Number(chk.opening) ? `잔액(${md(chk.from)} 시작 잔액 ${won(chk.opening)}원 + 장부 계산)` : `잔액(${md(chk.from)}부터 장부 계산)`) : '잔액(장부 계산)';
    const check = !r ? '' : r.ok
      ? `<p class="acct-check ok">✓ ${md(r.at)} 파일 잔액 ${won(r.balance)}원과 같음</p>`
      : `<p class="acct-check diff">⚠ ${md(r.at)} 파일 잔액 ${won(r.balance)}원 · 장부 계산 ${won(r.got)}원 · 차이 ${won(r.diff)}원${chk.note ? ' — ' + esc(chk.note) : ''}</p>`;
    const parts = [['들어온', a.in], ['나간', a.out], ['이동 받음', a.moveIn], ['이동 보냄', a.moveOut], ['체크카드', a.cardOut]].filter(([, v]) => v).map(([k, v]) => `<span>${k} ${won(v)}</span>`).join('');
    return `<div class="acct-card t-${a.type}"><div class="acct-top"><b>${esc(a.account)}</b><small>${TYPE_LABEL[a.type] || '통장'}${a.type === 'debit' ? ' · 연결 통장에서 빠짐' : a.type === 'credit' ? ' · 카드값은 결제일에 통장에서' : ''}</small></div>`
      + `<strong class="amt${value < 0 ? ' minus' : ''}">${won(value)}<em>원</em></strong><small class="acct-label">${label}</small>`
      + (compact ? '' : `<p class="acct-parts">${parts || '<span>줄 없음</span>'}</p>`) + check
      + (compact ? '' : `<a class="inline-link" href="finance.html?account=${encodeURIComponent(a.account)}#fin-ledger">이 계좌 줄 보기 ↗</a>`) + '</div>';
  }).join('');
  const om = F_.ownerMoney(book);
  const omRows = om.months.map(x => `<tr><th scope="row">${esc(x.month.replace('-', '년 '))}월</th><td>${won(x.in)}</td><td>${won(x.out)}</td><td class="${x.diff < 0 ? 'minus' : ''}">${won(x.diff)}</td>${om.total.outside ? `<td>${x.outside ? won(x.outside) : ''}</td>` : ''}</tr>`).join('');
  const owner = !om.months.length ? '' : `<section class="owner-money"><h3>사장님 돈 <small>넣은 돈(자금 충전) · 뺀 돈(사장님 인출) — 사장님이 돈을 빼서 따로 쓴 게 아님을 보이는 표</small></h3>`
    + `<div class="cc-wrap"><table class="cc-table om-table"><thead><tr><th scope="col">달</th><th scope="col">넣은 돈</th><th scope="col">뺀 돈</th><th scope="col">차이(넣은 − 뺀)</th>${om.total.outside ? '<th scope="col">외주 매출(따로)</th>' : ''}</tr></thead>`
    + `<tbody>${omRows}</tbody><tfoot><tr><th scope="row">합계</th><td>${won(om.total.in)}</td><td>${won(om.total.out)}</td><td class="${om.total.diff < 0 ? 'minus' : ''}">${won(om.total.diff)}</td>${om.total.outside ? `<td>${won(om.total.outside)}</td>` : ''}</tr></tfoot></table></div>`
    + `<small>외주 매출은 무무토리 상품 매출과 따로 봅니다(세금계산서 발행 · 부가세 신고는 세무 확인). '사장님 인출'은 비용이 아니라 지출 · 손익에서 빠집니다.</small></section>`;
  return `<div class="acct-grid">${cards || '<p class="q-empty">아직 계좌별로 볼 줄이 없어요.</p>'}</div>${compact ? '' : owner}`;
}

// 재무 맨 위 '돈 한눈에' 표(사장님 11/3): 통장마다 지금 잔액 · 이번 달 카드별 쓴 돈. 계산은 FinCore.moneyGlance(장부에서만).
// 위 채팅창(사장님 11/3 "항목마다 AI한테 물어보기가 아니라 위에 채팅방 하나 넣어서 '이거는 요런 거야 분류해 줘'").
// 칸(입력창)은 fin-panel이 한 번만 그리고, 여기서는 대화 줄만 다시 그린다(쓰던 글이 새로고침에 안 지워지게).
let aiChatOn = false;
const CHAT_WHY = { unsure: '확실하지 않아 그대로 뒀어요', changed: '그사이 바뀐 거래라 그대로 뒀어요', kind: '들어온/나간 돈과 안 맞아 그대로 뒀어요', rule: '규칙상 바꾸지 않았어요' };
export function chatOn(book) { return book?.meta?.aiChat?.on === true; }
export function chatBusy(book) { return Object.values(book?.meta?.aiChat?.msgs || {}).some(m => m?.by === 'owner' && (m.state === 'new' || m.state === 'working')); }
export function chatLog(book) {
  if (!chatOn(book)) return '';
  const entries = book.entries || {};
  const msgs = Object.values(book.meta.aiChat.msgs || {}).filter(m => m && m.id && (m.by === 'owner' || m.by === 'ai'))
    .sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-8);
  const what = e => e ? `${esc(String(e.date || '').slice(5).replace('-', '/'))} · ${won(e.amount)}원${e.vendor ? ' · ' + esc(e.vendor) : ''}` : '지금은 없는 거래';
  const line = c => {
    const e = entries[c.id];
    if (c.action === 'applied') {
      const undo = e?.ai?.status === 'applied' && e.ai.source === 'chat' && e.category === c.category ? ` <button type="button" class="q-link" data-ai-undo="${esc(c.id)}">되돌리기</button>` : e?.ai?.status === 'undone' ? ' <small>(되돌림)</small>' : '';
      return `<li class="fc-ok">✓ ${what(e)} → <b>${esc(c.category)}</b>${undo}</li>`;
    }
    return `<li class="fc-skip">· ${what(e)} → ${esc(c.category)}? <small>${esc(CHAT_WHY[c.why] || CHAT_WHY.rule)}</small></li>`;
  };
  const bubble = m => `<div class="fc-msg ${m.by === 'ai' ? 'fc-ai' : 'fc-me'}"><p>${esc(m.text || '')}</p>${m.by === 'ai' && Array.isArray(m.changes) && m.changes.length ? `<ul>${m.changes.slice(0, 10).map(line).join('')}</ul>` : ''}</div>`;
  return (msgs.length ? msgs.map(bubble).join('') : '<p class="fc-empty">예: "11/2 다이소 12,000원은 포장 상자야" · "어제 쿠팡 두 건은 택배비야"</p>')
    + (chatBusy(book) ? '<p class="fc-wait">AI가 보는 중… 보통 10초 안에 답해요</p>' : '');
}

export function glanceView(book, now = new Date()) {
  const g = F().moneyGlance(book, now);
  const md = s => { const m = String(s || '').match(/\d{4}-(\d{2})-(\d{2})/); return m ? `${+m[1]}/${+m[2]}` : ''; };
  const kind = { bank: '통장', wallet: '쿠팡 정산', cash: '현금' };
  const note = b => b.type === 'wallet' ? '쿠팡에 쌓인 돈(통장 밖)' : b.from ? `${md(b.from)} 통장 내역 기준 + 장부 계산` : '장부 계산';
  const bankRows = g.banks.map(b => `<tr><th scope="row">${esc(kind[b.type] || '통장')}</th><td>${esc(b.account)}</td><td class="num${b.balance < 0 ? ' minus' : ''}">${won(b.balance)}원</td><td class="sub">${esc(note(b))}</td></tr>`).join('');
  const cardRows = g.cards.map(c => `<tr><th scope="row">${c.type === 'credit' ? '신용카드' : '체크카드'}</th><td>${esc(c.name)}</td><td class="num">${won(c.spent)}원</td><td class="sub">${c.count}건${c.back ? ` · 취소 ${won(c.back)}원 뺌` : ''}${c.type === 'credit' ? ' · 카드값은 결제일에 통장에서' : ` · ${esc(c.link.replace(/\(.*\)/, ''))} 통장에서 빠짐`}</td></tr>`).join('');
  const m = +g.month.slice(5, 7);
  return `<section class="glance"><h3>돈 한눈에 <small>지금 통장 잔액 · ${m}월 카드로 쓴 돈 — 장부 기준</small></h3>`
    + `<div class="cc-wrap"><table class="cc-table glance-table"><thead><tr><th scope="col">구분</th><th scope="col">이름</th><th scope="col">금액</th><th scope="col">기준</th></tr></thead>`
    + `<tbody class="glance-banks"><tr class="glance-group"><th scope="rowgroup" colspan="4">통장 지금 잔액</th></tr>${bankRows || '<tr><td colspan="4">아직 통장 줄이 없어요</td></tr>'}`
    + `<tr class="glance-total"><th scope="row" colspan="2">통장 합계</th><td class="num${g.bankTotal < 0 ? ' minus' : ''}">${won(g.bankTotal)}원</td><td class="sub">쿠팡 정산 · 현금 빼고</td></tr></tbody>`
    + `<tbody class="glance-cards"><tr class="glance-group"><th scope="rowgroup" colspan="4">${m}월 카드로 쓴 돈</th></tr>${cardRows}`
    + `<tr class="glance-total"><th scope="row" colspan="2">카드 합계</th><td class="num">${won(g.cardTotal)}원</td><td class="sub">결제 − 취소</td></tr></tbody></table></div>`
    + `<small class="glance-foot">은행 · 카드 알림이 장부에 다 들어와야 실제 잔액과 맞아요. 다르면 '계좌별'에서 파일 잔액과 대조해 주세요.</small></section>`;
}

// 목록 버튼(분류 정하기 · 취소 · 취소 포함 보기 · 확인함 · 더 보기)을 한 곳에서 처리. onError(msg), onRedraw() — 목록을 다시 그리는 화면 함수, onMore() — 더 보기
export function bindListActions(root, { store, book, onError, onRedraw, onMore, canCategoryOnly, canCardPayment=canCategoryOnly }) {
  root.addEventListener('input', ev=>{if(ev.target.dataset.aiNote) aiDrafts.set(ev.target.dataset.aiNote,ev.target.value);});
  root.addEventListener('toggle', ev=>{const d=ev.target;if(!d?.matches?.('details.q-ai-editor'))return;const id=d.dataset.aiOpen;if(!id)return;if(d.open)aiOpen.add(id);else aiOpen.delete(id);}, true);
  root.addEventListener('click', async ev => {
    const t = ev.target.closest('button'); if (!t) return;
    try {
      if(t.dataset.cardSettlement){
        const id=t.dataset.cardSettlement,action=t.dataset.action,s=store(),row=book().entries[id];
        if(!s || !canCardPayment?.() || F().cardPaymentAction(row,book())!==action)throw Error('거래가 바뀌었어요. 다시 확인해 주세요.');
        const shown=JSON.parse(JSON.stringify(row));
        confirmCardPayment({row:shown,action,onSave:async()=>{
          if(s!==store() || !canCardPayment())throw Error('계정이 바뀌어 저장하지 않았어요.');
          await s.setCardPayment(shown,action,true);onRedraw?.();
        }});return;
      }
      if (t.dataset.categoryOnly) {
        const currentStore=store(), id=t.dataset.categoryOnly, row=book().entries[id];
        if(!canCategoryOnly?.() || !currentStore || !canSetOnlyExpenseCategory(row,book(),F()))
          throw Error('지금은 이 거래의 분류만 저장할 수 없어요.');
        const shown=JSON.parse(JSON.stringify(row));
        chooseCategory({categories:F().OUT_CATEGORIES.filter(c=>c!==F().OWNER_OUT),categoryOnly:true,contextLabel:`${shown.vendor} · ${shown.date} · ${won(shown.amount)}원`,
          onSelect:async(c,_always,confirmed)=>{
            if(!canCategoryOnly() || currentStore!==store()) throw Error('계정이 바뀌어 저장하지 않았어요.');
            await currentStore.saveOnlyExpenseCategory(id,c,shown,confirmed);
            onRedraw?.();
          }});
        return;
      }
      if (t.dataset.pick) {
        const e=book().entries[t.dataset.pick];
        chooseCategory({categories:e.kind==='in'?F().IN_CATEGORIES:F().OUT_CATEGORIES,value:e.category,vendor:e.vendor,onSelect:async(c,always)=>{
          await humanWrite(store(),'setCategory',e.id,c);
          if(always&&e.vendor) await humanWrite(store(),'addRule',{match:e.vendor,category:c});
        }}); return;
      }
      if (t.dataset.aiSave) {
        const id=t.dataset.aiSave, editor=t.closest('.q-ai-editor'), note=editor.querySelector('[data-ai-note]').value;
        t.disabled=true;
        try{await humanWrite(store(),'requestAi',id,note); aiDrafts.delete(id); aiOpen.delete('n:'+id); aiOpen.delete('r:'+id); onRedraw?.();}
        finally{t.disabled=false;}
        return;
      }
      if (t.dataset.aiUndo) { t.disabled=true;try{await humanWrite(store(),'undoAi',t.dataset.aiUndo);}finally{t.disabled=false;}return; }
      if (t.dataset.more) { onMore?.(); return; }   // 장부 '더 보기'
      if (t.dataset.togglevoid) { showVoid = !showVoid; onRedraw?.(); return; }
      if (t.dataset.checkdone) { await humanWrite(store(),'patch',t.dataset.checkdone, { check: null }); return; }   // '확인할 것' 지우기(null = 그 칸 지움)
      if (t.dataset.fixmethod) {   // 수단 정하기 — 증빙이 '없음'이면 그 수단의 기본 증빙으로(카드 → 카드)
        const e = book().entries[t.dataset.fixmethod];
        await humanWrite(store(),'patch',e.id, { method: t.dataset.method, evidence: e.evidence && e.evidence !== '없음' ? e.evidence : F().defaultEvidence(t.dataset.method) });
        return;
      }
      if (t.dataset.fix) {
        const e = book().entries[t.dataset.fix];
        // '앞으로 항상' 체크는 저장 전에 읽는다(저장하면 목록이 다시 그려져 체크가 사라짐)
        const always = root.querySelector(`[data-rule="${CSS.escape(e.id)}"]`)?.checked;
        await humanWrite(store(),'setCategory',e.id, t.dataset.fixcat);
        if (always && e.vendor) await humanWrite(store(),'addRule',{ match: e.vendor, category: t.dataset.fixcat });
      } else if (t.dataset.void) {
        if (confirm('이 줄을 취소할까요? (지우지 않고 \'취소됨\'으로 남겨요)')) await humanWrite(store(),'patch',t.dataset.void, { status: 'void' });
      }
    } catch (err) { onError?.(err.message); }
  });
}
