import test from 'node:test';
import a from 'node:assert/strict';
import F from '../src/fin-core.js';
import {spendingBreakdown} from '../src/fin-spend-structure.mjs';
const row={id:'x',kind:'out',date:'2027-05-13',amount:12000,method:'토스이체',evidence:'없음',status:F.NEEDS,category:''};
test('one review reason per row; an entered purpose, a tax check and unregistered bank evidence are not a second unclassified outflow',()=>{
 const b={entries:{},bankReviews:{z:{status:'REVIEW'}},importReviews:{i:{status:'REVIEW'}},meta:{}};
 const variants=[['a',{},'expense'],['b',{kind:'in'},'income'],['c',{category:'기타',check:'한 가지 확인'},'other'],
 ['d',{category:'소모품'},'assigned'],['e',{category:'소모품',ai:{status:'applied'},vatTreatment:'review'},'tax'],
 ['f',{status:'ok',category:'소모품'},''],['g',{kind:'move'},''],['h',{status:'void'},''],['i',{category:'카드대금',cardSettlement:{version:1,previous:'',hadCategory:true}},'']];
 for(const [id,v,g] of variants){b.entries[id]={...row,id,...v};a.equal(F.reviewGroup(b.entries[id]),g);}
 a.deepEqual(F.reviewCounts(b),{expense:1,income:1,other:1,tax:1,assigned:1,action:3,bank:1,extra:1});
 const n=spendingBreakdown(F,b,'2027-05-13','2027-05-13',new Date('2027-05-17T05:00:00Z'));
 a.equal(n.status,'ready');a.equal(n.unclassified.length,1);a.equal(n.groups.find(x=>x.name==='소모품').count,2);
});
