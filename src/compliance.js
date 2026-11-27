export function monitorSnapshot(p,rules,buys){
 const violations=[];
  for(const h of p.holdings){
   if(rules.restrictedSymbols.includes(h.symbol))violations.push({code:'RESTRICTED_HOLDING',symbol:h.symbol,detail:'Restricted instrument remains held; selling is permitted.'});
   if(rules.maxPositionBps!==null&&BigInt(h.value)*10000n>BigInt(p.total)*BigInt(rules.maxPositionBps))violations.push({code:'POSITION_CONCENTRATION',symbol:h.symbol,detail:'Current marked holding exceeds the concentration limit.'});
  }
  const available=buys.reduce((cash,o)=>cash-BigInt(o.quantity-o.filled)*BigInt(o.limit_price),BigInt(p.cash));
  if(rules.minCashBps!==null&&available*10000n<BigInt(p.total)*BigInt(rules.minCashBps))violations.push({code:'CASH_FLOOR',symbol:null,detail:'Available cash after working buy reservations is below the floor.'});
 return violations;
}
function check(value,message){if(!value)throw new Error(message);}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export class Compliance {
 constructor(book){
  this.book=book;this.db=book.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS limits(account TEXT PRIMARY KEY REFERENCES accounts(id),max_notional INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS compliance_profiles(account TEXT PRIMARY KEY REFERENCES accounts(id),rules TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS compliance_audit(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),before_rules TEXT NOT NULL,after_rules TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS compliance_no_update BEFORE UPDATE ON compliance_audit BEGIN SELECT RAISE(ABORT,'Rule history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS compliance_no_delete BEFORE DELETE ON compliance_audit BEGIN SELECT RAISE(ABORT,'Rule history is immutable'); END;`);
 }
 validate(rules){
  check(rules&&typeof rules==='object'&&!Array.isArray(rules),'Expected rule profile');
  const {maxOrderNotional,restrictedSymbols,maxPositionBps,minCashBps}=rules;
  check(maxOrderNotional===null||(Number.isSafeInteger(maxOrderNotional)&&maxOrderNotional>0),'Maximum notional must be positive integer cents or null');
  for(const bps of [maxPositionBps,minCashBps])check(bps===null||(Number.isSafeInteger(bps)&&bps>=0&&bps<=10000),'Rule percent must be between 0 and 100 percent');
  check(Array.isArray(restrictedSymbols)&&restrictedSymbols.length<=1000,'Expected restricted symbol list');
  const instruments=new Set(this.book.instruments().map(i=>i.symbol));
  check(restrictedSymbols.every(s=>typeof s==='string'&&instruments.has(s)),'Unknown restricted instrument');
  check(new Set(restrictedSymbols).size===restrictedSymbols.length,'Duplicate restricted instrument');
  return {maxOrderNotional,restrictedSymbols:[...restrictedSymbols].sort(),maxPositionBps,minCashBps};
 }
 profile(account){
  this.book.portfolio(account);
  const stored=this.db.prepare('SELECT rules FROM compliance_profiles WHERE account=?').get(account);
  const defaults={maxOrderNotional:null,restrictedSymbols:[],maxPositionBps:null,minCashBps:null};
  return {...(stored?JSON.parse(stored.rules):defaults),maxOrderNotional:this.db.prepare('SELECT max_notional FROM limits WHERE account=?').get(account)?.max_notional??null};
 }
 profileAt(account,boundary){
  check(Number.isSafeInteger(boundary)&&boundary>=0&&boundary<=(this.history().at(-1)?.id||0),'Invalid rule history boundary');const history=this.history().filter(h=>h.account===account);return history.filter(h=>h.id<=boundary).at(-1)?.after??history[0]?.before??this.profile(account);
 }
 profiles(){return this.db.prepare('SELECT account,rules FROM compliance_profiles ORDER BY account').all().map(r=>({account:r.account,rules:JSON.parse(r.rules)}));}
 history(){return this.db.prepare('SELECT * FROM compliance_audit ORDER BY id').all().map(({before_rules,after_rules,...r})=>({...r,before:JSON.parse(before_rules),after:JSON.parse(after_rules)}));}
 configure(account,rules,reason){
  check(typeof reason==='string'&&reason.trim()&&reason.length<=500,'A rule-change reason is required (maximum 500 characters)');
  const after=this.validate(rules);
  return this.book.atomic(()=>{
   const before=this.profile(account);
   if(after.maxOrderNotional===null)this.db.prepare('DELETE FROM limits WHERE account=?').run(account);
   else this.db.prepare('INSERT INTO limits VALUES(?,?) ON CONFLICT(account) DO UPDATE SET max_notional=excluded.max_notional').run(account,after.maxOrderNotional);
   this.db.prepare('INSERT INTO compliance_profiles VALUES(?,?) ON CONFLICT(account) DO UPDATE SET rules=excluded.rules').run(account,JSON.stringify(after));
   this.db.prepare('INSERT INTO compliance_audit(account,before_rules,after_rules,reason,at) VALUES(?,?,?,?,?)').run(account,JSON.stringify(before),JSON.stringify(after),reason,new Date().toISOString());return after;
  });
 }
 openBuys(account,exclude){
  if(!this.db.prepare("SELECT name FROM sqlite_master WHERE name='orders' AND type='table'").get())return [];
  return this.db.prepare("SELECT * FROM orders WHERE account=? AND status IN ('OPEN','PARTIAL') AND side='BUY'").all(account).filter(o=>o.id!==exclude);
 }
 reasons(order){
  const rules=this.profile(order.account),p=this.book.portfolio(order.account),reasons=[];
  if(rules.maxOrderNotional!==null&&BigInt(order.quantity)*BigInt(order.limit_price)>BigInt(rules.maxOrderNotional))reasons.push('Order notional exceeds account limit');
  if(order.side!=='BUY')return reasons;
  if(rules.restrictedSymbols.includes(order.symbol))reasons.push('Purchases of this restricted instrument are blocked');
  const buys=this.openBuys(order.account,order.id).concat(order);
  let cash=BigInt(p.cash),units=BigInt(p.holdings.find(h=>h.symbol===order.symbol)?.quantity||0),mark=BigInt(this.book.instruments().find(i=>i.symbol===order.symbol).price);
  for(const buy of buys){const remaining=BigInt(buy.quantity-buy.filled);cash-=remaining*BigInt(buy.limit_price);if(buy.symbol===order.symbol){units+=remaining;mark=mark>BigInt(buy.limit_price)?mark:BigInt(buy.limit_price);}}
  if(rules.maxPositionBps!==null&&units*mark*10000n>BigInt(p.total)*BigInt(rules.maxPositionBps))reasons.push('Projected position concentration exceeds account limit');
  if(rules.minCashBps!==null&&cash*10000n<BigInt(p.total)*BigInt(rules.minCashBps))reasons.push('Projected available cash falls below account cash floor');
  return reasons;
 }
 monitor(account){return monitorSnapshot(this.book.portfolio(account),this.profile(account),this.openBuys(account));}
 restore(profiles,history){
  check(Array.isArray(profiles)&&profiles.length<=100000&&Array.isArray(history)&&history.length<=100000,'Invalid compliance snapshot');
  check(!this.profiles().length&&!this.history().length,'Rule destination must be empty');
  const latest=new Map();
  for(const [i,r] of history.entries()){
   check(r.id===i+1&&typeof r.reason==='string'&&r.reason.trim()&&r.reason.length<=500,'Invalid rule audit');
   check(typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))&&new Date(r.at).toISOString()===r.at,'Invalid rule timestamp');
   const before=this.validate(r.before),after=this.validate(r.after);
   if(latest.has(r.account))check(same(latest.get(r.account),before),'Rule audit chain mismatch');latest.set(r.account,after);
   this.db.prepare('INSERT INTO compliance_audit VALUES(?,?,?,?,?,?)').run(r.id,r.account,JSON.stringify(before),JSON.stringify(after),r.reason,r.at);
  }
  for(const p of profiles){
   const rules=this.validate(p.rules);check(same(latest.get(p.account),rules),'Rule profile does not match audit');
   check(this.profile(p.account).maxOrderNotional===rules.maxOrderNotional,'Notional profile mismatch');
   this.db.prepare('INSERT INTO compliance_profiles VALUES(?,?)').run(p.account,JSON.stringify(rules));latest.delete(p.account);
  }
  check(latest.size===0,'Rule audit without profile');
 }
}
