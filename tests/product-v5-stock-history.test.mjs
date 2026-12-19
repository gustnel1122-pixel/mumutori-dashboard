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

test('주문 · 입고 · 폐기 · 수기 판매 · 조정 이력은 사람이 읽는 이름으로 보이고 기타는 모르는 종류에만 남는다', () => {
  const day = d => `2026-12-${String(d).padStart(2,'0')}T12:00:00+09:00`;
  const {entries} = stockHistory({stock:5, lotHistory:[
    {eventType:'mall_order', channel:'commerce', orderSuffix:'HXH9', at:day(18), stockBefore:7, stockAfter:6, memo:'private'},
    {eventType:'mall_order', channel:'smartstore', orderSuffix:'6241', at:day(17), stockBefore:9, stockAfter:8},
    {eventType:'mall_order', channel:'coupang', orderSuffix:'2026121900009876', at:day(16), stockBefore:10, stockAfter:9},
    {eventType:'mall_order', action:'자사몰 주문', at:day(15), stockBefore:11, stockAfter:10},
    {eventType:'sixshop_order_reservation', at:day(14), stockBefore:13, stockAfter:11},
    {eventType:'receive', batch:'3차', at:day(13), stockBefore:0, stockAfter:13},
    {eventType:'discard', reason:'불량', action:'불량 −1 (사장님 확인)', at:day(12), stockBefore:14, stockAfter:13},
    {eventType:'cash_sale', cashSoldAt:day(11), at:day(11), stockBefore:15, stockAfter:14},
    {eventType:'manual_cash_sale', saleAt:day(10), at:day(10), stockBefore:16, stockAfter:15},
    {eventType:'reported_sale', at:day(9), stockBefore:18, stockAfter:16},
    {eventType:'stock_correction', action:'실사 전 출고 · 두 번 빼기 되돌림', at:day(8), stockBefore:17, stockAfter:18},
    {eventType:'manual_adjust', action:'택 작업 남은 스티커 −1', at:day(7), stockBefore:18, stockAfter:17},
    {eventType:'stock_adjustment', action:'임시값 0→18', at:day(6), stockBefore:0, stockAfter:18},
    {eventType:'pos_stock_reconciliation', at:day(5), stockBefore:20, stockAfter:19},
    {action:'출고', at:day(4), stockBefore:21, stockAfter:20},
    {action:'11/19 매장 현금 판매 1 · 토스포스 미등록', at:day(3), stockBefore:22, stockAfter:21},
    {action:'기존 회차 원가 이관', at:day(2)},
    {eventType:'future_kind', action:'연락처 010-1234-5678 주문 20261201ABCD7777', at:day(1), stockBefore:23, stockAfter:22},
  ]});
  assert.deepEqual(entries.map(({date, type, delta, memo}) => [date.day, type, delta, memo]), [
    ['2026-12-18','자사몰 주문',-1,'주문 끝 4자리 HXH9'],
    ['2026-12-17','스마트스토어 주문',-1,'주문 끝 4자리 6241'],
    ['2026-12-16','쿠팡 주문',-1,'주문 끝 4자리 9876'],
    ['2026-12-15','자사몰 주문',-1,'주문 반영'],
    ['2026-12-14','자사몰 주문',-2,'주문 확보 · 포장 전'],
    ['2026-12-13','입고',13,'3차 입고'],
    ['2026-12-12','폐기·차이',-1,'불량 −1 (사장님 확인)'],
    ['2026-12-11','현장 판매',-1,'현금'],
    ['2026-12-10','현장 판매',-1,'현금'],
    ['2026-12-09','현장 판매',-2,'판매 보고'],
    ['2026-12-08','재고 정정',1,'실사 전 출고 · 두 번 빼기 되돌림'],
    ['2026-12-07','재고 조정',-1,'택 작업 남은 스티커 −1'],
    ['2026-12-06','재고 조정',18,'임시값 0→18'],
    ['2026-12-05','포스 판매',-1,'포스 재고 대조'],
    ['2026-12-04','출고',-1,'옛 기록'],
    ['2026-12-03','현장 판매',-1,'11/19 매장 현금 판매 1 · 토스포스 미등록'],
    ['2026-12-02','원가 기록',null,'기존 회차 원가 이관'],
    ['2026-12-01','기타',-1,'연락처 전화번호 숨김 주문 …7777'],
  ]);
  const shown = JSON.stringify(entries);
  assert.doesNotMatch(shown, /private|010-1234|2026121900009876|20261201ABCD/);
});
