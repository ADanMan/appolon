import {randomUUID} from 'node:crypto';
export class DemoSessions {
 #sessions=new Map();#creating=new Set();#closing=false;#closePromise=null;
 constructor(limit=4){this.limit=limit;}
 list(){return [...this.#sessions.values()].map(entry=>({...entry.info}));}
 create(factory){
  if(this.#closing)throw new Error('Demo owner is shutting down');if(this.#sessions.size+this.#creating.size>=this.limit)throw new Error(`Demo session limit (${this.limit}) reached. Export needed demo books before restarting the owner server.`);
  const job=this.#start(factory);this.#creating.add(job);job.then(()=>this.#creating.delete(job),()=>this.#creating.delete(job));return job;
 }
 #dispose(entry){if(entry.closed)return;entry.closed=true;this.#sessions.delete(entry.info.id);try{entry.app.book.close();}catch(error){entry.error=error;}}
 async #stop(entry){if(entry.app.server.listening)await new Promise((resolve,reject)=>entry.app.server.close(error=>error?reject(error):resolve()));this.#dispose(entry);if(entry.error)throw entry.error;}
 async #start(factory){
  let entry;
  try{
   const app=factory();entry={app,closed:false,info:{id:randomUUID(),createdAt:new Date().toISOString(),ephemeral:true}};app.server.once('close',()=>this.#dispose(entry));
   await new Promise((resolve,reject)=>{const failed=error=>reject(error);app.server.once('error',failed);app.server.listen(0,'127.0.0.1',()=>{app.server.off('error',failed);resolve();});});
   if(this.#closing)throw new Error('Demo owner is shutting down');entry.info.url=`http://127.0.0.1:${app.server.address().port}`;this.#sessions.set(entry.info.id,entry);return {...entry.info};
  }catch(error){if(entry)await this.#stop(entry);throw error;}
 }
 close(){
  if(!this.#closePromise){this.#closing=true;this.#closePromise=(async()=>{await Promise.allSettled([...this.#creating]);await Promise.all([...this.#sessions.values()].map(entry=>this.#stop(entry)));})();}return this.#closePromise;
 }
}
