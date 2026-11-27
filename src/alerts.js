import {isDeepStrictEqual} from 'node:util';
import {Compliance,monitorSnapshot} from './compliance.js';
import {Orders} from './orders.js';
import {Valuations} from './performance.js';
function check(value,message){if(!value)throw new Error(message);}
function note(value){check(typeof value==='string'&&value.trim()&&value.length<=500,'Alert check and response reasons are required (maximum 500 characters)');}
function date(value){check(typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value,'Invalid alert timestamp');}
export class Alerts {
 constructor(book){
  this.book=book;this.db=book.db;this.compliance=new Compliance(book);this.orders=new Orders(book);this.valuations=new Valuations(book);
  this.db.exec(`CREATE TABLE IF NOT EXISTS alert_checks(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),basis TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS alert_cases(id INTEGER PRIMARY KEY,check_id INTEGER NOT NULL REFERENCES alert_checks(id),source TEXT NOT NULL,source_id INTEGER,account TEXT NOT NULL REFERENCES accounts(id),symbol TEXT REFERENCES instruments(symbol),code TEXT NOT NULL,severity TEXT NOT NULL,detail TEXT NOT NULL);
  CREATE UNIQUE INDEX IF NOT EXISTS alert_order_source ON alert_cases(source,source_id) WHERE source='ORDER';
  CREATE TABLE IF NOT EXISTS alert_events(id INTEGER PRIMARY KEY,alert_id INTEGER NOT NULL REFERENCES alert_cases(id),status TEXT NOT NULL,note TEXT NOT NULL,basis TEXT NOT NULL,at TEXT NOT NULL);`);
  for(const table of ['alert_checks','alert_cases','alert_events'])for(const action of ['UPDATE','DELETE'])this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${action.toLowerCase()} BEFORE ${action} ON ${table} BEGIN SELECT RAISE(ABORT,'Alert history is immutable'); END;`);
 }
 checks(){return this.db.prepare('SELECT * FROM alert_checks ORDER BY id').all().map(c=>({...c,basis:JSON.parse(c.basis)}));}
 cases(){return this.db.prepare('SELECT * FROM alert_cases ORDER BY id').all().map(c=>({...c}));}
 history(){return this.db.prepare('SELECT * FROM alert_events ORDER BY id').all().map(e=>({...e,basis:JSON.parse(e.basis)}));}
 list(){const events=this.history();return this.cases().map(c=>{const event=events.filter(e=>e.alert_id===c.id).at(-1);return {...c,status:event?.status??'OPEN',eventId:event?.id??0,at:event?.at??null};});}
 basis(){return {events:this.book.events().at(-1)?.id||0,settings:this.valuations.master.history().at(-1)?.id||0,orders:this.orders.audit().at(-1)?.id||0,rules:this.compliance.history().at(-1)?.id||0};}
 validateBasis(basis){const current=this.basis();check(basis&&Object.keys(basis).length===4&&Object.keys(current).every(key=>Number.isSafeInteger(basis[key])&&basis[key]>=0&&basis[key]<=current[key]),'Invalid alert evidence boundary');
  const events=new Map(this.book.events().map(e=>[e.reference,e]));for(const audit of this.orders.audit().filter(a=>a.action==='FILLED')){const event=events.get(JSON.parse(audit.detail).reference);check(event&&(audit.id<=basis.orders)===(event.id<=basis.events),'Inconsistent order/ledger alert boundary');}
 }
 rulesAt(account,basis){const history=this.compliance.history().filter(h=>h.account===account),latest=history.filter(h=>h.id<=basis.rules).at(-1);return latest?.after??history[0]?.before??this.compliance.profile(account);}
 violationsAt(account,basis){
  this.validateBasis(basis);const p=this.valuations.snapshot(account,basis.events,basis.settings),rules=this.rulesAt(account,basis),buys=this.orders.atBoundary(basis.orders).filter(o=>o.account===account&&o.side==='BUY'&&['OPEN','PARTIAL'].includes(o.status));return monitorSnapshot(p,rules,buys);
 }
 candidates(account,basis){
  const orders=this.orders.list(),candidates=this.orders.audit().filter(a=>a.id<=basis.orders&&['REJECTED','BLOCKED'].includes(a.action)).flatMap(a=>{const o=orders.find(o=>o.id===a.order_id);return o.account===account?[{source:'ORDER',source_id:a.id,account,symbol:o.symbol,code:'ORDER_'+a.action,severity:'BLOCKING',detail:a.detail}]:[];});
  return candidates.concat(this.violationsAt(account,basis).map(v=>({source:'PORTFOLIO',source_id:null,account,symbol:v.symbol,code:v.code,severity:'WARNING',detail:v.detail})));
 }
 sameKey(a,b){return a.source===b.source&&a.account===b.account&&(a.source==='ORDER'?a.source_id===b.source_id:a.code===b.code&&a.symbol===b.symbol);}
 scan(account,reason){
  note(reason);return this.book.atomic(()=>{
   this.book.portfolio(account);const basis=this.basis(),at=new Date().toISOString();const id=Number(this.db.prepare('INSERT INTO alert_checks(account,basis,reason,at) VALUES(?,?,?,?)').run(account,JSON.stringify(basis),reason,at).lastInsertRowid);let created=0;
   for(const candidate of this.candidates(account,basis)){
    if(this.list().some(c=>this.sameKey(c,candidate)&&(c.source==='ORDER'||c.status!=='RESOLVED')))continue;
    const alertId=Number(this.db.prepare('INSERT INTO alert_cases(check_id,source,source_id,account,symbol,code,severity,detail) VALUES(?,?,?,?,?,?,?,?)').run(id,candidate.source,candidate.source_id,account,candidate.symbol,candidate.code,candidate.severity,candidate.detail).lastInsertRowid);
    this.db.prepare('INSERT INTO alert_events(alert_id,status,note,basis,at) VALUES(?,?,?,?,?)').run(alertId,'OPEN',reason,JSON.stringify(basis),at);created++;
   }
   return {checkId:id,created};
  });
 }
 validateTransition(alert,previous,event){
  note(event.note);date(event.at);this.validateBasis(event.basis);
  if(!previous){check(event.status==='OPEN','Alert must start OPEN');return;}
  check(['OPEN','ACKNOWLEDGED'].includes(previous.status)&&(event.status==='RESOLVED'||(previous.status==='OPEN'&&event.status==='ACKNOWLEDGED')),'Invalid alert transition');
  check(Object.keys(event.basis).every(key=>event.basis[key]>=previous.basis[key]),'Alert evidence boundary moved backward');
  if(event.status==='RESOLVED'&&alert.source==='PORTFOLIO')check(!this.violationsAt(alert.account,event.basis).some(v=>v.code===alert.code&&v.symbol===alert.symbol),'Portfolio breach is still active; correct it before resolving');
 }
 transition(input){
  return this.book.atomic(()=>{
   const alert=this.list().find(c=>c.id===input?.id);check(alert,'Unknown alert');const previous=this.history().filter(e=>e.alert_id===alert.id).at(-1);check(previous&&input.expectedEvent===previous.id,'Alert changed; reload before responding');const event={alert_id:alert.id,status:input.status,note:input.note,basis:this.basis(),at:new Date().toISOString()};this.validateTransition(alert,previous,event);
   this.db.prepare('INSERT INTO alert_events(alert_id,status,note,basis,at) VALUES(?,?,?,?,?)').run(event.alert_id,event.status,event.note,JSON.stringify(event.basis),event.at);return this.list().find(c=>c.id===alert.id);
  });
 }
 restore(checks,cases,events){
  for(const rows of [checks,cases,events])check(Array.isArray(rows)&&rows.length<=100000,'Invalid alert snapshot');check(!this.checks().length&&!this.cases().length&&!this.history().length,'Alert destination must be empty');
  for(const [index,c] of checks.entries()){check(c.id===index+1,'Alert check sequence mismatch');note(c.reason);date(c.at);this.validateBasis(c.basis);this.book.portfolio(c.account);this.db.prepare('INSERT INTO alert_checks VALUES(?,?,?,?,?)').run(c.id,c.account,JSON.stringify(c.basis),c.reason,c.at);}
  for(const [index,c] of cases.entries()){
   check(c.id===index+1,'Alert case sequence mismatch');const scan=checks.find(s=>s.id===c.check_id);check(scan&&scan.account===c.account,'Alert check linkage mismatch');const candidate=this.candidates(c.account,scan.basis).find(v=>this.sameKey(v,c));check(candidate&&['source','source_id','account','symbol','code','severity','detail'].every(key=>candidate[key]===c[key]),'Alert source evidence mismatch');this.db.prepare('INSERT INTO alert_cases VALUES(?,?,?,?,?,?,?,?,?)').run(c.id,c.check_id,c.source,c.source_id,c.account,c.symbol,c.code,c.severity,c.detail);
  }
  const states=new Map();
  for(const [index,e] of events.entries()){
   check(e.id===index+1,'Alert event sequence mismatch');const alert=cases.find(c=>c.id===e.alert_id);check(alert,'Missing alert case');const previous=states.get(e.alert_id);this.validateTransition(alert,previous,e);
   if(!previous){check(!cases.some(other=>other.id!==alert.id&&this.sameKey(other,alert)&&states.has(other.id)&&(alert.source==='ORDER'||states.get(other.id).status!=='RESOLVED')),'Duplicate active alert evidence');const scan=checks.find(c=>c.id===alert.check_id);check(e.note===scan.reason&&e.at===scan.at&&isDeepStrictEqual(e.basis,scan.basis),'Alert opening evidence mismatch');}
   this.db.prepare('INSERT INTO alert_events VALUES(?,?,?,?,?,?)').run(e.id,e.alert_id,e.status,e.note,JSON.stringify(e.basis),e.at);states.set(e.alert_id,e);
  }
  check(cases.every(c=>states.has(c.id)),'Alert case without history');
 }
}
