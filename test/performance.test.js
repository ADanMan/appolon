import {test} from 'node:test';import assert from 'node:assert/strict';
import {Book} from '../src/book.js';import {Master} from '../src/master.js';import {Valuations} from '../src/performance.js';import {exportBook} from '../src/data.js';import {restoreInto} from '../src/restore.js';
function setup(t){const start=Date.UTC(2026,0,1);t.mock.timers.enable({apis:['Date'],now:start});const b=new Book(':memory:');b.account('a','A');b.instrument('AAA','AAA',100);b.deposit('a',10000,'fund');b.trade('a','AAA','BUY',100,100,'buy');return {b,v:new Valuations(b),m:new Master(b),start};}
const capture={account:'a',reference:'opening',reason:'Manual reference valuation'};
test('archived valuations retain original marks and compute gain without rewriting past NAV',t=>{
 const {b,v,m,start}=setup(t);v.capture(capture);t.mock.timers.setTime(start+86400000);m.price('AAA',110,'Daily mark');v.capture({...capture,reference:'day-two'});const result=v.performance('a');assert.equal(v.list()[0].payload.total,10000);assert.equal(result.intervals[0].gain,1000);assert.equal(result.intervals[0].return,0.1);assert.ok(Math.abs(result.linkedReturn-0.1)<1e-12);assert.equal(b.portfolio('a').total,11000);b.close();
});
test('Modified Dietz accounts for actual midpoint deposits without counting contributions as profit',t=>{
 const {b,v,m,start}=setup(t);v.capture(capture);t.mock.timers.setTime(start+43200000);b.deposit('a',2000,'additional');t.mock.timers.setTime(start+86400000);m.price('AAA',111,'Closing mark');v.capture({...capture,reference:'closing'});const interval=v.performance('a').intervals[0];assert.equal(interval.netFlows,2000);assert.equal(interval.gain,1100);assert.equal(interval.return,0.1);assert.equal(interval.weightedCapital,11000);b.close();
});
test('empty starting capital produces an unavailable return instead of fabricated performance',t=>{
 const {b,start}=setup(t);b.account('empty','Empty');const v=new Valuations(b);v.capture({...capture,account:'empty'});t.mock.timers.setTime(start+1000);v.capture({...capture,account:'empty',reference:'empty-close'});const result=v.performance('empty');assert.equal(result.intervals[0].return,null);assert.equal(result.linkedReturn,null);assert.match(result.intervals[0].unavailable,/capital/i);b.close();
});
test('valuation archive round trips exact timestamps, prices and flow-adjusted results; tampering rolls back',t=>{
 const {b,v,m,start}=setup(t);v.capture(capture);t.mock.timers.setTime(start+86400000);m.price('AAA',90,'Closing mark');v.capture({...capture,reference:'close'});const snapshot=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(snapshot.version,10);
 const copy=new Book(':memory:');restoreInto(copy,snapshot);assert.deepEqual(new Valuations(copy).list(),snapshot.valuations);assert.equal(new Valuations(copy).performance('a').intervals[0].return,-0.1);copy.close();
 const bad=structuredClone(snapshot);bad.valuations[0].payload.holdings[0].price=110;bad.valuations[0].payload.holdings[0].value=11000;bad.valuations[0].payload.total=11000;const empty=new Book(':memory:');assert.throws(()=>restoreInto(empty,bad),/valuation/i);assert.equal(empty.accounts().length,0);empty.close();b.close();
});
test('checkpoint references and boundaries remain immutable and capture never changes ledger or orders',t=>{
 const {b,v}=setup(t);v.capture(capture);assert.throws(()=>v.capture(capture));assert.throws(()=>b.db.exec('DELETE FROM valuations'),/immutable/);assert.throws(()=>b.db.exec('UPDATE valuations SET as_of=0'),/immutable/);assert.equal(b.events().length,2);assert.equal(v.list().length,1);b.close();
});
test('dividends remain investment income and splits preserve archived marked value',async t=>{
 const {Corporate}=await import('../src/corporate.js');const {b,v,start}=setup(t);v.capture(capture);t.mock.timers.setTime(start+43200000);const corporate=new Corporate(b);corporate.run({reference:'dividend',kind:'DIVIDEND',symbol:'AAA',basis:'TRADE',rate:1,reason:'Income'},false);corporate.run({reference:'split',kind:'SPLIT',symbol:'AAA',numerator:2,denominator:1,reason:'Split'},false);t.mock.timers.setTime(start+86400000);v.capture({...capture,reference:'actions-close'});
 const interval=v.performance('a').intervals[0];assert.equal(interval.netFlows,0);assert.equal(interval.gain,100);assert.equal(interval.return,0.01);const target=new Book(':memory:');restoreInto(target,JSON.parse(JSON.stringify(exportBook(b))));assert.equal(new Valuations(target).list()[0].payload.holdings[0].price,100);target.close();b.close();
});
test('withdrawals and transfers are external account flows rather than losses',async t=>{
 const {Cash}=await import('../src/cash.js');const {b,v,start}=setup(t);b.account('cash','Cash account');b.account('peer','Peer');b.deposit('cash',10000,'cash-fund');v.capture({...capture,account:'cash'});t.mock.timers.setTime(start+43200000);const c=new Cash(b);c.run({reference:'transfer',kind:'TRANSFER',source:'cash',destination:'peer',amount:2000,reason:'Allocation'},false);t.mock.timers.setTime(start+64800000);c.run({reference:'withdraw',kind:'WITHDRAW',source:'cash',amount:1000,reason:'Paid out'},false);t.mock.timers.setTime(start+86400000);v.capture({...capture,account:'cash',reference:'cash-close'});const interval=v.performance('cash').intervals[0];assert.equal(interval.netFlows,-3000);assert.equal(interval.gain,0);assert.equal(interval.weightedCapital,8750);assert.equal(interval.return,0);b.close();
});
test('capture rejects caller-supplied backdating and never invents missing return intervals',t=>{
 const {b,v}=setup(t);assert.throws(()=>v.capture({...capture,at:'2020-01-01T00:00:00.000Z'}),/current/i);assert.equal(v.list().length,0);assert.equal(v.performance('a').linkedReturn,null);b.close();
});
test('linked returns and observed drawdown use the return index instead of raw cash balances',t=>{
 const {b,v,m,start}=setup(t);v.capture(capture);for(const [day,price] of [[1,110],[2,88],[3,99]]){t.mock.timers.setTime(start+day*86400000);m.price('AAA',price,'Observed mark');v.capture({...capture,reference:'day-'+day});}
 const p=v.performance('a');assert.ok(Math.abs(p.linkedReturn+0.01)<1e-12);assert.ok(Math.abs(p.maxDrawdown-0.2)<1e-12);assert.equal(p.intervals.length,3);b.close();
});
test('whole-book capture archives every account at one timestamp and rolls back duplicate batches',t=>{
 const {b,v,start}=setup(t);b.account('peer','Peer');b.deposit('peer',5000,'peer-fund');assert.equal(typeof v.captureAll,'function');const rows=v.captureAll({reference:'daily-book',reason:'Whole-book close'});assert.equal(rows.length,2);assert.equal(rows[0].at,rows[1].at);assert.equal(new Set(rows.map(r=>r.reference)).size,2);assert.equal(v.list().length,2);t.mock.timers.setTime(start+86400000);assert.throws(()=>v.captureAll({reference:'daily-book',reason:'Duplicate batch'}));assert.equal(v.list().length,2);b.close();
});
test('whole-book capture rejects backdating and empty books without adding history',()=>{const b=new Book(':memory:'),v=new Valuations(b);assert.equal(typeof v.captureAll,'function');assert.throws(()=>v.captureAll({reference:'empty',reason:'Empty'}),/account/i);b.account('a','A');assert.throws(()=>v.captureAll({reference:'dated',reason:'Backdate',at:'2020-01-01T00:00:00.000Z'}),/current/i);assert.equal(v.list().length,0);b.close();});

test('a conflict in a later account rolls back all earlier batch captures',async t=>{const {createHash}=await import('node:crypto');const {b,v,start}=setup(t);b.account('peer','Peer');v.capture({account:'peer',reference:'batch/'+createHash('sha256').update('peer').digest('hex'),reason:'Existing checkpoint'});t.mock.timers.setTime(start+1000);assert.throws(()=>v.captureAll({reference:'batch',reason:'Atomic batch'}));assert.equal(v.list().length,1);assert.equal(v.list()[0].account,'peer');b.close();});
