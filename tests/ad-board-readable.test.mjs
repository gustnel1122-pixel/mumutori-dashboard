import assert from 'node:assert/strict';
import test from 'node:test';
import {observed} from '../src/ads-private.js';
import {REEL_CANDIDATE,TERMS} from '../src/ad-board-guide.mjs';
test('unreported, invalid and negative legacy values are not sold/spent zero',()=>{
 for(const value of [null,undefined,'',' ',false,true,'example',NaN,-1,Infinity,[]]){
  assert.equal(observed(value),null);
 }
 assert.equal(observed(0),0);assert.equal(observed('0'),0);assert.equal(observed(2.5),2.5);
});
test('explanation and example point to the canonical labeled organic reel',()=>{
 assert.equal(REEL_CANDIDATE.url,'https://www.instagram.com/mumutori_shop/reel/Dg9x_8mzf1C/');
 assert.ok(TERMS.some(([,ex])=>ex.includes('구매 0건이라는 뜻은 아니에요')));
 assert.ok(TERMS.some(([,ex])=>ex.includes('이익은 아니에요')));
});
