function check(value,message){if(!value)throw new Error(message);}
function text(value,max=200){check(typeof value==='string'&&value.trim()&&value.length<=max,'Model name, identifier and reason are required');}
function timestamp(value){check(typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value,'Invalid model timestamp');}
export class Models {
 constructor(book){
  this.book=book;this.db=book.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS model_versions(id INTEGER PRIMARY KEY,model TEXT NOT NULL,name TEXT NOT NULL,version INTEGER NOT NULL,targets TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL,UNIQUE(model,version));
  CREATE TABLE IF NOT EXISTS model_assignments(id INTEGER PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),model TEXT,version INTEGER,reason TEXT NOT NULL,at TEXT NOT NULL,FOREIGN KEY(model,version) REFERENCES model_versions(model,version));
  CREATE TRIGGER IF NOT EXISTS model_no_update BEFORE UPDATE ON model_versions BEGIN SELECT RAISE(ABORT,'Model history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS model_no_delete BEFORE DELETE ON model_versions BEGIN SELECT RAISE(ABORT,'Model history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS assignment_no_update BEFORE UPDATE ON model_assignments BEGIN SELECT RAISE(ABORT,'Model assignment history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS assignment_no_delete BEFORE DELETE ON model_assignments BEGIN SELECT RAISE(ABORT,'Model assignment history is immutable'); END;`);
 }
 targets(input){
  check(Array.isArray(input)&&input.length<=1000,'Expected up to 1000 target weights');const symbols=new Set(this.book.instruments().map(i=>i.symbol)),seen=new Set();let total=0;
  const result=input.map(t=>{check(t&&symbols.has(t.symbol),'Unknown target instrument');check(!seen.has(t.symbol),'Duplicate target instrument');seen.add(t.symbol);check(Number.isSafeInteger(t.weightBps)&&t.weightBps>=0&&t.weightBps<=10000,'Weights must be whole basis points from 0 to 10000');total+=t.weightBps;return {symbol:t.symbol,weightBps:t.weightBps};});
  check(total<=10000,'Target weights exceed 100 percent');return result.sort((a,b)=>a.symbol.localeCompare(b.symbol));
 }
 versions(){return this.db.prepare('SELECT * FROM model_versions ORDER BY id').all().map(v=>({...v,targets:JSON.parse(v.targets)}));}
 assignments(){return this.db.prepare('SELECT * FROM model_assignments ORDER BY id').all().map(a=>({...a}));}
 get(model,version){const row=this.versions().find(v=>v.model===model&&v.version===version);check(row,'Unknown model version');return row;}
 latestAssignment(account){this.book.portfolio(account);return this.assignments().filter(a=>a.account===account).at(-1)||null;}
 resolve(account){const assignment=this.latestAssignment(account);return assignment?.model?{...this.get(assignment.model,assignment.version),assignmentId:assignment.id}:null;}
 validateDefinition(input){
  check(input&&typeof input==='object','Expected model definition');text(input.model);text(input.name);text(input.reason,500);check(/^[a-z0-9][a-z0-9_-]{0,63}$/.test(input.model),'Model ID must use lowercase letters, digits, underscores or hyphens');return this.targets(input.targets);
 }
 define(input){
  const targets=this.validateDefinition(input);
  return this.book.atomic(()=>{
   const latest=this.versions().filter(v=>v.model===input.model).at(-1),version=(latest?.version||0)+1;check(input.expectedVersion===version-1,'Model changed; reload its latest version');
   const id=Number(this.db.prepare('INSERT INTO model_versions(model,name,version,targets,reason,at) VALUES(?,?,?,?,?,?)').run(input.model,input.name,version,JSON.stringify(targets),input.reason,new Date().toISOString()).lastInsertRowid);return this.versions().find(v=>v.id===id);
  });
 }
 assign(input){
  check(input&&typeof input==='object','Expected model assignment');text(input.reason,500);
  return this.book.atomic(()=>{
   const current=this.latestAssignment(input.account);check(input.expectedAssignment===(current?.id||0),'Account assignment changed; reload before assigning');
   if(input.model===null)check(input.version===null,'Removed assignment must have no version');else this.get(input.model,input.version);
   const id=Number(this.db.prepare('INSERT INTO model_assignments(account,model,version,reason,at) VALUES(?,?,?,?,?)').run(input.account,input.model,input.version,input.reason,new Date().toISOString()).lastInsertRowid);return this.assignments().find(a=>a.id===id);
  });
 }
 validateProvenance(){
  for(const row of this.db.prepare("SELECT a.detail,o.account,o.symbol,o.limit_price FROM order_audit a JOIN orders o ON o.id=a.order_id WHERE a.action='CREATED'").all()){
   let note;try{note=JSON.parse(row.detail);}catch{continue;}if(note?.source!=='REBALANCE'||note.model==null)continue;
   const model=note.model,version=this.versions().find(v=>v.model===model.model&&v.version===model.version),assignment=this.assignments().find(a=>a.id===model.assignmentId);
   check(version&&assignment&&assignment.account===row.account&&assignment.model===model.model&&assignment.version===model.version&&version.name===model.name,'Model draft provenance mismatch');
   const weight=version.targets.find(t=>t.symbol===row.symbol)?.weightBps||0;
   check(Number.isSafeInteger(note.nav)&&note.nav>=0&&note.targetWeightBps===weight&&note.targetQuantity===Number(BigInt(note.nav)*BigInt(weight)/(10000n*BigInt(row.limit_price)))&&note.cashWeightBps===10000-version.targets.reduce((sum,t)=>sum+t.weightBps,0),'Model draft sizing provenance mismatch');
  }
 }
 restore(versions,assignments){
  check(Array.isArray(versions)&&versions.length<=100000&&Array.isArray(assignments)&&assignments.length<=100000,'Invalid model snapshot');check(!this.versions().length&&!this.assignments().length,'Model destination must be empty');
  const latest=new Map();
  for(const [index,v] of versions.entries()){
   check(v.id===index+1&&v.version===(latest.get(v.model)||0)+1,'Model version sequence mismatch');timestamp(v.at);
   const targets=this.validateDefinition(v);check(JSON.stringify(targets)===JSON.stringify(v.targets),'Model target order or values mismatch');
   this.db.prepare('INSERT INTO model_versions VALUES(?,?,?,?,?,?,?)').run(v.id,v.model,v.name,v.version,JSON.stringify(targets),v.reason,v.at);
   latest.set(v.model,v.version);
  }
  for(const [index,a] of assignments.entries()){check(a.id===index+1,'Model assignment sequence mismatch');timestamp(a.at);this.book.portfolio(a.account);text(a.reason,500);if(a.model===null)check(a.version===null,'Removed assignment must have no version');else this.get(a.model,a.version);this.db.prepare('INSERT INTO model_assignments VALUES(?,?,?,?,?,?)').run(a.id,a.account,a.model,a.version,a.reason,a.at);}
 }
}
