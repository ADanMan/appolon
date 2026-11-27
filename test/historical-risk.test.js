import {test} from 'node:test';import assert from 'node:assert/strict';
import {Book} from '../src/book.js';import {Master} from '../src/master.js';import {Valuations} from '../src/performance.js';import {historicalRisk,returnDistribution} from '../src/historical-risk.js';
function setup(t){const start=Date.UTC(2026,0,1,16);t.mock.timers.enable({apis:['Date'],now:start});const b=new Book(':memory:');b.account('a','A');b.instrument('AAA','AAA',10000);b.deposit('a',10000,'fund');b.trade('a','AAA','BUY',1,10000,'buy');const v=new Valuations(b),m=new Master(b);v.capture({account:'a',reference:'start',reason:'Synthetic daily observation'});return {b,v,m,start};}
function record(t,setup,day,offset=0){t.mock.timers.setTime(setup.start+day*86400000+offset);setup.m.price('AAA',day%2?11000:10000,'Synthetic mark');setup.v.capture({account:'a',reference:`day-${day}-${offset}`,reason:'Synthetic daily observation'});}
test('historical risk remains unavailable for intraday observations and insufficient daily evidence',t=>{
 const s=setup(t);record(t,s,0,1000);const r=historicalRisk(s.b,'a');assert.equal(r.dailyObservations,1);assert.equal(r.samples,0);assert.equal(r.volatility,null);assert.equal(r.var95,null);assert.match(r.reasons.join(' '),/20/);s.b.close();
});
test('daily history computes sample volatility and empirical tail loss from actual archived valuations',t=>{
 const s=setup(t);for(let day=1;day<=100;day++)record(t,s,day);const r=historicalRisk(s.b,'a');assert.equal(r.samples,100);assert.ok(Math.abs(r.meanReturn-1/220)<1e-12);assert.ok(Math.abs(r.volatility-0.09545454545454546*Math.sqrt(100/99))<1e-12);assert.ok(Math.abs(r.var95-1/11)<1e-12);assert.ok(Math.abs(r.es95-1/11)<1e-12);assert.equal(r.fromAt,'2026-01-01T16:00:00.000Z');assert.equal(r.toAt,'2026-04-11T16:00:00.000Z');assert.equal(s.b.events().length,2);s.b.close();
});
test('daily selection uses last observation per UTC day and does not merge across missing dates',t=>{
 const s=setup(t);record(t,s,1);record(t,s,1,1000);record(t,s,3);let r=historicalRisk(s.b,'a');assert.equal(r.dailyObservations,3);assert.equal(r.samples,0);assert.match(r.reasons.join(' '),/gap|cadence/);record(t,s,4);r=historicalRisk(s.b,'a');assert.equal(r.samples,1);s.b.close();
});
test('risk requires comparable daily duration and does not bridge invalid return capital',t=>{
 const s=setup(t);record(t,s,1,5*3600000);assert.equal(historicalRisk(s.b,'a').samples,0);s.b.account('empty','Empty');s.v.capture({account:'empty',reference:'empty-open',reason:'Empty'});t.mock.timers.setTime(s.start+2*86400000+5*3600000);s.v.capture({account:'empty',reference:'empty-close',reason:'Empty'});assert.equal(historicalRisk(s.b,'empty').samples,0);s.b.close();
});
test('empirical 95 percent quantile and exact five-percent tail mass keep their explicit convention',()=>{
 const returns=Array(100).fill(0);returns.splice(0,6,-0.5,-0.4,-0.3,-0.2,-0.1,-0.05);const d=returnDistribution(returns);assert.equal(d.var95,0.05);assert.ok(Math.abs(d.es95-0.3)<1e-12);
 const fractional=returnDistribution([...returns,0]);assert.equal(fractional.var95,0.05);assert.ok(Math.abs(fractional.es95-0.2975247524752475)<1e-12);assert.equal(returnDistribution(Array(100).fill(0.01)).var95,0);assert.equal(returnDistribution(Array(100).fill(0.01)).es95,0);
 assert.throws(()=>returnDistribution([NaN]));assert.throws(()=>returnDistribution([Infinity]));
});
test('risk takes a rolling maximum of 252 contiguous daily returns without modifying the archive',t=>{
 const s=setup(t);for(let day=1;day<=260;day++)record(t,s,day);const r=historicalRisk(s.b,'a');assert.equal(r.samples,252);assert.equal(s.v.list().length,261);assert.equal(r.fromAt,'2026-01-09T16:00:00.000Z');s.b.close();
});
test('flow-adjusted daily risk excludes repeated funding and holds tail estimates until sufficient history',t=>{
 const start=Date.UTC(2026,0,1,16);t.mock.timers.enable({apis:['Date'],now:start});const b=new Book(':memory:');b.account('cash','Cash');b.deposit('cash',10000,'initial');const v=new Valuations(b);v.capture({account:'cash',reference:'opening',reason:'Synthetic'});
 for(let d=1;d<=20;d++){t.mock.timers.setTime(start+d*86400000-43200000);b.deposit('cash',100,'fund-'+d);t.mock.timers.setTime(start+d*86400000);v.capture({account:'cash',reference:'day-'+d,reason:'Synthetic'});}
 const r=historicalRisk(b,'cash');assert.equal(r.samples,20);assert.equal(r.meanReturn,0);assert.equal(r.volatility,0);assert.equal(r.var95,null);assert.equal(r.es95,null);b.close();
});
