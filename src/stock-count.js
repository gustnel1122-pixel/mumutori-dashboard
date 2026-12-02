import { dbUrl, current, onAuth, signIn } from './fbauth.js?v=access20261028';

const { calculateCount, countsOnDay, koreaMinute, saveCountEntry } =
  await import('./stock-count-core.mjs' + new URL(import.meta.url).search);

const get = id => document.getElementById('stock-count-' + id);
const workspace = get('workspace');
const status = get('status');
const login = get('auth');
const reload = get('reload');
const form = get('form');
const feedback = get('feedback');
const preview = get('preview');
const search = get('search');
const product = get('product');
const day = get('day');
const records = get('records');
const save = form.querySelector('button[type=submit]');
const calculationFields = ['reserved', 'salesAfter', 'unitsPerSale', 'onlineCount'];
const basePath = 'productCatalogPrivate/products_v5/products';
const stageNames = {
  'before-packing': '포장 전',
  'after-packing': '포장 후',
  'shelf-count': '일반 실사',
  'unconfirmed': '포장 확인 대기',
};
const clock = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
let activeUid = null;
let products = new Map();
let pending = null;
let loadNumber = 0;

function indexedRows(raw) {
  return Object.entries(raw ?? {}).filter(([key, row]) =>
    /^\d+$/.test(key) && typeof row?.id === 'string' && typeof row.name === 'string');
}

function verifySession(uid) {
  if (!uid || current()?.uid !== uid) throw new Error('로그인을 다시 확인해 주세요.');
}

async function load(user) {
  const request = ++loadNumber;
  activeUid = user?.uid ?? null;
  products = new Map();
  if (pending?.uid !== activeUid) pending = null;
  feedback.textContent = '';
  records.replaceChildren();
  product.replaceChildren();
  search.value = '';
  workspace.hidden = true;
  reload.hidden = true;
  login.hidden = !!activeUid;
  if (!activeUid) {
    status.textContent = '상품홈을 열 때 쓰는 계정으로 로그인해 주세요.';
    return;
  }

  status.textContent = '상품홈과 실사 이력을 불러오는 중이에요.';
  try {
    const url = await dbUrl(basePath);
    if (request !== loadNumber) return;
    verifySession(user.uid);
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error('catalog-unavailable');
    const data = await response.json();
    if (request !== loadNumber) return;
    products = new Map(indexedRows(data));
    status.textContent = products.size ? '' : '상품홈에 등록된 상품이 없어요.';
    workspace.hidden = !products.size;
    reload.hidden = false;
    renderChoices();
    renderCounts();
    renderPreview();
  } catch {
    if (request !== loadNumber) return;
    status.textContent = '상품홈을 읽지 못했어요. 접속 상태와 상품홈 권한을 확인해 주세요.';
    reload.hidden = false;
  }
}

function renderChoices() {
  const previous = product.value;
  const query = search.value.trim().toLowerCase();
  product.replaceChildren(new Option('상품 선택', ''));
  for (const [key, row] of products) {
    const barcode = String(row.sale?.barcode ?? row.barcode ?? '');
    const label = barcode ? row.name + ' · ' + barcode : row.name;
    if (label.toLowerCase().includes(query)) product.add(new Option(label, key));
  }
  product.value = [...product.options].some(option => option.value === previous) ? previous : '';
  if (product.options.length === 1) product.options[0].textContent = '일치하는 상품 없음';
}

function renderPreview() {
  const awaitingPacking = form.elements.namedItem('packingStage').value === 'unconfirmed';
  for (const key of calculationFields) form.elements.namedItem(key).disabled = awaitingPacking;
  if (awaitingPacking) {
    preview.textContent = '센 수량을 먼저 저장해요. 포장 여부를 확인한 뒤 판매 가능 수량을 계산할 수 있어요.';
    return;
  }
  const values = Object.fromEntries(new FormData(form));
  if (!product.value || !values.packingStage || ['shelfCount', 'reserved', 'salesAfter'].some(key => values[key] === '')) {
    preview.textContent = '필수 항목을 입력하면 판매 가능 수량과 식스샵 목표가 나와요.';
    return;
  }
  try {
    const result = calculateCount(values);
    const unit = result.unitsPerSale === 1 ? '개' : '세트';
    const text = ['판매 가능 ' + result.available + '개', '식스샵 목표 ' + result.target + unit];
    if (result.shortage) text.push('부족 ' + result.shortage + '개 확인 필요');
    if (result.onlineCount !== null) text.push(onlineSummary(result));
    preview.textContent = text.join(' · ');
  } catch (error) {
    preview.textContent = error.message;
  }
}

function onlineSummary(entry) {
  if (!Number.isSafeInteger(entry.onlineCount)) return '미확인';
  const delta = entry.onlineCount - entry.target;
  if (delta === 0) return entry.onlineCount + ' · 일치';
  return entry.onlineCount + ' · 목표보다 ' + Math.abs(delta) + (delta > 0 ? ' 많음' : ' 적음');
}

function amount(value) {
  return Number.isSafeInteger(value) ? String(value) : '—';
}

function renderCounts() {
  records.replaceChildren();
  const items = [];
  for (const row of products.values()) {
    for (const entry of countsOnDay(row, day.value)) items.push({ row, entry });
  }
  items.sort((a, b) => Date.parse(b.entry.countedAt) - Date.parse(a.entry.countedAt));
  if (!items.length) {
    const cell = records.insertRow().insertCell();
    cell.colSpan = 9;
    cell.textContent = '선택한 날짜에 저장된 실사가 없어요.';
    return;
  }
  for (const { row, entry } of items) {
    const target = amount(entry.target);
    const line = records.insertRow();
    const fields = [
      row.name, clock.format(new Date(entry.countedAt)) + ' · ' + (stageNames[entry.packingStage] ?? '기존 실사'),
      amount(entry.shelfCount ?? entry.stockAfter), amount(entry.reserved), amount(entry.salesAfter),
      amount(entry.available), amount(row.stock),
      target === '—' ? '—' : target + (entry.unitsPerSale > 1 ? '세트' : '개'),
      onlineSummary(entry),
    ];
    for (const value of fields) line.insertCell().textContent = value;
  }
}

async function saveRecord(uid, key, expected, entry) {
  verifySession(uid);
  const url = await dbUrl(basePath + '/' + key);
  verifySession(uid);
  const response = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' }, cache: 'no-store' });
  const etag = response.headers.get('etag');
  if (!response.ok || !etag) throw new Error('현재 이력을 확인하지 못했어요. 다시 시도해 주세요.');
  const row = await response.json();
  if (row?.id !== expected.id) throw new Error('상품 정보가 바뀌었어요. 목록을 다시 불러와 주세요.');
  const next = saveCountEntry(row, entry);
  if (next === row) return row;
  verifySession(uid);
  const written = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': etag },
    body: JSON.stringify(next),
  });
  if (written.status === 412) throw new Error('다른 곳에서 상품 이력이 바뀌었어요. 저장 버튼을 다시 누르면 최신 이력과 대조해요.');
  if (!written.ok) throw new Error('실사 기록을 저장하지 못했어요. 다시 시도해 주세요.');
  return written.json();
}

const now = koreaMinute();
form.elements.namedItem('countedAt').value = now;
day.value = now.slice(0, 10);
search.addEventListener('input', renderChoices);
form.addEventListener('input', renderPreview);
day.addEventListener('change', renderCounts);
reload.addEventListener('click', () => load(current()));
login.addEventListener('click', async () => {
  try { await signIn(); }
  catch { status.textContent = '로그인을 완료하지 못했어요. 다시 시도해 주세요.'; }
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (save.disabled) return;
  const uid = activeUid;
  const key = product.value;
  const expected = products.get(key);
  if (!expected || !uid) return;
  save.disabled = true;
  feedback.textContent = '';
  try {
    const result = calculateCount(Object.fromEntries(new FormData(form)));
    const signature = JSON.stringify([key, expected.id, result]);
    if (pending?.signature !== signature || pending.uid !== uid) {
      pending = { uid, signature, entry: { ...result, at: new Date().toISOString(), eventId: 'closing-count:' + crypto.randomUUID() } };
    }
    const row = await saveRecord(uid, key, expected, pending.entry);
    if (activeUid !== uid) return;
    products.set(key, row);
    day.value = koreaMinute(new Date(result.countedAt)).slice(0, 10);
    renderCounts();
    feedback.textContent = expected.name + (result.packingStage === 'unconfirmed'
      ? ' 실사 수량을 포장 확인 대기로 저장했어요.' : ' 실사 기록을 상품홈 이력에 저장했어요.');
    form.elements.namedItem('shelfCount').value = '';
    form.elements.namedItem('reserved').value = '';
    form.elements.namedItem('salesAfter').value = '';
    form.elements.namedItem('onlineCount').value = '';
    pending = null;
    renderPreview();
  } catch (error) {
    if (activeUid === uid) {
      feedback.textContent = error instanceof TypeError
        ? '저장 응답을 받지 못했어요. 다시 누르면 이력에 이미 들어갔는지 먼저 확인해요.'
        : error.message;
    }
  } finally {
    save.disabled = false;
  }
});
onAuth(user => {
  if ((user?.uid ?? null) !== activeUid || !status.dataset.authReady) {
    status.dataset.authReady = '1';
    load(user);
  }
});
