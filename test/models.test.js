import {test} from 'node:test';import assert from 'node:assert/strict';
import {Book} from '../src/book.js';import {Models} from '../src/models.js';import {Rebalance} from '../src/rebalance.js';import {Orders} from '../src/orders.js';import {exportBook} from '../src/data.js';import {restoreInto} from '../src/restore.js';
function setup(){const b=new Book(':memory:');b.account('a','A');b.account('b','B');b.instrument('AAA','AAA',100);b.instrument('BBB','BBB',200);b.deposit('a',10000,'fund');return {b,m:new Models(b),r:new Rebalance(b)};}
const model={model:'balanced',name:'Balanced',targets:[{symbol:'AAA',weightBps:4000},{symbol:'BBB',weightBps:4000}],reason:'Initial policy',expectedVersion:0};
test('model versions remain immutable and account assignments pin explicit versions',()=>{
 const {b,m}=setup();const first=m.define(model);assert.equal(first.version,1);m.assign({account:'a',model:'balanced',version:1,reason:'Mandate',expectedAssignment:0});
 m.define({...model,targets:[{symbol:'BBB',weightBps:6000}],expectedVersion:1,reason:'New mandate'});assert.equal(m.resolve('a').version,1);assert.equal(m.resolve('a').targets[0].weightBps,4000);assert.equal(m.resolve('b'),null);
 assert.throws(()=>m.define({...model,expectedVersion:1}),/changed/);assert.equal(m.versions().length,2);assert.throws(()=>m.assign({account:'b',model:'balanced',version:3,reason:'Invalid',expectedAssignment:0}),/version/);
 assert.throws(()=>b.db.exec('UPDATE model_versions SET name=\'Changed\''),/immutable/);assert.throws(()=>b.db.exec('DELETE FROM model_assignments'),/immutable/);b.close();
});
test('assigned model rebalance binds assignment and records its pinned version in draft provenance',()=>{
 const {b,m,r}=setup();m.define(model);const a=m.assign({account:'a',model:'balanced',version:1,reason:'Mandate',expectedAssignment:0});const input={reference:'model-run',account:'a',useAssignedModel:true};const p=r.preview(input);assert.equal(p.model.version,1);assert.equal(p.rows[0].targetQuantity,40);assert.equal(p.cashAfter,2000);
 m.assign({account:'a',model:null,version:null,reason:'Remove mandate',expectedAssignment:a.id});assert.throws(()=>r.createDrafts({...input,expected:p.review}));assert.equal(new Orders(b).list().length,0);
 assert.throws(()=>m.assign({account:'a',model:'balanced',version:1,reason:'Stale',expectedAssignment:a.id}),/changed/);m.assign({account:'a',model:'balanced',version:1,reason:'Restore mandate',expectedAssignment:2});const next=r.preview(input);r.createDrafts({...input,expected:next.review});const note=JSON.parse(new Orders(b).audit()[0].detail);assert.equal(note.model.model,'balanced');assert.equal(note.model.version,1);assert.equal(note.model.assignmentId,3);b.close();
});
test('model validation rejects leverage, duplicate symbols and empty reasons without partial history',()=>{
 const {b,m}=setup();for(const changes of [{targets:[{symbol:'AAA',weightBps:10001}]},{targets:[{symbol:'UNKNOWN',weightBps:1}]},{targets:[{symbol:'AAA',weightBps:1},{symbol:'AAA',weightBps:2}]},{reason:''}])assert.throws(()=>m.define({...model,...changes}));assert.equal(m.versions().length,0);assert.equal(m.assignments().length,0);b.close();
});
test('model history and pinned assignments survive restore; missing or inconsistent evidence rolls back',()=>{
 const {b,m}=setup();m.define(model);m.define({...model,name:'Balanced revision',expectedVersion:1,reason:'Revision'});m.assign({account:'a',model:'balanced',version:1,reason:'Pinned',expectedAssignment:0});
 const s=JSON.parse(JSON.stringify(exportBook(b)));assert.equal(s.version,10);const t=new Book(':memory:');restoreInto(t,s);assert.deepEqual(new Models(t).resolve('a').targets,s.modelVersions[0].targets);assert.equal(new Models(t).resolve('a').version,1);t.close();
 for(const mutate of [s=>s.modelVersions[1].version=4,s=>s.modelAssignments[0].version=9,s=>delete s.modelAssignments]){const bad=structuredClone(s);mutate(bad);const empty=new Book(':memory:');assert.throws(()=>restoreInto(empty,bad));assert.equal(empty.accounts().length,0);empty.close();}b.close();
});
test('restore rejects model draft provenance that points to a different pinned version',()=>{
 const {b,m,r}=setup();m.define(model);m.define({...model,expectedVersion:1,reason:'Revision'});m.assign({account:'a',model:'balanced',version:1,reason:'Pinned',expectedAssignment:0});const input={account:'a',reference:'pinned-run',useAssignedModel:true},p=r.preview(input);r.createDrafts({...input,expected:p.review});
 const snapshot=JSON.parse(JSON.stringify(exportBook(b))),note=JSON.parse(snapshot.audit[0].detail);note.model.version=2;snapshot.audit[0].detail=JSON.stringify(note);const t=new Book(':memory:');assert.throws(()=>restoreInto(t,snapshot),/provenance/i);assert.equal(t.accounts().length,0);t.close();b.close();
});
