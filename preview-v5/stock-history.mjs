const seoulDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'});
const rows = value => value && typeof value === 'object' ? Object.values(value).filter(row => row && typeof row === 'object') : [];
const units = value => Number.isSafeInteger(value) && value >= 0 ? value : null;

function eventDate(value) {
  if (typeof value !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const time = Date.parse(`${value}T00:00:00+09:00`);
    return Number.isFinite(time) && seoulDay.format(time) === value ? {day:value, time} : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? {day:seoulDay.format(time), time} : null;
}

function incoming(row, source) {
  if (row.status !== '입고 완료' && !(source === '입고표' && !row.status && eventDate(row.date))) return null;
  const batchLabel = String(row.batch ?? '').match(/^([1-9]\d*)\s*(?:차)?$/)?.[1];
  const date = eventDate(row.receivedDate) ?? eventDate(row.date);
  return {date, batchLabel, type:'입고', delta:units(row.quantity), remaining:units(row.stockAfter),
    memo:batchLabel ? `${batchLabel}차 ${source}` : source};
}

function incomingRows(product) {
  const receipts = rows(product.receipts).map(row => incoming(row, '입고표')).filter(Boolean);
  const lots = rows(product.lots).map(row => incoming(row, '입고 차수')).filter(Boolean);
  const matchedReceipts = new Set();
  const matches = (a, b) => a.batchLabel && a.date && a.batchLabel === b.batchLabel && a.date.day === b.date?.day;
  const lotRows = lots.flatMap(lot => {
    const candidates = receipts.filter(receipt => !matchedReceipts.has(receipt) && matches(receipt, lot));
    const equalQuantity = candidates.find(receipt => receipt.delta !== null && receipt.delta === lot.delta);
    const singlePair = candidates.length === 1 && lots.filter(other => matches(candidates[0], other)).length === 1;
    const receipt = equalQuantity ?? (singlePair ? candidates[0] : null);
    if (!receipt) return [lot];

    matchedReceipts.add(receipt);
    const conflicting = receipt.delta !== null && lot.delta !== null && receipt.delta !== lot.delta;
    if (conflicting) {
      receipt.memo = `${receipt.batchLabel}차 수량 상이 (입고표 ${receipt.delta}개 · 차수 ${lot.delta}개)`;
      receipt.delta = null;
    } else {
      receipt.delta ??= lot.delta;
    }
    receipt.remaining ??= lot.remaining;
    return [];
  });
  return [...receipts, ...lotRows];
}

const countEvents = new Set(['physical_count','closing_count_record']);
const paymentNotes = new Map([['cash','현금'],['transfer','계좌이체'],['other','기타 결제']]);

function movement(row) {
  const event = row.eventType;
  const legacyAction = typeof row.action === 'string' ? row.action : '';
  const before = units(row.stockBefore);
  const remaining = units(row.stockAfter);
  const delta = before !== null && remaining !== null ? remaining - before : null;
  let type = '기타', memo = '재고 이력';
  let dates = [row.at, row.recordedAt, row.date];
  // The daily marker only prevents a second deduction. The order event carries the movement.
  if (event === 'pos_realtime_day') return null;
  if (event === 'pos_sale_reversal') {
    type = '실시간 판매'; memo = '판매 취소 복원'; dates.unshift(row.realtimeOrderUpdatedAt);
  } else if (event === 'pos_sale_deduction') {
    const realtime = Boolean(row.realtimeSaleAt || row.realtimeOrderId || row.eventId?.startsWith?.('toss-realtime:'));
    type = realtime ? '실시간 판매' : '포스 판매';
    memo = realtime ? '실시간 재고 반영' : '포스 판매 일괄 반영';
    dates.unshift(row.realtimeSaleAt, row.saleDate);
  } else if (event === 'manual_store_sale') {
    type = '현장 판매'; memo = paymentNotes.get(row.payment) ?? 'POS 미등록 판매';
    if (row.stockApplied === false) memo += ' · 재고 미반영';
    dates.unshift(row.saleAt, row.saleDate);
  } else if (countEvents.has(event) || (!event && /실사/.test(legacyAction))) {
    type = '실사'; memo = event === 'closing_count_record' || row.stockApplied === false ? '실사 기록 · 재고 미반영' : '실사 반영';
    dates.unshift(row.countedAt);
  } else if (event === 'pos_stock_reconciliation') {
    memo = '포스 재고 대조';
  } else if (!event && /입고|차수/.test(legacyAction)) {
    memo = '입고 자료 정리';
  }
  const date = dates.map(eventDate).find(Boolean) ?? eventDate(row.countedAt);
  const time = [row.at, row.recordedAt, row.countedAt]
    .filter(value => typeof value === 'string' && value.includes('T'))
    .map(eventDate).find(Boolean)?.time;
  return {entry:{date, type, delta, remaining, memo}, time};
}

export function stockHistory(product) {
  const movements = rows(product.lotHistory).map(movement).filter(Boolean).reverse();
  const receipts = incomingRows(product).map(entry => ({entry, time:entry.date?.time}));
  const byDay = new Map();
  for (const row of [...movements, ...receipts]) {
    const day = row.entry.date?.day ?? '';
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(row);
  }
  const entries = [...byDay.keys()].sort().reverse().flatMap(day => {
    const group = byDay.get(day);
    // Keep records without an exact time in their reverse append-order positions.
    const timed = group.filter(row => row.time !== undefined).sort((a, b) => b.time - a.time);
    let index = 0;
    return group.map(row => row.time === undefined ? row.entry : timed[index++].entry);
  });
  return {stock:units(product.stock), entries};
}
