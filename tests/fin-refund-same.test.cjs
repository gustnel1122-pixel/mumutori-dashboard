// 환불 받음: 맨 위 · 홈 · 빠른 기록(summarize)의 지출 · 남은 돈 = 재무 현황. 매출 · 부가세 · 돈 흐름은 그대로.
const test = require('node:test'), assert = require('node:assert/strict');
const F = require('../src/fin-core.js'), S = require('../src/fin-status.js');
const NOW = new Date('2026-11-20T03:00:00Z');
const row = (id, o) => F.normEntry({ id, date: '2026-11-17', method: '토스이체', kind: 'out', category: '소모품', amount: 1000, ...o }, NOW);
const book = rows => ({ entries: Object.fromEntries(rows.map(r => [r.id, r])), meta: {} });
const base = [row('s', { kind: 'in', category: '매출', amount: 100000 }), row('a', { amount: 30000 }), row('o', { kind: 'in', category: '기타 수입', amount: 700 })];
const back = row('r', { kind: 'in', category: '환불 받음', amount: 11000 });

test('환불 받음 줄은 지출에서 빠지고 세 화면 = 현황판', () => {
  const s = F.summarize(book([...base, back]), 'month', NOW), m = S.monthRow(book([...base, back]), '2026-11');
  assert.deepEqual([s.sales, s.spend, s.refund, s.net], [100000, 19000, 11000, 81000]);
  assert.deepEqual([m.sales, m.spend, m.refund, m.left], [s.sales, s.spend, s.refund, s.net]);
});
test('부가세 · 돈 흐름은 그대로, 흐름 설명은 환불을 두 번 세지 않음', () => {
  const s = F.summarize(book([...base, back]), 'month', NOW);
  const plain = F.summarize(book([...base, row('r', { kind: 'in', category: '기타 수입', amount: 11000 })]), 'month', NOW);
  assert.deepEqual([s.vat, s.vatSales, s.vatDeductible, s.cashFlow, s.inflow], [plain.vat, plain.vatSales, plain.vatDeductible, plain.cashFlow, plain.inflow]);
  assert.equal(s.otherIn, 700);
  assert.equal(s.sales - s.spend + s.otherIn - s.walletNet - s.ownerOut, s.cashFlow);
});
test('오늘 보기도 같은 규칙 · 다른 날 환불은 안 뺌 · 취소한 환불 줄은 안 뺌', () => {
  const rows = [row('a', { date: '2026-11-20', amount: 5000 }), back, row('v', { date: '2026-11-20', kind: 'in', category: '환불 받음', amount: 900, status: 'void' })];
  assert.equal(F.summarize(book(rows), 'today', NOW).spend, 5000);
});
