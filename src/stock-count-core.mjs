const countType = 'closing_count_record';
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

export function calculateCount(input, now = new Date()) {
  const { countedAt, packingStage } = input;
  const date = new Date(countedAt + ':00+09:00');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(countedAt) ||
      !Number.isFinite(date.getTime()) || koreaMinute(date) !== countedAt || date > now) {
    throw new Error('실제로 센 날짜와 시각을 확인해 주세요.');
  }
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

export function saveCountEntry(row, entry) {
  const history = row.lotHistory ?? [];
  if (typeof history !== 'object') throw new Error('상품 이력 형식을 확인해 주세요.');
  const keys = Object.keys(history);
  if (!keys.every(key => /^\d+$/.test(key) && Number.isSafeInteger(Number(key)))) {
    throw new Error('상품 이력 형식을 확인해 주세요.');
  }
  const existing = Object.values(history).filter(Boolean);
  if (existing.some(item => item.eventId === entry.eventId)) return row;
  const next = { ...entry, eventType: countType };
  return {
    ...row,
    lotHistory: Array.isArray(history)
      ? [...history, next]
      : { ...history, [Math.max(-1, ...keys.map(Number)) + 1]: next },
  };
}

export function countsOnDay(row, day) {
  const entries = Object.values(row.lotHistory ?? {}).filter(item => {
    if (!item || ![countType, 'physical_count'].includes(item.eventType)) return false;
    const time = new Date(item.countedAt);
    return Number.isFinite(time.getTime()) && koreaMinute(time).slice(0, 10) === day;
  });
  const confirmed = new Set(entries.filter(item => item.packingStage !== 'unconfirmed')
    .map(item => koreaMinute(new Date(item.countedAt))));
  return entries.filter(item => item.packingStage !== 'unconfirmed' || !confirmed.has(koreaMinute(new Date(item.countedAt))))
    .sort((a, b) => Date.parse(b.countedAt) - Date.parse(a.countedAt) ||
    (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
}
