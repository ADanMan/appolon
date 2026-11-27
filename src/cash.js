import {createHash} from 'node:crypto';
import {Orders} from './orders.js';
import {Operations} from './operations.js';
import {Master} from './master.js';
function check(condition,message){if(!condition)throw new Error(message);}
function text(s,max){check(typeof s==='string'&&s.trim()&&s.length<=max,'Movement reference, account and reason are required');}
function safe(n){const value=Number(n);check(Number.isSafeInteger(value),'Cash movement exceeds safe integer range');return value;}
function display(n){const value=Number(n);return Number.isSafeInteger(value)?value:null;}
function reference(id,leg){return 'cash-'+createHash('sha256').update(JSON.stringify([id,leg])).digest('hex');}

export class Cash {
 constructor(book){
  this.book=book;this.db=book.db;this.orders=new Orders(book);this.operations=new Operations(book);this.master=new Master(book);
  this.db.exec(`CREATE TABLE IF NOT EXISTS cash_movements(id INTEGER PRIMARY KEY,reference TEXT NOT NULL UNIQUE,kind TEXT NOT NULL,source TEXT NOT NULL REFERENCES accounts(id),destination TEXT REFERENCES accounts(id),amount INTEGER NOT NULL,reason TEXT NOT NULL,before_event INTEGER NOT NULL,before_settlement INTEGER NOT NULL,before_orders INTEGER NOT NULL,before_settings INTEGER NOT NULL,payload TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS cash_no_update BEFORE UPDATE ON cash_movements BEGIN SELECT RAISE(ABORT,'Cash movement history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS cash_no_delete BEFORE DELETE ON cash_movements BEGIN SELECT RAISE(ABORT,'Cash movement history is immutable'); END;`);
 }
 list(){return this.db.prepare('SELECT * FROM cash_movements ORDER BY id').all().map(m=>({...m,payload:JSON.parse(m.payload)}));}
 cashAt(account,boundary){this.book.portfolio(account);return safe(this.book.events().filter(e=>e.account===account&&e.id<=boundary).reduce((sum,e)=>sum+BigInt(e.cash),0n));}
 available(account,bounds={}){
  const event=bounds.events??(this.book.events().at(-1)?.id||0),settlement=bounds.settlements??(this.operations.history().at(-1)?.id||0),orders=bounds.orders??(this.orders.audit().at(-1)?.id||0);
  this.operations.boundary(event,this.book.events().at(-1)?.id||0);this.operations.boundary(settlement,this.operations.history().at(-1)?.id||0);
  const statuses=new Map(this.operations.history().filter(s=>s.id<=settlement).map(s=>[s.event_id,s.status]));
  const pending=this.book.events().filter(e=>e.account===account&&e.id<=event&&e.kind==='BUY'&&statuses.get(e.id)!=='SETTLED').reduce((sum,e)=>sum-BigInt(e.cash),0n);
  const reserved=this.orders.atBoundary(orders).filter(o=>o.account===account&&o.side==='BUY'&&['OPEN','PARTIAL'].includes(o.status)).reduce((sum,o)=>sum+BigInt(o.quantity-o.filled)*BigInt(o.limit_price),0n);
  const trade=BigInt(this.cashAt(account,event))-reserved,settled=BigInt(this.operations.balances(account,event,settlement).cash)-pending-reserved;
  const minimum=trade<settled?trade:settled;
  return {account,tradeFree:display(trade),settledFree:display(settled),pendingPurchases:display(pending),reserved:display(reserved),withdrawable:safe(minimum>0n?minimum:0n),commitmentOverflow:[trade,settled,pending,reserved].some(n=>display(n)===null)};
 }
 validate(input){
  check(input&&typeof input==='object'&&!Array.isArray(input),'Expected cash movement');text(input.reference,200);text(input.source,200);text(input.reason,500);
  check(['WITHDRAW','TRANSFER'].includes(input.kind),'Choose WITHDRAW or TRANSFER');check(Number.isSafeInteger(input.amount)&&input.amount>0,'Amount must be positive integer cents');this.book.portfolio(input.source);
  if(input.kind==='TRANSFER'){text(input.destination,200);check(input.destination!==input.source,'Transfer accounts must differ');this.book.portfolio(input.destination);}
 }
 terms(input){return createHash('sha256').update(JSON.stringify([input.reference,input.kind,input.source,input.kind==='TRANSFER'?input.destination:null,input.amount,input.reason])).digest('hex');}
 revision(){return {events:this.book.events().at(-1)?.id||0,settlements:this.operations.history().at(-1)?.id||0,orders:this.orders.audit().at(-1)?.id||0,settings:this.master.history().at(-1)?.id||0};}
 run(input,preview=true){
  check(typeof preview==='boolean','Explicit cash preview flag required');this.validate(input);const rollback=new Error('Cash preview rollback');let result;
  try{this.book.atomic(()=>{
   check(!this.db.prepare('SELECT id FROM cash_movements WHERE reference=?').get(input.reference),'Movement reference already exists');
   const review={...this.revision(),terms:this.terms(input)};if(input.expected)check(Object.entries(review).every(([key,value])=>input.expected[key]===value),'Book changed after preview; review the movement again');
   check(input.amount<=this.available(input.source).withdrawable,'Insufficient available settled cash after commitments');
   const beforeSource=this.book.portfolio(input.source).cash,beforeDestination=input.kind==='TRANSFER'?this.book.portfolio(input.destination).cash:null;
   const sourceEvent=this.book.append(input.source,null,input.kind==='WITHDRAW'?'WITHDRAW':'TRANSFER_OUT',0,-input.amount,reference(input.reference,'OUT'));
   let destinationEvent=null;if(input.kind==='TRANSFER')destinationEvent=this.book.append(input.destination,null,'TRANSFER_IN',0,input.amount,reference(input.reference,'IN'));
   this.book.portfolio(input.source);this.operations.balances(input.source);if(input.kind==='TRANSFER'){this.book.portfolio(input.destination);this.operations.balances(input.destination);}
   const payload={sourceEvent,destinationEvent,beforeSource,afterSource:beforeSource-input.amount,beforeDestination,afterDestination:beforeDestination===null?null:safe(BigInt(beforeDestination)+BigInt(input.amount))};
   const row=this.db.prepare('INSERT INTO cash_movements(reference,kind,source,destination,amount,reason,before_event,before_settlement,before_orders,before_settings,payload,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(input.reference,input.kind,input.source,input.kind==='TRANSFER'?input.destination:null,input.amount,input.reason,review.events,review.settlements,review.orders,review.settings,JSON.stringify(payload),new Date().toISOString());
   result={...this.list().find(m=>m.id===Number(row.lastInsertRowid)),preview,review};if(preview)throw rollback;
  });}catch(error){if(error!==rollback)throw error;}return result;
 }
 loadRegistry(rows){
  check(Array.isArray(rows)&&rows.length<=100000&&!this.list().length,'Invalid cash movement snapshot');
  for(const [i,m] of rows.entries()){
   this.validate(m);check(m.id===i+1,'Cash movement sequence mismatch');for(const key of ['before_event','before_settlement','before_orders','before_settings'])check(Number.isSafeInteger(m[key])&&m[key]>=0,'Invalid cash history boundary');
   check(typeof m.at==='string'&&Number.isFinite(Date.parse(m.at))&&new Date(m.at).toISOString()===m.at,'Invalid cash movement timestamp');
   this.db.prepare('INSERT INTO cash_movements VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(m.id,m.reference,m.kind,m.source,m.destination,m.amount,m.reason,m.before_event,m.before_settlement,m.before_orders,m.before_settings,JSON.stringify(m.payload),m.at);
  }
 }
 eventMovement(e){
  const matches=this.list().filter(m=>m.payload.sourceEvent===e.id||m.payload.destinationEvent===e.id);check(matches.length===1,'Cash event must have one source movement');const m=matches[0],out=e.id===m.payload.sourceEvent;
  check(e.symbol===null&&e.quantity===0&&e.account===(out?m.source:m.destination)&&e.cash===(out?-m.amount:m.amount)&&e.reference===reference(m.reference,out?'OUT':'IN'),'Cash event linkage mismatch');
  check(e.kind===(out?(m.kind==='WITHDRAW'?'WITHDRAW':'TRANSFER_OUT'):'TRANSFER_IN'),'Cash event kind mismatch');return m;
 }
 validateRegistry(){
  const events=this.book.events();
  for(const m of this.list()){
   this.operations.boundary(m.before_settings,this.master.history().at(-1)?.id||0);const available=this.available(m.source,{events:m.before_event,settlements:m.before_settlement,orders:m.before_orders});check(m.amount<=available.withdrawable,'Cash movement violates historical available funds');
   const p=m.payload;check(p.sourceEvent===m.before_event+1,'Cash source boundary mismatch');const source=events.find(e=>e.id===p.sourceEvent);check(source,'Missing withdrawal leg');this.eventMovement(source);
   const beforeSource=this.cashAt(m.source,m.before_event);check(p.beforeSource===beforeSource&&p.afterSource===beforeSource-m.amount,'Cash source balance mismatch');
   if(m.kind==='TRANSFER'){
    check(p.destinationEvent===m.before_event+2,'Transfer destination boundary mismatch');const destination=events.find(e=>e.id===p.destinationEvent);check(destination,'Missing transfer receipt');this.eventMovement(destination);
    const beforeDestination=this.cashAt(m.destination,m.before_event);check(p.beforeDestination===beforeDestination&&p.afterDestination===safe(BigInt(beforeDestination)+BigInt(m.amount)),'Cash destination balance mismatch');
   }else check(m.destination===null&&p.destinationEvent===null&&p.beforeDestination===null&&p.afterDestination===null,'Unexpected withdrawal destination');
  }
  for(const e of events.filter(e=>['WITHDRAW','TRANSFER_OUT','TRANSFER_IN'].includes(e.kind)))this.eventMovement(e);
 }
}
