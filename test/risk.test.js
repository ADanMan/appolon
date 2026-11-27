import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {scenario} from '../src/risk.js';
test('scenario shocks holdings while preserving cash and original book',()=>{
 const b=new Book(':memory:');b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');b.trade('a','ABC','BUY',50,100,'b');
 const r=scenario(b,'a',{'ABC':-2000});assert.equal(r.pnl,-1000);assert.equal(r.projectedTotal,9000);assert.equal(r.cash,5000);assert.equal(r.holdings[0].shockBps,-2000);assert.equal(b.portfolio('a').total,10000);
 assert.equal(scenario(b,'a',{'ABC':-10000}).projectedTotal,5000);
 for(const shocks of [{ABC:-10001},{ABC:1.5},{UNKNOWN:100},null])assert.throws(()=>scenario(b,'a',shocks));b.close();
});
