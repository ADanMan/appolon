function assert(condition,message){if(!condition)throw new Error(message);}
function safe(value){const n=Number(value);assert(Number.isSafeInteger(n),'Balance exceeds safe integer range');return n;}
function text(value){assert(typeof value==='string'&&value.trim()&&value.length<=500,'A nonempty note or reference is required (maximum 500 characters)');}

export class Operations {
 constructor(book){
  this.book=book;this.db=book.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS settlement_events(id INTEGER PRIMARY KEY,event_id INTEGER NOT NULL REFERENCES events(id),status TEXT NOT NULL,note TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reconciliations(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),reference TEXT NOT NULL UNIQUE,view TEXT NOT NULL,as_of INTEGER NOT NULL,settlement_as_of INTEGER NOT NULL,expected_cash INTEGER NOT NULL,expected_positions TEXT NOT NULL,result TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS settlement_no_update BEFORE UPDATE ON settlement_events BEGIN SELECT RAISE(ABORT,'Settlement history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS settlement_no_delete BEFORE DELETE ON settlement_events BEGIN SELECT RAISE(ABORT,'Settlement history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS reconciliation_no_update BEFORE UPDATE ON reconciliations BEGIN SELECT RAISE(ABORT,'Reconciliation evidence is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS reconciliation_no_delete BEFORE DELETE ON reconciliations BEGIN SELECT RAISE(ABORT,'Reconciliation evidence is immutable'); END;`);
  if(!this.db.prepare('PRAGMA table_info(settlement_events)').all().some(c=>c.name==='as_of'))this.db.exec('ALTER TABLE settlement_events ADD COLUMN as_of INTEGER');
 }
 history(){return this.db.prepare('SELECT * FROM settlement_events ORDER BY id').all();}
 list(account){
  this.book.portfolio(account);const states=new Map(this.history().map(s=>[s.event_id,s.status]));
  return this.book.events().filter(e=>e.account===account&&['BUY','SELL'].includes(e.kind)).map(e=>({...e,status:states.get(e.id)||'PENDING'}));
 }
 boundary(value,max){assert(Number.isSafeInteger(value)&&value>=0&&value<=max,'Invalid history boundary');return value;}
 balances(account,asOf=this.book.events().at(-1)?.id||0,settlementAsOf=this.history().at(-1)?.id||0){
  this.book.portfolio(account);this.boundary(asOf,this.book.events().at(-1)?.id||0);this.boundary(settlementAsOf,this.history().at(-1)?.id||0);
  const statuses=new Map(this.history().filter(s=>s.id<=settlementAsOf).map(s=>[s.event_id,s.status]));
  let cash=0n;const positions=new Map();
  for(const e of this.book.events().filter(e=>e.account===account&&e.id<=asOf)){
   if(e.kind==='SPLIT'){
    const action=this.db.prepare("SELECT * FROM corporate_actions WHERE kind='SPLIT' ORDER BY id").all().find(a=>JSON.parse(a.payload).allocations.some(p=>p.eventId===e.id));
    assert(action,'Missing split registry');const units=(positions.get(e.symbol)||0n)*BigInt(action.numerator);assert(units%BigInt(action.denominator)===0n,'Split creates fractional settled position');positions.set(e.symbol,units/BigInt(action.denominator));continue;
   }
   if(!['DEPOSIT','DIVIDEND','COUPON','REDEMPTION','WITHDRAW','TRANSFER_OUT','TRANSFER_IN'].includes(e.kind)&&statuses.get(e.id)!=='SETTLED')continue;
   cash+=BigInt(e.cash);if(e.symbol)positions.set(e.symbol,(positions.get(e.symbol)||0n)+BigInt(e.quantity));
  }
  return {cash:safe(cash),positions:Object.fromEntries([...positions].filter(([,q])=>q!==0n).map(([s,q])=>[s,safe(q)]))};
 }
 transition(reference,status,note,at=new Date().toISOString(),asOf=undefined){
  text(note);
  return this.book.atomic(()=>{
   const e=this.book.events().find(e=>e.reference===reference&&['BUY','SELL'].includes(e.kind));assert(e,'Unknown trade reference');
   const current=this.db.prepare('SELECT status FROM settlement_events WHERE event_id=? ORDER BY id DESC LIMIT 1').get(e.id)?.status||'PENDING';
   const allowed={PENDING:['MATCHED','FAILED'],MATCHED:['SETTLED','FAILED'],FAILED:['MATCHED'],SETTLED:[]};
   assert(allowed[current].includes(status),'Invalid settlement transition');
   const storedBoundary=asOf===undefined?(this.book.events().at(-1)?.id||0):asOf;
   let boundary=storedBoundary;
   if(boundary===null){boundary=this.book.events().at(-1)?.id||0;for(const table of ['corporate_actions','cash_movements']){if(this.db.prepare('SELECT name FROM sqlite_master WHERE name=?').get(table)){const first=this.db.prepare('SELECT MIN(before_event) AS n FROM '+table).get().n;if(first!==null)boundary=Math.min(boundary,first);}}}
   this.boundary(boundary,this.book.events().at(-1)?.id||0);assert(e.id<=boundary,'Settlement predates trade');
   this.db.prepare('INSERT INTO settlement_events(event_id,status,note,at,as_of) VALUES(?,?,?,?,?)').run(e.id,status,note,at,storedBoundary);
   if(status==='SETTLED'){
    const settled=this.balances(e.account,boundary);assert(settled.cash>=0,'Insufficient settled cash');assert(Object.values(settled.positions).every(q=>q>=0),'Insufficient settled position');
   }
   return {reference,status};
  });
 }
 reconciliations(){return this.db.prepare('SELECT * FROM reconciliations ORDER BY id').all().map(r=>({...r,expected_positions:JSON.parse(r.expected_positions),result:JSON.parse(r.result)}));}
 reconcile(account,reference,view,expectedCash,expectedPositions,boundaries={}){
  text(reference);assert(['TRADE','SETTLED'].includes(view),'Choose TRADE or SETTLED view');assert(Number.isSafeInteger(expectedCash)&&expectedCash>=0,'Expected cash must be nonnegative integer cents');
  assert(expectedPositions&&typeof expectedPositions==='object'&&!Array.isArray(expectedPositions),'Expected positions must be an object');
  const symbols=new Set(this.book.instruments().map(s=>s.symbol));
  for(const [s,q] of Object.entries(expectedPositions)){assert(symbols.has(s),'Unknown instrument in statement');assert(Number.isSafeInteger(q)&&q>=0,'Expected units must be nonnegative integers');}
  return this.book.atomic(()=>{
   const asOf=boundaries.asOf??(this.book.events().at(-1)?.id||0),settlementAsOf=boundaries.settlementAsOf??(this.history().at(-1)?.id||0);
   this.boundary(asOf,this.book.events().at(-1)?.id||0);this.boundary(settlementAsOf,this.history().at(-1)?.id||0);
   let actual;
   if(view==='SETTLED')actual=this.balances(account,asOf,settlementAsOf);
   else {const p=this.book.portfolio(account,asOf);actual={cash:p.cash,positions:Object.fromEntries(p.holdings.map(h=>[h.symbol,h.quantity]))};}
   const expected=new Map(Object.entries(expectedPositions)),positions=new Map(Object.entries(actual.positions));
   const differences=[...new Set([...expected.keys(),...positions.keys()])].sort().map(symbol=>({symbol,actual:positions.get(symbol)||0,expected:expected.get(symbol)||0,delta:safe(BigInt(positions.get(symbol)||0)-BigInt(expected.get(symbol)||0))}));
   const cash={actual:actual.cash,expected:expectedCash,delta:safe(BigInt(actual.cash)-BigInt(expectedCash))};
   const result={status:cash.delta||differences.some(p=>p.delta)?'BREAK':'MATCH',cash,positions:differences};
   const record=this.db.prepare('INSERT INTO reconciliations(account,reference,view,as_of,settlement_as_of,expected_cash,expected_positions,result,at) VALUES(?,?,?,?,?,?,?,?,?)').run(account,reference,view,asOf,settlementAsOf,expectedCash,JSON.stringify(expectedPositions),JSON.stringify(result),boundaries.at||new Date().toISOString());
   return this.reconciliations().find(r=>r.id===Number(record.lastInsertRowid));
  });
 }
}
