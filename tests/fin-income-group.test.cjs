// 따로 보는 수입: 이름 규칙은 장부 설정(meta/statusInputs/incomeGroups)에만 있고, 여기는 가짜 이름만 쓴다.
const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../src/fin-core.js'), S = require('../src/fin-status.js');
const NOW = new Date('2026-11-20T03:00:00Z');
const meta = { statusInputs: { incomeGroups: [{ match: '가짜회사', group: '가짜회사' }], posCash: { '2026-11': 5000 }, gross: { sixshop: { '2026-11': 110000 } } } };
const row = (id, o) => F.normEntry({ id, date: '2026-11-17', method: '토스이체', kind: 'in', category: '매출', amount: 1000, ...o }, NOW);
const book = (rows, m = meta) => ({ entries: Object.fromEntries(rows.map(r => [r.id, r])), meta: m });
const base = [row('a', { amount: 100000 }), row('c', { kind: 'out', category: '소모품', amount: 11000 })];

test('요약(맨 위 · 홈 · 빠른 기록) 매출 = 현황판 매출 · 따로 수입 · 부가세 · 돈 흐름은 그대로', () => {
  const g = row('g', { amount: 330000, tag: '외주 매출', incomeGroup: '가짜회사' });
  const s = F.summarize(book([...base, g]), 'month', NOW), m = S.monthRow(book([...base, g]), '2026-11');
  assert.deepEqual([s.sales, s.groups, s.outsideSales, s.net], [105000, { '가짜회사': 330000 }, 0, 94000]);
  assert.deepEqual([m.sales, m.groups, m.left], [s.sales, s.groups, s.net]);
  const plain = F.summarize(book([...base, row('g', { amount: 330000, tag: '외주 매출' })], {}), 'month', NOW);
  assert.deepEqual([s.vat, s.vatSales, s.cashFlow, s.inflow], [plain.vat, plain.vatSales, plain.cashFlow, plain.inflow]);
  assert.match(F.flowNote(s), /따로 보는 수입 330,000원/);
  assert.match(F.flowNote(s), /포스에 찍은 현금 5,000원/);
});
test('오늘 보기에는 달 단위 포스 현금을 넣지 않는다', () => {
  assert.equal(F.summarize(book([row('a', { date: '2026-11-20' })]), 'today', NOW).sales, 1000);
});
test('표시가 없는 줄도 거래처 · 메모 · AI에게 쓴 말에 이름이 있으면 따로(AI 분류 · 가져오기 · PC 기록)', () => {
  const rows = [row('v', { vendor: '(주)가짜회사' }), row('m', { memo: '가짜회사 일한 값' }), row('n', { ai: { status: 'applied', note: '가짜회사에서 받은 돈' } }), row('x', { vendor: '다른곳' }),
    row('o', { kind: 'out', category: '기타', vendor: '가짜회사' }), row('f', { category: '자금 충전', memo: '가짜회사' })];
  const s = F.summarize(book(rows), 'month', NOW);
  assert.deepEqual([s.groups, s.sales], [{ '가짜회사': 3000 }, 6000]);
});
test('통장 알림: 보낸 쪽 이름이 맞는 입금에만 표시', () => {
  const alert = (who, dir = '입금') => ({ id: 'tb_1795000000000', src: 'tossbank', ts: 1795000000000, big: `개인사업자 통장\n${dir} 12,300원\n${who}\n잔액 1원` });
  assert.equal(F.draftFromAlert(alert('가짜회사'), [], NOW, meta).incomeGroup, '가짜회사');
  assert.equal(F.draftFromAlert(alert('다른사람'), [], NOW, meta).incomeGroup, undefined);
  assert.equal(F.draftFromAlert(alert('가짜회사', '출금'), [], NOW, meta).incomeGroup, undefined);
  assert.equal(F.draftFromAlert(alert('가짜회사'), [], NOW).incomeGroup, undefined);
});
test('직접 확인하는 은행 알림도 표시를 이어 준다', () => {
  const item = { id: 'tb_1795000000000', src: 'tossbank', ts: 1795000000000, review: true, big: '개인사업자 가짜회사 12,300원 입금' };
  const r = F.bankReview(item, NOW, meta);
  assert.equal(r.incomeGroup, '가짜회사');
  assert.equal(F.confirmedBankReview(item.id, r, { direction: 'in', amount: 12300 }, NOW).incomeGroup, '가짜회사');
  assert.equal(F.confirmedBankReview(item.id, r, { direction: 'out', amount: 12300 }, NOW).incomeGroup, undefined);
});
test('수기 입력: 저장할 때 표시 · 다른 입금과 나간 돈에는 안 붙음', () => {
  assert.equal(F.stampIncomeGroup(row('v', { vendor: '가짜회사' }), meta).incomeGroup, '가짜회사');
  assert.ok(!('incomeGroup' in F.stampIncomeGroup(row('x', { vendor: '다른곳' }), meta)));
  assert.ok(!('incomeGroup' in F.stampIncomeGroup(row('o', { kind: 'out', category: '기타', vendor: '가짜회사' }), meta)));
});
test('장부 저장 모듈(메모리 장부): 알림 수집 · 직접 확인 · 수기 입력 저장까지 표시가 남고 다른 입금엔 안 붙음', async () => {
  const fs = require('node:fs');
  const url = src => 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
  const source = fs.readFileSync(require.resolve('../src/fin-hub.js'), 'utf8')
    .replace("import { dbUrl } from './fbauth.js?v=access20261028';", "const dbUrl=()=>{throw Error('Network forbidden in test')};")
    .replace("'./fin-classify.js?v=undo-20261027'", JSON.stringify(url(fs.readFileSync(require.resolve('../src/fin-classify.js'), 'utf8'))));
  const ts = 1795000000000, big = (who, won) => `개인사업자 통장\n입금 ${won}원\n${who}\n잔액 1원`;
  const data = { entries: {}, meta: structuredClone(meta), sales: {}, __inbox: { k: {
    ['tb_' + ts]: { src: 'tossbank', ts, big: big('가짜회사', '12,300') },
    ['tb_' + (ts + 600000)]: { src: 'tossbank', ts: ts + 600000, big: big('다른사람', '45,600') },
    ['tb_' + (ts + 1200000)]: { src: 'tossbank', ts: ts + 1200000, review: true, big: '개인사업자 가짜회사 7,800원 입금' } } } };
  global.window = { FinCore: F, __MMT_TEST_FIN__: data };
  const { openFinStore } = await import(url(source)); const store = openFinStore();
  try {
    await store.load(); await store.processInbox();
    assert.equal(data.entries['al_tb_' + ts].incomeGroup, '가짜회사');
    assert.equal(data.entries['al_tb_' + (ts + 600000)].incomeGroup, undefined);
    await store.confirmBankReview('tb_' + (ts + 1200000), { direction: 'in', amount: 7800 });
    assert.equal(data.entries['al_tb_' + (ts + 1200000)].incomeGroup, '가짜회사');
    await store.add(row('hand', { vendor: '가짜회사' })); await store.add(row('other', { vendor: '다른곳', amount: 2000 }));
    assert.equal(data.entries.hand.incomeGroup, '가짜회사');
    assert.equal(data.entries.other.incomeGroup, undefined);
    // AI 분류: 알림 줄에 분류만 붙어도(표시는 그대로) 따로 셈
    await store.setCategory('al_tb_' + ts, '매출');
    assert.equal(data.entries['al_tb_' + ts].incomeGroup, '가짜회사');
  } finally { store.close(); delete global.window; }
});
