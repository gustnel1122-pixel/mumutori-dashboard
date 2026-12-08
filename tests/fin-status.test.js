// 재무 현황판 계산 시험 — 가짜 금액만. 실행: node --test tests/fin-status.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const F=require('../src/fin-core.js');
const S=require('../src/fin-status.js');
const NOW=new Date('2026-12-08T09:00:00Z');
let n=0;
const e=(o={})=>F.normEntry({id:'t'+(++n),amount:11000,method:'현대카드',category:'소모품',date:'2026-11-02',...o},NOW);
const book=(rows,statusInputs)=>({entries:Object.fromEntries(rows.map(r=>[r.id,r])),sales:{},meta:statusInputs?{statusInputs}:{}});

test('달마다: 매출 − 지출 = 남은 돈 · 사장님 인출과 계좌 이동은 지출 아님 · 증빙 없는 지출 수',()=>{
  const b=book([
    e({kind:'in',category:'매출',method:'토스이체',amount:100000}),
    e({amount:30000}),
    e({amount:5000,method:'토스이체',category:'배송비'}),
    e({amount:2000,method:F.OFFSET_METHOD,category:'광고비'}),
    e({amount:40000,method:'토스이체',category:F.OWNER_OUT}),
    e({kind:'move',amount:70000,method:'토스이체'}),
    e({amount:999,status:'void'}),
  ]);
  const m=S.monthRow(b,'2026-11');
  assert.deepEqual([m.sales,m.spend,m.left,m.ownerOut,m.noProof,m.noProofOffset],[100000,37000,63000,40000,1,1]);
  assert.deepEqual(m.top.map(t=>t.category),['소모품','배송비','광고비']);
});
test('최근 세 달 · 부가세 기간과 기한',()=>{
  assert.deepEqual(S.lastMonths(NOW),['2026-10','2026-11','2026-12']);
  assert.deepEqual(S.lastMonths(new Date('2027-01-10T00:00:00Z')),['2026-11','2026-12','2027-01']);
  assert.equal(S.vatPeriod(NOW).due,'2027-01-25');
  assert.equal(S.vatPeriod(new Date('2027-01-20T00:00:00Z')).from,'2026-07-01');
  assert.equal(S.vatPeriod(new Date('2027-02-01T00:00:00Z')).name,'1기');
});
test('부가세: 총액 ÷ 11 · 외주 · 포스 뒤 매장 정산만 어림 · 증빙 있는 매입만 · 따로 확인한 수입 세액은 두 번 안 셈',()=>{
  const imp=e({id:'imp',amount:220000,category:'매입'});
  const rows=[
    e({kind:'in',category:'매출',method:'토스이체',amount:330000,tag:'외주 매출'}),
    e({kind:'in',category:'매출',method:'토스이체',amount:5500,date:'2026-11-20',memo:'매장 카드 매출 정산'}),   // 포스 숫자에 이미 있음
    e({kind:'in',category:'매출',method:'토스이체',amount:22000,date:'2026-12-01',memo:'매장 간편결제 정산'}),
    e({kind:'in',category:'매출',method:'카뱅이체',amount:999999,date:'2026-12-01',memo:'토스페이먼츠 정산'}),   // 자사몰 총액에 이미 있음
    e({amount:110000}), e({amount:11000,evidence:'없음'}), e({amount:22000,category:F.OWNER_MEAL}),
    e({amount:33000,vatTreatment:'nondeductible'}), imp, e({amount:44000,date:'2026-06-30'}),
  ];
  const v=S.vatPreview(book(rows,{gross:{sixshop:{'2026-06':99000,'2026-12':110000},store:{'2026-11':55000}},storePosUntil:'2026-11-26',
    extraInputVat:{a:{label:'수입 부가세',vat:7000,date:'2026-10-22',entryIds:['imp']}}}),NOW);
  assert.equal(v.salesVat,10000+5000+2000+30000);
  assert.equal(v.buyVat,10000+7000);
  assert.equal(v.due_amount,v.salesVat-v.buyVat);
  assert.deepEqual(v.sales.filter(x=>x.rough).map(x=>x.gross),[22000]);
});
test('화면: 총액 자료가 없으면 부가세를 계산하지 않고, 글자는 이스케이프',()=>{
  const html=S.view(book([e()]),NOW);
  assert.match(html,/연결되지 않아/);
  const x=S.view(book([e()],{gross:{},missing:['<img src=x>']}),NOW);
  assert.ok(!x.includes('<img')&&x.includes('추정 · 세무 확인 필요')&&x.includes('1/25'));
});
test('환불 받음은 받은 달 사업 지출 · 남은 돈 · 매입세액에서 뺀다 (다른 입금은 안 뺌 · 취소한 줄은 안 셈)',()=>{
  const b=book([
    e({kind:'in',category:'매출',method:'토스이체',amount:100000}),
    e({amount:66000,category:'차량'}),
    e({kind:'in',category:'환불 받음',method:'카뱅이체',amount:22000}),
    e({kind:'in',category:'기타 수입',method:'카뱅이체',amount:5000}),
    e({kind:'in',category:'환불 받음',method:'카뱅이체',amount:999,status:'void'}),
    e({kind:'in',category:'환불 받음',method:'카뱅이체',amount:11000,date:'2026-12-01'}),
  ],{gross:{}});
  const m=S.monthRow(b,'2026-11');
  assert.deepEqual([m.spend,m.refund,m.left],[44000,22000,56000]);
  assert.deepEqual([S.monthRow(b,'2026-12').spend,S.monthRow(b,'2026-12').left],[-11000,11000]);
  const v=S.vatPreview(b,NOW);
  assert.equal(v.buyVat,6000-3000);
  assert.equal(v.due_amount,v.salesVat-3000);
  assert.deepEqual([S.yearIncome(b,NOW).spend,S.yearIncome(b,NOW).left],[33000,67000]);
  assert.match(S.view(b,NOW),/환불 받음/);
});
test('포스로 읽은 날 뒤 늦게 들어온 정산(이미 판 것)은 다시 안 셈 — storeDepositAfter 뒤 입금만',()=>{
  const row=(date,amount)=>e({kind:'in',category:'매출',method:'토스이체',amount,date,memo:'매장 카드 매출 정산'});
  const b=book([row('2026-12-09',11000),row('2026-12-11',22000),row('2026-12-14',33000)],
    {gross:{store:{'2026-12':55000}},storePosUntil:'2026-12-08',storeDepositAfter:'2026-12-11'});
  const v=S.vatPreview(b,new Date('2026-12-20T00:00:00Z'));
  assert.deepEqual(v.sales.map(x=>x.gross),[55000,33000]);
});
test('포스 밖 현금 줄은 부가세 판매 총액에 넣고, 포스 현금(설정 posCash)은 달 매출에만 더한다 — 두 번 안 셈',()=>{
  const b=book([
    e({kind:'in',category:'매출',method:'현금',amount:11000,tag:'포스 밖'}),
    e({kind:'in',category:'매출',method:'현금',amount:99000,tag:'포스 밖',status:'void'}),
    e({kind:'in',category:'매출',method:'토스이체',amount:100000}),
  ],{gross:{store:{'2026-11':55000}},posCash:{'2026-11':22000,'2026-12':5500}});
  const m=S.monthRow(b,'2026-11');
  assert.deepEqual([m.sales,m.posCash,m.left],[133000,22000,133000]);
  assert.deepEqual([S.monthRow(b,'2026-12').sales,S.monthRow(b,'2026-12').left],[5500,5500]);
  const v=S.vatPreview(b,NOW);
  assert.deepEqual(v.sales.map(x=>x.gross),[55000,11000]);
  assert.equal(v.salesVat,5000+1000);
  assert.equal(S.yearIncome(b,NOW).sales,133000);
});
test('메모에 주문 대금이 없는 계좌 주문은 설정 directSaleIds에 적으면 판매 총액에 넣고, 같은 줄을 두 번 세지 않는다',()=>{
  const a=e({kind:'in',category:'매출',method:'토스이체',amount:22000,memo:'가족 주문'});
  const c=e({kind:'in',category:'매출',method:'토스이체',amount:11000,memo:'주문 대금'});
  const d=e({kind:'in',category:'매출',method:'토스이체',amount:99000,memo:'가족 주문'});
  const v=S.vatPreview(book([a,c,d],{gross:{store:{'2026-11':55000}},directSaleIds:[a.id,c.id]}),NOW);
  assert.deepEqual(v.sales.map(x=>x.gross),[55000,33000]);
});
test('따로 보는 수입(incomeGroup): 달 · 올해 매출과 남은 돈에서 빼고 따로 · 부가세는 그대로',()=>{
  const rows=[
    e({kind:'in',category:'매출',method:'토스이체',amount:100000}),
    e({id:'grp',kind:'in',category:'매출',method:'토스이체',amount:330000,tag:'외주 매출',evidence:'세금계산서'}),
    e({amount:11000}),
  ];
  const inputs={gross:{sixshop:{'2026-11':110000}}};
  const plain=S.build(book(rows,inputs),NOW);
  const marked=S.build(book(rows.map(r=>r.id==='grp'?{...r,incomeGroup:'가짜<곳>'}:r),inputs),NOW);
  const m=marked.months.find(x=>x.month==='2026-11');
  assert.deepEqual([m.sales,m.outsideSales,m.left,m.groups],[100000,0,89000,{'가짜<곳>':330000}]);
  assert.deepEqual([marked.year.sales,marked.year.left,marked.year.groups],[100000,89000,{'가짜<곳>':330000}]);
  assert.deepEqual(marked.vat,plain.vat);
  const html=S.view(book(rows.map(r=>r.id==='grp'?{...r,incomeGroup:'가짜<곳>'}:r),inputs),NOW);
  assert.ok(html.includes('가짜&lt;곳&gt; 수입')&&!html.includes('가짜<곳>'));
  assert.ok(html.includes('올해 가짜&lt;곳&gt; 수입'));
  assert.ok(!S.view(book(rows,inputs),NOW).includes('위 누적 매출과 따로'));
});
