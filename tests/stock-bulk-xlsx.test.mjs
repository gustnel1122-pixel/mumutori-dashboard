import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { writeXlsx, readXlsx } from '../src/stock-xlsx.mjs';
import { exportRows, planFromSheet, mergePairs, linkRequest, sheetHeader, bulkEntry } from '../src/stock-bulk-core.mjs';

// 가짜 상품(시험용 · 실제 숫자 아님)
const catalog = new Map([
  ['0', { id: 't-potato', name: '시험 감자 지갑', stock: 20, sale: { barcode: '9900000000011' } }],
  ['1', { id: 't-bear', name: '시험 북극곰', stock: 9 }],
  ['2', { id: 't-none', name: '시험 짝없음', stock: 3 }],
  ['3', { id: 't-squish', name: '시험 말랑이 1+1', stock: 30 }],
]);
const store = {
  table: { 't-potato': { sixshop: true, smartstore: true, rule: 'minus5' }, 't-squish': { sixshop: true, smartstore: false, rule: 'half' } },
  requests: { a: { phId: 't-bear', sixshopSku: 'SKU-T1', status: 'new' } },
};

test('짝 표 + 화면 연결 요청을 합친다(요청은 기다림 표시)', () => {
  const pairs = mergePairs(store);
  assert.deepEqual(Object.keys(pairs).sort(), ['t-bear', 't-potato', 't-squish']);
  assert.equal(pairs['t-bear'].sixshop, true); assert.equal(pairs['t-bear'].smartstore, false); assert.equal(pairs['t-bear'].pending, true);
  assert.equal(pairs['t-squish'].rule, 'half');
});

test('엑셀 내려받기: 짝 있는 상품만 · 칸 순서 그대로 · 엑셀 파일로 쓰고 다시 읽어도 같다', async () => {
  const rows = exportRows(catalog, mergePairs(store));
  assert.deepEqual(rows[0], sheetHeader);
  assert.deepEqual(rows.slice(1).map(r => r[0]), ['시험 감자 지갑', '시험 말랑이 1+1', '시험 북극곰']);
  assert.deepEqual(rows[1], ['시험 감자 지갑', '9900000000011', 20, 'O', 'O', '']);
  const back = await readXlsx(writeXlsx(rows));
  assert.deepEqual(back[1].slice(0, 5), ['시험 감자 지갑', '9900000000011', '20', 'O', 'O']);
});

test('엑셀 올리기: 실사 칸 채운 줄만 · 이름/바코드 바뀐 줄은 빨강 · 1+1은 반', () => {
  const pairs = mergePairs(store);
  const rows = [sheetHeader,
    ['시험 감자 지갑', '9900000000011', 20, 'O', 'O', '12'],
    ['시험 북극곰', '', 9, 'O', 'X', ''],
    ['시험 말랑이 1+1', '', 30, 'O', 'X', '25'],
    ['시험 감자 지갑(옛이름)', '9900000000011', 20, 'O', 'O', '3'],
    ['시험 북극곰', '1234', 9, 'O', 'X', '4'],
    ['시험 북극곰', '', 9, 'O', 'X', '두개'],
  ];
  const plan = planFromSheet(rows, catalog, pairs);
  assert.deepEqual(plan.map(p => [p.line, p.ok]), [[2, true], [4, true], [5, false], [6, false], [7, false]]);
  assert.equal(plan[0].before, 20); assert.equal(plan[0].after, 12); assert.equal(plan[0].sixshop, 7); assert.equal(plan[0].smartstore, 7);
  assert.equal(plan[1].sixshop, 10); assert.equal(plan[1].smartstore, null);
  assert.match(plan[2].reason, /이름/); assert.match(plan[3].reason, /바코드/);
  assert.equal(bulkEntry(plan[0], { email: 't@example.com' }, new Date('2026-12-12T03:00:00Z'), 'bulk-count:x').source, 'bulk-count');
  assert.match(planFromSheet([['다른', '칸']], catalog, pairs)[0].reason, /첫 줄/);
});

test('엑셀이 압축해 저장한 파일(공유 문자열)도 읽는다', async () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="F1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="F2"><v>7</v></c></row></sheetData></worksheet>';
  const shared = '<sst><si><t>상품홈 이름</t></si><si><t>실사</t></si><si><t>시험 감자 지갑</t></si></sst>';
  const files = [['xl/worksheets/sheet1.xml', sheet], ['xl/sharedStrings.xml', shared]];
  const enc = new TextEncoder(); const parts = []; const central = []; let offset = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name); const raw = enc.encode(text); const data = deflateRawSync(raw);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    parts.push(l, Buffer.from(n), data);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    central.push(c, Buffer.from(n)); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 8); e.writeUInt16LE(2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  const rows = await readXlsx(Buffer.concat([...parts, cd, e]));
  assert.equal(rows[0][0], '상품홈 이름'); assert.equal(rows[0][5], '실사'); assert.equal(rows[1][0], '시험 감자 지갑'); assert.equal(rows[1][5], '7');
});

test('연결 추가: 상품홈 하나 + 식스샵이나 스스 하나는 꼭', () => {
  const r = linkRequest({ product: { id: 't-none', name: '시험 짝없음' }, sixshop: { sku: 'SKU-9', label: '시험' }, who: { email: 't@example.com' }, now: new Date('2026-12-12T03:00:00Z') });
  assert.equal(r.phId, 't-none'); assert.equal(r.sixshopSku, 'SKU-9'); assert.equal(r.ssOrigin, null); assert.equal(r.status, 'new');
  assert.throws(() => linkRequest({ product: { id: 'x' } }), /하나는/);
  assert.equal(mergePairs({ requests: { z: r } })['t-none'].sixshop, true);
});
