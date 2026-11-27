import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {Rebalance} from '../src/rebalance.js';
import {Compliance} from '../src/compliance.js';
import {Master} from '../src/master.js';
import {exportBook} from '../src/data.js';
import {restoreInto} from '../src/restore.js';
function setup(){const b=new Book(':memory:');b.account('a','A');b.account('b','B');b.instrument('AAA','AAA',1000);b.instrument('BBB','BBB',700);b.deposit('a',10000,'fund');b.trade('a','AAA','BUY',6,1000,'initial');const r=new Rebalance(b);return {b,r,o:new Orders(b)};}
const input={reference:'allocation-1',account:'a',targets:[{symbol:'AAA',weightBps:2000},{symbol:'BBB',weightBps:7000}]};
test('rebalance floors target units, preserves NAV and identifies sale-dependent buys without posting',()=>{
 const {b,r,o}=setup(),p=r.preview(input);
 assert.equal(p.nav,10000);assert.equal(p.cashBefore,4000);assert.equal(p.cashAfter,1000);assert.equal(p.cashWeightBps,1000);
 assert.deepEqual(p.rows.map(x=>[x.symbol,x.currentQuantity,x.targetQuantity,x.delta,x.targetValue]),[['AAA',6,2,-4,2000],['BBB',0,10,10,7000]]);
 assert.deepEqual(p.orders.map(x=>[x.side,x.symbol,x.quantity,x.limit]),[['SELL','AAA',4,1000],['BUY','BBB',10,700]]);assert.equal(p.requiresSales,true);
 assert.equal(o.list().length,0);assert.equal(b.events().length,2);assert.equal(b.portfolio('a').cash,4000);b.close();
});
test('target validation rejects shorts, leverage, unknown and repeated symbols; omitted holdings are sold',()=>{
 const {b,r}=setup();for(const targets of [[{symbol:'AAA',weightBps:-1}],[{symbol:'AAA',weightBps:10001}],[{symbol:'AAA',weightBps:6000},{symbol:'BBB',weightBps:5000}],[{symbol:'UNKNOWN',weightBps:100}],[{symbol:'AAA',weightBps:2000},{symbol:'AAA',weightBps:3000}]])assert.throws(()=>r.preview({...input,targets}));
 const p=r.preview({...input,targets:[{symbol:'BBB',weightBps:6500}]});assert.equal(p.rows.find(x=>x.symbol==='AAA').targetQuantity,0);assert.equal(p.rows.find(x=>x.symbol==='BBB').targetQuantity,9);assert.equal(p.cashAfter,3700);b.close();
});
test('reviewed rebalance creates only atomic drafts with provenance and cannot be duplicated or silently refreshed',()=>{
 const {b,r,o}=setup(),p=r.preview(input);assert.throws(()=>r.createDrafts(input),/review/i);
 new Master(b).price('BBB',800,'New mark');assert.throws(()=>r.createDrafts({...input,expected:p.review}),/changed/i);assert.equal(o.list().length,0);
 const fresh=r.preview(input),result=r.createDrafts({...input,expected:fresh.review});assert.equal(result.orders.length,2);assert.ok(o.list().every(x=>x.status==='DRAFT'));assert.equal(b.events().length,2);assert.equal(b.portfolio('a').cash,4000);assert.match(o.audit()[0].detail,/allocation-1/);
 assert.throws(()=>r.createDrafts({...input,expected:fresh.review}));assert.equal(o.list().length,2);
 const t=new Book(':memory:');restoreInto(t,JSON.parse(JSON.stringify(exportBook(b))));assert.equal(new Orders(t).list().length,2);assert.match(new Orders(t).audit()[0].detail,/allocation-1/);t.close();b.close();
});
test('existing account orders block conflicting rebalance, while other accounts stay isolated',()=>{
 const {b,r,o}=setup();o.create({id:'other',account:'b',symbol:'AAA',side:'BUY',quantity:1,limit:1000});r.preview(input);
 o.create({id:'same',account:'a',symbol:'AAA',side:'SELL',quantity:1,limit:1000});assert.throws(()=>r.preview(input),/existing orders/i);o.cancel('same');assert.equal(r.preview(input).orders.length,2);b.close();
});
test('rebalance exposes current submission failures and changed policy invalidates reviewed drafts',()=>{
 const {b,r}=setup(),c=new Compliance(b);const p=r.preview(input);c.configure('a',{maxOrderNotional:3000,restrictedSymbols:['BBB'],maxPositionBps:null,minCashBps:null},'Test policy');
 assert.throws(()=>r.createDrafts({...input,expected:p.review}),/changed/i);const next=r.preview(input);assert.ok(next.orders.find(x=>x.side==='BUY').warnings.some(x=>/restricted/.test(x)));assert.ok(next.orders.find(x=>x.side==='SELL').warnings.some(x=>/notional/.test(x)));b.close();
});
test('rebalance uses exact integer target math at large portfolio values',()=>{
 const b=new Book(':memory:');b.account('a','A');b.instrument('AAA','AAA',3);b.deposit('a',Number.MAX_SAFE_INTEGER,'large');const r=new Rebalance(b),p=r.preview({reference:'large-model',account:'a',targets:[{symbol:'AAA',weightBps:9999}]});assert.equal(p.rows[0].targetQuantity,3002099511605172);assert.equal(p.rows[0].targetValue,9006298534815516);assert.equal(p.cashAfter,900719925475);b.close();
});
test('review binds allocation terms and a basket reference cannot be reused for different symbols',()=>{
 const {b,r,o}=setup(),p=r.preview(input);assert.throws(()=>r.createDrafts({...input,targets:[],expected:p.review}),/changed/i);assert.equal(o.list().length,0);
 r.createDrafts({...input,expected:p.review});for(const order of o.list())o.cancel(order.id);
 assert.throws(()=>r.preview({...input,targets:[]}),/reference already used/i);b.close();
});
test('draft basket insertion failure leaves no partial orders or audit rows',()=>{
 const {b,r,o}=setup(),p=r.preview(input);b.db.exec("CREATE TRIGGER reject_bbb BEFORE INSERT ON orders WHEN NEW.symbol='BBB' BEGIN SELECT RAISE(ABORT,'Test rejection'); END");
 assert.throws(()=>r.createDrafts({...input,expected:p.review}),/Test rejection/);assert.equal(o.list().length,0);assert.equal(o.audit().length,0);assert.equal(b.events().length,2);b.close();
});
test('sell-first draft execution reaches reviewed whole-unit allocation and preserves marked NAV',()=>{
 const {b,r,o}=setup(),p=r.preview(input),result=r.createDrafts({...input,expected:p.review});const buy=result.orders.find(o=>o.side==='BUY');assert.throws(()=>o.submit(buy.id),/cash/);
 for(const draft of result.orders){o.submit(draft.id);o.fill(draft.id,draft.quantity,draft.limit_price,'fill-'+draft.symbol);}
 const final=b.portfolio('a');assert.equal(final.cash,1000);assert.equal(final.total,10000);assert.deepEqual(final.holdings.map(h=>[h.symbol,h.quantity]),[['AAA',2],['BBB',10]]);assert.equal(b.portfolio('b').cash,0);b.close();
});
test('cash-only allocation liquidates holdings and an already aligned account produces no drafts',()=>{
 const {b,r}=setup(),cash=r.preview({...input,targets:[]});assert.equal(cash.cashAfter,10000);assert.equal(cash.orders[0].side,'SELL');assert.equal(cash.orders[0].quantity,6);
 const aligned={...input,targets:[{symbol:'AAA',weightBps:6000}]},p=r.preview(aligned);assert.equal(p.orders.length,0);assert.throws(()=>r.createDrafts({...aligned,expected:p.review}),/no order changes/);b.close();
});
test('basket-wide projected controls catch combined cash-floor and concentration breaches',()=>{
 const {b,r}=setup();new Compliance(b).configure('a',{maxOrderNotional:null,restrictedSymbols:['AAA'],maxPositionBps:3000,minCashBps:2000},'Model controls');
 const p=r.preview(input);assert.deepEqual(p.projectedViolations.map(v=>[v.code,v.symbol]),[['CASH_FLOOR',null],['RESTRICTED_HOLDING','AAA'],['POSITION_CONCENTRATION','BBB']]);b.close();
});
