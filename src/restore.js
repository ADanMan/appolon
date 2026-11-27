import {Assets} from './assets.js';
import {Allocations} from './allocations.js';
import {Alerts} from './alerts.js';
import {Valuations} from './performance.js';
import {Models} from './models.js';
import {openSync,closeSync,unlinkSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Book} from './book.js';
import {Orders} from './orders.js';
import {Operations} from './operations.js';
import {Master} from './master.js';
import {Compliance} from './compliance.js';
import {Corporate} from './corporate.js';
import {Cash} from './cash.js';

function check(condition,message){if(!condition)throw new Error(`Invalid snapshot: ${message}`);}
function string(value){check(typeof value==='string'&&value.trim().length>0&&value.length<=200,'identifier or text');}
function date(value){check(typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value,'timestamp');}
function integer(value,minimum=0){check(Number.isSafeInteger(value)&&value>=minimum,'integer range');}
function sequence(rows){rows.forEach((row,i)=>check(row.id===i+1,'event IDs must be contiguous and ordered'));}

export function restoreInto(target,snapshot){
 check(snapshot&&[1,2,3,4,5,6,7,8,9,10].includes(snapshot.version)&&snapshot.currency==='USD','unsupported version or currency');
 if(snapshot.version<10)check(!snapshot.corporateActions?.some(a=>a.kind==='REDEMPTION'),'redemption requires version 10');
 if(snapshot.version<9)check(!snapshot.assetDefinitions?.length,'asset definitions require version 9');
 if(snapshot.version<8)check(!snapshot.executionBlocks?.length,'execution blocks require version 8');
 if(snapshot.version<7)check(!snapshot.alertChecks?.length&&!snapshot.alertCases?.length&&!snapshot.alertEvents?.length,'alerts require version 7');
 if(snapshot.version<6)check(!snapshot.valuations?.length,'valuations require version 6');
 if(snapshot.version<5)check(!snapshot.modelVersions?.length&&!snapshot.modelAssignments?.length,'models require version 5');
 if(snapshot.version<4)check(!snapshot.cashMovements?.length,'cash movements require version 4');
 if(snapshot.version<3)check(!snapshot.corporateActions?.length,'corporate actions require version 3');
 if(snapshot.version===1)check(!snapshot.settlements?.length&&!snapshot.reconciliations?.length,'version-1 snapshot cannot contain operations');
 for(const name of ['accounts','instruments','events','orders','limits','audit'])check(Array.isArray(snapshot[name])&&snapshot[name].length<=100000,`${name} array`);
 const orders=new Orders(target);const operations=new Operations(target);const master=new Master(target);const compliance=new Compliance(target);const corporate=new Corporate(target);const cash=new Cash(target);
 if(snapshot.version>=2){for(const name of ['settlements','reconciliations'])check(Array.isArray(snapshot[name])&&snapshot[name].length<=100000,`${name} array`);sequence(snapshot.settlements);sequence(snapshot.reconciliations);}
 check(target.accounts().length===0&&target.instruments().length===0&&target.events().length===0&&orders.list().length===0&&orders.audit().length===0&&target.db.prepare('SELECT count(*) AS n FROM limits').get().n===0,'destination must be empty');
 sequence(snapshot.events);sequence(snapshot.audit);
 check(operations.history().length===0&&operations.reconciliations().length===0,'destination operations must be empty');
 check(master.history().length===0,'destination settings audit must be empty');
 const replay=new Book(':memory:');
 try{return target.atomic(()=>{
  for(const a of snapshot.accounts){target.account(a.id,a.name);replay.account(a.id,a.name);}
  for(const s of snapshot.instruments){target.instrument(s.symbol,s.name,s.price);replay.instrument(s.symbol,s.name,1);}
  if(snapshot.version>=9)new Assets(target).load(snapshot.assetDefinitions);
  if(snapshot.version>=3)corporate.loadRegistry(snapshot.corporateActions);
  if(snapshot.version>=4)cash.loadRegistry(snapshot.cashMovements);
  // Replay validates trade-date arithmetic; settlement evidence is restored separately below.
  const replayCredit=(e)=>{const p=replay.portfolio(e.account);check(Number.isSafeInteger(p.cash+e.cash)&&Number.isSafeInteger(p.total+e.cash),'credit exceeds safe integer range');replay.append(e.account,null,'DEPOSIT',0,e.cash,e.reference);};
  for(const e of snapshot.events){
   string(e.reference);date(e.at);integer(e.id,1);check(Number.isSafeInteger(e.quantity)&&Number.isSafeInteger(e.cash),'ledger integer types');
   if(['WITHDRAW','TRANSFER_OUT','TRANSFER_IN'].includes(e.kind)){
    cash.eventMovement(e);
    if(e.cash>0)replayCredit(e);
    else {check(replay.portfolio(e.account).cash>=-e.cash,'cash movement balance');replay.append(e.account,null,e.kind,0,e.cash,e.reference);replay.portfolio(e.account);}
   }else if(['DIVIDEND','COUPON','REDEMPTION','SPLIT'].includes(e.kind)){
    const {action,allocation}=corporate.eventAction(e);check(action.before_event<e.id,'corporate event boundary');
    if(e.kind==='REDEMPTION'){const units=replay.portfolio(e.account).holdings.find(h=>h.symbol===e.symbol)?.quantity||0;check(e.quantity===-units&&e.cash===allocation.cash&&allocation.eligible===units&&units>0,'redemption fields');replay.append(e.account,e.symbol,e.kind,e.quantity,e.cash,e.reference);replay.portfolio(e.account);}
    else if(['DIVIDEND','COUPON'].includes(e.kind)){check(e.quantity===0&&e.cash>0&&e.cash===allocation.cash,'dividend fields');replayCredit(e);}
    else{const prior=replay.portfolio(e.account).holdings.find(h=>h.symbol===e.symbol)?.quantity||0;check(prior===allocation.quantityBefore&&e.quantity===allocation.quantityAfter-prior&&e.cash===0,'split fields');replay.append(e.account,e.symbol,'SPLIT',e.quantity,0,e.reference);replay.portfolio(e.account);}
   }else if(e.kind==='DEPOSIT'){
    check(e.symbol===null&&e.quantity===0&&e.cash>0,'deposit fields');replayCredit(e);
   }else{
    check(['BUY','SELL'].includes(e.kind),'event kind');check(e.kind==='BUY'?e.quantity>0&&e.cash<0:e.quantity<0&&e.cash>0,'trade signs');
    const price=Math.abs(e.cash/e.quantity);integer(price,1);
    replay.trade(e.account,e.symbol,e.kind,Math.abs(e.quantity),price,e.reference);
   }
   target.db.prepare('INSERT INTO events(id,reference,account,symbol,kind,quantity,cash,at) VALUES(?,?,?,?,?,?,?,?)').run(e.id,e.reference,e.account,e.symbol,e.kind,e.quantity,e.cash,e.at);
  }
  const byId=new Map();
  for(const o of snapshot.orders){
   string(o.id);integer(o.quantity,1);integer(o.limit_price,1);integer(o.filled);
   check(Number.isSafeInteger(o.quantity*o.limit_price),'order notional');check(o.filled<=o.quantity,'order fill quantity');
   check(['BUY','SELL'].includes(o.side)&&['DRAFT','OPEN','PARTIAL','FILLED','CANCELLED'].includes(o.status),'order side or status');
   check(o.status==='FILLED'?o.filled===o.quantity:o.filled<o.quantity,'terminal order quantity');
   check(!['DRAFT','OPEN'].includes(o.status)||o.filled===0,'unfilled status');
   check(o.status!=='PARTIAL'||o.filled>0,'partial quantity');
   target.db.prepare('INSERT INTO orders(id,account,symbol,side,quantity,limit_price,filled,status) VALUES(?,?,?,?,?,?,?,?)').run(o.id,o.account,o.symbol,o.side,o.quantity,o.limit_price,o.filled,o.status);
   byId.set(o.id,o);
  }
  for(const l of snapshot.limits){integer(l.max_notional,1);target.db.prepare('INSERT INTO limits VALUES(?,?)').run(l.account,l.max_notional);}
  const states=new Map(),fills=new Map(),references=new Set();
  const events=new Map(snapshot.events.map(e=>[e.reference,e]));
  for(const a of snapshot.audit){
   date(a.at);check(typeof a.detail==='string'&&a.detail.length<=4096,'audit detail');
   const o=byId.get(a.order_id);check(o,'audit order');const current=states.get(o.id);
   if(a.action==='CREATED'){check(!current,'duplicate creation');states.set(o.id,'DRAFT');}
   else if(a.action==='SUBMITTED'){check(current==='DRAFT','submit transition');states.set(o.id,'OPEN');}
   else if(a.action==='REJECTED'){check(current==='DRAFT','reject transition');}
   else if(a.action==='BLOCKED'){check(['OPEN','PARTIAL'].includes(current),'blocked fill transition');}
   else if(a.action==='CANCELLED'){check(['DRAFT','OPEN','PARTIAL'].includes(current),'cancel transition');states.set(o.id,'CANCELLED');}
   else if(a.action==='FILLED'){
    check(['OPEN','PARTIAL'].includes(current),'fill transition');const f=JSON.parse(a.detail);integer(f.quantity,1);integer(f.price,1);string(f.reference);
    check(Number.isSafeInteger(f.quantity*f.price),'fill notional');check(!references.has(f.reference),'duplicate fill reference');references.add(f.reference);
    const e=events.get(f.reference);
    check(e&&e.account===o.account&&e.symbol===o.symbol&&e.kind===o.side&&Math.abs(e.quantity)===f.quantity&&Math.abs(e.cash)===f.quantity*f.price,'fill-to-ledger linkage');
    check(o.side==='BUY'?f.price<=o.limit_price:f.price>=o.limit_price,'fill limit price');
    const filled=(fills.get(o.id)||0)+f.quantity;check(filled<=o.quantity,'fill total');fills.set(o.id,filled);states.set(o.id,filled===o.quantity?'FILLED':'PARTIAL');
   }else throw new Error('Invalid snapshot: audit action');
   target.db.prepare('INSERT INTO order_audit(id,order_id,action,detail,at) VALUES(?,?,?,?,?)').run(a.id,a.order_id,a.action,a.detail,a.at);
  }
  for(const o of snapshot.orders){check(states.get(o.id)===o.status&&(fills.get(o.id)||0)===o.filled,'order/audit consistency');}
  for(const a of target.accounts()){
   target.portfolio(a.id);const available=orders.available(a.id);
   check(available.cash>=0&&Object.values(available.positions).every(q=>q>=0),'active order reservations');
  }
  if(snapshot.version>=2){
   for(const s of snapshot.settlements){date(s.at);const e=snapshot.events.find(e=>e.id===s.event_id);check(e,'settlement event');operations.transition(e.reference,s.status,s.note,s.at,s.as_of??null);}
   for(const r of snapshot.reconciliations){date(r.at);const restored=operations.reconcile(r.account,r.reference,r.view,r.expected_cash,r.expected_positions,{asOf:r.as_of,settlementAsOf:r.settlement_as_of,at:r.at});check(JSON.stringify(restored.result)===JSON.stringify(r.result),'reconciliation evidence mismatch');}
  }
  for(const a of target.accounts())operations.balances(a.id);
  master.restoreHistory(snapshot.masterAudit??[]);
  compliance.restore(snapshot.complianceProfiles??[],snapshot.complianceAudit??[]);
  corporate.validateRegistry();
  new Assets(target).validateHistory();
  cash.validateRegistry();
  if(snapshot.version>=5)new Models(target).restore(snapshot.modelVersions,snapshot.modelAssignments);
  new Models(target).validateProvenance();
  if(snapshot.version>=6)new Valuations(target).restore(snapshot.valuations);
  if(snapshot.version>=8)new Allocations(target).restore(snapshot.executionBlocks);
  if(snapshot.version>=7)new Alerts(target).restore(snapshot.alertChecks,snapshot.alertCases,snapshot.alertEvents);
  return {accounts:snapshot.accounts.length,events:snapshot.events.length,orders:snapshot.orders.length};
 });}finally{replay.close();}
}

export function restoreFile(snapshot,path){
 const fd=openSync(path,'wx',0o600);closeSync(fd);let book;
 try{book=new Book(path);const summary=restoreInto(book,snapshot);book.close();return summary;}
 catch(error){if(book)book.close();unlinkSync(path);throw error;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [input,output]=process.argv.slice(2);if(!input||!output)throw new Error('Usage: npm run restore -- snapshot.json new-database.sqlite');
  const snapshot=JSON.parse(readFileSync(input,'utf8'));const result=restoreFile(snapshot,resolve(output));
  console.log(JSON.stringify({restored:resolve(output),...result}));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
