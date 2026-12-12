// 실사 한 번에 맞추기 창 — 붙여넣기 → 미리보기 → 적용(확실한 줄만, 상품마다 ETag 조건부 저장).
import { dbUrl, current, onAuth, signIn } from './fbauth.js?v=access20261028';

const version = new URL(import.meta.url).search;
const { planBulk, bulkEntry, applyBulkRow } = await import('./stock-bulk-core.mjs' + version);

const $ = id => document.getElementById('bulk-' + id);
const dialog = $('dialog');
const basePath = 'productCatalogPrivate/products_v5/products';
let catalog = new Map();
let pairs = {};
let unmanaged = [];
let plan = [];
let planText = '';
let loadedFor = null;

async function loadPairs() {
  try {
    const response = await fetch(new URL('./stock-online-pairs.json' + version, import.meta.url), { cache: 'no-store' });
    const data = await response.json();
    pairs = data.pairs ?? {};
    unmanaged = data.unmanaged ?? [];
  } catch { pairs = {}; }
}

async function load() {
  const user = current();
  $('auth').hidden = !!user;
  $('workspace').hidden = true;
  if (!user) { $('status').textContent = '상품홈을 열 때 쓰는 계정으로 로그인해 주세요.'; return; }
  $('status').textContent = '상품홈을 불러오는 중이에요.';
  try {
    const [response] = await Promise.all([fetch(await dbUrl(basePath), { cache: 'no-store' }), loadPairs()]);
    if (!response.ok) throw new Error('catalog');
    const data = await response.json();
    catalog = new Map(Object.entries(data ?? {}).filter(([key, row]) => /^\d+$/.test(key) && row?.id && row?.name));
    loadedFor = user.uid;
    $('status').textContent = '';
    $('workspace').hidden = false;
  } catch {
    $('status').textContent = '상품홈을 읽지 못했어요. 접속 상태와 권한을 확인해 주세요.';
  }
}

const show = value => (value === null || value === undefined ? '—' : String(value));

function render() {
  const body = $('rows');
  body.replaceChildren();
  for (const item of plan) {
    const tr = body.insertRow();
    tr.className = item.ok ? (item.done ? 'bulk-done' : '') : 'bulk-bad';
    const cells = [
      item.line, item.raw, item.ok ? item.name : '—',
      item.ok ? show(item.before) + ' → ' + item.after : '—',
      item.ok ? (item.sixshop === null ? '짝 없음' : String(item.sixshop)) : '—',
      item.ok ? (item.smartstore === null ? '짝 없음' : String(item.smartstore)) : '—',
      item.done ? '적용됨' : item.ok ? (item.online ? '적용 가능 · 온라인 짝 있음' : '적용 가능 · 상품홈만') : item.reason,
    ];
    for (const value of cells) tr.insertCell().textContent = value;
  }
  const good = plan.filter(item => item.ok && !item.done).length;
  const bad = plan.filter(item => !item.ok).length;
  $('apply').disabled = !good;
  $('apply').textContent = good ? '적용 (' + good + '줄)' : '적용';
  $('feedback').textContent = plan.length ? '적용 가능 ' + good + '줄 · 빠지는 줄 ' + bad + '줄' : '';
}

function preview() {
  planText = $('text').value;
  plan = planBulk(planText, catalog, pairs, unmanaged);
  render();
}

async function saveOne(item, who) {
  const url = await dbUrl(basePath + '/' + item.key);
  const response = await fetch(url, { headers: { 'X-Firebase-ETag': 'true' }, cache: 'no-store' });
  const etag = response.headers.get('etag');
  if (!response.ok || !etag) throw new Error('현재 상품을 읽지 못했어요');
  const row = await response.json();
  if (row?.id !== item.id) throw new Error('상품 정보가 바뀌었어요 — 다시 미리보기');
  item.eventId ??= 'bulk-count:' + crypto.randomUUID();
  const next = applyBulkRow(row, bulkEntry(item, who, new Date(), item.eventId));
  if (next === row) return row;
  const written = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(next) });
  if (written.status === 412) throw new Error('다른 곳에서 막 바뀌었어요 — 다시 적용');
  if (!written.ok) throw new Error('저장하지 못했어요');
  return written.json();
}

async function apply() {
  if ($('text').value !== planText) { preview(); $('feedback').textContent = '글이 바뀌어서 미리보기를 다시 했어요. 확인하고 다시 눌러 주세요.'; return; }
  const who = current();
  if (!who) return;
  $('apply').disabled = true;
  let done = 0;
  const failed = [];
  for (const item of plan.filter(row => row.ok && !row.done)) {
    try {
      const row = await saveOne(item, who);
      catalog.set(item.key, row);
      item.done = true;
      done += 1;
    } catch (error) {
      item.ok = false;
      item.reason = error instanceof TypeError ? '응답을 못 받았어요 — 다시 미리보기 후 적용(같은 줄은 두 번 안 들어가요)' : error.message;
      failed.push(item.line);
    }
  }
  render();
  $('feedback').textContent = '상품홈 재고 ' + done + '줄 바꿨어요.' + (failed.length ? ' 못 바꾼 줄: ' + failed.join(', ') + '번' : '') +
    ' 식스샵 · 스스는 PC 재고 루틴이 맞춰요.';
  document.dispatchEvent(new Event('stock-record-saved'));
}

$('open')?.addEventListener('click', () => {
  dialog.showModal();
  if (loadedFor !== current()?.uid || !catalog.size) load();
});
$('close').addEventListener('click', () => dialog.close());
$('preview').addEventListener('click', preview);
$('apply').addEventListener('click', apply);
$('auth').addEventListener('click', async () => { try { await signIn(); } catch { $('status').textContent = '로그인을 완료하지 못했어요.'; } });
onAuth(user => { if (dialog.open && (user?.uid ?? null) !== loadedFor) load(); });
