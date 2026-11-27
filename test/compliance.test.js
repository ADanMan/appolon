import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {Compliance} from '../src/compliance.js';
import {exportBook} from '../src/data.js';
import {restoreInto} from '../src/restore.js';
function setup(){const b=new Book(':memory:');const o=new Orders(b);b.account('a','A');b.instrument('ABC','ABC',100);b.instrument('XYZ','XYZ',100);b.deposit('a',10000,'d');return {b,o,c:new Compliance(b)};}
const order=(o,id,symbol,quantity,side='BUY')=>o.create({id,account:'a',symbol,side,quantity,limit:100});
const rules=(extra={})=>({maxOrderNotional:null,restrictedSymbols:[],maxPositionBps:null,minCashBps:null,...extra});
test('concentration includes other open buys and ignores unexecuted sales as funding',()=>{
 const {b,o,c}=setup();c.configure('a',rules({maxPositionBps:5000,minCashBps:2000}),'Mandate');order(o,'one','ABC',40);o.submit('one');
 order(o,'two','ABC',20);assert.throws(()=>o.submit('two'),/concentration/);assert.equal(o.get('two').status,'DRAFT');
 order(o,'cash','XYZ',50);assert.throws(()=>o.submit('cash'),/cash floor/);
 o.fill('one',40,100,'f');order(o,'sell','ABC',40,'SELL');o.submit('sell');order(o,'buy','XYZ',70);assert.throws(()=>o.submit('buy'),/cash/);b.close();
});
test('restricted instruments block buys and permit exits; new rules recheck working fills',()=>{
 const {b,o,c}=setup();order(o,'one','ABC',20);o.submit('one');c.configure('a',rules({restrictedSymbols:['ABC']}),'Restricted purchase');
 assert.throws(()=>o.fill('one',20,100,'f'),/restricted/);assert.equal(o.get('one').filled,0);assert.equal(o.audit().at(-1).action,'BLOCKED');
 c.configure('a',rules(),'Restriction removed');o.fill('one',20,100,'f');c.configure('a',rules({restrictedSymbols:['ABC']}),'Restriction restored');
 assert.ok(c.monitor('a').some(v=>v.code==='RESTRICTED_HOLDING'));order(o,'exit','ABC',20,'SELL');o.submit('exit');o.fill('exit',20,100,'exit-fill');assert.equal(c.monitor('a').length,0);b.close();
});
test('configuration and audit are atomic, bounds checked, and snapshot round-trip preserves them',()=>{
 const {b,o,c}=setup();o.setLimit('a',5000);c.configure('a',rules({maxOrderNotional:5000,maxPositionBps:6000,minCashBps:1000}),'Policy update');
 assert.equal(c.history().length,2);assert.throws(()=>c.configure('a',rules({minCashBps:10001}),'Invalid'));assert.throws(()=>c.configure('a',rules({restrictedSymbols:['BAD']}),'Invalid'));assert.equal(c.history().length,2);
 order(o,'one','ABC',10);o.submit('one');c.configure('a',rules({restrictedSymbols:['ABC']}),'Stop');assert.throws(()=>o.fill('one',10,100,'f'),/restricted/);
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);const restored=new Compliance(t);
 assert.deepEqual(restored.profile('a'),c.profile('a'));assert.deepEqual(JSON.parse(JSON.stringify(restored.history())),snapshot.complianceAudit);assert.equal(new Orders(t).audit().at(-1).action,'BLOCKED');t.close();b.close();
});
