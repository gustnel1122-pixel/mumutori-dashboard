import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLines, planBulk, bulkEntry, applyBulkRow, onlineTarget } from '../src/stock-bulk-core.mjs';

// 가짜 상품홈(시험용) — 실제 숫자 아님
const catalog = new Map([
  ['0', { id: 'p-potato', name: '감자 동전지갑', stock: 20, sale: { barcode: '8800000000011' } }],
  ['1', { id: 'p-bear', name: '무서운 북극곰', stock: 9 }],
  ['2', { id: 'p-goose1', name: '거위 키링', stock: 3 }],
  ['3', { id: 'p-goose2', name: '거위 키링', stock: 4 }],
  ['4', { id: 'p-squish', name: '카피바라 말랑이 1+1', stock: 30 }],
  ['5', { id: 'p-boot', name: '장화 연필꽂이 레드', stock: 2 }],
  ['6', { id: 'p-store', name: '빨간 딸기 동전지갑', stock: 1 }],
]);
const pairs = { 'p-potato': { sixshop: true, smartstore: true, rule: 'minus5' }, 'p-bear': { sixshop: true, smartstore: false, rule: 'minus5' },
  'p-squish': { sixshop: true, smartstore: true, rule: 'half' } };

test('공백 · 탭(엑셀 두 칸) · 바코드 줄을 읽고 수량 없는 줄은 오류로 남긴다', () => {
  const lines = parseLines('감자 동전지갑 12\n무서운 북극곰\t7\n\n8800000000011 3\n그냥 글');
  assert.deepEqual(lines.map(item => [item.line, item.label, item.quantity]), [
    [1, '감자 동전지갑', 12], [2, '무서운 북극곰', 7], [4, '8800000000011', 3], [5, '그냥 글', null]]);
  assert.ok(lines[3].error);
});

test('미리보기: 확실한 줄만 적용 가능, 이름 못 찾음 · 두 상품 · 관리 안 함 · 같은 상품 두 줄은 빨강', () => {
  const plan = planBulk('감자동전지갑 12\n북극곰 7\n거위 키링 5\n없는상품 1\n장화 연필꽂이 레드 2\n딸기 동전지갑 4', catalog, pairs, ['장화 연필꽂이']);
  const view = plan.map(item => [item.line, item.ok, item.name ?? null]);
  assert.deepEqual(view, [[1, true, '감자 동전지갑'], [2, true, '무서운 북극곰'], [3, false, null], [4, false, null], [5, false, null], [6, true, '빨간 딸기 동전지갑']]);
  assert.equal(plan[0].before, 20); assert.equal(plan[0].after, 12);
  assert.equal(plan[0].sixshop, 7); assert.equal(plan[0].smartstore, 7);
  assert.equal(plan[1].smartstore, null);
  assert.equal(plan[5].online, false);
  assert.match(plan[2].reason, /두 개 이상/);
  const dup = planBulk('감자 동전지갑 3\n8800000000011 4', catalog, pairs);
  assert.deepEqual(dup.map(item => item.ok), [false, false]);
});

test('식스샵 목표 = 상품홈 − 5(1+1은 반)', () => {
  assert.equal(onlineTarget(12, 'minus5'), 7);
  assert.equal(onlineTarget(3, 'minus5'), 0);
  assert.equal(onlineTarget(178, 'half'), 86);
  assert.equal(planBulk('카피바라 말랑이 1+1 25', catalog, pairs)[0].sixshop, 10);
});

test('적용: 재고를 센 숫자로 바꾸고 실사 이력(누가 · 언제)을 한 줄 남기며 같은 기록은 두 번 안 들어간다', () => {
  const [item] = planBulk('감자 동전지갑 12', catalog, pairs);
  const now = new Date('2026-12-12T03:00:00Z');
  const entry = bulkEntry(item, { email: 'tester@example.com', name: '시험' }, now, 'bulk-count:test-1');
  const row = { id: 'p-potato', name: '감자 동전지갑', stock: 20, lotHistory: [{ eventType: 'receipt', at: '2026-12-01T00:00:00Z' }] };
  const saved = applyBulkRow(row, entry);
  assert.equal(saved.stock, 12);
  const last = saved.lotHistory.at(-1);
  assert.equal(last.eventType, 'physical_count');
  assert.equal(last.stockBefore, 20); assert.equal(last.stockAfter, 12); assert.equal(last.stockDelta, -8);
  assert.equal(last.by, 'tester@example.com'); assert.equal(last.reason, '매장 실사'); assert.equal(last.source, 'bulk-count');
  assert.equal(applyBulkRow(saved, entry), saved);
  assert.equal(row.stock, 20);
});
