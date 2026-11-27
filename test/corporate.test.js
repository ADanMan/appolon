import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {Operations} from '../src/operations.js';
import {Corporate} from '../src/corporate.js';
import {exportBook} from '../src/data.js';
import {restoreInto} from '../src/restore.js';
function setup(){const b=new Book(':memory:'),o=new Orders(b),ops=new Operations(b),c=new Corporate(b);b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');b.trade('a','ABC','BUY',40,100,'opening');ops.transition('opening','MATCHED','Match');ops.transition('opening','SETTLED','Settled');return {b,o,ops,c};}
test('split adjusts positions and price, replaces working remainder with reviewable draft, and preserves old fills',()=>{
 const {b,o,ops,c}=setup();o.create({id:'buy',account:'a',symbol:'ABC',side:'BUY',quantity:10,limit:100});o.submit('buy');o.fill('buy',2,100,'partial');
 const input={reference:'split-2',symbol:'ABC',kind:'SPLIT',numerator:2,denominator:1,reason:'Issuer split'};
 const preview=c.run(input,true);assert.equal(preview.payload.allocations[0].quantityAfter,84);assert.equal(b.portfolio('a').holdings[0].quantity,42);assert.equal(o.get('buy').status,'PARTIAL');assert.equal(c.list().length,0);
 const action=c.run(input,false);assert.equal(b.portfolio('a').holdings[0].quantity,84);assert.equal(b.instruments()[0].price,50);assert.equal(b.portfolio('a').cash,5800);
 assert.equal(ops.balances('a').positions.ABC,80);assert.equal(o.get('buy').status,'CANCELLED');const replacement=o.get(action.payload.replacements[0].replacement);assert.equal(replacement.quantity,16);assert.equal(replacement.limit_price,50);assert.equal(replacement.status,'DRAFT');
 assert.equal(b.events().find(e=>e.reference==='partial').quantity,2);ops.transition('partial','MATCHED','Match after split');ops.transition('partial','SETTLED','Settled after split');assert.equal(ops.balances('a').positions.ABC,84);
 assert.throws(()=>c.run(input,false),/already exists/);const snapshot=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(new Orders(t).get(replacement.id).quantity,16);assert.equal(new Operations(t).balances('a').positions.ABC,84);t.close();b.close();
});
test('dividend uses explicit record basis, credits cash once, and corporate snapshot round-trips',()=>{
 const {b,o,ops,c}=setup();o.create({id:'p',account:'a',symbol:'ABC',side:'BUY',quantity:2,limit:100});o.submit('p');o.fill('p',2,100,'partial');
 const dividend=c.run({reference:'dividend',kind:'DIVIDEND',symbol:'ABC',rate:10,basis:'SETTLED',reason:'Cash payment'},false);assert.equal(dividend.payload.allocations[0].eligible,40);assert.equal(b.portfolio('a').cash,6200);assert.equal(ops.balances('a').cash,6400);
 c.run({reference:'split',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'Issuer split'},false);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(snapshot.version,10);const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);const restored=JSON.parse(JSON.stringify(exportBook(t)));delete restored.exportedAt;delete snapshot.exportedAt;assert.deepEqual(restored,snapshot);
 assert.equal(new Operations(t).balances('a').positions.ABC,80);assert.equal(t.portfolio('a').holdings[0].quantity,84);t.close();b.close();
});
test('fractional quantities or cents reject the whole action without changes',()=>{
 const {b,c,ops}=setup();b.trade('a','ABC','SELL',1,100,'odd');ops.transition('odd','MATCHED','Match');ops.transition('odd','SETTLED','Settled');
 assert.throws(()=>c.run({reference:'reverse',kind:'SPLIT',symbol:'ABC',numerator:1,denominator:2,reason:'Reverse'},false),/fractional/);
 assert.equal(b.instruments()[0].price,100);assert.equal(c.list().length,0);assert.equal(b.portfolio('a').holdings[0].quantity,39);b.close();
});
test('reverse split retains valid historical settlements during snapshot restoration',()=>{
 const b=new Book(':memory:'),o=new Orders(b),ops=new Operations(b),c=new Corporate(b);b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');
 for(const ref of ['first','second']){b.trade('a','ABC','BUY',3,100,ref);ops.transition(ref,'MATCHED','Match');ops.transition(ref,'SETTLED','Settled');}
 c.run({reference:'reverse',kind:'SPLIT',symbol:'ABC',numerator:1,denominator:2,reason:'Reverse'},false);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(new Operations(t).balances('a').positions.ABC,3);t.close();b.close();
});

test('fractional split prices and tampered dividend evidence are rejected atomically',()=>{
 const {b,c}=setup();c.master.price('ABC',101,'Reference mark');const count=b.events().length;
 assert.throws(()=>c.run({reference:'fractional-price',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'Split'},false),/fractional/);assert.equal(b.events().length,count);assert.equal(b.instruments()[0].price,101);assert.equal(c.list().length,0);
 c.run({reference:'cash',kind:'DIVIDEND',symbol:'ABC',basis:'TRADE',rate:10,reason:'Payment'},false);const snapshot=JSON.parse(JSON.stringify(exportBook(b)));snapshot.corporateActions[0].payload.allocations[0].eligible=99;const t=new Book(':memory:');new Orders(t);assert.throws(()=>restoreInto(t,snapshot),/Dividend calculation mismatch/);assert.equal(t.events().length,0);assert.equal(t.accounts().length,0);t.close();b.close();
});

test('successive splits retain replacement lineage and round-trip all pending drafts',()=>{
 const {b,o,c,ops}=setup();o.create({id:'working',account:'a',symbol:'ABC',side:'BUY',quantity:4,limit:100});o.submit('working');
 const one=c.run({reference:'one',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'First split'},false);
 const two=c.run({reference:'two',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'Second split'},false);
 assert.equal(o.get(one.payload.replacements[0].replacement).status,'CANCELLED');assert.equal(o.get(two.payload.replacements[0].replacement).quantity,16);
 const s=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,s);assert.equal(new Operations(t).balances('a').positions.ABC,160);assert.equal(new Orders(t).get(two.payload.replacements[0].replacement).limit_price,25);t.close();b.close();
});

test('legacy settlements without book boundaries survive migration and later splits',()=>{
 const b=new Book(':memory:');b.db.exec('CREATE TABLE settlement_events(id INTEGER PRIMARY KEY,event_id INTEGER NOT NULL REFERENCES events(id),status TEXT NOT NULL,note TEXT NOT NULL,at TEXT NOT NULL)');b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');b.trade('a','ABC','BUY',40,100,'opening');
 const at=new Date().toISOString();for(const status of ['MATCHED','SETTLED'])b.db.prepare('INSERT INTO settlement_events(event_id,status,note,at) VALUES(2,?,?,?)').run(status,'Legacy confirmation',at);
 b.trade('a','ABC','BUY',2,100,'pending');const c=new Corporate(b);c.run({reference:'legacy-split',kind:'SPLIT',symbol:'ABC',numerator:4,denominator:2,reason:'Equivalent whole-unit split'},false);
 const s=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(s.settlements[0].as_of,null);const t=new Book(':memory:');new Orders(t);restoreInto(t,s);assert.equal(new Operations(t).balances('a').positions.ABC,80);assert.equal(t.portfolio('a').holdings[0].quantity,84);t.close();b.close();
});
test('split scales settled-only holdings after a complete pending sale and retains zero-unit evidence',()=>{
 const {b,c,ops}=setup();b.trade('a','ABC','SELL',40,100,'exit-pending');b.account('b','B');b.deposit('b',1000,'peer-fund');b.trade('b','ABC','BUY',1,100,'peer-buy');
 const action=c.run({reference:'settled-only-split',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'Issuer split'},false);
 assert.equal(ops.balances('a').positions.ABC,80);assert.equal(b.portfolio('a').holdings.length,0);assert.equal(action.payload.allocations[0].quantityBefore,0);assert.equal(action.payload.allocations[0].quantityAfter,0);
 c.run({reference:'settled-income',kind:'DIVIDEND',symbol:'ABC',rate:10,basis:'SETTLED',reason:'Confirmed entitlement'},false);assert.equal(c.list()[1].payload.allocations[0].cash,800);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),copy=new Book(':memory:');restoreInto(copy,snapshot);assert.equal(new Operations(copy).balances('a').positions.ABC,80);copy.close();const bad=structuredClone(snapshot);bad.corporateActions[0].payload.allocations.shift();const rejected=new Book(':memory:');assert.throws(()=>restoreInto(rejected,bad),/corporate/i);assert.equal(rejected.accounts().length,0);rejected.close();ops.transition('exit-pending','MATCHED','Match');ops.transition('exit-pending','SETTLED','Delivery');assert.equal(ops.balances('a').positions.ABC,undefined);b.close();
});
test('split records a marker for net-zero pending trades so later settlements use adjusted units',()=>{
 const b=new Book(':memory:'),ops=new Operations(b),c=new Corporate(b);b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'fund');b.trade('a','ABC','BUY',2,100,'buy-pending');b.trade('a','ABC','SELL',2,100,'sell-pending');
 c.run({reference:'pending-split',kind:'SPLIT',symbol:'ABC',numerator:2,denominator:1,reason:'Issuer split'},false);ops.transition('buy-pending','MATCHED','Match');ops.transition('buy-pending','SETTLED','Delivery');assert.equal(ops.balances('a').positions.ABC,4);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),copy=new Book(':memory:');restoreInto(copy,snapshot);assert.equal(new Operations(copy).balances('a').positions.ABC,4);copy.close();ops.transition('sell-pending','MATCHED','Match');ops.transition('sell-pending','SETTLED','Delivery');assert.equal(ops.balances('a').positions.ABC,undefined);b.close();
});
