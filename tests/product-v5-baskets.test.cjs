'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('basket edits preserve product data and track assignments per option', async () => {
  const {applyBasketChange, assignedBaskets, productBaskets, normalizeBaskets} = await import('../preview-v5/baskets.mjs');
  const product = {id:'p',stock:6,goods:{options:[
    {id:'a',name:'기본',barcode:'8800000000001'}, {id:'b',name:'모자',barcode:'8800000000002'}
  ]}};
  const products = [product];
  const before = structuredClone(products);
  let state = normalizeBaskets(null);
  for (const number of ['3','７']) state = applyBasketChange(state,products,{type:'save',original:null,number,name:''});
  const options = [{key:'id:a',baskets:[3,7]},{key:'id:b',baskets:[7]}];
  state = applyBasketChange(state,products,{type:'assign',productId:'p',options});
  assert.deepEqual(assignedBaskets(state,'p','id:a'),[3,7]);
  assert.deepEqual(assignedBaskets(state,'p','id:b'),[7]);
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:3,number:7,name:''}),/이미 사용 중/);
  state = applyBasketChange(state,products,{type:'save',original:3,number:8,name:'선반'});
  assert.deepEqual(productBaskets(state,product),[7,8]);
  state = applyBasketChange(state,products,{type:'remove',number:7});
  assert.deepEqual(assignedBaskets(state,'p','id:a'),[8]);
  assert.deepEqual(assignedBaskets(state,'p','id:b'),[]);
  state = applyBasketChange(state,products,{type:'remove',number:8});
  assert.deepEqual(state,normalizeBaskets(null));
  assert.deepEqual(products,before);
});

test('basket assignments reject stale options and unknown basket numbers', async () => {
  const {applyBasketChange} = await import('../preview-v5/baskets.mjs');
  const products = [{id:'p'}];
  const state = applyBasketChange(null,products,{type:'save',original:null,number:999,name:'시험'});
  for (const option of [{key:'id:gone',baskets:[999]},{key:'product',baskets:[998]}]) {
    assert.throws(()=>applyBasketChange(state,products,{type:'assign',productId:'p',options:[option]}),/바뀌었어요/);
  }
  assert.deepEqual(state.assignments,[]);
});
