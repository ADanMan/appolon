import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {Master} from './master.js';
function check(value,message){if(!value)throw new Error(message);}
function text(value,max){check(typeof value==='string'&&value.trim()&&value.length<=max,'Valuation account, reference and reason are required');}
function amount(value){const n=Number(value);return Number.isSafeInteger(n)?n:null;}
function safe(value){const n=amount(value);check(n!==null,'Valuation exceeds safe integer range');return n;}
const external=new Set(['DEPOSIT','WITHDRAW','TRANSFER_IN','TRANSFER_OUT']);
export class Valuations {
 constructor(book){
  this.book=book;this.db=book.db;this.master=new Master(book);
  this.db.exec(`CREATE TABLE IF NOT EXISTS valuations(id INTEGER PRIMARY KEY,reference TEXT NOT NULL UNIQUE,account TEXT NOT NULL REFERENCES accounts(id),as_of INTEGER NOT NULL,settings_as_of INTEGER NOT NULL,payload TEXT NOT NULL,reason TEXT NOT NULL,at TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS valuation_no_update BEFORE UPDATE ON valuations BEGIN SELECT RAISE(ABORT,'Valuation history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS valuation_no_delete BEFORE DELETE ON valuations BEGIN SELECT RAISE(ABORT,'Valuation history is immutable'); END;`);
 }
 list(){return this.db.prepare('SELECT * FROM valuations ORDER BY id').all().map(v=>({...v,payload:JSON.parse(v.payload)}));}
 pricesAt(settings){
  check(Number.isSafeInteger(settings)&&settings>=0&&settings<=(this.master.history().at(-1)?.id||0),'Invalid valuation settings boundary');const prices=new Map(this.book.instruments().map(i=>[i.symbol,{...i}]));
  for(const h of this.master.history().slice().reverse().filter(h=>h.id>settings)){if(h.kind==='PRICE_UPDATED')prices.set(h.target,{...h.before});else if(h.kind==='INSTRUMENT_CREATED')prices.delete(h.target);}return prices;
 }
 snapshot(account,boundary,settings){
  check(this.book.accounts().some(a=>a.id===account),'Unknown valuation account');const events=this.book.events(),history=this.master.history();
  check(Number.isSafeInteger(boundary)&&boundary>=0&&boundary<=(events.at(-1)?.id||0)&&Number.isSafeInteger(settings)&&settings>=0&&settings<=(history.at(-1)?.id||0),'Invalid valuation boundary');
  check(!history.some(h=>h.kind==='ACCOUNT_CREATED'&&h.target===account&&h.id>settings),'Valuation predates account creation');
  let cash=0n;const units=new Map();for(const e of events.filter(e=>e.account===account&&e.id<=boundary)){cash+=BigInt(e.cash);if(e.symbol)units.set(e.symbol,(units.get(e.symbol)||0n)+BigInt(e.quantity));}
  const holdings=[...units].filter(([,q])=>q!==0n).sort(([a],[b])=>a.localeCompare(b)).map(([symbol,quantity])=>{
   check(quantity>0n,'Invalid valuation position');const price=this.pricesAt(settings).get(symbol)?.price;check(price,'Valuation predates instrument creation');
   return {symbol,quantity:safe(quantity),price,value:safe(quantity*BigInt(price))};
  });
  return {cash:safe(cash),total:safe(cash+holdings.reduce((sum,h)=>sum+BigInt(h.value),0n)),holdings};
 }
 validate(row,previous){
  text(row.reference,200);text(row.account,200);text(row.reason,500);check(typeof row.at==='string'&&Number.isFinite(Date.parse(row.at))&&new Date(row.at).toISOString()===row.at,'Invalid valuation timestamp');
  check(!previous||(Date.parse(row.at)>Date.parse(previous.at)&&row.as_of>=previous.as_of&&row.settings_as_of>=previous.settings_as_of),'Valuation history must advance in time and book boundaries');
  check(this.book.events().filter(e=>e.account===row.account&&e.id<=row.as_of).every(e=>Date.parse(e.at)<=Date.parse(row.at)),'Valuation predates included ledger activity');
  check(this.master.history().filter(h=>h.id<=row.settings_as_of).every(h=>Date.parse(h.at)<=Date.parse(row.at)),'Valuation predates included settings or price history');
  check(isDeepStrictEqual(row.payload,this.snapshot(row.account,row.as_of,row.settings_as_of)),'Archived valuation does not match historical quantities and marks');
 }
 capture(input){return this.#capture(input,new Date().toISOString());}
 captureAll(input){
  check(input&&typeof input==='object'&&input.account===undefined,'Whole-book capture uses every account');text(input.reference,120);text(input.reason,500);const accounts=this.book.accounts();check(accounts.length>0,'Create an account before archiving the book');const at=new Date().toISOString();
  return this.book.atomic(()=>accounts.map(a=>this.#capture({...input,account:a.id,reference:input.reference+'/'+createHash('sha256').update(a.id).digest('hex')},at)));
 }
 #capture(input,at){
  check(input&&typeof input==='object','Expected valuation record');check(['at','as_of','settings_as_of','payload'].every(key=>input[key]===undefined),'Valuation captures current time and book only');return this.book.atomic(()=>{
   const as_of=this.book.events().at(-1)?.id||0,settings_as_of=this.master.history().at(-1)?.id||0;
   const row={reference:input.reference,account:input.account,as_of,settings_as_of,payload:this.snapshot(input.account,as_of,settings_as_of),reason:input.reason,at};
   this.validate(row,this.list().filter(v=>v.account===row.account).at(-1));const id=Number(this.db.prepare('INSERT INTO valuations(reference,account,as_of,settings_as_of,payload,reason,at) VALUES(?,?,?,?,?,?,?)').run(row.reference,row.account,row.as_of,row.settings_as_of,JSON.stringify(row.payload),row.reason,row.at).lastInsertRowid);return {id,...row};
  });
 }
 restore(rows){
  check(Array.isArray(rows)&&rows.length<=100000&&!this.list().length,'Invalid valuation snapshot');const previous=new Map();
  for(const [index,row] of rows.entries()){check(row.id===index+1,'Valuation sequence mismatch');this.validate(row,previous.get(row.account));this.db.prepare('INSERT INTO valuations VALUES(?,?,?,?,?,?,?,?)').run(row.id,row.reference,row.account,row.as_of,row.settings_as_of,JSON.stringify(row.payload),row.reason,row.at);previous.set(row.account,row);}
 }
 performance(account,{daily=false}={}){
  check(this.book.accounts().some(a=>a.id===account),'Unknown performance account');const all=this.list().filter(v=>v.account===account),observations=daily?[...new Map(all.map(v=>[Math.floor(Date.parse(v.at)/86400000),v])).values()]:all,events=this.book.events();
  const intervals=observations.slice(1).map((end,index)=>{
   const start=observations[index],startTime=Date.parse(start.at),endTime=Date.parse(end.at),duration=endTime-startTime;
   const flows=events.filter(e=>e.account===account&&e.id>start.as_of&&e.id<=end.as_of&&external.has(e.kind));const net=flows.reduce((sum,e)=>sum+BigInt(e.cash),0n),gain=BigInt(end.payload.total)-BigInt(start.payload.total)-net;
   let rate=null,weightedCapital=null,unavailable=null;
   if(!Number.isSafeInteger(duration)||duration<=0||flows.some(e=>Date.parse(e.at)<startTime||Date.parse(e.at)>endTime))unavailable='Flow timestamps do not fit the observed interval';
   else {
    const capital=BigInt(start.payload.total)*BigInt(duration)+flows.reduce((sum,e)=>sum+BigInt(e.cash)*BigInt(endTime-Date.parse(e.at)),0n);weightedCapital=Number(capital)/duration;if(Math.abs(weightedCapital)>Number.MAX_SAFE_INTEGER)weightedCapital=null;
    if(capital<=0n)unavailable='Positive weighted capital is required';else{rate=Number(gain*BigInt(duration))/Number(capital);if(!Number.isFinite(rate)||rate< -1){rate=null;unavailable='Modified Dietz return is outside the supported linking range';}}
   }
   return {from:start.reference,to:end.reference,fromAt:start.at,toAt:end.at,durationMs:duration,startValue:start.payload.total,endValue:end.payload.total,netFlows:amount(net),gain:amount(gain),weightedCapital,return:rate,unavailable,flowCount:flows.length};
  });
  let growth=1,peak=1,maxDrawdown=0;for(const interval of intervals){if(interval.return===null){growth=null;break;}growth*=1+interval.return;peak=Math.max(peak,growth);maxDrawdown=Math.max(maxDrawdown,1-growth/peak);if(!Number.isFinite(growth)){growth=null;break;}}
  return {account,observations,intervals,linkedReturn:intervals.length&&growth!==null?growth-1:null,maxDrawdown:intervals.length&&growth!==null?maxDrawdown:null,method:'Linked Modified Dietz estimates using exact recorded external-flow timestamps. Trade-date NAV at archived manual marks. Dividends and coupons are investment income; deposits, withdrawals and account transfers are external flows. No annualization, benchmark or GIPS compliance claim. Returns and drawdown exist only between recorded observations.'};
 }
}
