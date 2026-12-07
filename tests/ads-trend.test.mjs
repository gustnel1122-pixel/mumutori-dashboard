import test from 'node:test';
import assert from 'node:assert/strict';
import { list, lastDays, monthlyText, noMoney } from '../src/ads-trend.js';

test('Firebase 배열 모양(없음·객체·구멍)을 목록으로', () => {
  assert.deepEqual(list(undefined), []);
  assert.deepEqual(list({0:'a',2:'b'}), ['a','b']);
  assert.deepEqual(list(['a',null,'b']), ['a','b']);
});
test('최근 7일은 오늘부터 거꾸로(달 넘김 포함)', () => {
  const days = lastDays('2030-03-02');
  assert.equal(days.length, 7);
  assert.equal(days[0], '2030-03-02');
  assert.equal(days[6], '2030-02-24');
});
test('월 검색 합계와 범위 글자', () => {
  assert.equal(monthlyText({monthlyPc:1000,monthlyMobile:200}), '1,200');
  assert.equal(monthlyText({monthlyPc:'10 미만',monthlyMobile:30}), 'PC 10 미만 · 폰 30');
  assert.equal(monthlyText({}), '미확인');
});
test('까닭 글의 금액은 가리고 검색 수는 둔다', () => {
  assert.equal(noMoney('누적 6만 3천 원 닿음'), '누적 (금액 가림) 닿음');
  assert.equal(noMoney('입찰 1,200원'), '입찰 (금액 가림)');
  assert.equal(noMoney('월 검색 50 미만'), '월 검색 50 미만');
});
