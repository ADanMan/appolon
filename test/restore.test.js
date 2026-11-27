import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Book} from '../src/book.js';
import {Orders} from '../src/orders.js';
import {exportBook} from '../src/data.js';
import {restoreInto,restoreFile} from '../src/restore.js';
function source(){const b=new Book(':memory:');const o=new Orders(b);b.account('a','A');b.instrument('ABC','ABC',100);b.deposit('a',10000,'d');o.setLimit('a',9000);o.create({id:'one',account:'a',symbol:'ABC',side:'BUY',quantity:80,limit:100});o.submit('one');o.fill('one',20,90,'f');return {b,o,snapshot:JSON.parse(JSON.stringify(exportBook(b)))};}
test('restore preserves exact ledger, active reservation, audit and subsequent order lifecycle',()=>{
 const {b,snapshot}=source();const target=new Book(':memory:');const o=new Orders(target);
 restoreInto(target,snapshot);const restored=exportBook(target);delete restored.exportedAt;delete snapshot.exportedAt;assert.deepEqual(JSON.parse(JSON.stringify(restored)),snapshot);
 assert.equal(o.available('a').cash,2200);o.fill('one',60,100,'new-fill');assert.equal(target.portfolio('a').cash,2200);assert.equal(o.get('one').status,'FILLED');
 assert.throws(()=>restoreInto(target,snapshot),/empty/);target.close();b.close();
});
test('restore rejects inconsistent or tampered snapshots and leaves target empty',()=>{
 const {b,snapshot}=source();
 const modifications=[s=>s.version=99,s=>s.events[1].cash=-200000,s=>s.orders[0].filled=50,s=>s.orders[0].quantity=900,s=>s.audit[2].detail='{"quantity":20,"price":80,"reference":"f"}',s=>s.events[0].at='bad-date',s=>s.orders[0].status='FILLED',s=>s.events[1].quantity='20'];
 for(const mutate of modifications){const s=structuredClone(snapshot);mutate(s);const t=new Book(':memory:');new Orders(t);assert.throws(()=>restoreInto(t,s));assert.equal(t.accounts().length,0);assert.equal(t.events().length,0);t.close();}
 b.close();
});
test('restore creates a separate private SQLite file and never overwrites existing paths',()=>{
 const {b,snapshot}=source();const dir=mkdtempSync(join(tmpdir(),'appolon-restore-'));const path=join(dir,'restored.sqlite');
 try{restoreFile(snapshot,path);assert.ok(existsSync(path));const t=new Book(path);assert.equal(t.portfolio('a').cash,8200);t.close();
 const original=readFileSync(path);assert.throws(()=>restoreFile(snapshot,path),/EEXIST/);assert.deepEqual(readFileSync(path),original);
 const invalid=join(dir,'invalid.sqlite');assert.throws(()=>restoreFile({version:99},invalid));assert.equal(existsSync(invalid),false);
 const protectedPath=join(dir,'existing.txt');writeFileSync(protectedPath,'protected');assert.throws(()=>restoreFile(snapshot,protectedPath));assert.equal(readFileSync(protectedPath,'utf8'),'protected');
 }finally{b.close();rmSync(dir,{recursive:true,force:true});}
});

test('operational snapshot restores settlement and historical reconciliation evidence',async()=>{
 const {Operations}=await import('../src/operations.js');
 const {b}=source();const ops=new Operations(b);ops.transition('f','MATCHED','Match');ops.transition('f','SETTLED','Settled');
 ops.reconcile('a','statement','SETTLED',8200,{ABC:20});b.deposit('a',100,'later-deposit');
 const snapshot=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(snapshot.version,10);
 const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);const restored=new Operations(t);
 assert.equal(restored.balances('a').cash,8300);assert.equal(restored.reconciliations()[0].result.status,'MATCH');assert.equal(restored.reconciliations()[0].result.cash.actual,8200);
 assert.deepEqual(JSON.parse(JSON.stringify(restored.history())),snapshot.settlements);
 const bad=structuredClone(snapshot);bad.reconciliations[0].result.cash.actual=999;const empty=new Book(':memory:');new Orders(empty);assert.throws(()=>restoreInto(empty,bad),/reconciliation/);assert.equal(empty.accounts().length,0);empty.close();
 t.close();b.close();
});

 test('legacy version-1 snapshots remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=1;delete snapshot.settlements;delete snapshot.reconciliations;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
 });

 test('version-2 exports without corporate metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=2;delete snapshot.corporateActions;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
 });

 test('version-3 exports without cash movement metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=3;delete snapshot.cashMovements;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
 });

test('version-4 exports without model metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=4;delete snapshot.modelVersions;delete snapshot.modelAssignments;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
test('version-5 exports without valuation metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=5;delete snapshot.valuations;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
test('version-6 exports without alert metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=6;delete snapshot.alertChecks;delete snapshot.alertCases;delete snapshot.alertEvents;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
test('version-7 exports without execution allocation metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=7;delete snapshot.executionBlocks;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
test('version-8 exports without asset classification metadata remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=8;delete snapshot.assetDefinitions;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
test('version-9 exports without redemption semantics remain restorable',()=>{
 const {b,snapshot}=source();snapshot.version=9;const t=new Book(':memory:');new Orders(t);restoreInto(t,snapshot);assert.equal(t.portfolio('a').cash,8200);t.close();b.close();
});
