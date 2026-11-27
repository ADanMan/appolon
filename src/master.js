import {Assets} from './assets.js';
function text(value){if(typeof value!=='string'||!value.trim()||value.length>500)throw new Error('A nonempty reason is required (maximum 500 characters)');}
function price(value){if(!Number.isSafeInteger(value)||value<=0)throw new Error('Price must be positive integer cents');}
function check(condition){if(!condition)throw new Error('Invalid master-data audit');}

export class Master {
 constructor(book){
  this.book=book;this.db=book.db;
  this.db.exec(`CREATE TABLE IF NOT EXISTS settings_audit(id INTEGER PRIMARY KEY,kind TEXT NOT NULL,target TEXT NOT NULL,before_json TEXT,after_json TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS settings_no_update BEFORE UPDATE ON settings_audit BEGIN SELECT RAISE(ABORT,'Settings audit is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS settings_no_delete BEFORE DELETE ON settings_audit BEGIN SELECT RAISE(ABORT,'Settings audit is immutable'); END;`);
 }
 history(){return this.db.prepare('SELECT * FROM settings_audit ORDER BY id').all().map(({before_json,after_json,...r})=>({...r,before:before_json===null?null:JSON.parse(before_json),after:JSON.parse(after_json)}));}
 record(kind,target,before,after,reason){text(reason);this.db.prepare('INSERT INTO settings_audit(kind,target,before_json,after_json,reason,at) VALUES(?,?,?,?,?,?)').run(kind,target,before===null?null:JSON.stringify(before),JSON.stringify(after),reason,new Date().toISOString());}
 account(id,name,reason){
  if(typeof id!=='string'||! /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id))throw new Error('Account ID must use lowercase letters, digits, underscores or hyphens (1-64 characters)');
  return this.book.atomic(()=>{this.book.account(id,name);this.record('ACCOUNT_CREATED',id,null,{id,name},reason);return {id,name};});
 }
 instrument(symbol,name,value,reason,definition){
  if(typeof symbol!=='string'||! /^[A-Z0-9][A-Z0-9._:-]{0,31}$/.test(symbol))throw new Error('Symbol must use uppercase letters, digits, dots, colons, underscores or hyphens (1-32 characters)');
  return this.book.atomic(()=>{this.book.instrument(symbol,name,value);const instrument={symbol,name,price:value};this.record('INSTRUMENT_CREATED',symbol,null,instrument,reason);if(definition!==undefined)new Assets(this.book).define(symbol,definition,reason);return instrument;});
 }
 price(symbol,value,reason){
  price(value);text(reason);
  return this.book.atomic(()=>{
   this.book.assertTradable(symbol);const before=this.db.prepare('SELECT * FROM instruments WHERE symbol=?').get(symbol);if(!before)throw new Error('Unknown instrument');
   this.db.prepare('UPDATE instruments SET price=? WHERE symbol=?').run(value,symbol);
   for(const account of this.book.accounts())this.book.portfolio(account.id);
   const after={...before,price:value};this.record('PRICE_UPDATED',symbol,before,after,reason);return after;
  });
 }
 restoreHistory(rows){
  check(Array.isArray(rows)&&rows.length<=100000&&this.history().length===0);
  const prices=new Map(),created=new Set();
  for(const [i,r] of rows.entries()){
   check(r.id===i+1);text(r.reason);check(typeof r.at==='string'&&Number.isFinite(Date.parse(r.at))&&new Date(r.at).toISOString()===r.at);
   if(r.kind==='ACCOUNT_CREATED'){
    const account=this.book.accounts().find(a=>a.id===r.target);
    check(account&&r.before===null&&r.after?.id===account.id&&r.after?.name===account.name&&!created.has(`account:${r.target}`));created.add(`account:${r.target}`);
   }else{
    const instrument=this.book.instruments().find(s=>s.symbol===r.target);
    check(instrument&&r.after?.symbol===instrument.symbol&&r.after?.name===instrument.name);price(r.after.price);
    if(r.kind==='INSTRUMENT_CREATED'){
     check(r.before===null&&!created.has(`instrument:${r.target}`)&&!prices.has(r.target));created.add(`instrument:${r.target}`);
    }else{
     check(r.kind==='PRICE_UPDATED'&&r.before?.symbol===instrument.symbol&&r.before?.name===instrument.name);price(r.before.price);
     if(prices.has(r.target))check(prices.get(r.target)===r.before.price);
    }
    prices.set(r.target,r.after.price);
   }
   this.db.prepare('INSERT INTO settings_audit(id,kind,target,before_json,after_json,reason,at) VALUES(?,?,?,?,?,?,?)').run(r.id,r.kind,r.target,r.before===null?null:JSON.stringify(r.before),JSON.stringify(r.after),r.reason,r.at);
  }
  for(const [symbol,value] of prices)check(this.book.instruments().find(s=>s.symbol===symbol).price===value);
 }
}
