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

test('people make and find baskets by place name only; numbers stay internal keys', async () => {
  const {applyBasketChange, basketLabel, findBasketByName, normalizeBaskets, productBaskets} = await import('../preview-v5/baskets.mjs');
  const products = [{id:'rice'},{id:'bread'},{id:'duck'}];
  // Old data: unnamed numbered baskets 1~5 keep working and read '바구니 N'.
  let state = normalizeBaskets({baskets:{a:{number:1},b:{number:2},c:{number:3},d:{number:4},e:{number:5}}});
  assert.deepEqual(state.baskets.map(basketLabel),['바구니 1','바구니 2','바구니 3','바구니 4','바구니 5']);
  state = applyBasketChange(state,products,{type:'save',original:null,name:'  1500원존 매대 선반안 '});
  const place = state.baskets.find(item => item.name === '1500원존 매대 선반안');
  assert.equal(place.number,101);
  for (const name of ['1500원존 매대 선반안',' 1500원존 매대 선반안  ','1500원존 매대 선반 안','１５００원존매대선반안']) {
    assert.throws(()=>applyBasketChange(state,products,{type:'save',original:null,name}),/같은 이름/);
  }
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:null,name:'   '}),/이름/);
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:null,name:'바구니 1'}),/같은 이름/);
  // The owner's numbered store basket keeps its own number.
  state = applyBasketChange(state,products,{type:'save',original:null,name:'6'});
  assert.deepEqual(state.baskets.find(item => item.number === 6),{number:6,name:'바구니 6'});
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:null,name:'바구니 6번'}),/같은 이름/);
  state = applyBasketChange(state,products,{type:'save',original:null,name:'계산대 옆'});
  assert.equal(state.baskets.find(item => item.name === '계산대 옆').number,102);
  state = applyBasketChange(state,products,{type:'assign',productId:'rice',options:[{key:'product',baskets:[101]}]});
  state = applyBasketChange(state,products,{type:'assign',productId:'duck',options:[{key:'product',baskets:[6]}]});
  assert.equal(findBasketByName(state,'1500원존매대선반안').number,101);
  assert.equal(findBasketByName(state,'바구니 6').number,6);
  assert.equal(findBasketByName(state,'6').number,6);
  assert.equal(findBasketByName(state,'101'),null);
  assert.equal(findBasketByName(state,''),null);
  // Renaming keeps the hidden key and the products in the basket.
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:101,name:'계산대 옆'}),/같은 이름/);
  assert.throws(()=>applyBasketChange(state,products,{type:'save',original:101,name:''}),/이름/);
  state = applyBasketChange(state,products,{type:'save',original:101,name:'입구 선반'});
  assert.deepEqual(state.baskets.find(item => item.number === 101),{number:101,name:'입구 선반'});
  assert.deepEqual(productBaskets(state,products[0]),[101]);
  state = applyBasketChange(state,products,{type:'save',original:1,name:'창가 선반'});
  assert.equal(basketLabel(state.baskets.find(item => item.number === 1)),'창가 선반');
  // A script may still pass the key it means.
  state = applyBasketChange(state,products,{type:'save',original:null,number:7,name:'바구니 7'});
  assert.deepEqual(state.baskets.find(item => item.number === 7),{number:7,name:'바구니 7'});
});
