import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';

test('trade atomically exchanges cash for units, persists, and reconstructs history', () => {
 const b = new Book(':memory:');
 b.account('fund','Fund'); b.instrument('ABC','ABC Corp',2500);
 b.deposit('fund',100000,'deposit-1');
 const before = b.events().at(-1).id;
 b.trade('fund','ABC','BUY',10,2500,'fill-1');
 assert.equal(b.portfolio('fund').cash,75000);
 assert.equal(b.portfolio('fund').holdings[0].quantity,10);
 assert.equal(b.portfolio('fund',before).cash,100000);
 assert.equal(b.portfolio('fund',before).holdings.length,0);
 b.trade('fund','ABC','SELL',4,2600,'fill-2');
 assert.equal(b.portfolio('fund').cash,85400);
 assert.equal(b.portfolio('fund').holdings[0].quantity,6);
 assert.throws(()=>b.trade('fund','ABC','SELL',7,2500,'bad'),/position/);
 assert.equal(b.portfolio('fund').cash,85400);
 b.close();
});

test('rejects duplicate references, invalid units and insufficient cash', () => {
 const b = new Book(':memory:');
 b.account('a','A'); b.instrument('ABC','ABC',2500); b.deposit('a',1000,'d');
 assert.throws(()=>b.deposit('a',1000,'d'),/UNIQUE/);
 for (const q of [0,-1,1.5,NaN,Infinity]) assert.throws(()=>b.trade('a','ABC','BUY',q,100,'x'),/integer/);
 assert.throws(()=>b.trade('a','ABC','BUY',1,2500,'no'),/cash/);
 assert.equal(b.portfolio('a').cash,1000);
 b.close();
});

test('reopens a persistent ledger and isolates accounts', async () => {
 const {mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const dir=mkdtempSync(join(tmpdir(),'appolon-'));const path=join(dir,'test.sqlite');
 try {
  let b=new Book(path);b.account('a','A');b.account('b','B');b.instrument('ABC','ABC',100);
  b.deposit('a',1000,'d');b.trade('a','ABC','BUY',2,100,'f');b.close();
  b=new Book(path);
  assert.equal(b.portfolio('a').cash,800);assert.equal(b.portfolio('a').holdings[0].quantity,2);
  assert.equal(b.portfolio('b').total,0);assert.equal(b.events().length,2);
  assert.throws(()=>b.db.exec("UPDATE events SET cash=0"),/immutable/);
  b.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});
