import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
function setup(){const b=new Book(':memory:');b.account('a','A');b.account('b','B');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');return {b,o:new Orders(b)};}
test('submitted orders reserve cash; partial fills and cancellation release reservations',()=>{
 const {b,o}=setup();
 o.create({id:'1',account:'a',symbol:'ABC',side:'BUY',quantity:80,limit:100});
 assert.equal(o.get('1').status,'DRAFT');assert.equal(o.available('a').cash,10000);
 o.submit('1');assert.equal(o.available('a').cash,2000);
 o.create({id:'2',account:'a',symbol:'ABC',side:'BUY',quantity:30,limit:100});
 assert.throws(()=>o.submit('2'),/cash/);assert.equal(o.get('2').status,'DRAFT');
 o.fill('1',30,90,'fill-1');assert.equal(o.get('1').status,'PARTIAL');
 assert.equal(o.get('1').filled,30);assert.equal(b.portfolio('a').cash,7300);
 assert.equal(o.available('a').cash,2300);
 assert.throws(()=>o.fill('1',1,90,'fill-1'),/UNIQUE/);
 assert.equal(o.get('1').filled,30);
 o.cancel('1');assert.equal(o.available('a').cash,7300);
 assert.throws(()=>o.fill('1',1,90,'fill-late'),/active/);b.close();
});
test('sell reservations prevent overselling and fills obey limit and remaining quantity',()=>{
 const {b,o}=setup();b.trade('a','ABC','BUY',50,100,'opening');
 o.create({id:'s1',account:'a',symbol:'ABC',side:'SELL',quantity:40,limit:110});o.submit('s1');
 o.create({id:'s2',account:'a',symbol:'ABC',side:'SELL',quantity:20,limit:110});
 assert.throws(()=>o.submit('s2'),/position/);
 assert.throws(()=>o.fill('s1',40,100,'low'),/limit/);
 assert.throws(()=>o.fill('s1',41,110,'over'),/remaining/);
 o.fill('s1',40,120,'done');assert.equal(o.get('s1').status,'FILLED');
 assert.equal(b.portfolio('a').cash,9800);assert.equal(o.available('a').positions.ABC,10);
 assert.equal(o.available('b').cash,0);b.close();
});
test('notional compliance checks are persisted with rejection explanations',()=>{
 const {b,o}=setup();o.setLimit('a',2000);
 o.create({id:'large',account:'a',symbol:'ABC',side:'BUY',quantity:30,limit:100});
 assert.throws(()=>o.submit('large'),/limit/);
 assert.equal(o.get('large').status,'DRAFT');
 const event=o.audit().at(-1);assert.equal(event.action,'REJECTED');assert.match(event.detail,/limit/);
 o.setLimit('a',4000);o.submit('large');assert.equal(o.get('large').status,'OPEN');b.close();
});
test('rejects invalid orders, unknown references and invalid transitions without changes',()=>{
 const {b,o}=setup();
 for(const quantity of [0,1.2,-1,Infinity]) assert.throws(()=>o.create({id:'bad',account:'a',symbol:'ABC',side:'BUY',quantity,limit:100}));
 assert.throws(()=>o.create({id:'unknown',account:'a',symbol:'BAD',side:'BUY',quantity:1,limit:100}));
 assert.throws(()=>o.get('missing'),/Unknown order/);
 o.create({id:'draft',account:'a',symbol:'ABC',side:'BUY',quantity:1,limit:100});
 assert.throws(()=>o.fill('draft',1,100,'early'),/active/);
 o.cancel('draft');assert.throws(()=>o.submit('draft'),/draft/);
 assert.equal(b.events().length,1);b.close();
});

test('direct ledger trades cannot consume an active order reservation',()=>{
 const {b,o}=setup();
 o.create({id:'reserved',account:'a',symbol:'ABC',side:'BUY',quantity:80,limit:100});o.submit('reserved');
 assert.throws(()=>b.trade('a','ABC','BUY',21,100,'direct'),/cash/);
 b.trade('a','ABC','BUY',20,100,'allowed');
 o.fill('reserved',80,100,'reserved-fill');assert.equal(b.portfolio('a').cash,0);b.close();
});

test('instrument identifiers do not inherit object prototype positions',()=>{
 const {b,o}=setup();b.instrument('toString','Prototype-like name',100);
 o.create({id:'proto',account:'a',symbol:'toString',side:'SELL',quantity:1,limit:100});
 assert.throws(()=>o.submit('proto'),/position/);assert.equal(o.get('proto').status,'DRAFT');b.close();
});
