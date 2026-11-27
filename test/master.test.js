import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {Master} from '../src/master.js';
import {exportBook} from '../src/data.js';
import {restoreInto} from '../src/restore.js';
test('create own account, instrument and fund it; definitions and price marks are audited',()=>{
 const b=new Book(':memory:');new Orders(b);const m=new Master(b);
 m.account('personal','Personal Portfolio','Initial setup');m.instrument('OWN','Own ETF',1000,'Manual reference');
 b.deposit('personal',100000,'fund-personal');b.trade('personal','OWN','BUY',10,1000,'opening');
 m.price('OWN',1200,'Closing reference');assert.equal(b.portfolio('personal').cash,90000);assert.equal(b.portfolio('personal').total,102000);
 assert.equal(m.history().length,3);assert.equal(m.history()[2].before.price,1000);assert.equal(m.history()[2].after.price,1200);
 assert.throws(()=>m.account('personal','Duplicate','test'),/UNIQUE/);assert.equal(m.history().length,3);
 assert.throws(()=>m.instrument('bad symbol','Bad',100,'test'));assert.throws(()=>m.price('OWN',0,'test'));assert.throws(()=>m.price('UNKNOWN',100,'test'));assert.throws(()=>m.price('OWN',100,''));
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);
 assert.deepEqual(JSON.parse(JSON.stringify(new Master(t).history())),snapshot.masterAudit);assert.equal(t.portfolio('personal').total,102000);t.close();b.close();
});
test('unsafe valuation rejects reference price update and its audit atomically',()=>{
 const b=new Book(':memory:');const m=new Master(b);m.account('a','A','Setup');m.instrument('ABC','ABC',1,'Setup');b.deposit('a',Number.MAX_SAFE_INTEGER,'d');b.trade('a','ABC','BUY',2,1,'b');
 assert.throws(()=>m.price('ABC',Number.MAX_SAFE_INTEGER,'Unsafe'),/safe integer/);assert.equal(b.instruments()[0].price,1);assert.equal(m.history().length,2);b.close();
});
