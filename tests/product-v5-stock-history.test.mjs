import test from 'node:test';
import assert from 'node:assert/strict';
import {stockHistory} from '../preview-v5/stock-history.mjs';

test('실시간 차감과 일괄 차감을 구분하고 중복 방지 표식은 건너뛴다', () => {
  const {stock, entries} = stockHistory({stock:9, lotHistory:{
    daily:{eventType:'pos_sale_deduction', saleDate:'2026-11-29', at:'2026-11-30T16:00:00Z', stockBefore:10, stockAfter:9},
    marker:{eventType:'pos_realtime_day', saleDate:'2026-12-02', stockBefore:8, stockAfter:8, stockApplied:false},
    realtime:{eventType:'pos_sale_deduction', eventId:'toss-realtime:fake', realtimeSaleAt:'2026-12-01T16:00:00Z', stockBefore:9, stockAfter:8},
    reversal:{eventType:'pos_sale_reversal', realtimeOrderUpdatedAt:'2026-12-03T00:00:00Z', stockBefore:8, stockAfter:9},
  }});
  assert.equal(stock, 9);
  assert.deepEqual(entries.map(row => [row.date.day, row.type, row.delta, row.remaining]), [
    ['2026-12-03','실시간 판매',1,9], ['2026-12-02','실시간 판매',-1,8], ['2026-11-29','포스 판매',-1,9],
  ]);
});

test('같은 입고표와 차수는 한 행으로 표시하며 수량이 다르면 더하지 않는다', () => {
  const {entries} = stockHistory({
    receipts:[{batch:1,date:'2026-10-24',status:'입고 완료',quantity:50}, {batch:2,status:'배송 중',quantity:40}],
    lots:[{batch:'1차',receivedDate:'2026-10-24',status:'입고 완료',quantity:150},
      {batch:'2차',status:'미도착',quantity:300}, {batch:'3차',receivedDate:'2026-11-12',status:'입고 완료',quantity:20}],
  });
  assert.deepEqual(entries.map(({type, delta, remaining, memo}) => [type, delta, remaining, memo]), [
    ['입고',20,null,'3차 입고 차수'], ['입고',null,null,'1차 수량 상이 (입고표 50개 · 차수 150개)'],
  ]);
});

test('현장 판매 및 실사 이력은 기록된 값만 사용하고 원문 메모를 내보내지 않는다', () => {
  const {stock, entries} = stockHistory({stock:null, lotHistory:[
    {eventType:'physical_count', countedAt:'2026-12-02T08:15:00.000Z', stockAfter:91, stockDelta:91},
    {eventType:'manual_store_sale', at:'2026-12-02T08:19:49.187Z', payment:'cash', stockBefore:13, stockAfter:11, memo:'private'},
    {eventType:'closing_count_record', at:'2026-12-03T00:00:00Z', available:10},
  ]});
  assert.equal(stock, null);
  assert.deepEqual(entries.map(({type, delta, remaining, memo}) => [type, delta, remaining, memo]), [
    ['실사',null,null,'실사 기록 · 재고 미반영'], ['현장 판매',-2,11,'현금'], ['실사',null,91,'실사 반영'],
  ]);
});

test('same-day POS adjustment keeps its sale date and preserves the balance chain', () => {
  const {entries} = stockHistory({stock:11, lotHistory:[
    {eventType:'pos_stock_reconciliation', at:'2026-11-29T13:02:38Z', stockBefore:20, stockAfter:15},
    {eventType:'pos_sale_deduction', saleDate:'2026-11-29', at:'2026-11-30T16:17:49Z', stockBefore:15, stockAfter:14},
    {eventType:'physical_count', countedAt:'2026-12-01T20:30:39+09:00', stockBefore:14, stockAfter:13},
    {eventType:'manual_store_sale', at:'2026-12-02T08:19:49Z', stockBefore:13, stockAfter:11},
  ]});
  assert.deepEqual(entries.map(row => [row.date.day, row.delta, row.remaining]), [
    ['2026-12-02',-2,11], ['2026-12-01',-1,13],
    ['2026-11-29',-1,14], ['2026-11-29',-5,15],
  ]);
  for (let i = 0; i < entries.length - 1; i++) {
    assert.equal(entries[i + 1].remaining + entries[i].delta, entries[i].remaining);
  }
});

test('ties and records without times use reverse append order', () => {
  const date = '2026-11-29';
  const {entries} = stockHistory({lotHistory:{
    a:{date, countedAt:`${date}T20:00:01+09:00`, stockAfter:15},
    b:{date, at:date, recordedAt:`${date}T20:00:01+09:00`, stockAfter:14},
    c:{date, stockAfter:13},
    d:{date, stockAfter:12},
    e:{date, at:`${date}T20:00:02+09:00`, recordedAt:`${date}T19:00:00+09:00`, stockAfter:11},
  }});
  assert.deepEqual(entries.map(row => row.remaining), [11,12,13,14,15]);
});
