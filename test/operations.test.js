import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Operations} from '../src/operations.js';
function setup(){const b=new Book(':memory:');b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');b.trade('a','ABC','BUY',50,100,'buy');return {b,ops:new Operations(b)};}
test('settlement view changes separately from trade book without double posting',()=>{
 const {b,ops}=setup();assert.equal(ops.list('a')[0].status,'PENDING');assert.equal(ops.balances('a').cash,10000);assert.deepEqual(ops.balances('a').positions,{});
 assert.throws(()=>ops.transition('buy','SETTLED','skip matching'),/transition/);
 ops.transition('buy','MATCHED','Matched to demo confirmation');ops.transition('buy','SETTLED','Confirmed demo settlement');
 assert.equal(ops.balances('a').cash,5000);assert.equal(ops.balances('a').positions.ABC,50);assert.equal(b.events().length,2);assert.equal(b.portfolio('a').cash,5000);
 assert.throws(()=>ops.transition('buy','SETTLED','duplicate'),/transition/);
 b.trade('a','ABC','SELL',20,110,'sell');assert.equal(ops.list('a')[1].status,'PENDING');assert.equal(ops.balances('a').positions.ABC,50);
 ops.transition('sell','FAILED','Custodian mismatch');ops.transition('sell','MATCHED','Corrected confirmation');ops.transition('sell','SETTLED','Confirmed');
 assert.equal(ops.balances('a').cash,7200);assert.equal(ops.balances('a').positions.ABC,30);b.close();
});
test('cannot settle sale before underlying units have settled',()=>{
 const {b,ops}=setup();b.trade('a','ABC','SELL',10,100,'sell');ops.transition('sell','MATCHED','Match');assert.throws(()=>ops.transition('sell','SETTLED','Too early'),/settled position/);assert.equal(ops.list('a')[1].status,'MATCHED');assert.equal(ops.history().length,1);b.close();
});
test('reconciliation records complete snapshot differences without correcting book',()=>{
 const {b,ops}=setup();const r=ops.reconcile('a','statement-1','TRADE',4900,{ABC:49});
 assert.equal(r.result.status,'BREAK');assert.equal(r.result.cash.delta,100);assert.equal(r.result.positions[0].delta,1);assert.equal(b.portfolio('a').cash,5000);
 const matched=ops.reconcile('a','statement-2','TRADE',5000,{ABC:50});assert.equal(matched.result.status,'MATCH');assert.throws(()=>ops.reconcile('a','statement-2','TRADE',5000,{ABC:50}),/UNIQUE/);
 const settled=ops.reconcile('a','statement-settled','SETTLED',10000,{});assert.equal(settled.result.status,'MATCH');
 assert.throws(()=>ops.reconcile('a','bad','TRADE',5000,{BAD:10}),/Unknown instrument/);
 const asOf=r.as_of; b.trade('a','ABC','BUY',1,100,'later');assert.equal(ops.reconciliations()[0].as_of,asOf);assert.equal(ops.reconciliations()[0].result.cash.actual,5000);b.close();
});
