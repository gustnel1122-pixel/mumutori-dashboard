// 재무 공용 장부(hub/financeV1)의 계산 · 검사 — 화면(quick.html)과 시험(node)이 같이 쓴다. 저장 · 통신은 fin-hub.js.
// 자료는 공개 저장소에 두지 않는다: 이 파일에는 금액이 없고, 장부는 사장님 로그인 전용 Firebase 칸에서만 읽는다.
(function (root) {
  'use strict';
  const VERSION = 1;
  // 사람이 고르는 결제 수단(입력 버튼). 카뱅(카카오뱅크 사업자 통장 · 체크카드) · 하나(쿠팡 셀러 통장) — 사장님 10/22
  const METHODS = ['현대카드', '토스체크', '토스이체', '카뱅체크', '카뱅이체', '하나이체', '현금'];
  // 쿠팡 정산 차감(상계): 광고비 · 물류비 등이 판매대금에서 먼저 빠지는 돈. 비용(손익)에는 넣고, 통장 · 돈 흐름과 '확인 필요'에서는 뺀다.
  const OFFSET_METHOD = '쿠팡 정산 차감';
  const COUPANG_METHOD = '쿠팡 정산';   // 쿠팡 정산(월렛) 안에서 생긴 매출 · 월렛 → 셀러 통장 지급(입력 버튼에는 없음)
  const ALL_METHODS = [...METHODS, COUPANG_METHOD, OFFSET_METHOD];
  // 대표 본인 식사는 '식비(본인)'으로 따로 둔다: 장부 · 지출에는 넣고, 신고 때 거를 수 있게 따로 센다(세무 확인 필요). 새 칸 없이 분류 값만.
  const OWNER_MEAL = '식비(본인)';
  // '사장님 인출'은 비용이 아니다(사장님 개인 통장으로 간 돈) — 돈 흐름의 나간 돈에는 넣고 지출 · 손익에서는 뺀다. '사장님 돈' 표에 따로.
  const OWNER_OUT = '사장님 인출', OWNER_IN = '자금 충전';
  const OUT_CATEGORIES = ['매입', '매입 부대비', '배송비', '광고비', '수수료', '구독료', '소모품', '식비', OWNER_MEAL, '접대(업무추진비)', '차량(주유·주차)', '세금·공과', '임차료', '기타', OWNER_OUT, '통신비'];
  // Statement-confirmed cash purposes; never infer these from a payer name, and never count as sales.
  const CASH_IN_PURPOSES = Object.freeze(['정산입금(미대사)','은행 캐시백']);
  function cashInRow(e) {
    return e?.kind==='in'&&e.bankDirection==='입금'&&((e.bankSource==='kakaobank'&&e.method==='카뱅이체')||(e.bankSource==='tossbank'&&e.method==='토스이체'));
  }
  const IN_CATEGORIES = ['매출', OWNER_IN, '환불 받음', '기타 수입'];
  const MOVE_CATEGORY = '내 계좌 이동';   // kind 'move': 내 계좌 사이 이동 — 손익 · 돈 흐름 · 확인 필요에서 빼고 계좌별 잔액에만
  const NOT_EXPENSE = new Set([OWNER_OUT]);
  // A card bill is a real bank debit, not a second purchase. Only a user's
  // per-entry confirmation creates this marker; vendor names are never rules.
  const CARD_PAYMENT='카드대금';
  const bankPaymentRail=e=>e?.kind==='out' && ['토스이체','카뱅이체','하나이체'].includes(e.method) &&
    accountType(accountOf(e))==='bank' && (!e.account || e.account===METHOD_ACCOUNT[e.method]) &&
    (!e.bankDirection || e.bankDirection==='출금') && !e.from && !e.to && !e.transferId && !e.refundOf && !e.duplicateOf;
  function isCardPayment(e){
    const m=e?.cardSettlement;
    return bankPaymentRail(e) && e.category===CARD_PAYMENT && m?.version===1 &&
      typeof m.hadCategory==='boolean' && typeof m.previous==='string' &&
      (!m.previous || (m.hadCategory && OUT_CATEGORIES.includes(m.previous)));
  }
  // An import payment is a single cash movement. Separate its reviewed, unclaimed
  // import VAT from management cost without editing the bank amount or tax evidence.
  const importNumbers=(m,total)=>m && [m.duty,m.warehouse,m.importVat,total].every(n=>Number.isSafeInteger(n)&&n>=0) &&
    m.duty+m.warehouse>0 && m.importVat>0 && m.duty+m.warehouse+m.importVat===total;
  function importChargeParts(e){
    const m=e?.importCharges;
    if(!bankPaymentRail(e)||!(/^[A-Za-z0-9_-]{1,100}$/).test(e.id||'')||!validDate(e.date)||
      !(e.bankSource==='tossbank'&&e.method==='토스이체'||e.bankSource==='kakaobank'&&e.method==='카뱅이체')||
      e.cardSettlement!==undefined||e.category!=='매입 부대비'||m?.version!==1||
      typeof m.hadCategory!=='boolean'||m.previous!==''||m.taxState!=='unverified'||
      !importNumbers(m,e.amount))return null;
    return {duty:m.duty,warehouse:m.warehouse,importVat:m.importVat,cost:m.duty+m.warehouse};
  }
  const expenseAmount=e=>importChargeParts(e)?.cost??e.amount;
  function importChargeAction(e,book){
    if(!bankPaymentRail(e)||!['tossbank','kakaobank'].includes(e.bankSource)||!e.id||!['ok',NEEDS].includes(e.status)||
      !validDate(e.date)||!Number.isSafeInteger(e.amount)||e.amount<=0||e.cardSettlement!==undefined||e.check||e.ai||
      e.vatAmount||e.receiptVerified||e.vatTreatment&&e.vatTreatment!=='review'||pendingTransferIds(book).has(e.id))return '';
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(e.id) || !(e.method==='토스이체'&&e.bankSource==='tossbank'||e.method==='카뱅이체'&&e.bankSource==='kakaobank'))return '';
    if(importChargeParts(e))return 'edit';
    if(e.importCharges!==undefined || (e.category!==undefined&&e.category!=='') || e.status!==NEEDS)return '';
    return 'set';
  }
  function changeImportCharges(e,book,action,parts){
    const allowed=importChargeAction(e,book);
    if(!allowed||!(allowed===action||allowed==='edit'&&action==='undo'))throw Error('이 출금에 통관 명세를 적용할 수 없어요.');
    if(action==='undo'){
      const next={...e};if(e.importCharges.hadCategory)next.category=e.importCharges.previous;else delete next.category;
      delete next.importCharges;return next;
    }
    if(!importNumbers(parts,e.amount))throw Error('관세·창고료·수입부가세를 원 단위로 입력하고 원본 출금과 맞춰 주세요.');
    return {...e,category:'매입 부대비',importCharges:{version:1,hadCategory:action==='edit'?e.importCharges.hadCategory:Object.hasOwn(e,'category'),
      previous:'',duty:parts.duty,warehouse:parts.warehouse,importVat:parts.importVat,taxState:'unverified'}};
  }
  // One primary action per original row; advisory workflow state is not a missing purpose.
  function reviewGroup(e) {
    if(!e || e.status==='void' || e.kind==='move' || isCardPayment(e))return '';
    if(e.kind==='out' && !e.category)return 'expense';
    if(e.kind==='in' && !e.category)return 'income';
    if((e.kind==='out'&&!e.method)||e.check||['pending','review'].includes(e.ai?.status))return 'other';
    if(e.ai?.status==='applied'&&e.vatTreatment==='review'&&e.ai?.source!=='chat'&&!(e.kind==='in'&&e.category===OWNER_IN))return 'tax';
    if(e.status===NEEDS&&e.category)return 'assigned';
    return '';
  }
  function reviewCounts(book){
    const counts={expense:0,income:0,other:0,tax:0,assigned:0};
    for(const e of Object.values(book?.entries||{})){const g=reviewGroup(e);if(g)counts[g]++;}
    const waiting=o=>Object.values(o||{}).filter(x=>x?.status==='REVIEW').length;
    const bank=waiting(book?.bankReviews),extra=['transferReviews','alertReviews','importReviews'].reduce((n,k)=>n+waiting(book?.[k]),0)+waiting(book?.meta?.pcCollectorReviews);
    return {...counts,action:counts.expense+counts.income+counts.other,bank,extra};
  }
  const isBusinessExpense=e=>e?.kind==='out' && !NOT_EXPENSE.has(e.category) && !isCardPayment(e);
  function cardPaymentAction(e,book){
    if(e?.importCharges!==undefined || !bankPaymentRail(e) || !/^[A-Za-z0-9_-]{1,100}$/.test(e.id||'') ||
      !['ok',NEEDS].includes(e.status) || !Number.isSafeInteger(e.amount) || e.amount<=0 ||
      !validDate(e.date) || pendingTransferIds(book).has(e.id) || e.ai?.status==='pending' ||
      e.check || e.bankDirection==='입금' || e.source==='sale' ||
      (e.bankSource && !((e.method==='토스이체'&&e.bankSource==='tossbank')||(e.method==='카뱅이체'&&e.bankSource==='kakaobank'))))return '';
    if(isCardPayment(e))return 'undo';
    if(e.cardSettlement!==undefined || (e.category!==undefined && typeof e.category!=='string') ||
      (e.category && !OUT_CATEGORIES.includes(e.category)))return '';
    return 'mark';
  }
  function changeCardPayment(e,book,action){
    if(!['mark','undo'].includes(action) || cardPaymentAction(e,book)!==action)throw Error('이 거래는 카드대금으로 변경할 수 없어요.');
    if(action==='mark')return {...e,category:CARD_PAYMENT,cardSettlement:{version:1,hadCategory:Object.hasOwn(e,'category'),previous:e.category||''}};
    const next={...e};if(e.cardSettlement.hadCategory)next.category=e.cardSettlement.previous;else delete next.category;
    delete next.cardSettlement;return next;
  }
  const EVIDENCE = ['카드', '세금계산서', '현금영수증', '간이영수증', '없음'];
  // 부가세 공제를 셀 수 있는 증빙(일반과세자). 해외 결제 · 간이영수증 · 증빙 없음은 빼고 센다 — 참고용, 신고는 세무 확인.
  const DEDUCTIBLE = new Set(['카드', '세금계산서', '현금영수증']);
  const DEFAULT_EVIDENCE = { '현대카드': '카드', '토스체크': '카드', '토스이체': '없음', '카뱅체크': '카드', '카뱅이체': '없음', '하나이체': '없음', '현금': '없음', [COUPANG_METHOD]: '없음' };
  const NEEDS = 'needs-category';
  // 계좌(돈이 있는 곳). 이름만 — 계좌번호 · 잔액은 이 공개 파일에 두지 않는다(잔액 대조 값은 장부 meta/accountChecks).
  // type: bank 통장 · debit 체크카드(연결 통장에서 빠짐) · credit 신용카드(쓴 돈만) · wallet 쿠팡 정산(통장 밖) · cash 현금
  const ACCOUNTS = [
    { name: '토스뱅크(정산 통장)', type: 'bank' },
    { name: '카카오뱅크(사업자 통장)', type: 'bank' },
    { name: '카카오뱅크 체크카드', type: 'debit', link: '카카오뱅크(사업자 통장)' },
    { name: '쿠팡 셀러 통장(하나은행)', type: 'bank' },
    { name: '현대카드(사업자 신용)', type: 'credit' },
    { name: '쿠팡 정산', type: 'wallet' },
    { name: '현금', type: 'cash' }
  ];
  const METHOD_ACCOUNT = { '현대카드': '현대카드(사업자 신용)', '토스체크': '토스뱅크(정산 통장)', '토스이체': '토스뱅크(정산 통장)', '카뱅체크': '카카오뱅크 체크카드',
    '카뱅이체': '카카오뱅크(사업자 통장)', '하나이체': '쿠팡 셀러 통장(하나은행)', '현금': '현금', [COUPANG_METHOD]: '쿠팡 정산', [OFFSET_METHOD]: '쿠팡 정산' };
  const accountOf = e => (e && (e.account || METHOD_ACCOUNT[e.method])) || '';   // 계좌 칸이 없으면 수단으로 정함(옛 줄도 그대로 계좌별에 들어감)
  const accountType = name => (ACCOUNTS.find(a => a.name === name) || {}).type || 'bank';   // 모르는 계좌는 통장으로 본다
  const isWallet = e => accountType(accountOf(e)) === 'wallet';

  const pad = n => String(n).padStart(2, '0');
  // 한국 시간 날짜 'YYYY-MM-DD'
  function kstDate(d = new Date()) {
    const k = new Date(d.getTime() + 9 * 3600e3);
    return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`;
  }
  function uid(prefix = 'f') {
    const r = Math.random().toString(36).slice(2, 8);
    return `${prefix}${Date.now().toString(36)}${r}`;
  }
  // '12,300원' · '12300' · 12300 → 12300 (정수 원). 이상하면 NaN
  function toWon(v) {
    if (typeof v === 'number') return Math.round(v);
    const s = String(v ?? '').replace(/[,\s원₩]/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    return Math.round(Number(s));
  }
  // 카드번호 모양은 끝 4자리만 남긴다(알림 글 · 메모에 섞여 들어와도)
  function maskCard(text) {
    return String(text ?? '').replace(/\b(?:\d[ -]?){8,15}(\d{4})\b/g, '****$1').replace(/\d{4}[-*]{1,2}\*{2,}[-*]*\*{0,4}[-*]?(\d{4})/g, '****$1');
  }
  function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')); }

  // 화면 · AI · 알림이 넣는 한 줄을 정리한다. 모르는 칸은 버리지 않고 둔다(뒤에 붙는 칸 보존).
  function normEntry(e, now = new Date()) {
    const x = { ...e };
    x.id = x.id || uid();
    x.kind = x.kind === 'in' || x.kind === 'move' ? x.kind : 'out';
    x.amount = toWon(x.amount);
    x.date = x.date || kstDate(now);
    x.method = x.method || '';
    x.category = x.kind === 'move' ? MOVE_CATEGORY : (x.category || '');
    x.vendor = maskCard(x.vendor || '').slice(0, 60);
    x.memo = maskCard(x.memo || '').slice(0, 300);
    x.vatIncluded = x.vatIncluded !== false;
    x.evidence = x.evidence || DEFAULT_EVIDENCE[x.method] || '없음';
    x.source = x.source || 'phone';
    x.status = x.status === 'void' ? 'void' : (x.category ? 'ok' : NEEDS);
    if (x.check != null) { x.check = maskCard(x.check).slice(0, 200); if (!x.check) delete x.check; }   // 확인할 것 한 줄(있으면 '확인 필요'에 보임)
    x.createdAt = x.createdAt || now.toISOString();
    return x;
  }
  function validateEntry(x) {
    if (!Number.isFinite(x.amount) || x.amount <= 0) throw Error('금액을 1원 이상 숫자로 넣어 주세요.');
    if (x.amount > 100000000) throw Error('금액이 1억 원을 넘습니다. 다시 확인해 주세요.');
    if (!validDate(x.date)) throw Error('날짜가 이상합니다.');
    if (x.method && !ALL_METHODS.includes(x.method)) throw Error('결제 수단이 목록에 없습니다.');
    const cats = x.kind === 'in' ? IN_CATEGORIES : x.kind === 'move' ? [MOVE_CATEGORY] : OUT_CATEGORIES;
    if (x.category && !cats.includes(x.category) && !(cashInRow(x)&&CASH_IN_PURPOSES.includes(x.category)) && !isCardPayment(x)) throw Error('분류가 목록에 없습니다.');
    if (!EVIDENCE.includes(x.evidence)) throw Error('증빙이 목록에 없습니다.');
    return x;
  }
  const live = rows => (rows || []).filter(r => r && r.status !== 'void');
  // Both original rows stay out of totals until a human resolves the pairing, even after one is edited.
  const transferRowStamp=e=>JSON.stringify(['id','kind','amount','date','time','status','source','category','memo','method','account','from','to','transferId','inboxId','bankSource','bankDirection','alertAt','updatedAt','createdAt','evidence','vatIncluded','vendor'].map(k=>e?.[k]??null));
  function pendingTransferIds(book){
    const ids=new Set();for(const r of Object.values(book?.transferReviews||{}))if(r?.status==='REVIEW')for(const row of r.rows||[])if(row?.id)ids.add(row.id);
    return ids;
  }

  // 기간: 'today' | 'month' (한국 시간 기준)
  function inPeriod(date, period, now = new Date()) {
    const t = kstDate(now);
    return period === 'today' ? date === t : String(date || '').slice(0, 7) === t.slice(0, 7);
  }
  // sales: { 채널: { 'YYYY-MM-DD': {gross, orders, fee, cancel} } } — 매시간 매출 기록(2단계)이 채운다
  function salesIn(sales, period, now) {
    let gross = 0, fee = 0, orders = 0, feeKnown = true, any = false;
    for (const days of Object.values(sales || {})) for (const [d, s] of Object.entries(days || {})) {
      if (!inPeriod(d, period, now)) continue;
      any = true;
      gross += toWon(s.gross) || 0; orders += Number(s.orders) || 0;
      if (s.fee == null) feeKnown = false; else fee += toWon(s.fee) || 0;
    }
    return { gross, fee, orders, feeKnown: any ? feeKnown : true, connected: Object.keys(sales || {}).length > 0 };
  }
  // '확인 필요' 이유(검수 기준 · dash-review 10): 분류 없음 · 나간 돈의 수단 없음. 증빙 '없음'은 현금 · 계좌이체의 정상 값이라 세지 않는다.
  function checkReasons(e) {
    if (!e || e.status === 'void') return [];
    const r = [];
    if (!isCardPayment(e) && e.kind !== 'move' && (e.status === NEEDS || !e.category)) r.push('분류');
    if (e.kind === 'out' && !e.method) r.push('수단');
    if (e.ai?.status === 'pending') r.push('AI 대기');
    // A confirmed capital inflow is not a taxable sale or an input-VAT item.
    // Keep an explicit AI review, but do not request VAT review for this case.
    const capitalIn=e.kind === 'in' && e.category === OWNER_IN;
    // 위 채팅창에서 사장님이 직접 말해 분류한 줄(ai.source 'chat')은 직접 분류와 같게 본다 — 다시 '확인'을 받지 않음(사장님 11/3).
    if (e.ai?.status === 'review' || (e.ai?.status === 'applied' && e.vatTreatment === 'review' && !capitalIn && e.ai?.source !== 'chat')) r.push('AI 확인');
    if (e.check) r.push('확인');   // 가져올 때 적어 둔 '확인할 것'(받는 통장 등) — '확인함'을 누르면 빠짐
    return r;
  }
  // 수단을 정할 때 증빙이 '없음'이면 그 수단의 기본 증빙(카드 → 카드)으로
  const defaultEvidence = method => DEFAULT_EVIDENCE[method] || '없음';
  const sum = (rows, f = e => e.amount) => rows.reduce((a, e) => a + (Number(f(e)) || 0), 0);
  // 이동 줄이 이 계좌에서 나간 것인지(from) 들어온 것인지(to). 둘 다 아니면 나간 것으로 본다.
  const moveIn = e => e.kind === 'move' && !!e.to && e.to === accountOf(e) && e.from !== accountOf(e);
  // 따로 보는 수입: 이름 규칙은 장부 설정 meta/statusInputs/incomeGroups [{match, group}] 에만 둔다(공개 코드에 이름 없음).
  // 매출 합계 · 남는 돈에서 빼고 따로 보인다. 부가세 · 돈 흐름(실제 들어온 돈)은 건드리지 않는다.
  function matchIncomeGroup(meta, text) {
    const t = String(text || '');
    for (const r of Object.values(meta?.statusInputs?.incomeGroups || {})) if (r && r.match && r.group && t.includes(r.match)) return String(r.group);
    return '';
  }
  const incomeText = e => [e.vendor, e.memo, e.ai?.note].filter(Boolean).join(' ');
  // 들어오는 새 줄에 표시 칸을 붙인다(수기 입력 · 알림). text = 줄에는 남기지 않는 알림 원문(보낸 쪽 이름).
  function stampIncomeGroup(e, meta, text) {
    if (!e || e.kind !== 'in' || e.incomeGroup || (e.category && e.category !== '매출')) return e;
    const group = matchIncomeGroup(meta, text ?? incomeText(e));
    return group ? { ...e, incomeGroup: group } : e;
  }
  // 셀 때: 표시가 없는 줄(AI 분류 · 가져오기 · PC 기록)도 같은 규칙으로 알아본다.
  const incomeGroupOf = (meta, e) => e.kind === 'in' && e.category === '매출' ? e.incomeGroup || matchIncomeGroup(meta, incomeText(e)) : '';
  function summarize(book, period = 'month', now = new Date()) {
    const held=pendingTransferIds(book),entries = live(Object.values(book?.entries || {}).filter(e=>!held.has(e?.id)));
    const rows = entries.filter(e => inPeriod(e.date, period, now));
    const outAll = rows.filter(e => e.kind === 'out');
    const outRows = outAll.filter(isBusinessExpense);   // 지출(비용) — 분류 필요 줄도 나간 돈이므로 센다. 사장님 인출은 비용 아님
    const s = salesIn(book?.sales, period, now);
    const manualSales = rows.filter(e => e.kind === 'in' && e.category === '매출');
    const salesGross = s.gross + sum(manualSales);
    // 결제 취소 · 환불 받은 돈은 받은 기간의 지출에서 뺀다(사장님 12/8 · 12/9) — 맨 위 · 홈 · 빠른 기록 · 재무 현황이 모두 이 값.
    const isRefund = e => e.kind === 'in' && e.category === '환불 받음';
    const refund = sum(rows.filter(isRefund));
    const importVatReview=sum(outRows,e=>importChargeParts(e)?.importVat||0);
    const spend = sum(outRows,expenseAmount) - refund;
    const apart = manualSales.map(e => [incomeGroupOf(book?.meta, e), e]).filter(([g]) => g);
    const groups = apart.reduce((acc, [g, e]) => ({ ...acc, [g]: (acc[g] || 0) + (Number(e.amount) || 0) }), {});
    const apartSales = sum(apart.map(([, e]) => e));
    // 포스에 찍은 현금은 장부에 줄이 없어 설정 칸(달마다)을 달 매출에 더한다(재무 현황과 같음). 부가세 · 돈 흐름에는 안 넣는다.
    const posCash = period === 'month' ? Number(book?.meta?.statusInputs?.posCash?.[kstDate(now).slice(0, 7)]) || 0 : 0;
    const ownSales = salesGross - apartSales + posCash;
    // Only verified tax amounts count. Card notifications alone do not establish VAT deductibility.
    const deductibleVat = sum(outRows.filter(e => !importChargeParts(e) && e.vatTreatment === 'deductible' && e.receiptVerified === true && DEDUCTIBLE.has(e.evidence) && ![OWNER_MEAL, OWNER_OUT, '접대(업무추진비)'].includes(e.category) && Number.isFinite(e.vatAmount) && e.vatAmount > 0 && e.vatAmount <= e.amount / 10), e => e.vatAmount);
    const vatReview = outRows.filter(e => !e.vatTreatment || e.vatTreatment === 'review').length;
    const vat = Math.round(salesGross / 11) - deductibleVat;
    // 돈 흐름은 실제 통장 · 카드 · 현금 기준: 쿠팡 정산(월렛) 안의 매출 · 차감은 빼고, 월렛에서 통장으로 온 돈(이동)만 들어온 돈에 넣는다.
    const real = rows.filter(e => !isWallet(e));
    const inReal = real.filter(e => e.kind === 'in');
    const fromWallet = sum(real.filter(e => moveIn(e) && accountType(e.from) === 'wallet'));
    const inflow = sum(inReal) + s.gross + fromWallet;
    const outReal = sum(real.filter(e => e.kind === 'out'));
    const offset = sum(outRows.filter(e => e.method === OFFSET_METHOD));   // 쿠팡 정산에서 먼저 빠진 비용(통장으로 안 나감)
    const walletSales = sum(rows.filter(e => isWallet(e) && e.kind === 'in' && e.category === '매출'));
    const walletOut = sum(rows.filter(e => isWallet(e) && e.kind === 'out' && !NOT_EXPENSE.has(e.category)));
    const ownerOut = sum(outAll.filter(e => e.category === OWNER_OUT));
    const otherIn = sum(inReal.filter(e => e.category !== '매출' && !isRefund(e)));   // 매출 외 입금(자금 충전 · 기타 수입) — 환불 받음은 지출에서 이미 뺌
    const outside = sum(manualSales.filter(e => e.tag === '외주 매출' && !incomeGroupOf(book?.meta, e)));
    return {
      period, sales: ownSales, groups, apartSales, posCash, salesFromChannels: s.gross, orders: s.orders, salesConnected: s.connected,
      inflow, cashFlow: inflow - outReal, offset, otherIn, ownerOut, outReal, cardPayment:sum(outAll.filter(isCardPayment)),
      // 쿠팡 정산에 남은 돈(이 기간 월렛 매출 − 월렛 차감 − 통장으로 온 돈). 음수면 차감이 이 기간 기록된 월렛 매출보다 큼(통장으로 안 나간 비용)
      walletNet: walletSales + sum(rows.filter(e => isWallet(e) && isRefund(e))) - walletOut - fromWallet,
      ownerIn: sum(rows.filter(e => e.kind === 'in' && e.category === OWNER_IN)),
      outsideSales: outside,   // 매출 중 외주 매출(무무토리 상품 손익과 따로 · 세무 확인)
      stockBuy: sum(outRows.filter(e => e.category === '매입')),   // 상품 매입(재고로 남는 돈)
      spend, refund, importVatReview, fee: s.fee, feeKnown: s.feeKnown,
      net: ownSales - s.fee - spend,            // 남는 돈(추정): 매출 − 채널 수수료(알려진 만큼) − 지출
      vat, vatSales: Math.round(salesGross / 11), vatDeductible: deductibleVat, vatReview,
      needs: reviewCounts(book).action,
      byCategory: OUT_CATEGORIES.filter(c => !NOT_EXPENSE.has(c)).map(c => ({ category: c, amount: sum(outRows.filter(e => e.category === c),expenseAmount) })).filter(r => r.amount),
      ownerMeal: sum(outRows.filter(e => e.category === OWNER_MEAL)),   // 지출에 들어 있음 — 신고 때 거를 후보(세무 확인)
      count: rows.length
    };
  }
  // 돈 흐름이 '매출 − 지출'과 다른 까닭 한 줄(검수 14). 식: 돈 흐름 = 매출 − 지출 + 매출 외 입금 − 쿠팡 정산에 남은 돈 − 사장님 인출
  function flowNote(s) {
    const won = n => Number(n || 0).toLocaleString('ko-KR');
    const parts = [
      s.apartSales ? ` + 따로 보는 수입 ${won(s.apartSales)}원` : '',
      s.posCash ? ` − 포스에 찍은 현금 ${won(s.posCash)}원(통장 밖)` : '',
      s.otherIn ? ` + 매출 외 입금 ${won(s.otherIn)}원` : '',
      s.walletNet < 0 ? ` + 쿠팡 정산 차감 ${won(-s.walletNet)}원(통장으로 안 나감)` : s.walletNet > 0 ? ` − 쿠팡 정산에 남은 돈 ${won(s.walletNet)}원(아직 통장으로 안 옴)` : '',
      s.importVatReview ? ` − 수입부가세 증빙 검토 ${won(s.importVatReview)}원(비용과 별도)` : '',
      s.cardPayment ? ` − 카드대금 ${won(s.cardPayment)}원(비용 아님)` : '',
      s.ownerOut ? ` − 사장님 인출 ${won(s.ownerOut)}원(지출 아님)` : ''
    ];
    return '매출 − 지출' + parts.join('');
  }
  // 계좌별(같은 장부에서): 들어온 · 나간 · 이동 · 잔액. 체크카드는 연결 통장에서 빠진다. 신용카드는 쓴 돈만(카드값 결제 줄이 오면 통장에서 빠짐).
  // range: {from:'YYYY-MM-DD', at:'YYYY-MM-DD HH:MM'} — 그 사이 줄만(잔액 대조용). 시각 없는 줄은 날짜로.
  function accountTotals(book, range) {
    const when = e => `${e.date} ${e.time || '00:00'}`;
    const held=pendingTransferIds(book),rows = live(Object.values(book?.entries || {}).filter(e=>!held.has(e?.id))).filter(e => !range || ((!range.from || e.date >= range.from) && (!range.at || when(e) <= range.at)));
    const out = {};
    const get = name => (out[name] = out[name] || { account: name, type: accountType(name), in: 0, out: 0, moveIn: 0, moveOut: 0, cardOut: 0, count: 0 });
    ACCOUNTS.forEach(a => get(a.name));
    for (const e of rows) {
      const a = get(accountOf(e) || '계좌 모름');
      a.count++;
      if (e.kind === 'in') a.in += e.amount;
      else if (e.kind === 'out') a.out += e.amount;
      else if (moveIn(e)) a.moveIn += e.amount; else a.moveOut += e.amount;
      const link = (ACCOUNTS.find(x => x.name === a.account) || {}).link;
      if (link && e.kind === 'out') get(link).cardOut += e.amount;
    }
    return Object.values(out).map(a => ({ ...a, balance: a.type === 'credit' || a.type === 'debit' ? null : a.in - a.out - a.cardOut + a.moveIn - a.moveOut }));
  }
  // 파일 잔액과 대조: check = {account, from, at, balance, opening, note} (장부 meta/accountChecks).
  // opening = from 날짜 전날 끝 잔액(통장 내역이 시작되기 전 돈 — 거래가 아니라 손익 · 돈 흐름에는 안 들어감). 없으면 0.
  function accountCheck(book, check) {
    const a = accountTotals(book, { from: check.from, at: check.at }).find(x => x.account === check.account);
    const got = (Number(check.opening) || 0) + (a ? a.balance : 0);
    return { ...check, got, diff: (Number(check.balance) || 0) - got, ok: got === (Number(check.balance) || 0) };
  }
  // 재무 맨 위 '돈 한눈에'(사장님 11/3): 통장마다 '지금' 잔액 + 이번 달 카드별 쓴 돈. 금액은 장부에서만 계산한다.
  // 통장 잔액 = 시작 잔액(meta/accountChecks의 opening — 10/22 통장 내역 기준) + 그 from 날부터 지금까지 장부 계산.
  //   (accountCheck는 파일 잔액 대조용이라 at 시각까지만 센다 — 여기서는 at 없이 지금까지.) 시작 잔액이 없는 통장은 장부 전체 계산.
  // 카드 쓴 돈 = 이번 달(한국 시간) 그 수단의 결제(out) − 취소 · 환불(in). 체크카드는 연결 통장 잔액에 이미 빠져 있다.
  const CARD_GLANCE = [
    { method: '토스체크', name: '토스 체크카드', type: 'debit', link: '토스뱅크(정산 통장)' },
    { method: '카뱅체크', name: '카카오뱅크 체크카드', type: 'debit', link: '카카오뱅크(사업자 통장)' },
    { method: '현대카드', name: '현대카드(사업자 신용)', type: 'credit', link: '' }
  ];
  function moneyGlance(book, now = new Date()) {
    const checks = Object.values(book?.meta?.accountChecks || {}).filter(c => c && c.account);
    const banks = ACCOUNTS.filter(a => a.type === 'bank' || a.type === 'wallet' || a.type === 'cash').map(a => {
      const chk = checks.find(c => c.account === a.name);
      const t = accountTotals(book, chk && chk.from ? { from: chk.from } : undefined).find(x => x.account === a.name) || { balance: 0, count: 0 };
      const opening = chk ? Number(chk.opening) || 0 : 0;
      return { account: a.name, type: a.type, balance: opening + (t.balance || 0), count: t.count || 0, from: chk && chk.from || '', opening };
    }).filter(a => a.count || a.from || a.balance);
    const month = kstDate(now).slice(0, 7);
    const held = pendingTransferIds(book);
    const rows = live(Object.values(book?.entries || {}).filter(e => !held.has(e?.id))).filter(e => String(e.date || '').slice(0, 7) === month);
    const cards = CARD_GLANCE.map(c => {
      const mine = rows.filter(e => e.method === c.method);
      const out = mine.filter(e => e.kind === 'out').reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const back = mine.filter(e => e.kind === 'in').reduce((s, e) => s + (Number(e.amount) || 0), 0);
      return { ...c, out, back, spent: out - back, count: mine.filter(e => e.kind === 'out').length };
    });
    return {
      month, banks, cards,
      bankTotal: banks.filter(b => b.type === 'bank').reduce((s, b) => s + b.balance, 0),
      cardTotal: cards.reduce((s, c) => s + c.spent, 0)
    };
  }
  // '사장님 돈': 넣은 돈(자금 충전) · 뺀 돈(사장님 인출) · 차이 — 달마다. "빼가서 따로 쓴 게 아니라는 증명"용. 외주 매출은 따로 한 줄.
  function ownerMoney(book) {
    const held=pendingTransferIds(book),rows = live(Object.values(book?.entries || {}).filter(e=>!held.has(e?.id)));
    const months = {};
    const m = e => (months[e.date.slice(0, 7)] = months[e.date.slice(0, 7)] || { month: e.date.slice(0, 7), in: 0, out: 0, outside: 0 });
    for (const e of rows) {
      if (e.kind === 'in' && e.category === OWNER_IN) m(e).in += e.amount;
      if (e.kind === 'out' && e.category === OWNER_OUT) m(e).out += e.amount;
      if (e.kind === 'in' && e.category === '매출' && e.tag === '외주 매출') m(e).outside += e.amount;
    }
    const list = Object.values(months).sort((a, b) => a.month.localeCompare(b.month)).map(x => ({ ...x, diff: x.in - x.out }));
    const total = { in: sum(list, x => x.in), out: sum(list, x => x.out), outside: sum(list, x => x.outside) };
    return { months: list, total: { ...total, diff: total.in - total.out } };
  }
  // 가맹점 규칙표: [{match:'아이템스카우트', category:'매입 부대비'}] — 글자가 들어 있으면 그 분류. 없으면 ''(분류 필요)
  function classify(vendor, rules) {
    const v = String(vendor || '');
    for (const r of rules || []) if (r && r.category!==CARD_PAYMENT && r.match && v.includes(r.match) && (!r.and || v.includes(r.and))) return r.category;
    return '';
  }

  // CSV(따옴표 칸 지원) → 줄 배열
  function parseCSV(text) {
    const rows = []; let row = [], cell = '', q = false;
    const s = String(text || '').replace(/^﻿/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
      if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => String(x).trim()));
  }
  // 볼트 '재무_임시장부.csv'(날짜,구분,분류,거래처,내용,금액(원),공급가,부가세,결제수단,증빙,근거,기록자,확인) → 장부 줄
  function fromLedgerCSV(text, now = new Date()) {
    const [head, ...body] = parseCSV(text);
    const ix = name => head.findIndex(h => String(h).trim().startsWith(name));
    const get = (r, n) => { const i = ix(n); return i < 0 ? '' : String(r[i] ?? '').trim(); };
    // 카카오뱅크 · 하나를 먼저 본다('카카오뱅크 체크카드'가 '체크'에 걸려 토스체크로 가던 것 — 총괄 #14)
    const methodOf = m => (/카카오|카뱅/.test(m) ? (/이체|입금|송금|출금|통장/.test(m) ? '카뱅이체' : '카뱅체크') : '') || (/하나/.test(m) ? '하나이체' : '')
      || ['현대카드', '토스체크', '토스이체', '현금'].find(x => m.includes(x.replace('토스', ''))) || (m.includes('현대') ? '현대카드' : m.includes('체크') ? '토스체크' : m.includes('이체') ? '토스이체' : m.includes('현금') ? '현금' : '');
    const byLen = [...OUT_CATEGORIES].sort((a, b) => b.length - a.length);   // '매입 부대비(…)'가 '매입'보다 먼저 맞게
    const outCat = c => (/^(식비|식대|식사)/.test(c) && c.includes('본인') ? OWNER_MEAL : '') || byLen.find(x => c.startsWith(x)) || (/식대|식사/.test(c) ? '식비' : '') || (c.includes('구매') || c.includes('매입') ? '매입' : c.includes('배송') || c.includes('택배') ? '배송비' : c.includes('광고') ? '광고비' : c.includes('수수료') ? '수수료' : c.includes('소모') ? '소모품' : c.includes('임차') || c.includes('월세') ? '임차료' : c ? '기타' : '');
    return body.map((r) => {
      const kind = /입금|수입|매출/.test(get(r, '구분')) ? 'in' : 'out';
      const evid = get(r, '증빙');
      const e = normEntry({
        // A row number (or a hash of the row) cannot identify a real transaction.
        id: 'csv_' + (globalThis.crypto?.randomUUID?.().replace(/-/g,'') || uid()),
        kind, date: get(r, '날짜'), amount: get(r, '금액'), method: methodOf(get(r, '결제수단')),
        category: kind === 'in' ? (IN_CATEGORIES.find(x => get(r, '분류').includes(x)) || '기타 수입') : outCat(get(r, '분류')),
        vendor: get(r, '거래처'), memo: get(r, '내용'),
        evidence: EVIDENCE.find(x => evid.includes(x)) || (evid.includes('카드') ? '카드' : undefined),
        source: 'import', createdBy: get(r, '기록자') || ''
      }, now);
      return e;
    });
  }

  // 휴대폰 결제 알림 글 → '확인 필요' 초안(수기 입력과 같은 줄 모양, 출처 'alert').
  // 일반 규칙: 금액(…원) · 날짜(MM/DD HH:MM) · 승인/취소 · 수단(글 · 보낸 앱 이름) · 가맹점(금액 뒤 글). 카드사별 견본이 오면 PATTERNS에 더한다.
  // 원문은 입구(hub/financeInbox)에만 남고, 장부 줄에는 다듬은 값만 둔다(이름 · 누적 · 잔액 · 카드번호 앞자리는 넣지 않음).
  // 휴대폰이 보내는 칸: text(접힌 글 = 제목 + 글), big(펼친 긴 글, MacroDroid {not_text_big} — 가맹점은 여기에만 있는 카드사가 있음), src(앱 이름), ts.
  // 현대카드 = 사업용 등록 카드: 쓴 것은 전부 업무용으로 장부에 넣는다(사장님 규칙). 개인 사용을 거르지 않고, 분류는 가맹점 규칙표 → 없으면 '확인 필요'.
  const PATTERNS = [
    // 현대카드(10/20 견본 모양, 값은 가짜): '○○○ 님, 현대 MY BUSINESS 승인 / 12,300원 일시불, MM/DD HH:MM / 가맹점 / 누적…원' — 가맹점은 펼친 글 3번째 줄
    { name: '현대카드', when: /현대/, vendor: /원\s*(?:일시불|할부\s*\d*\s*개?월?|\d+개월)\s*,\s*\d{1,2}[\/.]\d{1,2}\s+\d{1,2}:\d{2}\s+(.+?)\s*(?:누적|잔액|$)/ }
  ];
  function receivedParts(item, now) {
    const ts = Number(item?.ts) || now.getTime(), d = new Date(ts), k = new Date(ts + 9 * 3600e3);
    return { ts, date: kstDate(d), time: `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}` };
  }
  // REVIEW rows carry no counterparty, account fragment, balance or raw text.
  function bankReview(item, now = new Date(), meta) {
    const src=String(item?.src||'').toLowerCase(),raw=String(item?.big||item?.text||'');
    if(!['kakaobank','tossbank'].includes(src)||!raw.includes('개인사업자')||item?.review!==true)return null;
    const safe=raw.split(/\r?\n/).map(line=>line.split(/잔액|누적/)[0]).join('\n');
    const amounts=[...safe.matchAll(/(?:^|[^\d,.])((?:\d{1,3}(?:,\d{3})+|\d+))\s*(만)?\s*원/g)].map(m=>Number(m[1].replace(/,/g,''))*(m[2]?10000:1));
    const unique=[...new Set(amounts)],hasIn=/(입금|받았|들어왔)/.test(safe),hasOut=/(출금|보냈|나갔)/.test(safe),got=receivedParts(item,now);
    const group=hasIn&&!hasOut?matchIncomeGroup(meta,safe):'';
    return {...(group?{incomeGroup:group}:{}),status:'REVIEW',src,ts:got.ts,amount:unique.length===1&&Number.isSafeInteger(unique[0])&&unique[0]>0&&unique[0]<=100000000?unique[0]:null,direction:hasIn!==hasOut?(hasIn?'in':'out'):null};
  }
  // Only an explicit human choice may create a financial row from an uncertain alert.
  function confirmedBankReview(id, review, input, now = new Date()) {
    if(!/^(?:kb|tb)_\d{13}$/.test(String(id||''))||!review||review.status!=='REVIEW'||
      !['kakaobank','tossbank'].includes(review.src)||(review.src==='kakaobank'?!id.startsWith('kb_'):!id.startsWith('tb_'))||
      !Number.isSafeInteger(review.ts)||review.ts<=0||Number(id.slice(3))!==review.ts||!Number.isFinite(new Date(review.ts).getTime()))throw Error('확인할 은행 알림의 시각이나 상태를 다시 확인해 주세요.');
    if(!['in','out'].includes(input?.direction))throw Error('입금 또는 출금을 직접 선택해 주세요.');
    if(!Number.isSafeInteger(input?.amount)||input.amount<=0||input.amount>100000000)throw Error('금액을 1원 이상 1억 원 이하의 정수로 입력해 주세요.');
    const got=receivedParts(review,now),method=review.src==='kakaobank'?'카뱅이체':'토스이체';
    return normEntry({id:'al_'+id,kind:input.direction,amount:input.amount,date:got.date,time:got.time,method,
      bankSource:review.src,bankDirection:input.direction==='in'?'입금':'출금',alertAt:got.ts,source:'alert',inboxId:id,
      ...(input.direction==='in'&&review.incomeGroup?{incomeGroup:review.incomeGroup}:{}),
      vendor:'',memo:'개인사업자 통장 알림 · 직접 확인 (알림 수신 시각)',category:'',evidence:'없음',updatedAt:now.toISOString()},now);
  }
  function bankReviewCandidates(entries, draft) {
    const expected=accountOf(draft);
    return Object.values(entries||{}).filter(e=>{
      if(!e||e.id===draft.id||Number(e.amount)!==draft.amount)return false;
      const account=accountOf(e),known=name=>ACCOUNTS.some(a=>a.name===name),linked=name=>(ACCOUNTS.find(a=>a.name===name)?.link||name);
      const uncertainAccount=(!account&&!e.from&&!e.to)||(account&&!known(account))||(e.from&&!known(e.from))||(e.to&&!known(e.to));
      const sameAccount=[account,e.from,e.to].some(name=>name&&linked(name)===expected)||uncertainAccount;
      const sameDirection=e.kind===draft.kind||(e.kind==='move'&&((draft.kind==='out'&&linked(e.from)===expected)||(draft.kind==='in'&&linked(e.to)===expected)||!e.from||!e.to||uncertainAccount))||!['in','out','move'].includes(e.kind);
      return sameAccount&&sameDirection&&(e.date===draft.date||!validDate(e.date));
    });
  }
  function bankDraft(item, now) {
    const src = String(item?.src || '').toLowerCase();
    if (!['kakaobank', 'tossbank'].includes(src)) return null;
    const raw = String(item?.big || item?.text || '');
    if (!raw.includes('개인사업자')) return null;
    const m = raw.split(/잔액|누적/)[0].match(/(입금|출금)\s*([\d,]+)\s*원|([\d,]+)\s*원\s*(입금|출금)/);
    if (!m) return null;
    const direction = m[1] || m[4], amount = m[2] || m[3], got = receivedParts(item, now);
    return normEntry({id: 'al_' + String(item.id || (src + '_' + got.ts)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60),
      kind: direction === '입금' ? 'in' : 'out', amount, date: got.date, time: got.time,
      method: src === 'kakaobank' ? '카뱅이체' : '토스이체', bankSource: src, bankDirection: direction,
      alertAt: got.ts, source: 'alert', inboxId: item.id || '', vendor: '', memo: '개인사업자 통장 알림', evidence: '없음'}, now);
  }
  // 카카오뱅크 사업자 체크카드 결제 알림(11/2 견본 모양, 값은 가짜): '카드 결제 12,300원 / 체크카드(1234) | 가맹점 / 잔액 50,000원' · 취소면 들어옴.
  // 카드 끝 4자리 · 잔액 · 원문은 장부에 남기지 않는다. bankSource를 넣지 않아 통장 이체 짝맞춤 · 은행 확인 대상이 아니다.
  function kbCardDraft(item, rules, now) {
    if (String(item?.src || '').toLowerCase() !== 'kakaobank') return null;
    const raw = String(item?.big || item?.text || '');
    if (raw.includes('개인사업자') || !/체크카드\s*\(\d{4}\)/.test(raw)) return null;
    const head = raw.split('잔액')[0];
    if (!/결제|취소/.test(head)) return null;
    const am = head.match(/(?:결제|취소)\s*((?:\d{1,3}(?:,\d{3})+|\d+))\s*원/) || head.match(/(?:^|[^\d.,])((?:\d{1,3}(?:,\d{3})+|\d+))\s*원/);
    if (!am) return null;
    const got = receivedParts(item, now), cancel = /취소/.test(head), bar = head.indexOf('|');
    const vendor = bar < 0 ? '' : head.slice(bar + 1).split(/\r?\n/)[0].trim().slice(0, 40);
    let category = cancel ? '' : classify(vendor, rules);
    if (category === OWNER_OUT) category = ''; // 사업용 카드에 개인 인출 규칙 자동 적용 금지(현대카드와 같음)
    const memo = [cancel ? '결제 취소 알림 — 원래 결제 줄과 맞춰 주세요' : '', vendor ? '' : '가맹점 확인 필요(알림에 가맹점이 없음)'].filter(Boolean).join(' · ');
    return normEntry({id: 'al_' + String(item.id || ('kakaobank_' + got.ts)).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60),
      kind: cancel ? 'in' : 'out', amount: am[1], date: got.date, time: got.time, method: '카뱅체크',
      category, vendor, memo, source: 'alert', inboxId: item.id || ''}, now);
  }
  function autopayDraft(item, rules, now) {
    const raw = String(item?.big || item?.text || '').split(/잔액|누적/)[0];
    if (!/자동납부\s*(?:승인|취소)/.test(raw)) return null;
    const am = raw.match(/([\d,]+)\s*원/); if (!am) return null;
    const got = receivedParts(item, now), cancel = /취소/.test(raw);
    // Known merchant labels only: never persist the cardholder or masked account fragment.
    const vendor = /LG\s*유플러스|LG\s*U\s*\+/i.test(raw) ? 'LG유플러스 통신요금' : '';
    let category = cancel ? '' : classify(vendor, rules);
    if (category === OWNER_OUT) category = '';
    return normEntry({id: 'al_' + String(item.id || got.ts).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60),
      kind: cancel ? 'in' : 'out', amount: am[1], date: got.date, time: got.time, method: '현대카드',
      source: 'alert', inboxId: item.id || '', vendor, category,
      memo: vendor ? '자동납부 알림' : '자동납부 알림 · 가맹점 확인 필요',
      ...(!cancel && vendor && !category ? {suggestedCategory: '통신비', check: '통신비 분류 후보 · 확인 후 적용'} : {})}, now);
  }
  function bankOriginal(e) {
    if(!e||e.source!=='alert'||e.status!==NEEDS||e.category||e.transferId||e.updatedAt||!['kakaobank','tossbank'].includes(e.bankSource)||!['in','out'].includes(e.kind)||!Number.isSafeInteger(e.amount)||e.amount<=0||e.amount>100000000||e.evidence!=='없음'||e.vatIncluded!==true)return false;
    const allowed=new Set(['id','kind','amount','date','time','method','bankSource','bankDirection','alertAt','source','inboxId','vendor','memo','evidence','category','vatIncluded','status','createdAt']);
    if(Object.keys(e).some(k=>!allowed.has(k)))return false;
    const prefix=e.bankSource==='kakaobank'?'kb_':'tb_';
    if(!(e.memo==='개인사업자 통장 알림'&&e.vendor===''&&e.bankDirection===(e.kind==='in'?'입금':'출금')&&typeof e.inboxId==='string'&&new RegExp('^'+prefix+'\\d{13}$').test(e.inboxId)&&e.id==='al_'+e.inboxId&&
      Number.isSafeInteger(e.alertAt)&&Number(e.inboxId.slice(3))===e.alertAt&&accountOf(e)===METHOD_ACCOUNT[e.bankSource==='kakaobank'?'카뱅이체':'토스이체']))return false;
    const received=receivedParts({ts:e.alertAt},new Date(e.alertAt));return e.date===received.date&&e.time===received.time&&typeof e.createdAt==='string'&&Number.isFinite(Date.parse(e.createdAt));
  }
  function bankTransferPairs(entries, now = new Date(), pending = []) {
    const rows = Object.values(entries || {}).filter(bankOriginal);
    const eligible=[...rows,...pending.filter(bankOriginal)];
    const partners = new Map(rows.map(a => [a.id, eligible.filter(b => a.id !== b.id && a.bankSource !== b.bankSource &&
      a.kind !== b.kind && a.amount === b.amount && Math.abs(a.alertAt - b.alertAt) <= 120000)]));
    const used = new Set(), pairs = [];
    for (const a of rows) {
      const matches = partners.get(a.id); if (used.has(a.id) || matches.length !== 1) continue;
      const b = matches[0]; if (!partners.has(b.id) || used.has(b.id) || partners.get(b.id).length !== 1) continue;
      const out = a.kind === 'out' ? a : b, incoming = a.kind === 'in' ? a : b;
      const transferId = 'bt_' + [out.id, incoming.id].sort().join('_');
      pairs.push({transferId, rows: [out, incoming].map(e => normEntry({...e, kind: 'move', from: accountOf(out),
        to: accountOf(incoming), transferId, memo: '은행 알림 자동 짝맞춤 · 동일 금액·2분 이내 유일한 짝',
        updatedAt: now.toISOString()}, now))});
      used.add(a.id); used.add(b.id);
    }
    return pairs;
  }
  function draftFromAlert(item, rules, now = new Date(), meta) {
    const draft = alertDraft(item, rules, now);
    return draft && stampIncomeGroup(draft, meta, String(item?.big || item?.text || '').split(/잔액|누적/)[0]);
  }
  function alertDraft(item, rules, now) {
    if (['kakaobank', 'tossbank'].includes(String(item?.src || '').toLowerCase())) return kbCardDraft(item, rules, now) || bankDraft(item, now);
    const auto = autopayDraft(item, rules, now); if (auto) return auto;
    // 펼친 글(big)에 금액이 있으면 그걸 읽는다(접힌 글엔 가맹점이 없을 수 있음). 이름('홍길동 님,' · '김*수님')은 지운다.
    const body = /원/.test(String(item?.big || '')) ? item.big : item?.text;
    const cleaned = String(body || '').includes('현대')
      ? String(body || '').replace(/^[\s\S]*?(?=현대(?:카드)?\s)/, '').split(/누적|잔액/)[0]
      : String(body || '');
    const raw = maskCard(cleaned).replace(/[가-힣]\*[가-힣]?님?/g, '').replace(/[가-힣○●*]{2,5}\s?님\s*,?/g, '').replace(/\s+/g, ' ').trim();
    const src = String(item?.src || '') + ' ' + String(item?.text || '').slice(0, 40);
    if (item?.rawInbox && !/현대(?:카드)?\s+[가-힣A-Za-z0-9 _()-]{1,40}?\s+(?:승인|승인취소|취소)\s+\d/.test(raw)) return null;
    const am = raw.match(/(\d{1,3}(?:,\d{3})+|\d+)\s*원/);
    if (!am) return null;
    const ts = Number(item?.ts) || now.getTime();
    const when = new Date(ts);
    const dm = raw.match(/(\d{1,2})[\/.](\d{1,2})\s+(\d{1,2}):(\d{2})/);
    let date = kstDate(when), time = '';
    if (dm) {
      const got = kstDate(when), y = Number(got.slice(0, 4));
      date = `${y}-${pad(dm[1])}-${pad(dm[2])}`; time = `${pad(dm[3])}:${dm[4]}`;
      if (date > got) date = `${y - 1}-${pad(dm[1])}-${pad(dm[2])}`;   // 1월에 받은 12/31 알림 → 작년
      if (!validDate(date)) date = got;
    }
    const both = raw + ' ' + src;
    // 상품명은 카드사/명의자 이름과 별도 보존한다. 승인과 금액 사이 줄바꿈은 위에서 정리됨.
    const cardMatch = raw.match(/현대\s+([가-힣A-Za-z0-9 _()-]{1,40}?)\s+(?:승인|승인취소|취소)\s+\d/);
    const card = cardMatch ? cardMatch[1].trim() : '';
    const transfer = /(입금|출금|이체|송금)/.test(raw);
    const method = /현대/.test(both) ? '현대카드' : /카카오|카뱅/.test(both) ? (transfer ? '카뱅이체' : '카뱅체크')   // src가 'kakaobank'인 원본 알림은 위 kbCardDraft · bankDraft가 처리. 여기는 그 밖의 '카카오' 글 일반 판정(총괄 #14)
      : /토스/.test(both) && transfer ? '토스이체' : /토스/.test(both) ? '토스체크' : '';
    const cancel = /취소/.test(raw);
    // 가맹점: 금액 뒤에서 할부 · 승인 같은 말을 빼고 남은 앞부분(누적 · 잔액 앞까지)
    let vendor = raw.slice(am.index + am[0].length).replace(/^(\s*(일시불|할부\s*\d*\s*개?월?|승인|취소|사용|결제|체크|출금|입금)\s*,?)+/g, '')
      .replace(/^[,\s]*\d{1,2}[\/.]\d{1,2}\s+\d{1,2}:\d{2}\s*/, '').split(/누적|잔액|\[|\(누/)[0].replace(/^[,\s]+/, '').trim().slice(0, 40);
    for (const p of PATTERNS) if (p.when.test(both) && p.vendor) { const m = raw.match(p.vendor); if (m) vendor = m[1].trim().slice(0, 40); }
    let category = cancel ? '' : classify(vendor, rules);
    if (method === '현대카드' && category === OWNER_OUT) category = ''; // 사업용 카드에 개인 인출 규칙 자동 적용 금지
    const memo = [cancel ? '결제 취소 알림 — 원래 결제 줄과 맞춰 주세요' : '', vendor ? '' : '가맹점 확인 필요(알림에 가맹점이 없음)'].filter(Boolean).join(' · ');
    return normEntry({
      id: 'al_' + String(item?.id || ts).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40), kind: cancel ? 'in' : 'out', amount: am[1], date, time, method,
      category, vendor, memo, ...(card ? { card } : {}), source: 'alert', inboxId: item?.id || ''
    }, now);
  }
  // 금액/분만으로 다른 가맹점이나 카드의 거래를 버리지 않는다. 가맹점이 없으면 자동 병합하지 않는다.
  function sameMoment(a, b) {
    if (!a || !b || a.status === 'void' || b.status === 'void') return false;
    if (a.bankSource || b.bankSource) return !!a.bankSource && a.bankSource === b.bankSource &&
      a.kind === b.kind && a.amount === b.amount && Number.isFinite(a.alertAt) && a.alertAt === b.alertAt;
    if (a.kind !== b.kind || a.amount !== b.amount || a.date !== b.date) return false;
    if (!a.method || a.method !== b.method || (a.card || '') !== (b.card || '')) return false;
    if (!a.vendor || !b.vendor || a.vendor.trim() !== b.vendor.trim()) return false;
    return !!a.time && !!b.time && a.time === b.time;
  }

  const api = { CASH_IN_PURPOSES,cashInRow, importChargeParts,expenseAmount,importChargeAction,changeImportCharges,reviewGroup,reviewCounts,CARD_PAYMENT,isCardPayment,isBusinessExpense,cardPaymentAction,changeCardPayment,matchIncomeGroup, stampIncomeGroup, incomeGroupOf, VERSION, METHODS, OFFSET_METHOD, COUPANG_METHOD, ALL_METHODS, OUT_CATEGORIES, IN_CATEGORIES, MOVE_CATEGORY, OWNER_MEAL, OWNER_OUT, OWNER_IN, EVIDENCE, NEEDS,
    ACCOUNTS, METHOD_ACCOUNT, accountOf, accountType, accountTotals, accountCheck, moneyGlance, ownerMoney, kstDate, uid, toWon, maskCard, validDate, normEntry, validateEntry, summarize, flowNote, checkReasons, defaultEvidence, classify, parseCSV, fromLedgerCSV, inPeriod, draftFromAlert, sameMoment, bankOriginal, bankTransferPairs, bankReview, confirmedBankReview, bankReviewCandidates, transferRowStamp, pendingTransferIds, PATTERNS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FinCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
