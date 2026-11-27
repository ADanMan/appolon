import {test} from 'node:test';import assert from 'node:assert/strict';
import {Book} from '../src/book.js';import {Orders} from '../src/orders.js';import {Operations} from '../src/operations.js';import {Cash} from '../src/cash.js';import {exportBook} from '../src/data.js';import {restoreInto} from '../src/restore.js';
function setup(){const b=new Book(':memory:'),o=new Orders(b),ops=new Operations(b),cash=new Cash(b);b.account('a','A');b.account('b','B');b.instrument('ABC','ABC',100);b.deposit('a',10000,'da');b.deposit('b',2000,'db');return {b,o,ops,cash};}
test('withdrawals respect order reservations; transfers conserve book-wide cash and preview rolls back',()=>{
 const {b,o,cash}=setup();o.create({id:'reserve',account:'a',symbol:'ABC',side:'BUY',quantity:60,limit:100});o.submit('reserve');
 assert.equal(cash.available('a').withdrawable,4000);assert.throws(()=>cash.run({reference:'too-large',kind:'WITHDRAW',source:'a',amount:5000,reason:'Test'},false),/available/);
 const movement={reference:'withdraw',kind:'WITHDRAW',source:'a',amount:3000,reason:'Recorded withdrawal'};
 const preview=cash.run(movement,true);assert.equal(b.portfolio('a').cash,10000);cash.run({...movement,expected:preview.review},false);assert.equal(b.portfolio('a').cash,7000);assert.equal(o.available('a').cash,1000);o.cancel('reserve');
 cash.run({reference:'transfer',kind:'TRANSFER',source:'a',destination:'b',amount:1000,reason:'Internal transfer'},false);assert.equal(b.portfolio('a').cash,6000);assert.equal(b.portfolio('b').cash,3000);assert.equal(b.portfolio('a').cash+b.portfolio('b').cash,9000);
 assert.throws(()=>cash.run(movement,false),/already exists/);assert.throws(()=>cash.run({reference:'same',kind:'TRANSFER',source:'a',destination:'a',amount:1,reason:'Invalid'},false));b.close();
});
test('unsettled sale proceeds cannot fund withdrawals and outstanding purchases remain protected',()=>{
 const {b,ops,cash}=setup();b.trade('a','ABC','BUY',100,100,'buy');b.trade('a','ABC','SELL',10,200,'sell');assert.equal(b.portfolio('a').cash,2000);assert.equal(cash.available('a').withdrawable,0);
 const out={reference:'out',kind:'WITHDRAW',source:'a',amount:1000,reason:'Withdrawal'};assert.throws(()=>cash.run(out,false),/available/);
 ops.transition('buy','MATCHED','Match');ops.transition('buy','SETTLED','Settle');assert.equal(cash.available('a').withdrawable,0);
 ops.transition('sell','MATCHED','Match');ops.transition('sell','SETTLED','Settle');assert.equal(cash.available('a').withdrawable,2000);cash.run(out,false);assert.equal(ops.balances('a').cash,1000);b.close();
});
test('cash movement registry restores paired postings and their historical reservation checks',()=>{
 const {b,o,cash}=setup();o.create({id:'reserve',account:'a',symbol:'ABC',side:'BUY',quantity:50,limit:100});o.submit('reserve');cash.run({reference:'move',kind:'TRANSFER',source:'a',destination:'b',amount:1000,reason:'Allocation'},false);o.cancel('reserve');
 const snapshot=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(snapshot.version,10);const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,9000);assert.equal(t.portfolio('b').cash,3000);assert.deepEqual(JSON.parse(JSON.stringify(new Cash(t).list())),snapshot.cashMovements);t.close();
 const invalid=structuredClone(snapshot);invalid.cashMovements[0].amount=9000;invalid.cashMovements[0].payload.afterSource=1000;invalid.cashMovements[0].payload.afterDestination=11000;invalid.events.find(e=>e.id===invalid.cashMovements[0].payload.sourceEvent).cash=-9000;invalid.events.find(e=>e.id===invalid.cashMovements[0].payload.destinationEvent).cash=9000;const empty=new Book(':memory:');new Orders(empty);assert.throws(()=>restoreInto(empty,invalid),/historical available funds/);assert.equal(empty.accounts().length,0);empty.close();b.close();
});

test('recipient overflow rolls back both transfer legs and movement evidence',()=>{
 const b=new Book(':memory:'),c=new Cash(b);b.account('a','A');b.account('b','B');b.deposit('a',100,'da');b.deposit('b',Number.MAX_SAFE_INTEGER,'db');
 assert.throws(()=>c.run({reference:'overflow',kind:'TRANSFER',source:'a',destination:'b',amount:1,reason:'Test'},false),/safe integer/);assert.equal(b.portfolio('a').cash,100);assert.equal(b.events().length,2);assert.equal(c.list().length,0);
 c.run({reference:'out',kind:'WITHDRAW',source:'a',amount:1,reason:'Test'},false);assert.throws(()=>b.db.exec('DELETE FROM cash_movements'),/immutable/);assert.throws(()=>b.db.exec('UPDATE cash_movements SET amount=2'),/immutable/);b.close();
});

test('legacy settlement boundaries remain valid when later withdrawals use received sale proceeds',()=>{
 const b=new Book(':memory:');b.db.exec('CREATE TABLE settlement_events(id INTEGER PRIMARY KEY,event_id INTEGER NOT NULL REFERENCES events(id),status TEXT NOT NULL,note TEXT NOT NULL,at TEXT NOT NULL)');b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');b.trade('a','ABC','BUY',100,100,'buy');
 for(const status of ['MATCHED','SETTLED'])b.db.prepare('INSERT INTO settlement_events(event_id,status,note,at) VALUES(2,?,?,?)').run(status,'Legacy settlement',new Date().toISOString());
 const c=new Cash(b),ops=new Operations(b);b.trade('a','ABC','SELL',100,200,'sale');ops.transition('sale','MATCHED','Match');ops.transition('sale','SETTLED','Settle');c.run({reference:'withdraw',kind:'WITHDRAW',source:'a',amount:15000,reason:'Paid out'},false);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(new Operations(t).balances('a').cash,5000);assert.equal(new Cash(t).available('a').withdrawable,5000);t.close();b.close();
});
