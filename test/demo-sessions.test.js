import {test} from 'node:test';import assert from 'node:assert/strict';import {createApp} from '../src/server.js';
async function listen(app){await new Promise(r=>app.server.listen(0,'127.0.0.1',r));return `http://127.0.0.1:${app.server.address().port}`;}
const post=(url,path,data={})=>fetch(url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
test('fresh demo starts an isolated ephemeral book without overwriting original or earlier sandbox activity',async()=>{
 const app=createApp(':memory:',{seedDemo:false}),url=await listen(app);app.book.account('own','Own book');app.book.deposit('own',12345,'own-fund');
 try{
  const response=await post(url,'/api/demo-sessions');assert.equal(response.status,201);const first=await response.json();const state=await (await fetch(first.url+'/api/state')).json();assert.equal(state.workspace.kind,'SANDBOX');assert.equal(state.workspace.ephemeral,true);assert.equal(state.portfolios.find(p=>p.account==='global').cash,4980000);assert.equal(app.book.portfolio('own').cash,12345);
  await post(first.url,'/api/deposits',{account:'global',amount:100,reference:'sandbox-edit'});const second=await (await post(first.url,'/api/demo-sessions')).json();const next=await (await fetch(second.url+'/api/state')).json();assert.equal(next.portfolios.find(p=>p.account==='global').cash,4980000);const prior=await (await fetch(first.url+'/api/state')).json();assert.equal(prior.portfolios.find(p=>p.account==='global').cash,4980100);assert.equal(app.book.events().length,1);
  const snapshot=await (await fetch(first.url+'/api/export')).json();assert.ok(snapshot.events.some(e=>e.reference==='sandbox-edit'));assert.equal((await (await fetch(url+'/api/state')).json()).demoSessions.length,2);
 }finally{await new Promise(r=>app.server.close(r));await app.demos?.close();app.book.close();}
});
test('sandbox limit is shared across descendants and rejected creates leave original data unchanged',async()=>{
 const app=createApp(':memory:'),url=await listen(app);
 try{let base=url;for(let i=0;i<4;i++){const response=await post(base,'/api/demo-sessions');assert.equal(response.status,201);base=(await response.json()).url;}const denied=await post(base,'/api/demo-sessions');assert.equal(denied.status,400);assert.match((await denied.json()).error,/limit/i);assert.equal(app.demos.list().length,4);assert.equal(app.book.events().length,5);}finally{await new Promise(r=>app.server.close(r));await app.demos?.close();app.book.close();}
});
test('closing the owning server closes all sandbox listeners and books',async()=>{
 const app=createApp(':memory:'),url=await listen(app);const first=await (await post(url,'/api/demo-sessions')).json();await new Promise(r=>app.server.close(r));await app.demos?.close();assert.equal(app.demos.list().length,0);await assert.rejects(fetch(first.url+'/api/state'));app.book.close();
});
test('CLI sandbox writes no database files and closes descendant listeners on SIGTERM',async t=>{
 const {spawn}=await import('node:child_process'),{mkdtempSync,readdirSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{fileURLToPath}=await import('node:url');const dir=mkdtempSync(join(tmpdir(),'appolon-cli-sandbox-'));const child=spawn(process.execPath,[fileURLToPath(new URL('../src/sandbox.js',import.meta.url))],{cwd:dir,env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});let logs='';child.stderr.on('data',chunk=>logs+=chunk);
 const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));t.after(async()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');await exited;rmSync(dir,{recursive:true,force:true});});
 const url=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Sandbox startup timed out: '+logs)),5000);child.stdout.on('data',chunk=>{const match=String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});child.once('exit',()=>{clearTimeout(timeout);reject(new Error('Sandbox exited before listening: '+logs));});child.once('error',reject);});
 const state=await(await fetch(url+'/api/state')).json();assert.equal(state.workspace.ephemeral,true);const descendant=await(await post(url,'/api/demo-sessions')).json();assert.deepEqual(readdirSync(dir),[]);child.kill('SIGTERM');assert.equal((await exited).code,0);await assert.rejects(fetch(descendant.url+'/api/state'));
});
test('concurrent demo creation cannot overrun the shared session limit',async()=>{
 const app=createApp(':memory:'),url=await listen(app);try{const results=await Promise.all(Array.from({length:6},()=>post(url,'/api/demo-sessions')));assert.equal(results.filter(r=>r.status===201).length,4);assert.equal(results.filter(r=>r.status===400).length,2);assert.equal(app.demos.list().length,4);}finally{await new Promise(r=>app.server.close(r));await app.demos.close();app.book.close();}
});
