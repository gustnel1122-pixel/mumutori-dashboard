import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCount, countsOnDay, koreaMinute, manualSale, saveCountEntry, saveManualSale } from '../src/stock-count-core.mjs';

const now = new Date('2026-12-02T07:00:00Z');
const countedAt = '2026-12-02T12:37';
const before = { countedAt, packingStage: 'before-packing', shelfCount: 13, reserved: 2, salesAfter: 0, unitsPerSale: 1 };

test('포장 전 확보와 포장 후 선반 실사가 같은 온라인 목표를 낸다', () => {
  const first = calculateCount(before, now);
  const last = calculateCount({ ...before, packingStage: 'after-packing', shelfCount: 11, reserved: 0 }, now);
  assert.equal(first.available, 11);
  assert.equal(first.target, 6);
  assert.equal(last.available, first.available);
  assert.equal(last.target, first.target);
  assert.equal(first.countedAt, '2026-12-02T03:37:00.000Z');
});

test('실사 이후 판매와 남은 주문을 빼고 1+1 판매 단위를 적용한다', () => {
  const count = calculateCount({ ...before, shelfCount: 189, reserved: 2, salesAfter: 1, unitsPerSale: 2, onlineCount: 94 }, now);
  assert.deepEqual([count.available, count.target, count.onlineCount], [186, 90, 94]);
});

test('부족 수량을 남기고 판매 가능 및 식스샵 목표는 0에서 멈춘다', () => {
  const count = calculateCount({ ...before, shelfCount: 1, reserved: 2, salesAfter: 1 }, now);
  assert.deepEqual([count.available, count.target, count.shortage], [0, 0, 2]);
});

test('미확인 수량을 0으로 읽거나 잘못된 시각을 저장하지 않는다', () => {
  assert.throws(() => calculateCount({ ...before, reserved: '' }, now), /미포장 주문/);
  assert.throws(() => calculateCount({ ...before, countedAt: '2026-02-30T12:00' }, now), /날짜/);
  assert.throws(() => calculateCount({ ...before, countedAt: '2026-12-02T16:01' }, now), /날짜/);
  assert.equal(koreaMinute(new Date('2026-12-01T15:00:00Z')), '2026-12-02T00:00');
});

test('포장 확인 대기에는 관측한 실사 수량만 남기고 목표를 계산하지 않는다', () => {
  const result = calculateCount({ ...before, packingStage: 'unconfirmed', reserved: '', salesAfter: '' }, now);
  assert.deepEqual(result, { countedAt: '2026-12-02T03:37:00.000Z', packingStage: 'unconfirmed', shelfCount: 13 });
  const draft = saveCountEntry({ id: 'test-sku', stock: 17 }, { ...result, eventId: 'draft' });
  const closed = saveCountEntry(draft, { ...calculateCount(before, now), eventId: 'confirmed' });
  assert.equal(countsOnDay(draft, '2026-12-02')[0].eventId, 'draft');
  assert.deepEqual(countsOnDay(closed, '2026-12-02').map(x => x.eventId), ['confirmed']);
  assert.equal(closed.lotHistory.length, 2);
});

test('기존 상품 정보와 이력을 보존하고 같은 저장 요청은 한 번만 추가한다', () => {
  const old = { eventType: 'physical_count', countedAt: '2026-12-02T00:00:00Z', stockAfter: 17 };
  const row = { id: 'test-sku', stock: 17, meta: { sample: true }, lotHistory: { 2: old } };
  const entry = { ...calculateCount(before, now), eventId: 'one' };
  const saved = saveCountEntry(row, entry);
  assert.equal(saved.stock, 17);
  assert.equal(saved.meta, row.meta);
  assert.equal(saved.lotHistory[2], old);
  assert.equal(saved.lotHistory[3].eventType, 'closing_count_record');
  assert.equal(saveCountEntry(saved, entry), saved);
  assert.deepEqual(countsOnDay(saved, '2026-12-02').map(x => x.eventType), ['closing_count_record', 'physical_count']);
  assert.deepEqual(countsOnDay(saved, '2026-12-01'), []);
});

test('실사 재고 반영은 이력과 함께 한 번만 저장하고 더 최근 판매를 보호한다', () => {
  const counted = calculateCount(before, now);
  const entry = { ...counted, eventId: 'inventory-one', applyStock: true };
  const row = { stock: 16, lotHistory: [] };
  const next = saveCountEntry(row, entry);
  assert.equal(next.stock, 11);
  assert.equal(next.lotHistory[0].eventType, 'physical_count');
  assert.equal(next.lotHistory[0].stockDelta, -5);
  assert.equal(saveCountEntry(next, entry), next);
  assert.throws(() => saveCountEntry({ ...row, lotHistory: [
    { stockApplied: true, at: '2026-12-02T04:00:00Z' },
  ] }, entry), /이후에 재고가 변경/);
  assert.throws(() => saveCountEntry(row, { ...entry, salesAfter: 1 }), /다시 세어/);
});

test('POS 미등록 판매는 한 번 차감하고 이미 실사에 포함된 판매는 이력만 남긴다', () => {
  const applied = { eventType: 'physical_count', countedAt: countedAt + ':00+09:00', stockApplied: true };
  const row = { stock: 10, lotHistory: [applied] };
  const sale = { ...manualSale({ payment: 'cash', quantity: '2', saleAt: '2026-12-02T13:00' }, now),
    eventId: 'manual-one', at: now.toISOString() };
  const updated = saveManualSale(row, sale);
  assert.equal(updated.stock, 8);
  assert.equal(updated.lotHistory[1].payment, 'cash');
  assert.equal(saveManualSale(updated, sale), updated);
  const covered = saveManualSale(row, { ...sale, saleAt: '2026-12-02T03:30:00Z' });
  assert.equal(covered.stock, 10);
  assert.equal(covered.lotHistory[1].stockApplied, false);
  assert.throws(() => saveManualSale(row, { ...sale, saleAt: null }), /판매 시각/);
  assert.throws(() => saveManualSale({ ...row, stock: 1 }, sale), /재고보다/);
});
