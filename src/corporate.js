import {Assets,calendarDate} from './assets.js';
import {createHash} from 'node:crypto';
import {Orders} from './orders.js';
import {Operations} from './operations.js';
import {Master} from './master.js';

function check(condition,message){if(!condition)throw new Error(message);}
function integer(n,min=0){check(Number.isSafeInteger(n)&&n>=min,'Invalid corporate-action integer');}
function text(s,max){check(typeof s==='string'&&s.trim()&&s.length<=max,'A corporate-action reference and reason are required');}
function position(positions,symbol){return Object.hasOwn(positions,symbol)?positions[symbol]:0;}
function safe(n){const value=Number(n);check(Number.isSafeInteger(value),'Corporate action exceeds safe integer range');return value;}
function scale(n,numerator,denominator){const amount=BigInt(n)*BigInt(numerator);check(amount%BigInt(denominator)===0n,'Corporate action creates fractional units or cents');return safe(amount/BigInt(denominator));}
export function corporateReference(reference,target){return 'corp-'+createHash('sha256').update(JSON.stringify([reference,target])).digest('hex');}

export class Corporate {
 constructor(book){
  this.book=book;this.db=book.db;this.orders=new Orders(book);this.operations=new Operations(book);this.master=new Master(book);this.assets=new Assets(book);
  this.db.exec(`CREATE TABLE IF NOT EXISTS corporate_actions(id INTEGER PRIMARY KEY,reference TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,symbol TEXT NOT NULL REFERENCES instruments(symbol),basis TEXT,rate INTEGER,numerator INTEGER,denominator INTEGER,before_event INTEGER NOT NULL,before_settlement INTEGER NOT NULL,payload TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS corporate_no_update BEFORE UPDATE ON corporate_actions BEGIN SELECT RAISE(ABORT,'Corporate action history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS corporate_no_delete BEFORE DELETE ON corporate_actions BEGIN SELECT RAISE(ABORT,'Corporate action history is immutable'); END;`);
 }
 list(){return this.db.prepare('SELECT * FROM corporate_actions ORDER BY id').all().map(a=>({...a,payload:JSON.parse(a.payload)}));}
 terms(input){return createHash('sha256').update(JSON.stringify([input.reference,input.kind,input.symbol,input.reason,input.basis??null,input.rate??null,input.numerator??null,input.denominator??null,input.paymentDate??null])).digest('hex');}
 legacyOrderSplitBeforeBond(action){
  const definition=this.assets.list().find(d=>d.symbol===action?.symbol);
  return action?.kind==='SPLIT'&&definition?.definition.type==='BOND'&&Array.isArray(action.payload?.allocations)&&action.payload.allocations.length===0&&action.payload.replacements?.length>0&&Number.isSafeInteger(action.payload.priceAuditId)&&definition.before_settings>=action.payload.priceAuditId&&definition.before_event>=action.before_event&&Date.parse(definition.at)>=Date.parse(action.at);
 }
 validateInput(input,historical=null){
  check(input&&typeof input==='object'&&!Array.isArray(input),'Expected corporate-action input');text(input.reference,200);text(input.reason,500);check(this.book.instruments().some(s=>s.symbol===input.symbol),'Unknown corporate-action instrument');
  check(['DIVIDEND','COUPON','SPLIT','REDEMPTION'].includes(input.kind),'Choose DIVIDEND, COUPON, SPLIT or REDEMPTION');check(!this.assets.isRedeemed(input.symbol),'Bond has already been redeemed');const asset=this.assets.get(input.symbol);
  if(['COUPON','REDEMPTION'].includes(input.kind)){
   check(asset.type==='BOND','Coupon or redemption requires a typed bond');check(calendarDate(input.paymentDate),'Invalid bond payment date');check(input.paymentDate<=new Date().toISOString().slice(0,10),'Future bond payment dates cannot credit current cash');
   if(input.kind==='COUPON'){check(input.rate===this.assets.couponRate(input.symbol),'Coupon amount must match the bond contract');check(input.paymentDate<=asset.maturity,'Invalid coupon payment date');}
   else{check(input.rate===asset.face,'Principal must equal the bond face value');check(input.paymentDate>=asset.maturity,'Principal receipt cannot precede maturity');check(input.basis==='SETTLED','Redemption requires settled holdings');}
  }else check(asset.type!=='BOND'||this.legacyOrderSplitBeforeBond(historical),'Bonds cannot use stock dividend or split actions');
  if(input.kind!=='SPLIT'){integer(input.rate,1);check(['TRADE','SETTLED'].includes(input.basis),'Choose cash-action record basis');}
  else{integer(input.numerator,1);integer(input.denominator,1);check(input.numerator<=100000&&input.denominator<=100000&&input.numerator!==input.denominator,'Split ratio must differ from 1 and use integers up to 100000');}
 }
 settledBefore(symbol,eventBoundary,settlementBoundary){const statuses=new Map(this.operations.history().filter(s=>s.id<=settlementBoundary).map(s=>[s.event_id,s.status]));check(!this.book.events().some(e=>e.symbol===symbol&&e.id<=eventBoundary&&['BUY','SELL'].includes(e.kind)&&statuses.get(e.id)!=='SETTLED'),'Settle all prior bond trades before redemption');}
 quantityAt(account,symbol,boundary){return safe(this.book.events().filter(e=>e.account===account&&e.symbol===symbol&&e.id<=boundary).reduce((q,e)=>q+BigInt(e.quantity),0n));}
 splitAffected(account,symbol,eventBoundary,settlementBoundary){
  const statuses=new Map(this.operations.history().filter(s=>s.id<=settlementBoundary).map(s=>[s.event_id,s.status]));
  return this.quantityAt(account,symbol,eventBoundary)>0||this.book.events().some(e=>e.account===account&&e.symbol===symbol&&e.id<=eventBoundary&&['BUY','SELL'].includes(e.kind)&&statuses.get(e.id)!=='SETTLED');
 }
 run(input,preview=true){
  check(typeof preview==='boolean','Explicit corporate preview flag required');this.validateInput(input);const rollback=new Error('Corporate preview rollback');let result;
  try{this.book.atomic(()=>{result=this.apply(input);if(preview)throw rollback;});}catch(error){if(error!==rollback)throw error;}
  return {...result,preview,review:{events:result.before_event,settlements:result.before_settlement,orders:result.payload.orderBoundary,settings:result.payload.settingsBoundary,price:result.payload.priceBefore,terms:this.terms(input)}};
 }
 apply(input){
  check(!this.db.prepare('SELECT id FROM corporate_actions WHERE reference=?').get(input.reference),'Action reference already exists');check(!this.assets.isRedeemed(input.symbol),'Bond has already been redeemed');
  const {reference,kind,symbol,reason}=input,before_event=this.book.events().at(-1)?.id||0,before_settlement=this.operations.history().at(-1)?.id||0;
  const instrument=this.book.instruments().find(s=>s.symbol===symbol);
  const payload={reason,settingsBoundary:this.master.history().at(-1)?.id||0,orderBoundary:this.orders.audit().at(-1)?.id||0,allocations:[],replacements:[],priceBefore:instrument.price,priceAfter:instrument.price};
  if(input.expected){const current={events:before_event,settlements:before_settlement,orders:payload.orderBoundary,settings:payload.settingsBoundary,price:payload.priceBefore,terms:this.terms(input)};check(Object.entries(current).every(([key,value])=>input.expected[key]===value),'Book changed after preview; review the action again');}
  if(kind==='REDEMPTION'){this.settledBefore(symbol,before_event,before_settlement);payload.paymentDate=input.paymentDate;payload.cancellations=[];}
  if(kind==='COUPON'){check(!this.list().some(a=>a.kind==='COUPON'&&a.symbol===symbol&&a.payload.paymentDate===input.paymentDate),'Coupon payment date already recorded');payload.paymentDate=input.paymentDate;}
  if(kind==='SPLIT'&&input.numerator%input.denominator!==0){
   check(!this.book.accounts().flatMap(a=>this.operations.list(a.id)).some(e=>e.symbol===symbol&&e.status!=='SETTLED'),'Settle existing trades before a reverse or fractional-ratio split');
  }
  for(const a of this.book.accounts()){
   const quantityBefore=this.quantityAt(a.id,symbol,before_event);
   if(kind==='REDEMPTION'){
    if(!quantityBefore)continue;check(position(this.operations.balances(a.id).positions,symbol)===quantityBefore,'Trade and settled bond units must agree');const cash=safe(BigInt(quantityBefore)*BigInt(input.rate));const eventId=this.book.append(a.id,symbol,kind,-quantityBefore,cash,corporateReference(reference,a.id));payload.allocations.push({account:a.id,eventId,eligible:quantityBefore,cash});
   }else if(['DIVIDEND','COUPON'].includes(kind)){
    const eligible=input.basis==='TRADE'?quantityBefore:position(this.operations.balances(a.id).positions,symbol);if(!eligible)continue;
    const cash=safe(BigInt(eligible)*BigInt(input.rate));check(cash>0,'Dividend requires a positive holding');
    const p=this.book.portfolio(a.id);safe(BigInt(p.cash)+BigInt(cash));safe(BigInt(p.total)+BigInt(cash));
    const eventId=this.book.append(a.id,symbol,kind,0,cash,corporateReference(reference,a.id));payload.allocations.push({account:a.id,eventId,eligible,cash});
   }else if(this.splitAffected(a.id,symbol,before_event,before_settlement)){
    const quantityAfter=scale(quantityBefore,input.numerator,input.denominator);
    scale(position(this.operations.balances(a.id).positions,symbol),input.numerator,input.denominator);
    const eventId=this.book.append(a.id,symbol,'SPLIT',quantityAfter-quantityBefore,0,corporateReference(reference,a.id));payload.allocations.push({account:a.id,eventId,quantityBefore,quantityAfter});
   }
  }
  if(kind==='REDEMPTION')for(const order of this.orders.list().filter(o=>o.symbol===symbol&&['DRAFT','OPEN','PARTIAL'].includes(o.status))){this.orders.cancel(order.id);payload.cancellations.push({orderId:order.id,statusBefore:order.status,filledBefore:order.filled,auditId:this.orders.audit().at(-1).id});}
  if(kind==='SPLIT'){
   payload.priceAfter=scale(instrument.price,input.denominator,input.numerator);check(payload.priceAfter>0,'Split price must be at least one cent');
   for(const order of this.orders.list().filter(o=>o.symbol===symbol&&['DRAFT','OPEN','PARTIAL'].includes(o.status))){
    const quantity=scale(order.quantity-order.filled,input.numerator,input.denominator),limit=scale(order.limit_price,input.denominator,input.numerator);check(quantity>0&&limit>0,'Split order must retain positive whole units and cents');
    const replacement=corporateReference(reference,'order:'+order.id);
    this.orders.cancel(order.id);this.orders.create({id:replacement,account:order.account,symbol,side:order.side,quantity,limit});payload.replacements.push({original:order.id,replacement,quantity,limit});
   }
   this.master.price(symbol,payload.priceAfter,'Corporate split '+reference);payload.priceAuditId=this.master.history().at(-1).id;
  }
  check(kind==='REDEMPTION'||payload.allocations.length||payload.replacements.length,'No eligible holdings or working orders for this action');
  const record=this.db.prepare('INSERT INTO corporate_actions(reference,kind,symbol,basis,rate,numerator,denominator,before_event,before_settlement,payload,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(reference,kind,symbol,['DIVIDEND','COUPON','REDEMPTION'].includes(kind)?input.basis:null,['DIVIDEND','COUPON','REDEMPTION'].includes(kind)?input.rate:null,kind==='SPLIT'?input.numerator:null,kind==='SPLIT'?input.denominator:null,before_event,before_settlement,JSON.stringify(payload),new Date().toISOString());
  for(const a of this.book.accounts()){this.book.portfolio(a.id);this.operations.balances(a.id);}
  return this.list().find(a=>a.id===Number(record.lastInsertRowid));
 }
 loadRegistry(actions){
  check(Array.isArray(actions)&&actions.length<=100000&&!this.list().length,'Invalid corporate-action snapshot');
  for(const [i,a] of actions.entries()){
   check(a.id===i+1,'Corporate action sequence mismatch');this.validateInput({...a,reason:a.payload?.reason,paymentDate:a.payload?.paymentDate},a);integer(a.before_event);integer(a.before_settlement);
   check(a.kind==='SPLIT'?a.basis===null&&a.rate===null:a.numerator===null&&a.denominator===null,'Unexpected corporate-action fields');
   check(typeof a.at==='string'&&Number.isFinite(Date.parse(a.at))&&new Date(a.at).toISOString()===a.at,'Invalid corporate-action timestamp');
   check(Array.isArray(a.payload.allocations)&&Array.isArray(a.payload.replacements),'Invalid corporate-action allocations');
   if(a.kind==='COUPON')check(!this.list().some(prior=>prior.kind==='COUPON'&&prior.symbol===a.symbol&&prior.payload.paymentDate===a.payload.paymentDate),'Coupon payment date already recorded');
   this.db.prepare('INSERT INTO corporate_actions VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(a.id,a.reference,a.kind,a.symbol,a.basis,a.rate,a.numerator,a.denominator,a.before_event,a.before_settlement,JSON.stringify(a.payload),a.at);
  }
 }
 eventAction(event){
  const matches=this.list().flatMap(action=>action.payload.allocations.filter(a=>a.eventId===event.id).map(allocation=>({action,allocation})));
  check(matches.length===1,'Corporate event must have one source action');const {action,allocation}=matches[0];
  check(action.kind===event.kind&&action.symbol===event.symbol&&allocation.account===event.account&&event.reference===corporateReference(action.reference,event.account),'Corporate event linkage mismatch');return matches[0];
 }
 validateRegistry(){
  const events=this.book.events(),byId=new Map(events.map(e=>[e.id,e]));
  for(const a of this.list()){
   const payload=a.payload;if(['COUPON','REDEMPTION'].includes(a.kind)){check(payload.paymentDate<=a.at.slice(0,10),'Coupon payment date follows recorded cash receipt');const definition=this.assets.list().find(d=>d.symbol===a.symbol);check(definition&&definition.before_event<=a.before_event&&definition.before_settings<=payload.settingsBoundary,'Coupon predates its bond contract');}check(a.kind==='REDEMPTION'||payload.allocations.length||payload.replacements.length,'Corporate action has no affected records');this.operations.boundary(payload.orderBoundary,this.orders.audit().at(-1)?.id||0);this.operations.boundary(a.before_event,events.at(-1)?.id||0);this.operations.boundary(a.before_settlement,this.operations.history().at(-1)?.id||0);
   const expected=[];
   for(const account of this.book.accounts()){
    const units=['DIVIDEND','COUPON'].includes(a.kind)&&a.basis==='SETTLED'?position(this.operations.balances(account.id,a.before_event,a.before_settlement).positions,a.symbol):this.quantityAt(account.id,a.symbol,a.before_event);
    if(units>0||(a.kind==='SPLIT'&&this.splitAffected(account.id,a.symbol,a.before_event,a.before_settlement)))expected.push({account:account.id,units});
   }
   check(expected.length===payload.allocations.length,'Corporate allocation coverage mismatch');
   for(const [i,allocation] of payload.allocations.entries()){
    const entry=expected[i],e=byId.get(allocation.eventId);check(entry.account===allocation.account&&e&&e.id===a.before_event+i+1,'Corporate allocation boundary mismatch');this.eventAction(e);
    if(a.kind==='REDEMPTION')check(allocation.eligible===entry.units&&allocation.cash===safe(BigInt(entry.units)*BigInt(a.rate))&&e.cash===allocation.cash&&e.quantity===-entry.units,'Principal redemption calculation mismatch');
    else if(['DIVIDEND','COUPON'].includes(a.kind))check(allocation.eligible===entry.units&&allocation.cash===safe(BigInt(entry.units)*BigInt(a.rate))&&e.cash===allocation.cash&&e.quantity===0,'Dividend calculation mismatch');
    else check(allocation.quantityBefore===entry.units&&allocation.quantityAfter===scale(entry.units,a.numerator,a.denominator)&&e.quantity===allocation.quantityAfter-entry.units&&e.cash===0,'Split calculation mismatch');
   }
   if(a.kind==='REDEMPTION'){
    this.settledBefore(a.symbol,a.before_event,a.before_settlement);check(!events.some(e=>e.symbol===a.symbol&&e.id>a.before_event&&['BUY','SELL'].includes(e.kind)),'Trade recorded after bond redemption');check(!this.orders.audit().some(h=>h.action==='CREATED'&&h.id>payload.orderBoundary&&this.orders.get(h.order_id).symbol===a.symbol),'Order created after redemption');
    const before=this.orders.atBoundary(payload.orderBoundary),affected=before.filter(o=>o.symbol===a.symbol&&['DRAFT','OPEN','PARTIAL'].includes(o.status));check(Array.isArray(payload.cancellations)&&payload.cancellations.length===affected.length&&new Set(payload.cancellations.map(c=>c.orderId)).size===affected.length,'Redemption cancellation coverage mismatch');
    for(const [index,c] of payload.cancellations.entries()){const old=affected.find(o=>o.id===c.orderId),audit=this.orders.audit().find(h=>h.id===c.auditId);check(old&&c.statusBefore===old.status&&c.filledBefore===old.filled&&c.auditId===payload.orderBoundary+index+1&&audit?.order_id===c.orderId&&audit.action==='CANCELLED'&&this.orders.get(c.orderId).status==='CANCELLED','Redemption cancellation evidence mismatch');}
    check(!payload.replacements.length&&payload.priceAfter===payload.priceBefore,'Redemption must retain marks and create no replacement orders');
   }
   if(a.kind==='SPLIT'){
    if(a.numerator%a.denominator!==0){const statuses=new Map(this.operations.history().filter(s=>s.id<=a.before_settlement).map(s=>[s.event_id,s.status]));check(!events.some(e=>e.id<=a.before_event&&e.symbol===a.symbol&&['BUY','SELL'].includes(e.kind)&&statuses.get(e.id)!=='SETTLED'),'Reverse split has unsettled prior trades');}
    const states=new Map();
    for(const h of this.orders.audit().filter(h=>h.id<=payload.orderBoundary)){
     if(h.action==='CREATED')states.set(h.order_id,{status:'DRAFT',filled:0});
     else if(h.action==='SUBMITTED')states.get(h.order_id).status='OPEN';
     else if(h.action==='CANCELLED')states.get(h.order_id).status='CANCELLED';
     else if(h.action==='FILLED'){const state=states.get(h.order_id);state.filled+=JSON.parse(h.detail).quantity;state.status=state.filled===this.orders.get(h.order_id).quantity?'FILLED':'PARTIAL';}
    }
    const affected=new Set(this.orders.list().filter(o=>o.symbol===a.symbol&&['DRAFT','OPEN','PARTIAL'].includes(states.get(o.id)?.status)).map(o=>o.id));
    check(affected.size===payload.replacements.length&&new Set(payload.replacements.map(r=>r.original)).size===payload.replacements.length,'Split replacement coverage mismatch');
    check(payload.priceAfter===scale(payload.priceBefore,a.denominator,a.numerator),'Split reference-price mismatch');
    check(payload.priceAuditId===payload.settingsBoundary+1,'Split price audit boundary mismatch');
    const mark=this.master.history().find(m=>m.id===payload.priceAuditId);check(mark&&Date.parse(mark.at)<=Date.parse(a.at),'Split price audit timestamp follows the action');check(mark?.kind==='PRICE_UPDATED'&&mark.target===a.symbol&&mark.before.price===payload.priceBefore&&mark.after.price===payload.priceAfter,'Split price audit mismatch');
    for(const r of payload.replacements){
     check(affected.has(r.original),'Unexpected replacement order');const old=this.orders.get(r.original),replacement=this.orders.get(r.replacement);
     check(old.status==='CANCELLED'&&old.symbol===a.symbol&&r.replacement===corporateReference(a.reference,'order:'+old.id),'Split replacement linkage mismatch');
     check(r.quantity===scale(old.quantity-old.filled,a.numerator,a.denominator)&&r.limit===scale(old.limit_price,a.denominator,a.numerator),'Split replacement arithmetic mismatch');
     check(replacement.account===old.account&&replacement.symbol===old.symbol&&replacement.side===old.side&&replacement.quantity===r.quantity&&replacement.limit_price===r.limit,'Split replacement order mismatch');
    }
   }else check(!payload.replacements.length,'Dividend must not replace orders');
  }
  for(const e of events.filter(e=>['SPLIT','DIVIDEND','COUPON','REDEMPTION'].includes(e.kind)))this.eventAction(e);
 }
}
