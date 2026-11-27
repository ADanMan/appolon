import {createHash} from 'node:crypto';
import {Orders} from './orders.js';
import {Compliance} from './compliance.js';
import {Master} from './master.js';
import {Models} from './models.js';
import {isRedeemed} from './assets.js';
function check(value,message){if(!value)throw new Error(message);}
function text(value){check(typeof value==='string'&&value.trim()&&value.length<=200,'A rebalance reference is required (maximum 200 characters)');}
function safe(value){const n=Number(value);check(Number.isSafeInteger(n),'Rebalance exceeds safe integer range');return n;}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class Rebalance {
 constructor(book){this.book=book;this.orders=new Orders(book);this.compliance=new Compliance(book);this.master=new Master(book);this.models=new Models(book);}
 revision(){return hash([this.models.versions(),this.models.assignments(),this.book.accounts(),this.book.instruments().map(i=>({...i,redeemed:isRedeemed(this.book.db,i.symbol)})),this.book.events().at(-1)?.id||0,this.orders.list(),this.orders.audit().at(-1)?.id||0,this.master.history().at(-1)?.id||0,this.compliance.profiles(),this.compliance.history().at(-1)?.id||0,this.book.db.prepare('SELECT * FROM limits ORDER BY account').all()]);}
 preview(input){
  check(input&&typeof input==='object'&&!Array.isArray(input),'Expected a rebalance request');text(input.reference);
  let model=null;
  if(input.useAssignedModel===true){check(input.targets===undefined,'Assigned model cannot include custom targets');const assigned=this.models.resolve(input.account);check(assigned,'Account has no assigned model');model={model:assigned.model,name:assigned.name,version:assigned.version,assignmentId:assigned.assignmentId};input={...input,targets:assigned.targets};}
  else check(input.useAssignedModel===undefined||input.useAssignedModel===false,'Invalid assigned-model flag');
  const p=this.book.portfolio(input.account);
  check(!this.orders.audit().some(a=>{if(a.action!=='CREATED'||!a.detail)return false;try{const d=JSON.parse(a.detail);return d.source==='REBALANCE'&&d.reference===input.reference&&this.orders.get(a.order_id).account===input.account;}catch{return false;}}),'Rebalance reference already used for an order');
  const instruments=new Map(this.book.instruments().map(i=>[i.symbol,i]));
  const normalized=this.models.targets(input.targets),targets=new Map(normalized.map(t=>[t.symbol,t.weightBps])),totalWeight=normalized.reduce((sum,t)=>sum+t.weightBps,0);
  check(!this.orders.list().some(o=>o.account===input.account&&['DRAFT','OPEN','PARTIAL'].includes(o.status)),'Resolve existing orders for this account before rebalancing');
  for(const t of normalized)if(t.weightBps>0)this.book.assertTradable(t.symbol);
  const held=new Map(p.holdings.map(h=>[h.symbol,h.quantity]));const symbols=[...new Set([...targets.keys(),...held.keys()])].sort();
  const rows=symbols.map(symbol=>{const price=instruments.get(symbol).price,weightBps=targets.get(symbol)||0,currentQuantity=held.get(symbol)||0,targetQuantity=safe(BigInt(p.total)*BigInt(weightBps)/(10000n*BigInt(price)));return {symbol,weightBps,price,currentQuantity,targetQuantity,delta:targetQuantity-currentQuantity,currentValue:safe(BigInt(currentQuantity)*BigInt(price)),targetValue:safe(BigInt(targetQuantity)*BigInt(price))};});
  const orders=rows.filter(r=>r.delta!==0).map(r=>{const side=r.delta<0?'SELL':'BUY',quantity=Math.abs(r.delta),id='rebalance-'+hash([input.reference,input.account,r.symbol]);const order={id,account:input.account,symbol:r.symbol,side,quantity,limit:r.price};const warnings=this.compliance.reasons({...order,limit_price:r.price,filled:0});if(side==='BUY'&&BigInt(quantity)*BigInt(r.price)>BigInt(p.cash))warnings.push('Current cash cannot fund this order before sales execute');return {...order,warnings};}).sort((a,b)=>(a.side==='SELL'?0:1)-(b.side==='SELL'?0:1)||a.symbol.localeCompare(b.symbol));
  check(!orders.some(o=>this.orders.list().some(old=>old.id===o.id)),'Rebalance reference already used for an order');
  const sellProceeds=orders.filter(o=>o.side==='SELL').reduce((s,o)=>s+BigInt(o.quantity)*BigInt(o.limit),0n),buyCost=orders.filter(o=>o.side==='BUY').reduce((s,o)=>s+BigInt(o.quantity)*BigInt(o.limit),0n);
  const cashAfter=safe(BigInt(p.cash)+sellProceeds-buyCost);check(cashAfter>=0,'Rebalance would overdraw cash');
  const rules=this.compliance.profile(input.account),projectedViolations=[];
  if(rules.minCashBps!==null&&BigInt(cashAfter)*10000n<BigInt(p.total)*BigInt(rules.minCashBps))projectedViolations.push({code:'CASH_FLOOR',symbol:null,detail:'Hypothetical final cash falls below the account cash floor.'});
  for(const row of rows){
   if(row.targetQuantity>0&&rules.restrictedSymbols.includes(row.symbol))projectedViolations.push({code:'RESTRICTED_HOLDING',symbol:row.symbol,detail:'Hypothetical final portfolio still holds a restricted instrument.'});
   if(rules.maxPositionBps!==null&&BigInt(row.targetValue)*10000n>BigInt(p.total)*BigInt(rules.maxPositionBps))projectedViolations.push({code:'POSITION_CONCENTRATION',symbol:row.symbol,detail:'Hypothetical final holding exceeds the account concentration limit.'});
  }
  return {model,projectedViolations,reference:input.reference,account:input.account,nav:p.total,cashBefore:p.cash,cashAfter,cashWeightBps:10000-totalWeight,rows,orders,requiresSales:buyCost>BigInt(p.cash),review:hash([this.revision(),input.reference,input.account,model,[...targets].sort(([a],[b])=>a.localeCompare(b))]),assumptions:'Whole units rounded down at current manual reference prices. All omitted holdings target zero. Remaining weight and rounding stay in cash. No fees, taxes, slippage or optimization. Drafts require separate submission and execution; sell proceeds are unavailable until fills. Warnings describe current submission checks, not approval.'};
 }
 createDrafts(input){
  check(typeof input?.expected==='string'&&input.expected.length===64,'Preview and review the rebalance before creating drafts');
  return this.book.atomic(()=>{
   const plan=this.preview(input);check(input.expected===plan.review,'Book, rules or targets changed after preview; review the rebalance again');check(plan.orders.length>0,'Rebalance has no order changes');
   for(const order of plan.orders){const row=plan.rows.find(r=>r.symbol===order.symbol);this.orders.create({...order,creationNote:JSON.stringify({source:'REBALANCE',model:plan.model,reference:plan.reference,nav:plan.nav,targetWeightBps:row.weightBps,targetQuantity:row.targetQuantity,cashWeightBps:plan.cashWeightBps})});}
   return {...plan,orders:plan.orders.map(o=>this.orders.get(o.id))};
  });
 }
}
