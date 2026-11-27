import {Compliance} from './compliance.js';
function integer(value){if(!Number.isSafeInteger(value)||value<=0)throw new Error('Expected positive safe integer');return value;}
function text(value){if(typeof value!=='string'||!value.trim()||value.length>200)throw new Error('Invalid identifier');return value;}
export class Orders {
 constructor(book){
  this.book=book;this.db=book.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),symbol TEXT NOT NULL REFERENCES instruments(symbol),side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),quantity INTEGER NOT NULL,limit_price INTEGER NOT NULL,filled INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'DRAFT');
  CREATE TABLE IF NOT EXISTS limits(account TEXT PRIMARY KEY REFERENCES accounts(id),max_notional INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS order_audit(id INTEGER PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),action TEXT NOT NULL,detail TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON order_audit BEGIN SELECT RAISE(ABORT,'Audit is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON order_audit BEGIN SELECT RAISE(ABORT,'Audit is immutable'); END;`);
 }
 record(id,action,detail=''){this.db.prepare('INSERT INTO order_audit(order_id,action,detail,at) VALUES(?,?,?,?)').run(id,action,detail,new Date().toISOString());}
 audit(){return this.db.prepare('SELECT * FROM order_audit ORDER BY id').all();}
 list(){return this.db.prepare('SELECT * FROM orders ORDER BY rowid DESC').all();}
 get(id){const o=this.db.prepare('SELECT * FROM orders WHERE id=?').get(id);if(!o)throw new Error('Unknown order');return o;}
 validateLedgerBoundary(eventBoundary,orderBoundary){
  const events=new Map(this.book.events().map(e=>[e.reference,e]));for(const audit of this.audit().filter(a=>a.action==='FILLED')){const event=events.get(JSON.parse(audit.detail).reference);if(!event||(audit.id<=orderBoundary)!==(event.id<=eventBoundary))throw new Error('Inconsistent order/ledger boundary');}
 }
 atBoundary(boundary){
  if(!Number.isSafeInteger(boundary)||boundary<0||boundary>(this.audit().at(-1)?.id||0))throw new Error('Invalid order history boundary');
  const states=new Map();
  for(const e of this.audit().filter(e=>e.id<=boundary)){
   if(e.action==='CREATED')states.set(e.order_id,{status:'DRAFT',filled:0});
   else if(e.action==='SUBMITTED')states.get(e.order_id).status='OPEN';
   else if(e.action==='CANCELLED')states.get(e.order_id).status='CANCELLED';
   else if(e.action==='FILLED'){const state=states.get(e.order_id);state.filled+=JSON.parse(e.detail).quantity;state.status=state.filled===this.get(e.order_id).quantity?'FILLED':'PARTIAL';}
  }
  return this.list().filter(o=>states.has(o.id)).map(o=>({...o,...states.get(o.id)}));
 }
 available(account){
  const p=this.book.portfolio(account);const positions=Object.assign(Object.create(null),Object.fromEntries(p.holdings.map(h=>[h.symbol,h.quantity])));let cash=p.cash;
  for(const o of this.db.prepare("SELECT * FROM orders WHERE account=? AND status IN ('OPEN','PARTIAL')").all(account)){
   const remaining=o.quantity-o.filled;
   if(o.side==='BUY')cash-=remaining*o.limit_price;
   else positions[o.symbol]=(positions[o.symbol]||0)-remaining;
  }
  return {cash,positions};
 }
 create({id,account,symbol,side,quantity,limit,creationNote=''}){
  text(id);text(account);text(symbol);integer(quantity);integer(limit);
  if(typeof creationNote!=='string'||creationNote.length>2000)throw new Error('Invalid creation note');
  if(!['BUY','SELL'].includes(side))throw new Error('Invalid side');
  if(!Number.isSafeInteger(quantity*limit))throw new Error('Notional exceeds safe integer range');
  return this.book.atomic(()=>{
   this.book.assertTradable(symbol);this.db.prepare('INSERT INTO orders(id,account,symbol,side,quantity,limit_price) VALUES(?,?,?,?,?,?)').run(id,account,symbol,side,quantity,limit);
   this.record(id,'CREATED',creationNote);return this.get(id);
  });
 }
 setLimit(account,max){integer(max);const c=new Compliance(this.book);c.configure(account,{...c.profile(account),maxOrderNotional:max},'Maximum order notional updated');}
 submit(id){
  let rejected=false;
  const result=this.book.atomic(()=>{
   const o=this.get(id);if(o.status!=='DRAFT')throw new Error('Order must be draft');
   const available=this.available(o.account);const compliance=new Compliance(this.book);
   let reason='';
   if(o.side==='BUY' && o.quantity*o.limit_price>available.cash)reason='Insufficient available cash';
   else if(o.side==='SELL' && o.quantity>(available.positions[o.symbol]||0))reason='Insufficient available position';
   if(!reason)reason=compliance.reasons(o).join('; ');
   if(reason){this.record(id,'REJECTED',reason);rejected=true;return reason;}
   this.db.prepare("UPDATE orders SET status='OPEN' WHERE id=?").run(id);this.record(id,'SUBMITTED');return this.get(id);
  });
  if(rejected)throw new Error(result);return result;
 }
 cancel(id){return this.book.atomic(()=>{
  const o=this.get(id);if(!['DRAFT','OPEN','PARTIAL'].includes(o.status))throw new Error('Order cannot be cancelled');
  this.db.prepare("UPDATE orders SET status='CANCELLED' WHERE id=?").run(id);this.record(id,'CANCELLED');return this.get(id);
 });}
 fill(id,quantity,price,reference){
  integer(quantity);integer(price);text(reference);let blocked=false;
  const result=this.book.atomic(()=>{
   const o=this.get(id);if(!['OPEN','PARTIAL'].includes(o.status))throw new Error('Order must be active');
   if(quantity>o.quantity-o.filled)throw new Error('Fill exceeds remaining quantity');
   if(o.side==='BUY'?price>o.limit_price:price<o.limit_price)throw new Error('Fill violates order limit');
   const reasons=new Compliance(this.book).reasons(o);
   if(reasons.length){const reason=reasons.join('; ');this.record(id,'BLOCKED',reason);blocked=true;return reason;}
   const filled=o.filled+quantity;const status=filled===o.quantity?'FILLED':'PARTIAL';
   this.db.prepare('UPDATE orders SET filled=?,status=? WHERE id=?').run(filled,status,id);
   this.book.trade(o.account,o.symbol,o.side,quantity,price,reference);
   this.record(id,'FILLED',JSON.stringify({quantity,price,reference}));return this.get(id);
  });
  if(blocked)throw new Error(result);return result;
 }
}
