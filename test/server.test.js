import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../src/server.js';

test('HTTP workflow isolates origins, returns persisted state and processes an order', async()=>{
 const {server,book}=createApp(':memory:');
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,body,origin=url)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
 try{
  const page=await fetch(url);assert.equal(page.status,200);assert.match(await page.text(),/Appolon/);
  const first=await (await fetch(url+'/api/state')).json();assert.ok(first.accounts.length>0);
  assert.equal((await post('/api/orders',{},'https://attacker.invalid')).status,403);
  const order={id:'http-test',account:'global',symbol:'ACME',side:'BUY',quantity:2,limit:12500};
  assert.equal((await post('/api/orders',order)).status,201);
  assert.equal((await post('/api/orders/http-test/submit',{})).status,200);
  assert.equal((await post('/api/orders/http-test/fill',{quantity:2,price:12400,reference:'http-fill'})).status,200);
  const state=await (await fetch(url+'/api/state')).json();
  assert.equal(state.orders.find(o=>o.id==='http-test').status,'FILLED');
  assert.equal(state.portfolios.find(p=>p.account==='global').holdings.find(h=>h.symbol==='ACME').quantity,202);
  assert.equal((await post('/api/orders/http-test/fill',{quantity:1,price:12400,reference:'extra'})).status,400);
  assert.equal((await fetch(url+'/src/book.js')).status,404);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('HTTP import requires preview flag and supports rollback preview, commit, export and scenario',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  const csv='reference,account,kind,symbol,quantity,price_cents,amount_cents\nimport-deposit,global,DEPOSIT,,,,10000';
  const initial=book.portfolio('global').cash;
  assert.equal((await post('/api/import',{csv})).status,400);
  assert.equal((await post('/api/import',{csv,preview:true})).status,200);assert.equal(book.portfolio('global').cash,initial);
  assert.equal((await post('/api/import',{csv,preview:false})).status,200);assert.equal(book.portfolio('global').cash,initial+10000);
  const exported=await fetch(url+'/api/export');assert.match(exported.headers.get('content-disposition'),/attachment/);assert.ok((await exported.json()).events.some(e=>e.reference==='import-deposit'));
  const risk=await post('/api/scenario',{account:'global',shocks:{ACME:-1000}});assert.equal(risk.status,200);assert.equal((await risk.json()).pnl,-250000);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('HTTP operations settles a trade and records a statement break without adjusting the book',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  assert.equal((await post('/api/settlements',{reference:'seed-acme',status:'MATCHED',note:'Confirmed match'})).status,200);
  assert.equal((await post('/api/settlements',{reference:'seed-acme',status:'SETTLED',note:'Confirmed settlement'})).status,200);
  const state=await (await fetch(url+'/api/state')).json();assert.equal(state.settledBalances.find(p=>p.account==='global').cash,7500000);assert.equal(book.portfolio('global').cash,4980000);
  const response=await post('/api/reconcile',{account:'global',reference:'http-statement',view:'SETTLED',cash:7500000,positions:{ACME:199}});assert.equal(response.status,201);assert.equal((await response.json()).result.status,'BREAK');
  const exported=await (await fetch(url+'/api/export')).json();assert.equal(exported.settlements.length,2);assert.equal(exported.reconciliations.length,1);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('an empty workspace can create and fund an account, add an instrument and update its price',async()=>{
 const {server,book}=createApp(':memory:',{seedDemo:false});await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  assert.equal(book.accounts().length,0);
  assert.equal((await post('/api/accounts',{id:'mine',name:'My Portfolio',reason:'Setup'})).status,201);
  assert.equal((await post('/api/instruments',{symbol:'OWN',name:'My Equity',price:1000,reason:'Setup'})).status,201);
  assert.equal((await post('/api/deposits',{account:'mine',amount:100000,reference:'my-deposit'})).status,201);
  book.trade('mine','OWN','BUY',10,1000,'opening');
  assert.equal((await post('/api/prices',{symbol:'OWN',price:1100,reason:'Manual mark'})).status,200);
  const state=await (await fetch(url+'/api/state')).json();assert.equal(state.portfolios[0].total,101000);assert.equal(state.masterAudit.length,3);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('HTTP rule configuration exposes alerts and prevents a restricted purchase',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  const rules={maxOrderNotional:null,restrictedSymbols:['ACME'],maxPositionBps:5000,minCashBps:1000};
  assert.equal((await post('/api/compliance',{account:'global',rules,reason:'Investment mandate'})).status,200);
  await post('/api/orders',{id:'restricted-buy',account:'global',symbol:'ACME',side:'BUY',quantity:1,limit:12500});
  const rejected=await post('/api/orders/restricted-buy/submit',{});assert.equal(rejected.status,400);assert.match((await rejected.json()).error,/restricted/);
  const state=await(await fetch(url+'/api/state')).json();assert.equal(state.ruleAudit.length,1);assert.ok(state.portfolioAlerts.find(v=>v.account==='global').violations.some(v=>v.code==='RESTRICTED_HOLDING'));
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('corporate action API previews without changes and commits only the reviewed book state',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(data)=>fetch(url+'/api/corporate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const input={reference:'api-dividend',symbol:'ACME',kind:'DIVIDEND',basis:'TRADE',rate:100,reason:'Synthetic dividend'};
 try{
  const before=book.portfolio('global').cash;const response=await post({action:input,preview:true});assert.equal(response.status,200);const preview=await response.json();assert.equal(book.portfolio('global').cash,before);
  assert.equal((await post({action:input,preview:false})).status,400);
  book.deposit('global',100,'after-preview');assert.equal((await post({action:{...input,expected:preview.review},preview:false})).status,400);
  const fresh=await(await post({action:input,preview:true})).json();assert.equal((await post({action:{...input,expected:fresh.review},preview:false})).status,200);assert.equal(book.portfolio('global').cash,before+20100);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('cash API previews transfer, rejects stale reservation state, and posts both legs atomically',async()=>{
 const {server,book,orders}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(data)=>fetch(url+'/api/cash',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const movement={reference:'http-transfer',kind:'TRANSFER',source:'global',destination:'income',amount:10000,reason:'Allocation'};
 try{
  const before=book.portfolio('global').cash,peer=book.portfolio('income').cash;const preview=await(await post({movement,preview:true})).json();assert.equal(book.portfolio('global').cash,before);
  orders.create({id:'new-reservation',account:'global',symbol:'ACME',side:'BUY',quantity:1,limit:12500});orders.submit('new-reservation');
  assert.equal((await post({movement:{...movement,expected:preview.review},preview:false})).status,400);
  const fresh=await(await post({movement,preview:true})).json();assert.equal((await post({movement:{...movement,expected:fresh.review},preview:false})).status,200);
  assert.equal(book.portfolio('global').cash,before-10000);assert.equal(book.portfolio('income').cash,peer+10000);
  const state=await(await fetch(url+'/api/state')).json();assert.equal(state.cashMovements.length,1);assert.ok(state.cashAvailability.find(p=>p.account==='global').withdrawable>=0);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('HTTP rebalance previews allocation and creates reviewed drafts without executions',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=data=>fetch(url+'/api/rebalance',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const allocation={reference:'http-rebalance',account:'global',targets:[{symbol:'ACME',weightBps:4000},{symbol:'NORTH',weightBps:3000},{symbol:'BOND',weightBps:2000}]};
 try{
  const before=book.events().length;assert.equal((await post({allocation,preview:false})).status,400);
  const response=await post({allocation,preview:true});assert.equal(response.status,200);const p=await response.json();assert.equal(p.cashAfter,1002000);assert.equal(book.events().length,before);
  const commit=await post({allocation:{...allocation,expected:p.review},preview:false});assert.equal(commit.status,200);const result=await commit.json();assert.equal(result.orders.length,3);assert.ok(result.orders.every(o=>o.status==='DRAFT'));assert.equal(book.events().length,before);
  assert.equal((await fetch(url+'/rebalance-ui.js')).status,200);
 }finally{await new Promise(r=>server.close(r));book.close();}
});

test('HTTP model definitions pin account versions and drive assigned-model allocation',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  assert.equal((await post('/api/models',{model:'income-model',name:'Income model',targets:[{symbol:'BOND',weightBps:5000}],reason:'Test model',expectedVersion:0})).status,201);
  assert.equal((await post('/api/model-assignments',{account:'income',model:'income-model',version:1,reason:'Test assignment',expectedAssignment:0})).status,201);
  const state=await (await fetch(url+'/api/state')).json();assert.equal(state.modelVersions.length,1);assert.equal(state.modelAssignments[0].account,'income');
  const response=await post('/api/rebalance',{allocation:{reference:'assigned-preview',account:'income',useAssignedModel:true},preview:true});assert.equal(response.status,200);const p=await response.json();assert.equal(p.model.version,1);assert.equal(p.rows.find(r=>r.symbol==='BOND').targetQuantity,245);
  assert.equal((await post('/api/rebalance',{allocation:{reference:'assigned-preview',account:'income',useAssignedModel:true,targets:[]},preview:true})).status,400);
 }finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP valuation captures immutable current NAV and exposes honest empty performance history',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 try{
  const before=book.events().length;const response=await fetch(url+'/api/valuations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({account:'global',reference:'http-valuation',reason:'Manual checkpoint'})});assert.equal(response.status,201);assert.equal((await response.json()).payload.total,10000000);
  const state=await (await fetch(url+'/api/state')).json(),p=state.performance.find(p=>p.account==='global');assert.equal(p.observations.length,1);assert.equal(p.linkedReturn,null);assert.equal(p.intervals.length,0);assert.equal(book.events().length,before);
 }finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP risk state reports insufficient observed history rather than fabricating daily estimates',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`;
 try{const state=await (await fetch(url+'/api/state')).json();const risk=state.historicalRisk.find(r=>r.account==='global');assert.equal(risk.samples,0);assert.equal(risk.volatility,null);assert.equal(risk.var95,null);assert.ok(risk.reasons.length>0);}finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP alert workflow checks, acknowledges and resolves without weakening controls',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`,post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  const rules={maxOrderNotional:null,restrictedSymbols:['ACME'],maxPositionBps:null,minCashBps:null};await post('/api/compliance',{account:'global',rules,reason:'Synthetic restriction'});
  const response=await post('/api/alert-checks',{account:'global',reason:'Daily check'});assert.equal(response.status,201);assert.equal((await response.json()).created,1);let state=await (await fetch(url+'/api/state')).json(),alert=state.alertCases[0];
  assert.equal((await post('/api/alert-responses',{id:alert.id,status:'ACKNOWLEDGED',note:'Reviewing',expectedEvent:alert.eventId})).status,200);state=await (await fetch(url+'/api/state')).json();alert=state.alertCases[0];assert.equal((await post('/api/alert-responses',{id:alert.id,status:'RESOLVED',note:'Still active',expectedEvent:alert.eventId})).status,400);
  await post('/api/compliance',{account:'global',rules:{...rules,restrictedSymbols:[]},reason:'Correction'});assert.equal((await post('/api/alert-responses',{id:alert.id,status:'RESOLVED',note:'Cleared',expectedEvent:alert.eventId})).status,200);
 }finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP allocation previews and commits equal-price fills across two working account orders',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`,post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  for(const account of ['global','income']){await post('/api/orders',{id:'block-'+account,account,symbol:'ACME',side:'BUY',quantity:2,limit:12500});await post('/api/orders/block-'+account+'/submit',{});}
  const allocation={reference:'http-block',symbol:'ACME',side:'BUY',quantity:3,price:12400,reason:'Synthetic block',legs:[{orderId:'block-global',quantity:1},{orderId:'block-income',quantity:2}]};assert.equal((await post('/api/allocations',{allocation,preview:false})).status,400);const pResponse=await post('/api/allocations',{allocation,preview:true});assert.equal(pResponse.status,200);const p=await pResponse.json();assert.equal(p.notional,37200);assert.equal((await post('/api/allocations',{allocation:{...allocation,expected:p.review},preview:false})).status,200);const state=await (await fetch(url+'/api/state')).json();assert.equal(state.executionBlocks.length,1);assert.equal(state.orders.find(o=>o.id==='block-income').status,'FILLED');assert.equal(state.orders.find(o=>o.id==='block-global').filled,1);
 }finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP typed bond setup preserves full-unit cash accounting and exposes contract metadata',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`,post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{const response=await post('/api/instruments',{symbol:'USTEST',name:'Synthetic fixed coupon bond',price:101200,reason:'Synthetic contract',definition:{type:'BOND',currency:'USD',sector:'Government',face:100000,couponBps:400,frequency:2,maturity:'2030-12-31'}});assert.equal(response.status,201);const state=await (await fetch(url+'/api/state')).json();assert.equal(state.assetDetails.find(i=>i.symbol==='USTEST').type,'BOND');assert.equal(state.instruments.find(i=>i.symbol==='USTEST').price,101200);assert.equal((await post('/api/asset-definitions',{symbol:'USTEST',definition:state.assetDetails.find(i=>i.symbol==='USTEST'),reason:'Duplicate'})).status,400);}finally{await new Promise(r=>server.close(r));book.close();}
});
test('HTTP principal receipt retires a settled bond and prevents subsequent order creation',async()=>{
 const {server,book}=createApp(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));const url=`http://127.0.0.1:${server.address().port}`,post=(path,data)=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 try{
  await post('/api/instruments',{symbol:'MATTEST',name:'Matured synthetic bond',price:99500,reason:'Contract',definition:{type:'BOND',currency:'USD',sector:'Government',face:100000,couponBps:0,frequency:1,maturity:'2020-01-01'}});await post('/api/orders',{id:'matured-buy',account:'global',symbol:'MATTEST',side:'BUY',quantity:2,limit:99500});await post('/api/orders/matured-buy/submit',{});await post('/api/orders/matured-buy/fill',{quantity:2,price:99500,reference:'matured-fill'});for(const status of ['MATCHED','SETTLED'])await post('/api/settlements',{reference:'matured-fill',status,note:'Confirmed'});
  const action={reference:'principal',kind:'REDEMPTION',symbol:'MATTEST',basis:'SETTLED',rate:100000,paymentDate:'2026-01-01',reason:'Principal receipt'},preview=await post('/api/corporate',{action,preview:true});assert.equal(preview.status,200);const p=await preview.json();assert.equal((await post('/api/corporate',{action:{...action,expected:p.review},preview:false})).status,200);const state=await (await fetch(url+'/api/state')).json();assert.equal(state.assetDetails.find(i=>i.symbol==='MATTEST').redeemed,true);assert.equal(state.portfolios.find(a=>a.account==='global').cash,4981000);assert.equal((await post('/api/orders',{id:'late',account:'global',symbol:'MATTEST',side:'BUY',quantity:1,limit:100000})).status,400);
 }finally{await new Promise(r=>server.close(r));book.close();}
});
