import {createHash} from 'node:crypto';
import {Book} from './book.js';
import {Orders} from './orders.js';
import {Compliance} from './compliance.js';
import {Valuations} from './performance.js';
function check(value,message){if(!value)throw new Error(message);}
function text(value,max){check(typeof value==='string'&&value.trim()&&value.length<=max,'Execution reference and reason are required');}
function integer(value){check(Number.isSafeInteger(value)&&value>0,'Expected positive safe integer execution terms');}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fillReference=(reference,order)=>'allocation-'+hash([reference,order]);
export class Allocations {
 constructor(book){this.book=book;this.db=book.db;this.orders=new Orders(book);this.compliance=new Compliance(book);this.valuations=new Valuations(book);
  this.db.exec(`CREATE TABLE IF NOT EXISTS execution_blocks(id INTEGER PRIMARY KEY,reference TEXT NOT NULL UNIQUE,symbol TEXT NOT NULL REFERENCES instruments(symbol),side TEXT NOT NULL,quantity INTEGER NOT NULL,price INTEGER NOT NULL,before_event INTEGER NOT NULL,before_orders INTEGER NOT NULL,before_settings INTEGER NOT NULL,before_rules INTEGER NOT NULL,legs TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS blocks_no_update BEFORE UPDATE ON execution_blocks BEGIN SELECT RAISE(ABORT,'Execution allocation history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS blocks_no_delete BEFORE DELETE ON execution_blocks BEGIN SELECT RAISE(ABORT,'Execution allocation history is immutable'); END;`);
 }
 list(){return this.db.prepare('SELECT * FROM execution_blocks ORDER BY id').all().map(r=>({...r,legs:JSON.parse(r.legs)}));}
 terms(input){
  check(input&&typeof input==='object','Expected execution allocation');text(input.reference,200);text(input.reason,500);integer(input.quantity);integer(input.price);check(['BUY','SELL'].includes(input.side),'Execution side must be BUY or SELL');check(this.book.instruments().some(i=>i.symbol===input.symbol),'Unknown execution instrument');check(Number.isSafeInteger(input.quantity*input.price),'Execution notional exceeds safe integer range');
  check(Array.isArray(input.legs)&&input.legs.length>0&&input.legs.length<=1000,'Allocate between 1 and 1000 order legs');const seen=new Set();let total=0n;const legs=input.legs.map(leg=>{text(leg.orderId,200);integer(leg.quantity);check(!seen.has(leg.orderId),'Duplicate allocation order');seen.add(leg.orderId);total+=BigInt(leg.quantity);return {orderId:leg.orderId,quantity:leg.quantity};}).sort((a,b)=>a.orderId.localeCompare(b.orderId));check(total===BigInt(input.quantity),'Allocated units must equal total execution quantity');return {reference:input.reference,symbol:input.symbol,side:input.side,quantity:input.quantity,price:input.price,reason:input.reason,legs};
 }
 basis(){return {before_event:this.book.events().at(-1)?.id||0,before_orders:this.orders.audit().at(-1)?.id||0,before_settings:this.valuations.master.history().at(-1)?.id||0,before_rules:this.compliance.history().at(-1)?.id||0};}
 review(terms){return hash([terms,this.basis(),this.orders.list(),this.book.instruments(),this.compliance.profiles(),this.db.prepare('SELECT * FROM limits ORDER BY account').all()]);}
 run(input,preview=true){
  check(typeof preview==='boolean','Explicit allocation preview flag required');const terms=this.terms(input);if(!preview)check(typeof input.expected==='string','Preview the execution allocation before committing');const rollback=new Error('Allocation preview rollback');let result;
  try{this.book.atomic(()=>{
   check(!this.list().some(b=>b.reference===terms.reference),'Execution reference already exists');const review=this.review(terms);if(input.expected!==undefined)check(input.expected===review,'Book, rules or allocation terms changed after preview');const basis=this.basis(),legs=[];
   for(const leg of terms.legs){const before=this.orders.get(leg.orderId);check(before.symbol===terms.symbol&&before.side===terms.side,'Allocation orders must share symbol and side');const reference=fillReference(terms.reference,leg.orderId);let after;try{after=this.orders.fill(leg.orderId,leg.quantity,terms.price,reference);}catch(error){throw new Error('Allocation for account '+before.account+', order '+leg.orderId+': '+error.message);}const event=this.book.events().find(e=>e.reference===reference);legs.push({...leg,account:before.account,reference,eventId:event.id,auditId:this.orders.audit().at(-1).id,beforeFilled:before.filled,afterFilled:after.filled,status:after.status});}
   const at=new Date().toISOString(),row={...terms,...basis,legs,at};const id=Number(this.db.prepare('INSERT INTO execution_blocks(reference,symbol,side,quantity,price,before_event,before_orders,before_settings,before_rules,legs,reason,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(row.reference,row.symbol,row.side,row.quantity,row.price,row.before_event,row.before_orders,row.before_settings,row.before_rules,JSON.stringify(legs),row.reason,at).lastInsertRowid);result={id,...row,notional:row.quantity*row.price,preview,review,portfolios:[...new Set(legs.map(l=>l.account))].map(account=>this.book.portfolio(account))};if(preview)throw rollback;
  });}catch(error){if(error!==rollback)throw error;}return result;
 }
 restore(rows){
  check(Array.isArray(rows)&&rows.length<=100000&&!this.list().length,'Invalid execution allocation snapshot');const claimed=new Set();
  for(const [index,row] of rows.entries()){
   check(row.id===index+1,'Execution block sequence mismatch');const terms=this.terms(row),basis=this.basis();check(typeof row.at==='string'&&Number.isFinite(Date.parse(row.at))&&new Date(row.at).toISOString()===row.at,'Invalid execution block timestamp');for(const key of Object.keys(basis))check(Number.isSafeInteger(row[key])&&row[key]>=0&&row[key]<=basis[key],'Invalid execution block boundary');
   this.orders.validateLedgerBoundary(row.before_event,row.before_orders);
   const before=this.orders.atBoundary(row.before_orders),scratch=new Book(':memory:');try{
    for(const a of this.book.accounts())scratch.account(a.id,a.name);for(const i of this.valuations.pricesAt(row.before_settings).values())scratch.instrument(i.symbol,i.name,i.price);const working=new Orders(scratch),rules=new Compliance(scratch);const accounts=new Set(terms.legs.map(l=>this.orders.get(l.orderId).account));
    for(const account of accounts){const p=this.valuations.snapshot(account,row.before_event,row.before_settings);if(p.cash)scratch.deposit(account,p.cash,'opening-cash-'+account);for(const h of p.holdings)scratch.append(account,h.symbol,'OPENING_POSITION',h.quantity,0,'opening-'+hash([account,h.symbol]));rules.configure(account,this.compliance.profileAt(account,row.before_rules),'Historical allocation validation');}
    for(const o of before){if(!scratch.instruments().some(i=>i.symbol===o.symbol))throw new Error('Allocation order predates its instrument');scratch.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)').run(o.id,o.account,o.symbol,o.side,o.quantity,o.limit_price,o.filled,o.status);}
    for(const [i,leg] of row.legs.entries()){
     const normalized=terms.legs[i];check(normalized.orderId===leg.orderId&&normalized.quantity===leg.quantity,'Allocation leg sequence mismatch');const order=before.find(o=>o.id===leg.orderId);check(order&&order.symbol===row.symbol&&order.side===row.side&&order.account===leg.account,'Allocation order identity mismatch');check(leg.beforeFilled===order.filled&&leg.eventId===row.before_event+i+1&&leg.auditId===row.before_orders+i+1,'Allocation event/audit boundary mismatch');check(!claimed.has(leg.eventId),'Execution event claimed twice');claimed.add(leg.eventId);
     check(leg.reference===fillReference(row.reference,leg.orderId),'Allocation execution reference mismatch');const e=this.book.events().find(e=>e.id===leg.eventId),audit=this.orders.audit().find(a=>a.id===leg.auditId);check(e&&e.reference===leg.reference&&e.account===leg.account&&e.symbol===row.symbol&&e.kind===row.side&&e.quantity===(row.side==='BUY'?1:-1)*leg.quantity&&e.cash===(row.side==='BUY'?-1:1)*leg.quantity*row.price,'Allocation ledger linkage mismatch');check(audit&&audit.order_id===leg.orderId&&audit.action==='FILLED'&&JSON.stringify(JSON.parse(audit.detail))===JSON.stringify({quantity:leg.quantity,price:row.price,reference:leg.reference}),'Allocation audit linkage mismatch');const after=working.fill(leg.orderId,leg.quantity,row.price,leg.reference);check(after.filled===leg.afterFilled&&after.status===leg.status,'Allocation fill state mismatch');
    }
   }finally{scratch.close();}
   this.db.prepare('INSERT INTO execution_blocks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(row.id,row.reference,row.symbol,row.side,row.quantity,row.price,row.before_event,row.before_orders,row.before_settings,row.before_rules,JSON.stringify(row.legs),row.reason,row.at);
  }
 }
}
