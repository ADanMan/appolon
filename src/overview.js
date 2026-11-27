import {Models} from './models.js';
import {Valuations} from './performance.js';
const day=86400000;
function safe(value){return value<=BigInt(Number.MAX_SAFE_INTEGER)&&value>=BigInt(Number.MIN_SAFE_INTEGER)?Number(value):null;}
function sum(values){return values.some(v=>v===null)?null:safe(values.reduce((s,v)=>s+BigInt(v),0n));}
function dailyGain(valuations,account,now){
 const interval=valuations.performance(account,{daily:true}).intervals.at(-1);
 const valid=interval&&Math.floor(Date.parse(interval.toAt)/day)===Math.floor(now/day)&&Math.floor(Date.parse(interval.toAt)/day)-Math.floor(Date.parse(interval.fromAt)/day)===1&&Date.parse(interval.toAt)<=now&&interval.durationMs>=22*3600000&&interval.durationMs<=26*3600000&&interval.unavailable===null&&interval.gain!==null;
 return valid?{gain:interval.gain,fromAt:interval.fromAt,toAt:interval.toAt,reason:null}:{gain:null,fromAt:null,toAt:null,reason:'Requires comparable archived valuations on today and yesterday UTC (22–26 hours apart), valid flows and positive weighted capital.'};
}
function drift(portfolio,model){
 if(!model)return null;const weights=new Map(model.targets.map(t=>[t.symbol,t.weightBps])),held=new Map(portfolio.holdings.map(h=>[h.symbol,h]));
 const rows=[...new Set([...weights.keys(),...held.keys()])].sort().map(symbol=>({symbol,value:held.get(symbol)?.value||0,targetBps:weights.get(symbol)||0}));
 rows.push({symbol:null,value:portfolio.cash,targetBps:10000-model.targets.reduce((s,t)=>s+t.weightBps,0)});
 return {model:{model:model.model,name:model.name,version:model.version,assignmentId:model.assignmentId},rows:rows.map(r=>{const actualBps=portfolio.total>0?r.value/portfolio.total*10000:null;return {...r,actualBps,driftBps:actualBps===null?null:actualBps-r.targetBps};})};
}
export function investmentOverview(book,now=Date.now()){
 const models=new Models(book),valuations=new Valuations(book),holdings=new Map();
 const accounts=book.accounts().map(a=>{const p=book.portfolio(a.id);for(const h of p.holdings){const old=holdings.get(h.symbol)||{symbol:h.symbol,name:h.name,quantity:0n,value:0n};old.quantity+=BigInt(h.quantity);old.value+=BigInt(h.value);holdings.set(h.symbol,old);}return {account:a.id,name:a.name,total:p.total,cash:p.cash,invested:p.total-p.cash,daily:dailyGain(valuations,a.id,now),drift:drift(p,models.resolve(a.id))};});
 const total=sum(accounts.map(a=>a.total)),cash=sum(accounts.map(a=>a.cash)),invested=sum(accounts.map(a=>a.invested)),positions=[...holdings.values()].sort((a,b)=>a.value>b.value?-1:a.value<b.value?1:a.symbol.localeCompare(b.symbol)).map(h=>({...h,quantity:safe(h.quantity),value:safe(h.value)}));
 const aligned=accounts.length>0&&accounts.every(a=>a.daily.gain!==null&&a.daily.fromAt===accounts[0].daily.fromAt&&a.daily.toAt===accounts[0].daily.toAt),gain=aligned?sum(accounts.map(a=>a.daily.gain)):null;
 return {total,cash,invested,accounts,topHoldings:positions.slice(0,5),allocations:[...positions.map(h=>({symbol:h.symbol,name:h.name,value:h.value})),{symbol:null,name:'USD cash',value:cash}],daily:{gain,fromAt:aligned?accounts[0].daily.fromAt:null,toAt:aligned?accounts[0].daily.toAt:null,reason:gain===null?'Every account needs a comparable daily archive with identical interval boundaries; totals outside the safe monetary range are unavailable.':null,method:'Archived daily investment gain after external flows. Latest archive per UTC date; today and yesterday, 22–26 hours apart. Current marks are excluded.'}};
}
