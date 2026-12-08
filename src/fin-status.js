// 재무 현황판(사장님 12/8 "부가세, 사업지출 및 소득현황을 관리해주는 재무팀") — 달마다 · 부가세 미리 보기 · 올해 누적.
// 장부는 읽기만 한다. 금액은 이 공개 파일에 두지 않는다: 줄은 장부에서, 채널 판매 총액 · 빠진 자료 목록은 장부 meta/statusInputs에서 읽는다.
// 계산은 화면과 시험(node)이 같이 쓴다. 부가세는 추정이며 공제 여부는 세무 확인이 필요하다.
(function (root) {
  'use strict';
  const F = root.FinCore || (typeof require !== 'undefined' ? require('./fin-core.js') : null);
  const STORE_DEPOSIT = /매장 (카드 매출|간편결제) 정산/;   // 매장 정산 입금 줄(수수료 뺀 금액)
  const DIRECT_SALE = /주문 대금/;                           // 채널을 거치지 않고 계좌로 받은 주문
  const NOT_DEDUCTIBLE_CATEGORY = new Set([F.OWNER_MEAL, F.OWNER_OUT, '접대(업무추진비)']);
  const PROOF = new Set(['카드', '세금계산서', '현금영수증']);
  const CHANNEL_NAMES = { sixshop: '자사몰', smartstore: '스마트스토어', coupang: '쿠팡', store: '매장(포스)' };
  const sum = (rows, f = e => e.amount) => rows.reduce((a, e) => a + (Number(f(e)) || 0), 0);
  const vatOf = gross => Math.round(gross / 11);

  function liveRows(book) {
    const held = F.pendingTransferIds(book);
    return Object.values(book?.entries || {}).filter(e => e && e.status !== 'void' && !held.has(e.id));
  }
  const isCost = e => e.kind === 'out' && e.category !== F.OWNER_OUT;

  // 결제 취소 · 환불 입금은 받은 달의 지출에서 뺀다(사장님 12/8 '5만원 환불받은거잖아').
  const isRefund = e => e.kind === 'in' && e.category === '환불 받음';

  // 따로 보는 수입: 장부 줄의 incomeGroup 칸(이름은 장부에만 둔다). 달 · 올해 매출과 남은 돈에서 빼고 따로 보인다. 부가세 계산은 건드리지 않는다.
  const groupsOf = list => list.reduce((acc, [name, amount]) => ({ ...acc, [name]: (acc[name] || 0) + amount }), {});

  function monthRow(book, month) {
    const s = F.summarize(book, 'month', new Date(month + '-15T03:00:00Z'));
    const costs = liveRows(book).filter(e => isCost(e) && String(e.date).startsWith(month));
    const bare = costs.filter(e => !PROOF.has(e.evidence) && e.evidence !== '간이영수증');
    const refund = sum(liveRows(book).filter(e => isRefund(e) && String(e.date).startsWith(month))), spend = s.spend - refund;
    // 포스에 찍은 현금은 통장에 안 들어와 장부에 줄이 없다 → 설정 칸 posCash(달마다)를 달 매출에 더한다. 부가세는 포스 총액에 이미 들어 있다.
    const posCash = Number(book?.meta?.statusInputs?.posCash?.[month]) || 0;
    const apart = liveRows(book).filter(e => e.kind === 'in' && e.category === '매출' && e.incomeGroup && String(e.date).startsWith(month));
    const sales = s.sales - sum(apart) + posCash, groups = groupsOf(apart.map(e => [e.incomeGroup, Number(e.amount) || 0]));
    const outsideSales = s.outsideSales - sum(apart.filter(e => e.tag === '외주 매출'));
    return {
      month, sales, groups, posCash, outsideSales, spend, refund, left: sales - s.fee - spend, ownerOut: s.ownerOut,
      top: [...s.byCategory].sort((a, b) => b.amount - a.amount).slice(0, 5),
      noProof: bare.filter(e => e.method !== F.OFFSET_METHOD).length,
      noProofOffset: bare.filter(e => e.method === F.OFFSET_METHOD).length,   // 쿠팡 정산에서 먼저 빠진 비용(계산서는 따로 발급)
      unsorted: costs.filter(e => !e.category).length
    };
  }
  function lastMonths(now, n = 3) {
    const [y, m] = F.kstDate(now).split('-').map(Number);
    return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7));
  }
  // 1/25까지는 지난해 2기, 7/25까지는 올해 1기를 보인다.
  function vatPeriod(now) {
    const today = F.kstDate(now), y = Number(today.slice(0, 4)), md = today.slice(5);
    if (md <= '01-25') return { name: '2기', from: `${y - 1}-07-01`, to: `${y - 1}-12-31`, due: `${y}-01-25` };
    if (md <= '07-25') return { name: '1기', from: `${y}-01-01`, to: `${y}-06-30`, due: `${y}-07-25` };
    return { name: '2기', from: `${y}-07-01`, to: `${y}-12-31`, due: `${y + 1}-01-25` };
  }
  function vatPreview(book, now) {
    const p = vatPeriod(now), input = book?.meta?.statusInputs || {};
    const inside = d => d >= p.from && d <= p.to;
    const rows = liveRows(book).filter(e => inside(e.date));
    const sales = [];
    for (const key of Object.keys(CHANNEL_NAMES)) {
      const months = input.gross?.[key];
      if (!months) continue;
      const amount = sum(Object.entries(months).filter(([m]) => m >= p.from.slice(0, 7) && m <= p.to.slice(0, 7)), x => x[1]);
      sales.push({ label: CHANNEL_NAMES[key], gross: amount, from: input.sources?.[key] || '판매 총액', rough: !!input.rough?.[key] });
    }
    // 포스를 읽은 날 뒤의 매장 판매는 정산 입금액으로 어림한다. 카드 정산은 며칠 늦게 들어와서, 이미 읽은 판매의 입금은 storeDepositAfter 까지 건너뛴다.
    const after = input.storeDepositAfter || input.storePosUntil || '';
    const store = after ? rows.filter(e => e.kind === 'in' && e.category === '매출' && e.date > after && STORE_DEPOSIT.test(e.memo || '')) : [];
    if (store.length) sales.push({ label: '매장(포스 읽은 뒤)', gross: sum(store), from: `정산 입금 ${store.length}건 · 수수료 뺀 금액`, rough: true });
    const directIds = new Set(input.directSaleIds || []);       // 메모에 '주문 대금'이 없는 계좌 주문(장부 줄은 안 고치고 설정에 적음)
    const direct = rows.filter(e => e.kind === 'in' && e.category === '매출' && (DIRECT_SALE.test(e.memo || '') || directIds.has(e.id)));
    if (direct.length) sales.push({ label: '계좌로 직접 받은 주문', gross: sum(direct), from: `장부 ${direct.length}건`, rough: false });
    const outside = rows.filter(e => e.kind === 'in' && e.category === '매출' && e.tag === '외주 매출');
    if (outside.length) sales.push({ label: '외주(용역)', gross: sum(outside), from: `세금계산서 ${outside.length}건 · 장부 입금액`, rough: false });
    // 포스에 안 찍은 현금 판매(장부 표시 '포스 밖') — 포스 총액에 없어서 따로 더한다.
    const offPos = rows.filter(e => e.kind === 'in' && e.category === '매출' && e.tag === '포스 밖');
    if (offPos.length) sales.push({ label: '매장 현금(포스 밖)', gross: sum(offPos), from: `장부 ${offPos.length}건`, rough: false });
    const outSalesVat = sum(sales, x => vatOf(x.gross));

    const extra = Object.values(input.extraInputVat || {}).filter(x => x && inside(x.date));
    const skip = new Set(extra.flatMap(x => x.entryIds || []));
    const proof = rows.filter(e => isCost(e) && PROOF.has(e.evidence) && !NOT_DEDUCTIBLE_CATEGORY.has(e.category)
      && e.vatTreatment !== 'nondeductible' && !skip.has(e.id));
    const buys = [{ label: '카드 · 세금계산서 · 현금영수증 지출 ÷ 11', vat: vatOf(sum(proof)), from: `장부 ${proof.length}건` },
      ...extra.map(x => ({ label: x.label, vat: Number(x.vat) || 0, from: '따로 확인한 세액' }))];
    const refunds = rows.filter(isRefund);
    if (refunds.length) buys.push({ label: '환불 받음 ÷ 11 (빼기)', vat: -vatOf(sum(refunds)), from: `장부 ${refunds.length}건` });
    const inVat = sum(buys, x => x.vat);
    return { ...p, connected: !!input.gross, sales, salesGross: sum(sales, x => x.gross), salesVat: outSalesVat, buys, buyVat: inVat, due_amount: outSalesVat - inVat };
  }
  function yearIncome(book, now) {
    const year = F.kstDate(now).slice(0, 4);
    const months = [...new Set(liveRows(book).map(e => String(e.date).slice(0, 7)).filter(m => m.startsWith(year)))].sort();
    const rows = months.map(m => monthRow(book, m));
    return { year, first: months[0] || '', sales: sum(rows, r => r.sales), groups: groupsOf(rows.flatMap(r => Object.entries(r.groups))), outsideSales: sum(rows, r => r.outsideSales), spend: sum(rows, r => r.spend), left: sum(rows, r => r.left) };
  }
  function build(book, now = new Date()) {
    return {
      asOf: F.kstDate(now), months: lastMonths(now).map(m => monthRow(book, m)), vat: vatPreview(book, now), year: yearIncome(book, now),
      missing: Object.values(book?.meta?.statusInputs?.missing || {}).filter(Boolean), inputsAsOf: book?.meta?.statusInputs?.asOf || ''
    };
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';
  const cell = (n, cls = '') => `<td class="num${n < 0 ? ' minus' : ''}${cls}">${won(n)}</td>`;
  const table = (head, body, cls) => `<div class="cc-wrap"><table class="cc-table ${cls}">${head ? `<thead><tr>${head}</tr></thead>` : ''}<tbody>${body}</tbody></table></div>`;

  function view(book, now = new Date()) {
    const s = build(book, now), v = s.vat, mm = m => `${Number(m.slice(5))}월`;
    const thisMonth = s.asOf.slice(0, 7);
    const line = (label, f) => `<tr><th scope="row">${label}</th>${s.months.map(f).join('')}</tr>`;
    const y = s.year, names = [...new Set([...Object.keys(y.groups), ...s.months.flatMap(m => Object.keys(m.groups))])];
    const months = table(`<th scope="col">구분</th>${s.months.map(m => `<th scope="col">${mm(m.month)}${m.month === thisMonth ? ` <small>~${Number(s.asOf.slice(8))}일</small>` : ''}</th>`).join('')}`,
      line('매출', m => cell(m.sales)) + names.map(n => line(`${esc(n)} 수입`, m => cell(m.groups[n] || 0))).join('') + line('사업 지출', m => cell(m.spend)) + line('남은 돈', m => cell(m.left, ' fs-strong'))
      + line('사장님 인출', m => cell(m.ownerOut)) + line('증빙 없는 지출', m => `<td class="num">${m.noProof}건${m.noProofOffset ? `<small> + 쿠팡 차감 ${m.noProofOffset}</small>` : ''}</td>`), 'fs-months');
    const tops = `<div class="fs-tops">${s.months.map(m => `<div><b>${mm(m.month)} 지출 위 5개</b><ol>${m.top.map(t => `<li><span>${esc(t.category)}</span><span>${won(t.amount)}</span></li>`).join('') || '<li><span>기록 없음</span></li>'}</ol></div>`).join('')}</div>`;
    const dueDay = `${Number(v.due.slice(5, 7))}/${Number(v.due.slice(8))}`;
    const vat = !v.connected ? '<p class="q-empty">채널 판매 총액이 아직 연결되지 않아 부가세를 계산하지 않았어요.</p>'
      : `<p class="fs-due"><span>${v.due_amount < 0 ? '돌려받을 돈(추정)' : '낼 돈(추정)'}</span><strong>${won(Math.abs(v.due_amount))}</strong><em>신고 · 납부 ${dueDay}까지 · 추정 · 세무 확인 필요</em></p>`
      + table('<th scope="col">매출 · 어디서 온 숫자</th><th scope="col">판매 총액</th><th scope="col">세액</th>',
        v.sales.map(x => `<tr><th scope="row">${esc(x.label)}${x.rough ? ' <em class="fs-rough">어림</em>' : ''}<small>${esc(x.from)}</small></th>${cell(x.gross)}${cell(vatOf(x.gross))}</tr>`).join('')
        + `<tr class="glance-total"><th scope="row">매출세액 합</th>${cell(v.salesGross)}${cell(v.salesVat)}</tr>`, 'fs-vat')
      + table('<th scope="col">매입(빼는 세액) · 어디서 온 숫자</th><th scope="col">세액</th>',
        v.buys.map(x => `<tr><th scope="row">${esc(x.label)}<small>${esc(x.from)}</small></th>${cell(x.vat)}</tr>`).join('')
        + `<tr class="glance-total"><th scope="row">매입세액 합</th>${cell(v.buyVat)}</tr>`, 'fs-vat');
    const income = table(`<th scope="col">올해 누적 매출</th><th scope="col">사업 지출</th><th scope="col">남은 돈</th>`, `<tr>${cell(y.sales)}${cell(y.spend)}${cell(y.left, ' fs-strong')}</tr>`, 'fs-year')
      // 올해 따로 보는 수입은 옆 칸이 아니라 아래 줄에(폰에서 표가 넘쳐 '남은 돈'이 잘린다).
      + (names.length ? table('', names.map(n => `<tr><th scope="row">올해 ${esc(n)} 수입<small>위 누적 매출과 따로</small></th>${cell(y.groups[n] || 0)}</tr>`).join(''), 'fs-vat') : '');
    const missing = s.missing.length ? `<div class="fs-missing"><b>아직 빠진 자료 ${s.missing.length}개</b><ul>${s.missing.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
    return `<section class="fin-status-box" aria-label="재무 현황"><h3>재무 현황 <small>${esc(s.asOf)} 장부 기준 · 내 계좌 이동은 뺌</small></h3>${months}`
      + `<small>달 매출은 통장에 들어온 돈(수수료 뺀 금액)과 들어온 날 기준이고, 매장 현금(포스에 찍은 것 · 안 찍은 것)도 더했어요. 남은 돈 = 매출 − 사업 지출(상품 매입 포함). 사업 지출은 환불 받음을 받은 달에서 뺀 값이고, 지출 위 5개는 빼기 전이에요. 사장님 인출은 지출이 아니에요.${names.length ? ` ${names.map(n => `${esc(n)} 수입`).join(' · ')}은 매출 · 남은 돈에 넣지 않고 따로 보여요(부가세 미리 보기에는 들어 있어요).` : ''}</small>${tops}`
      + `<h4>부가세 미리 보기 <small>일반과세자 ${v.name}(${Number(v.from.slice(5, 7))}~${Number(v.to.slice(5, 7))}월)${s.inputsAsOf ? ` · 판매 총액 ${esc(s.inputsAsOf)} 기준` : ''}</small></h4>${vat}`
      + `<h4>소득 현황 <small>${y.year}년 · 종합소득 참고용${y.first ? ` · ${mm(y.first)}부터 장부에 있는 것` : ''}${y.outsideSales ? ` · 외주 ${won(y.outsideSales)} 포함` : ''}</small></h4>${income}${missing}</section>`;
  }

  const api = { build, view, monthRow, vatPreview, vatPeriod, yearIncome, lastMonths };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.FinStatus = api;
})(typeof window !== 'undefined' ? window : globalThis);
