export default function finance(ctx){
  const {C,data,state,esc,won,money,badge,head,metric,link,btn,filters,finTabs,rowsTable,byDate,visible,accountName}=ctx;
  const query=new URLSearchParams(location.search);
  if(query.get('expense-structure')==='1'&&query.get('expense-summary')!=='1'){
    return head('장부 지출 구조','분류별 지출과 확인할 금액만 보여요. 거래를 수정하거나 저장하지 않아요.',' <a class="inline-link" href="finance.html">기존 재무 화면</a>')+
     '<section class="panel" id="fin-hub-panel" aria-label="공용 장부 지출 구조"></section>';
  }
  if(query.get('expense-summary')==='1'){
    return head('기간 장부 지출','기간 합계만 보여요. 기록을 수정하거나 저장하지 않아요.',' <a class="inline-link" href="finance.html">재무 현황</a>')+
      '<section class="panel" id="fin-hub-panel" aria-label="공용 장부 기간 합계"></section>';
  }
  const s=C.financeSummary(data,state.month);
  const purchases=C.active(C.purchases(data)).filter(p=>!state.month||(p.date||p.receivedAt||'').startsWith(state.month));
  const sales=C.active(data.finance.channelTransactions).filter(r=>!state.month||r.date?.startsWith(state.month));
  const complete=purchases.filter(p=>C.purchaseCost(p).complete),unknown=purchases.length-complete.length;
  const invoiced=sales.filter(r=>r.supplyAmount!=null&&r.vatAmount!=null&&r.invoiceNumber);
  const channels=[...new Set(sales.map(r=>r.channel||'미지정'))].map(name=>({name,amount:C.sum(sales.filter(r=>(r.channel||'미지정')===name),'salesGross')})).sort((a,b)=>b.amount-a.amount);
  const max=Math.max(1,...channels.map(r=>Math.abs(r.amount)));
  // 장부는 하나(검수 기준 3): 맨 위 숫자 · 할 일은 공용 장부(fin-panel.js). 이 PC 브라우저의 옛 장부는 아래 접힌 칸에만 둔다.
  // '옛 기록' 탭(#legacy)으로 오면 펼친다. 옛 통장 기록(이 PC)도 여기서 읽기만 한다 — 새 입력은 위 공용 장부로(총괄 #15)
  const legacyOpen=location.hash==='#legacy'||location.hash==='#legacy-bank'||state.attention==='pending'||(()=>{try{return sessionStorage.getItem('mmt-fin-legacy-open')==='1';}catch{return false;}})();
  const bankRows=byDate(visible(data.bankTransactions||[])).filter(r=>!state.month||r.date?.startsWith(state.month));
  return head('재무 장부','지출 분류와 확인할 금액을 먼저 보고, 거래와 기존 통계는 아래에서 보세요.',' <a class="inline-link" href="quick.html">폰 빠른 장부 <span aria-hidden="true">↗</span></a>')+finTabs()+
    // 이번 달 요약 · 수기 입력 · 확인 필요(공용 장부) — fin-panel.js가 이 자리에 붙는다
    `<section class="panel" id="fin-hub-panel" aria-label="이번 달 장부 · 수기 입력"></section>`+
    `<details class="legacy-ledger" id="legacy"${legacyOpen?' open':''}><summary><b>옛 기록(10/03 이전 · 이 PC만)</b><small>2025-12 ~ 2026-09 기록 · 이 PC 브라우저에만 있음 · 읽기 전용 · 위 공용 장부와 따로 계산</small></summary>`+
    `<div class="toolbar"><div class="filters"><label>조회 월 <input type="month" id="month" aria-label="조회 월" data-filter="month" value="${esc(state.month)}"></label>${state.month?btn('전체 기간','clear-month',{},'text'):badge('전체 기록 기준')}</div></div>`+
    `<div class="metrics">${metric('기록된 매출',s.salesGross,'원','부가세 포함 · '+s.salesCount+'건')}${metric('매출 정산 예정액',s.expected,'원','판매 수수료 반영 · 실제 수금과 별도')}${metric('확인된 매입 결제액',C.sum(purchases,p=>C.purchaseCost(p).known),'원','미확인 항목 제외 · '+unknown+'건 원가 확인 필요')}${metric('맞춘 매출 중 덜 들어온 돈',s.receivable,'원','통장 입금과 안 맞춘 '+s.unlinked+'건은 따로 확인')}</div>`+
    `<div class="grid2"><section class="panel"><div class="panelhead"><h2>채널별 매출</h2></div><div class="panelbody">${channels.length?channels.map(c=>`<div class="channel-row"><div><b>${esc(c.name)}</b><strong class="${c.amount<0?'minus':'plus'}">${money(c.amount)}</strong></div><div class="bar-track"><span style="width:${Math.abs(c.amount)/max*100}%"></span></div></div>`).join(''):'<div class="empty">매출을 등록하면 채널별로 모아 보여드려요.</div>'}${link('sales','판매 기록으로 이동')}</div></section><section class="panel"><div class="panelhead"><h2>마감 전 확인</h2>${badge('확인 필요','amber')}</div><div class="panelbody"><a class="check-row" href="sales.html?attention=unlinked"><span><b>정산 들어왔나 확인</b><small>통장 입금과 매출 기록 맞추기</small></span><strong>${s.unlinked}<em>건 ↗</em></strong></a><a class="check-row" href="purchases.html?attention=cost"><span><b>매입 원가 미확정</b><small>구매·배송·통관 금액 확인</small></span><strong>${unknown}<em>건 ↗</em></strong></a><a class="check-row" href="#legacy-bank"><span><b>자금 분류 확인</b><small>옛 통장 입출금의 용도(아래 옛 통장 기록)</small></span><strong>${s.pending}<em>건 ↓</em></strong></a></div></section></div>`+
    `<div class="grid2"><section class="panel"><div class="panelhead"><h2>세금계산서 기록</h2>${badge('입력된 증빙 기준')}</div><div class="panelbody"><div class="mini-row"><span>공급가액</span><strong>${money(C.sum(invoiced,'supplyAmount'))}</strong></div><div class="mini-row"><span>부가세</span><strong class="accent-orange">${money(C.sum(invoiced,'vatAmount'))}</strong></div><p>승인번호·공급가액·부가세가 모두 입력된 ${invoiced.length}건 기준입니다. 실제 발행·신고 결과는 증빙과 확인하세요.</p>${link('sales','매출 증빙 입력하기')}</div></section><section class="panel"><div class="panelhead"><h2>원가 확인 범위</h2>${badge('구매팀 연결')}</div><div class="panelbody"><div class="mini-row"><span>금액이 모두 확인된 매입</span><strong>${complete.length}건</strong></div><div class="mini-row"><span>위 매입의 공제 부가세 제외 원가</span><strong>${money(C.sum(complete,p=>C.purchaseCost(p).net))}</strong></div><p>매입 원가는 판매된 상품의 원가와 다릅니다. 재고와 판매 원가가 연결되기 전에는 순이익으로 계산하지 않습니다.</p>${link('purchases','매입·원가 확인하기')}</div></section></div>`+
    // 옛 '통장' 탭의 기록(이 PC 브라우저) — 읽기만. 수정 · 새 거래 등록 · CSV 가져오기 버튼은 두지 않는다.
    `<section class="panel" id="legacy-bank"><div class="panelhead"><h2>옛 통장 기록</h2>${badge('읽기 전용')}</div>`+
    rowsTable(['날짜','계좌','거래 내용','분류','#입금','#출금'],bankRows,r=>`<tr><td class="date">${esc(r.date)}</td><td>${esc(accountName(r.accountLabel||r.account))}</td><td class="maincell"><b>${esc(r.description)}</b><span class="sub">${esc(r.memo||r.sourceFile||'직접 입력')}</span></td><td>${badge(C.bankCategory(r),C.bankCategory(r).includes('확인')?'amber':'')}${r.voided?badge('취소','red'):''}</td><td class="num plus">${r.direction==='입금'?money(r.amount):'—'}</td><td class="num minus">${r.direction==='출금'?money(r.amount):'—'}</td></tr>`)+
    `</section></details>`;
}
