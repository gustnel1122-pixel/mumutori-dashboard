// 실사 한 번에 맞추기 창 — 붙여넣기 · 엑셀 → 미리보기 → 적용(확실한 줄만, 상품마다 ETag 조건부 저장) + 연결 추가.
// 짝 표는 Firebase productCatalogPrivate/stockPairs 하나만 본다(PC가 재고 루틴 짝표에서 올림 · 화면 연결은 requests로).
import { dbUrl, current, onAuth, signIn } from './fbauth.js?v=access20261028';

const version = new URL(import.meta.url).search;
const { planBulk, planFromSheet, exportRows, mergePairs, linkRequest, bulkEntry, applyBulkRow } = await import('./stock-bulk-core.mjs' + version);
const { writeXlsx, readXlsx } = await import('./stock-xlsx.mjs' + version);

const $ = id => document.getElementById('bulk-' + id);
const dialog = $('dialog');
const basePath = 'productCatalogPrivate/products_v5/products';
const pairPath = 'productCatalogPrivate/stockPairs';
const fallbackUnmanaged = ['장화 연필꽂이', '구름 손수건'];
let catalog = new Map();
let store = {};
let pairs = {};
let plan = [];
let planText = null;
let loadedFor = null;

async function loadPairs() {
  const response = await fetch(await dbUrl(pairPath), { cache: 'no-store' });
  if (!response.ok) throw new Error('pairs');
  store = (await response.json()) ?? {};
  pairs = mergePairs(store);
  const linked = Object.values(pairs).filter(pair => pair.sixshop || pair.smartstore).length;
  const waiting = Object.values(pairs).filter(pair => pair.pending).length;
  $('pair-count').textContent = '연결된 상품 ' + linked + '개' + (waiting ? ' · PC 반영 기다림 ' + waiting : '');
  fillLists();
}

function fillLists() {
  const option = (value) => { const el = document.createElement('option'); el.value = value; return el; };
  $('list-ph').replaceChildren(...[...catalog.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(row => option(row.name + ' · ' + row.id)));
  $('list-six').replaceChildren(...(store.choices?.sixshop ?? []).map(item => option(item.label + ' · ' + item.sku)));
  $('list-ss').replaceChildren(...(store.choices?.smartstore ?? []).map(item => option(item.label + ' · ' + item.origin + (item.option ? ' · ' + item.option : ''))));
}

async function load() {
  const user = current();
  $('auth').hidden = !!user;
  $('workspace').hidden = true;
  if (!user) { $('status').textContent = '상품홈을 열 때 쓰는 계정으로 로그인해 주세요.'; return; }
  $('status').textContent = '상품홈을 불러오는 중이에요.';
  try {
    const response = await fetch(await dbUrl(basePath), { cache: 'no-store' });
    if (!response.ok) throw new Error('catalog');
    const data = await response.json();
    catalog = new Map(Object.entries(data ?? {}).filter(([key, row]) => /^\d+$/.test(key) && row?.id && row?.name));
    await loadPairs();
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
  plan = planBulk(planText, catalog, pairs, store.unmanaged ?? fallbackUnmanaged);
  render();
}

function downloadSheet() {
  const rows = exportRows(catalog, pairs);
  const blob = new Blob([writeXlsx(rows)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = document.createElement('a');
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-T:]/g, '');
  link.href = URL.createObjectURL(blob);
  link.download = '실사_재고_' + now + '.xlsx';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  $('feedback').textContent = '엑셀 ' + (rows.length - 1) + '줄을 내려받았어요. 실사 칸에 센 숫자만 적어 올려 주세요.';
}

async function uploadSheet(file) {
  try {
    const rows = await readXlsx(await file.arrayBuffer());
    planText = null;
    plan = planFromSheet(rows, catalog, pairs);
    render();
    if (!plan.length) $('feedback').textContent = '실사 칸에 숫자가 적힌 줄이 없어요.';
  } catch (error) {
    plan = [];
    render();
    $('feedback').textContent = '엑셀을 읽지 못했어요: ' + error.message;
  }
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
  if (planText !== null && $('text').value !== planText) { preview(); $('feedback').textContent = '글이 바뀌어서 미리보기를 다시 했어요. 확인하고 다시 눌러 주세요.'; return; }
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
    ' 식스샵 · 스스는 PC가 이 상품만 바로 맞춰요.';
  document.dispatchEvent(new Event('stock-record-saved'));
}

function pick(list, text, keyOf) {
  const value = text.trim();
  if (!value) return null;
  const hit = list.find(item => keyOf(item) === value);
  if (!hit) throw new Error('목록에서 골라 주세요: ' + value);
  return hit;
}

async function saveLink() {
  const feedback = $('link-feedback');
  try {
    const product = pick([...catalog.values()], $('link-ph').value, row => row.name + ' · ' + row.id);
    const sixshop = pick(store.choices?.sixshop ?? [], $('link-six').value, item => item.label + ' · ' + item.sku);
    const smartstore = pick(store.choices?.smartstore ?? [], $('link-ss').value, item => item.label + ' · ' + item.origin + (item.option ? ' · ' + item.option : ''));
    const request = linkRequest({ product, sixshop, smartstore, who: current() });
    const response = await fetch(await dbUrl(pairPath + '/requests'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
    if (!response.ok) throw new Error('저장하지 못했어요');
    await loadPairs();
    feedback.textContent = product.name + ' 연결을 저장했어요. 다음 엑셀부터 나와요.';
    $('link-ph').value = ''; $('link-six').value = ''; $('link-ss').value = '';
  } catch (error) {
    feedback.textContent = error.message;
  }
}

$('open')?.addEventListener('click', () => {
  dialog.showModal();
  if (loadedFor !== current()?.uid || !catalog.size) load();
});
$('close').addEventListener('click', () => dialog.close());
$('preview').addEventListener('click', preview);
$('apply').addEventListener('click', apply);
$('xlsx-down').addEventListener('click', downloadSheet);
$('xlsx-up').addEventListener('change', event => { const file = event.target.files?.[0]; if (file) uploadSheet(file); event.target.value = ''; });
$('link-save').addEventListener('click', saveLink);
$('auth').addEventListener('click', async () => { try { await signIn(); } catch { $('status').textContent = '로그인을 완료하지 못했어요.'; } });
onAuth(user => { if (dialog.open && (user?.uid ?? null) !== loadedFor) load(); });
