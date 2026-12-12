// 실사 재고 한 번에 맞추기 — 붙여넣은 '상품명(또는 바코드) 수량' 줄을 상품홈 상품과 짝지어 미리보기하고,
// 확실한 줄만 상품홈 재고를 센 숫자로 바꾼다(실사 이력 한 줄 · 누가 · 언제). 2026-12-12 사장님 11:09
// "확인된 재고들에대해서 빠르게 재고를 맞출수있는기능을만드는거야".
// 온라인(식스샵 = 상품홈 − 5, 스마트스토어 같은 규칙)은 PC 재고 루틴이 상품홈을 읽어 맞춘다 — 이 화면은 목표 숫자만 보여 준다.
import { saveCountEntry } from './stock-count-core.mjs';

const onlineBuffer = 5;
const squash = text => String(text ?? '').normalize('NFC').toLowerCase().replace(/[\s·\-_()[\]{}.,/]+/g, '');

// 한 줄 = '이름 수량' · '이름<Tab>수량'(엑셀 두 칸) · '바코드 수량'. 수량은 줄 끝 숫자.
export function parseLines(text) {
  const lines = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const match = line.match(/^(.*?)[\s\t,:=]+(\d+)\s*(개|ea)?$/i);
    if (!match || !match[1].trim()) {
      lines.push({ line: index + 1, raw: line, label: line, quantity: null, error: '수량을 못 찾았어요(줄 끝에 숫자)' });
      return;
    }
    const quantity = Number(match[2]);
    if (!Number.isSafeInteger(quantity) || quantity > 100000) {
      lines.push({ line: index + 1, raw: line, label: match[1].trim(), quantity: null, error: '수량이 너무 커요' });
      return;
    }
    lines.push({ line: index + 1, raw: line, label: match[1].trim(), quantity });
  });
  return lines;
}

function barcodeOf(row) {
  return String(row?.sale?.barcode ?? row?.barcode ?? '').trim();
}

// products: [[key, row], ...] · 짝 찾는 순서: 바코드 정확 → 이름 정확(띄어쓰기·기호 무시) → 이름 포함(한 상품만).
export function matchLine(label, products) {
  const want = squash(label);
  if (!want) return { matches: [] };
  const digits = /^\d{5,}$/.test(String(label).trim());
  if (digits) {
    const hits = products.filter(([, row]) => barcodeOf(row) === String(label).trim());
    if (hits.length) return { matches: hits, how: '바코드' };
  }
  const exact = products.filter(([, row]) => squash(row.name) === want);
  if (exact.length) return { matches: exact, how: '이름' };
  const partial = products.filter(([, row]) => {
    const name = squash(row.name);
    return name.includes(want) || (want.length >= 3 && want.includes(name) && name.length >= 3);
  });
  return { matches: partial, how: '이름 일부' };
}

export function onlineTarget(stock, rule) {
  if (!Number.isSafeInteger(stock)) return null;
  const left = Math.max(0, stock - onlineBuffer);
  return rule === 'half' ? Math.floor(left / 2) : left;
}

// 미리보기 표. 빨간 줄(ok:false)은 적용에서 빠진다.
export function planBulk(text, catalog, pairs = {}, unmanaged = []) {
  const products = [...(catalog instanceof Map ? catalog.entries() : Object.entries(catalog ?? {}))]
    .filter(([, row]) => typeof row?.id === 'string' && typeof row?.name === 'string');
  const plan = parseLines(text).map(item => {
    if (item.error) return { ...item, ok: false, reason: item.error };
    if (unmanaged.some(word => squash(item.label).includes(squash(word)))) {
      return { ...item, ok: false, reason: '재고 관리 안 하는 상품이에요' };
    }
    const { matches, how } = matchLine(item.label, products);
    if (!matches.length) return { ...item, ok: false, reason: '상품홈에서 이 이름을 못 찾았어요' };
    if (matches.length > 1) {
      return { ...item, ok: false, reason: '두 개 이상 상품에 걸려요: ' + matches.slice(0, 4).map(([, row]) => row.name).join(' / ') };
    }
    const [key, row] = matches[0];
    const before = Number.isSafeInteger(row.stock) ? row.stock : null;
    const pair = pairs[row.id] ?? null;
    return {
      ...item, ok: true, how, key, id: row.id, name: row.name, before, after: item.quantity,
      sixshop: pair?.sixshop ? onlineTarget(item.quantity, pair.rule) : null,
      smartstore: pair?.smartstore ? onlineTarget(item.quantity, pair.rule) : null,
      online: !!(pair?.sixshop || pair?.smartstore),
    };
  });
  const seen = new Map();
  for (const item of plan) {
    if (!item.ok) continue;
    if (seen.has(item.key)) {
      item.ok = false;
      item.reason = '같은 상품이 ' + seen.get(item.key) + '번째 줄에도 있어요';
      const first = plan.find(other => other.line === seen.get(item.key));
      if (first?.ok) { first.ok = false; first.reason = '같은 상품이 ' + item.line + '번째 줄에도 있어요'; }
    } else seen.set(item.key, item.line);
  }
  return plan;
}

// 적용할 실사 기록 한 줄 — 기존 실사 기록(saveCountEntry · physical_count)과 같은 모양.
export function bulkEntry(item, who, now = new Date(), eventId) {
  return {
    countedAt: now.toISOString(), packingStage: 'shelf-count', shelfCount: item.after, reserved: 0, salesAfter: 0,
    unitsPerSale: 1, available: item.after, target: onlineTarget(item.after, 'minus5'), shortage: 0, onlineCount: null,
    applyStock: true, at: now.toISOString(), eventId, source: 'bulk-count', reason: item.how === '엑셀' ? '매장 실사(엑셀)' : '매장 실사',
    by: who?.email || who?.name || '', byName: who?.name || '',
  };
}

// ── 엑셀 내려받기 · 올리기 (2026-12-12 맡김70 · 사장님 11:45 "기존에 하던것만 엑셀로 자동화") ──
export const sheetHeader = ['상품홈 이름', '바코드', '지금 상품홈 재고', '식스샵 연결', '스스 연결', '실사'];

// 짝 표(PC가 올린 table) + 화면에서 새로 넣은 연결(requests) → 상품홈 id별 {sixshop, smartstore, rule, pending}
export function mergePairs(store) {
  const pairs = {};
  for (const [id, pair] of Object.entries(store?.table ?? {})) {
    pairs[id] = { sixshop: !!pair.sixshop, smartstore: !!pair.smartstore, rule: pair.rule === 'half' ? 'half' : 'minus5', pending: false };
  }
  for (const request of Object.values(store?.requests ?? {})) {
    if (!request?.phId || request.status === 'rejected') continue;
    const pair = pairs[request.phId] ??= { sixshop: false, smartstore: false, rule: 'minus5', pending: false };
    if (request.status !== 'applied') pair.pending = true;
    if (request.sixshopSku) pair.sixshop = true;
    if (request.ssOrigin) pair.smartstore = true;
  }
  return pairs;
}

function productsOf(catalog) {
  return [...(catalog instanceof Map ? catalog.entries() : Object.entries(catalog ?? {}))]
    .filter(([, row]) => typeof row?.id === 'string' && typeof row?.name === 'string');
}

// 짝 있는 상품만 한 줄씩(이름 순).
export function exportRows(catalog, pairs) {
  const rows = productsOf(catalog)
    .filter(([, row]) => pairs[row.id]?.sixshop || pairs[row.id]?.smartstore)
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'ko'))
    .map(([, row]) => [row.name, barcodeOf(row) || '', Number.isSafeInteger(row.stock) ? row.stock : '',
      pairs[row.id].sixshop ? 'O' : 'X', pairs[row.id].smartstore ? 'O' : 'X', '']);
  return [sheetHeader, ...rows];
}

// 올린 엑셀 → 미리보기 표(planBulk와 같은 모양). 실사 칸이 빈 줄은 건너뜀.
export function planFromSheet(rows, catalog, pairs = {}) {
  const head = (rows[0] ?? []).map(cell => String(cell ?? '').trim());
  if (sheetHeader.some((name, index) => head[index] !== name)) {
    return [{ line: 1, raw: head.join(' | '), label: '', ok: false, reason: '첫 줄 칸 이름이 내려받은 엑셀과 달라요 — 새로 내려받아 써 주세요' }];
  }
  const products = productsOf(catalog);
  const plan = [];
  rows.slice(1).forEach((cells, index) => {
    const [name, barcode, , , , count] = cells.map(cell => String(cell ?? '').trim());
    if (!name && !count) return;
    if (count === '') return;
    const item = { line: index + 2, raw: name + (barcode ? ' · ' + barcode : '') + ' → ' + count, label: name };
    if (!/^\d+$/.test(count) || Number(count) > 100000) { plan.push({ ...item, quantity: null, ok: false, reason: '실사 칸은 0 이상 숫자만 돼요' }); return; }
    const quantity = Number(count);
    const hits = products.filter(([, row]) => row.name === name);
    if (hits.length !== 1) { plan.push({ ...item, quantity, ok: false, reason: hits.length ? '같은 이름 상품이 둘 이상이에요' : '상품홈 이름이 바뀌었거나 없어요' }); return; }
    const [key, row] = hits[0];
    if ((barcodeOf(row) || '') !== barcode) { plan.push({ ...item, quantity, ok: false, reason: '바코드가 바뀌었어요(엑셀 ' + (barcode || '빈칸') + ' · 지금 ' + (barcodeOf(row) || '빈칸') + ')' }); return; }
    const pair = pairs[row.id] ?? null;
    plan.push({
      ...item, quantity, ok: true, how: '엑셀', key, id: row.id, name: row.name,
      before: Number.isSafeInteger(row.stock) ? row.stock : null, after: quantity,
      sixshop: pair?.sixshop ? onlineTarget(quantity, pair.rule) : null,
      smartstore: pair?.smartstore ? onlineTarget(quantity, pair.rule) : null,
      online: !!(pair?.sixshop || pair?.smartstore),
    });
  });
  const seen = new Map();
  for (const item of plan) {
    if (!item.ok) continue;
    if (seen.has(item.key)) {
      const first = seen.get(item.key);
      item.ok = false; item.reason = '같은 상품이 ' + first.line + '번째 줄에도 있어요';
      if (first.ok) { first.ok = false; first.reason = '같은 상품이 ' + item.line + '번째 줄에도 있어요'; }
    } else seen.set(item.key, item);
  }
  return plan;
}

// 연결 추가 한 줄 — 상품홈 상품 하나 + 식스샵 SKU 하나 또는 스스 상품 하나(둘 다도 됨).
export function linkRequest({ product, sixshop, smartstore, who, now = new Date() }) {
  if (!product?.id) throw new Error('상품홈 상품을 골라 주세요');
  if (!sixshop && !smartstore) throw new Error('식스샵이나 스스 상품을 하나는 골라 주세요');
  return {
    phId: product.id, phName: product.name,
    sixshopSku: sixshop?.sku ?? null, sixshopLabel: sixshop?.label ?? null,
    ssOrigin: smartstore?.origin ?? null, ssOption: smartstore?.option ?? null, ssLabel: smartstore?.label ?? null,
    by: who?.email || who?.name || '', at: now.toISOString(), status: 'new',
  };
}

export function applyBulkRow(row, entry) {
  return saveCountEntry(row, entry);
}
