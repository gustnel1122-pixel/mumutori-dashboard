const countType = 'closing_count_record';
const manualType = 'manual_store_sale';
const stages = new Set(['before-packing', 'after-packing', 'shelf-count', 'unconfirmed']);
const onlineBuffer = 5;

export function koreaMinute(date = new Date()) {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function integer(value, label, minimum = 0) {
  const digits = String(value ?? '').trim();
  const result = Number(digits);
  if (!/^\d+$/.test(digits) || !Number.isSafeInteger(result) || result < minimum) {
    throw new Error(label + ' 값을 확인해 주세요.');
  }
  return result;
}

function koreanDate(value, error, now) {
  const date = new Date(value + ':00+09:00');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ||
      !Number.isFinite(date.getTime()) || koreaMinute(date) !== value || date > now) throw new Error(error);
  return date;
}

export function calculateCount(input, now = new Date()) {
  const { countedAt, packingStage } = input;
  const date = koreanDate(countedAt, '실제로 센 날짜와 시각을 확인해 주세요.', now);
  if (!stages.has(packingStage)) throw new Error('포장 상태를 선택해 주세요.');
  const shelfCount = integer(input.shelfCount, '선반 재고');
  if (packingStage === 'unconfirmed') return { countedAt: date.toISOString(), packingStage, shelfCount };
  const reserved = integer(input.reserved, '미포장 주문 수량');
  const salesAfter = integer(input.salesAfter, '실사 이후 매장 판매 수량');
  const unitsPerSale = integer(input.unitsPerSale, '한 주문의 낱개 수량', 1);
  const onlineCount = String(input.onlineCount ?? '').trim() === '' ? null : integer(input.onlineCount, '식스샵 현재 수량');
  const balance = shelfCount - reserved - salesAfter;
  const available = Math.max(0, balance);
  const target = Math.floor(Math.max(0, available - onlineBuffer) / unitsPerSale);
  return { countedAt: date.toISOString(), packingStage, shelfCount, reserved, salesAfter,
    unitsPerSale, available, target, shortage: Math.max(0, -balance), onlineCount };
}

function appendEntry(row, entry) {
  const history = row.lotHistory ?? [];
  if (typeof history !== 'object') throw new Error('상품 이력 형식을 확인해 주세요.');
  const keys = Object.keys(history);
  if (!keys.every(key => /^\d+$/.test(key) && Number.isSafeInteger(Number(key)))) {
    throw new Error('상품 이력 형식을 확인해 주세요.');
  }
  const existing = Object.values(history).filter(Boolean);
  if (existing.some(item => item.eventId === entry.eventId)) return row;
  return {
    ...row,
    lotHistory: Array.isArray(history)
      ? [...history, entry]
      : { ...history, [Math.max(-1, ...keys.map(Number)) + 1]: entry },
  };
}

export function saveCountEntry(row, entry) {
  const { applyStock, ...record } = entry;
  if (!applyStock) return appendEntry(row, { ...record, eventType: countType });
  const history = Object.values(row.lotHistory ?? {}).filter(Boolean);
  if (history.some(item => item.eventId === entry.eventId)) return row;
  if (!Number.isSafeInteger(entry.available) || entry.salesAfter !== 0) {
    throw new Error('실사 이후 판매가 있으면 바로 반영하기 전에 수량을 다시 세어 주세요.');
  }
  const cutoff = Date.parse(entry.countedAt);
  const later = history.some(item => (item.stockApplied === true || item.eventType === 'physical_count') &&
    Date.parse(item.realtimeSaleAt || item.saleAt || item.countedAt || item.at) > cutoff);
  if (later) throw new Error('실사 이후에 재고가 변경됐어요. 현재 수량을 다시 세어 주세요.');
  const stockBefore = Number.isSafeInteger(row.stock) ? row.stock : null;
  const stockAfter = entry.available;
  const saved = appendEntry(row, { ...record, eventType: 'physical_count', stockBefore, stockAfter,
    stockDelta: stockBefore === null ? null : stockAfter - stockBefore, stockApplied: true });
  return { ...saved, stock: stockAfter };
}

export function manualSale(input, now = new Date()) {
  const { payment, saleAt } = input;
  if (!['cash', 'transfer', 'other'].includes(payment)) throw new Error('결제 수단을 확인해 주세요.');
  return { payment, quantity: integer(input.quantity, '현장 판매 수량', 1),
    saleAt: saleAt ? koreanDate(saleAt, '판매 날짜와 시각을 확인해 주세요.', now).toISOString() : null };
}

export function saveManualSale(row, entry) {
  const history = Object.values(row.lotHistory ?? {}).filter(Boolean);
  if (history.some(item => item.eventId === entry.eventId)) return row;
  if (!Number.isSafeInteger(row.stock) || row.stock < 0) throw new Error('상품홈의 현재고를 먼저 확인해 주세요.');
  const appliedCounts = history.filter(item => item.eventType === 'physical_count' && item.stockApplied !== false)
    .map(item => Date.parse(item.countedAt || item.at)).filter(Number.isFinite);
  const lastCount = Math.max(-Infinity, ...appliedCounts);
  if (!entry.saleAt && lastCount >= Date.parse(koreaMinute(new Date(entry.at)).slice(0, 10) + 'T00:00:00+09:00')) {
    throw new Error('오늘 실사한 상품이에요. 실사에 이미 포함됐는지 판단할 수 있도록 판매 시각을 입력해 주세요.');
  }
  if (entry.saleAt && Date.parse(entry.saleAt) === lastCount) {
    throw new Error('실사와 판매 시각이 같아요. 판매 전후를 확인하고 판매 시각을 다시 확인해 주세요.');
  }
  const stockApplied = !entry.saleAt || Date.parse(entry.saleAt) > lastCount;
  const delta = stockApplied ? -entry.quantity : 0;
  const stock = row.stock + delta;
  if (stock < 0) throw new Error('판매 수량이 상품홈 재고보다 많아요. 현재고를 확인해 주세요.');
  const saved = appendEntry(row, { ...entry, eventType: manualType, stockBefore: row.stock, stockAfter: stock,
    stockDelta: delta, stockApplied });
  return { ...saved, stock };
}

const recordTime = item => item.countedAt || item.saleAt || item.at;

export function countsOnDay(row, day) {
  const entries = Object.values(row.lotHistory ?? {}).filter(item => {
    if (!item || ![countType, 'physical_count', manualType].includes(item.eventType)) return false;
    const time = new Date(recordTime(item));
    return Number.isFinite(time.getTime()) && koreaMinute(time).slice(0, 10) === day;
  });
  const confirmed = new Set(entries.filter(item => item.countedAt && item.packingStage !== 'unconfirmed')
    .map(item => koreaMinute(new Date(item.countedAt))));
  return entries.filter(item => item.packingStage !== 'unconfirmed' || !confirmed.has(koreaMinute(new Date(item.countedAt))))
    .sort((a, b) => Date.parse(recordTime(b)) - Date.parse(recordTime(a)) ||
    (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
}
