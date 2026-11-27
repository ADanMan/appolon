import {setupOverview} from './overview-ui.js';
import {setupDemos} from './demo-ui.js';
import {setupAssets} from './assets-ui.js';
import {setupAllocations} from './allocations-ui.js';
import {setupAlerts} from './alerts-ui.js';
import {setupPerformance} from './performance-ui.js';
import {setupRebalance} from './rebalance-ui.js';
import {setupCash} from './cash-ui.js';
import {setupCorporate} from './corporate-ui.js';
import {setupCompliance} from './compliance-ui.js';
import {setupBook} from './setup-ui.js';
import {setupOperations} from './operations-ui.js';
const $=id=>document.getElementById(id);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100);
const time=value=>new Date(value).toLocaleString('en-US',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
let state,fillOrder,busy=false,validatedCSV=null;
const operationsUI=setupOperations({getState:()=>state,request,mutate,money,escape,time,cents});
const complianceUI=setupCompliance({request,mutate,money,escape,time,cents});
const corporateUI=setupCorporate({request,mutate,money,escape,time,cents});
const cashUI=setupCash({request,mutate,money,escape,time,cents});
const overviewUI=setupOverview({money,escape,time,request,mutate});
const demosUI=setupDemos({request,mutate,escape,time});
const assetsUI=setupAssets({request,mutate,money,escape,time,cents});
const allocationsUI=setupAllocations({request,mutate,money,escape,time,cents});
const alertsUI=setupAlerts({request,mutate,escape,time});
const performanceUI=setupPerformance({request,mutate,money,escape,time});
const rebalanceUI=setupRebalance({request,mutate,money,escape,cents});
const setupUI=setupBook({request,mutate,money,escape,time,cents});
function signature(p){return JSON.stringify([p.account,p.cash,p.holdings.map(h=>[h.symbol,h.quantity,h.price])]);}
function cents(value,allowZero=false){if(!/^\d+(\.\d{1,2})?$/.test(value))throw new Error('Enter a positive price with at most two decimal places');const [whole,fraction='']=value.split('.');const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(!Number.isSafeInteger(amount)||amount<0||(!allowZero&&amount===0))throw new Error('Price is outside supported range');return amount;}
function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
async function request(path,data){const response=await fetch(path,data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}:{});const body=await response.json();if(!response.ok)throw new Error(body.error||'Request failed');return body;}
async function load(){state=await request('/api/state');render();}
function render(){
 const selected=$('account').value||state.accounts[0]?.id;
 $('account').innerHTML=state.accounts.map(a=>`<option value="${escape(a.id)}">${escape(a.name)}</option>`).join('');$('account').value=selected;
 const oldSymbol=$('symbol').value;
 $('symbol').innerHTML=state.instruments.map(s=>`<option value="${escape(s.symbol)}">${escape(s.symbol)} · ${escape(s.name)}</option>`).join('');
 if(state.instruments.some(s=>s.symbol===oldSymbol))$('symbol').value=oldSymbol;
 else if(state.instruments.length)$('ticket').elements.price.value=(state.instruments[0].price/100).toFixed(2);
 demosUI.render(state);
 overviewUI.render(state,selected);
 setupUI.render(state,selected);
 assetsUI.render(state,selected);
 complianceUI.render(state,selected);
 alertsUI.render(state,selected);
 allocationsUI.render(state);
 corporateUI.render(state);
 cashUI.render(state,selected);
 rebalanceUI.render(state,selected);
 performanceUI.render(state,selected);
 const p=state.portfolios.find(p=>p.account===selected);if(!p){$('overview').innerHTML='<p class="muted">Your book is empty. Create an account in Book setup to begin.</p>';$('positions').innerHTML='<tr><td colspan="5">Create an account to view positions.</td></tr>';$('order-rows').innerHTML='<tr><td colspan="6">Create an account and instrument before entering orders.</td></tr>';$('ticket').elements.price.value='';$('notional').textContent='—';return;}
 if($('scenario-result').textContent&&$('scenario-result').dataset.signature!==signature(p)){$('scenario-result').textContent='Portfolio changed. Run the scenario again.';delete $('scenario-result').dataset.signature;}
 const previous=$('scenario-symbol').value;
 $('scenario-symbol').innerHTML='<option value="ALL">All held instruments</option>'+p.holdings.map(h=>`<option value="${escape(h.symbol)}">${escape(h.symbol)}</option>`).join('');
 $('scenario-symbol').value=p.holdings.some(h=>h.symbol===previous)?previous:'ALL';
 operationsUI.render(state,selected);
 const active=state.orders.filter(o=>o.account===selected&&['OPEN','PARTIAL'].includes(o.status));
 $('overview').innerHTML=[['Portfolio value',money(p.total),'Including available and reserved cash'],['Cash balance',money(p.cash),`${money(p.available.cash)} available to trade`],['Invested capital',money(p.total-p.cash),`${p.holdings.length} held instruments`],['Working orders',active.length,'Open and partially filled']].map(([label,value,note])=>`<div class="metric"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`).join('');
 $('positions').innerHTML=p.holdings.map(h=>`<tr><td>${escape(h.symbol)}<small>${escape(h.name)}</small></td><td class="numeric">${h.quantity}</td><td class="numeric">${money(h.price)}</td><td class="numeric">${money(h.value)}</td><td class="numeric">${p.total?(h.value/p.total*100).toFixed(1):'0.0'}%</td></tr>`).join('')||'<tr><td colspan="5">No positions in this account.</td></tr>';
 const filtered=state.orders.filter(o=>o.account===selected&&($('status').value==='ALL'||o.status===$('status').value));
 $('order-rows').innerHTML=filtered.map(o=>`<tr><td>${escape(o.symbol)}<small>${escape(orderReference(o.id))}</small></td><td class="${o.side==='BUY'?'buy':'sell'}">${escape(o.side)}</td><td class="numeric">${o.filled} / ${o.quantity}</td><td class="numeric">${money(o.limit_price)}</td><td><span class="badge ${escape(o.status)}">${escape(o.status)}</span></td><td>${o.status==='DRAFT'?action(o,'submit','Submit'):''}${['OPEN','PARTIAL'].includes(o.status)?action(o,'fill','Simulate fill'):''}${['DRAFT','OPEN','PARTIAL'].includes(o.status)?action(o,'cancel','Cancel'):''}</td></tr>`).join('')||'<tr><td colspan="6">No orders. Create a draft using the order ticket.</td></tr>';
 const ids=new Set(state.orders.filter(o=>o.account===selected).map(o=>o.id));
 $('audit').innerHTML=state.audit.filter(a=>ids.has(a.order_id)).reverse().slice(0,100).map(a=>`<tr><td>${time(a.at)}</td><td>${escape(orderReference(a.order_id))}</td><td>${escape(a.action)}</td><td>${escape(a.detail||'—')}</td></tr>`).join('')||'<tr><td colspan="4">No order control events yet.</td></tr>';
 $('events').innerHTML=state.events.filter(e=>e.account===selected).reverse().slice(0,100).map(e=>`<tr><td>${time(e.at)}</td><td title="${escape(e.reference)}">${escape(ledgerReference(e))}</td><td>${escape(e.kind)}</td><td>${escape(e.symbol||'USD')}</td><td class="numeric">${e.quantity||'—'}</td><td class="numeric">${money(e.cash)}</td></tr>`).join('');
}
function orderReference(id){
 const created=state.audit.find(a=>a.order_id===id&&a.action==='CREATED');if(created?.detail){try{const d=JSON.parse(created.detail);if(d.source==='REBALANCE')return d.reference+' · '+state.orders.find(o=>o.id===id)?.symbol;}catch{}}return id.slice(0,8);
}
function ledgerReference(event){
 const block=state.executionBlocks.find(b=>b.legs.some(l=>l.eventId===event.id));if(block)return block.reference+' · allocated fill';
 const cash=state.cashMovements.find(m=>m.payload.sourceEvent===event.id||m.payload.destinationEvent===event.id);if(cash)return cash.reference+' · '+event.kind.toLowerCase().replaceAll('_',' ');
 const corporate=state.corporateActions.find(a=>a.payload.allocations.some(p=>p.eventId===event.id));return corporate?corporate.reference+' · '+event.kind.toLowerCase():event.reference;
}
function action(order,type,label){return `<button data-order="${escape(order.id)}" data-action="${type}">${label}</button>`;}
async function mutate(callback,success){if(busy)return;busy=true;document.querySelectorAll('button').forEach(b=>b.disabled=true);try{await callback();await load();message(success);}catch(error){try{await load();}catch{}message(error.message,true);}finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);$('commit-import').disabled=!validatedCSV;corporateUI.sync();cashUI.sync();rebalanceUI.sync();alertsUI.sync();allocationsUI.sync();assetsUI.sync();demosUI.sync();overviewUI.sync();}}
$('ticket').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);await request('/api/orders',{id:crypto.randomUUID(),account:$('account').value,symbol:f.get('symbol'),side:f.get('side'),quantity:Number(f.get('quantity')),limit:cents(f.get('price'))});},'Draft created. Review and submit it from the blotter.');});
$('ticket').addEventListener('input',()=>{try{const f=new FormData($('ticket'));$('notional').textContent=money(Number(f.get('quantity'))*cents(f.get('price')));}catch{$('notional').textContent='—';}});
$('symbol').addEventListener('change',()=>{const instrument=state.instruments.find(s=>s.symbol===$('symbol').value);$('ticket').elements.price.value=(instrument.price/100).toFixed(2);$('ticket').dispatchEvent(new Event('input'));});
$('order-rows').addEventListener('click',event=>{const button=event.target.closest('[data-action]');if(!button||busy)return;const {order,action}=button.dataset;if(action==='fill'){fillOrder=state.orders.find(o=>o.id===order);$('fill-summary').textContent=`${fillOrder.side} ${fillOrder.symbol} · ${fillOrder.quantity-fillOrder.filled} units remaining`;$('fill-form').elements.quantity.value=fillOrder.quantity-fillOrder.filled;$('fill-form').elements.price.value=(fillOrder.limit_price/100).toFixed(2);$('fill-dialog').showModal();}else mutate(()=>request(`/api/orders/${encodeURIComponent(order)}/${action}`,{}),action==='submit'?'Order submitted. Balances reserved.':'Order cancelled. Reservations released.');});
$('fill-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);await request(`/api/orders/${encodeURIComponent(fillOrder.id)}/fill`,{quantity:Number(f.get('quantity')),price:cents(f.get('price')),reference:crypto.randomUUID()});$('fill-dialog').close();},'Simulated execution recorded in the book.');});
$('close-fill').addEventListener('click',()=>$('fill-dialog').close());
$('account').addEventListener('change',()=>{render();$('scenario-result').textContent='';message('Account changed.');});$('status').addEventListener('change',render);
$('refresh').addEventListener('click',()=>mutate(async()=>{},'Workspace refreshed.'));
load().then(()=>{message('Workspace ready. Seed data is synthetic. No live market feeds are connected.');$('ticket').dispatchEvent(new Event('input'));}).catch(error=>message(error.message,true));

$('scenario-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
 const percent=Number(new FormData(event.target).get('shock'));const shockBps=Math.round(percent*100);
 if(!Number.isFinite(percent)||!Number.isSafeInteger(shockBps))throw new Error('Enter a valid shock percentage');
 const p=state.portfolios.find(p=>p.account===$('account').value);if(!p)throw new Error('Create or select an account before running a scenario');const symbol=$('scenario-symbol').value;
 const shocks=Object.fromEntries((symbol==='ALL'?p.holdings.map(h=>h.symbol):[symbol]).map(s=>[s,shockBps]));
 const r=await request('/api/scenario',{account:p.account,shocks});
 $('scenario-result').dataset.signature=signature(p);
 $('scenario-result').innerHTML=`<div class="scenario-summary"><div><span>Current value</span><strong>${money(r.currentTotal)}</strong></div><div><span>Scenario P&L</span><strong>${money(r.pnl)}</strong></div><div><span>Projected value</span><strong>${money(r.projectedTotal)}</strong></div></div><p class="muted">${escape(r.assumptions)}</p>`;
},'Scenario calculated. The book was not changed.');});
function invalidateImport(){validatedCSV=null;$('commit-import').disabled=true;$('import-result').textContent='CSV changed. Validate again before committing.';}
$('csv').addEventListener('input',invalidateImport);
$('csv-file').addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;if(file.size>262144){message('CSV must be at most 256 KiB.',true);return;}$('csv').value=await file.text();invalidateImport();});
$('preview-import').addEventListener('click',()=>mutate(async()=>{
 validatedCSV=null;const csv=$('csv').value;const r=await request('/api/import',{csv,preview:true});
 validatedCSV=csv;$('import-result').textContent=`${r.rows} operations validated. Nothing saved.\n`+r.portfolios.map(p=>`${p.account}: cash ${money(p.cash)}, portfolio ${money(p.total)}`).join('\n')+`\n${r.note}`;
},'Preview ready. Review resulting balances before committing.'));
$('commit-import').addEventListener('click',()=>mutate(async()=>{
 if(!validatedCSV||validatedCSV!==$('csv').value)throw new Error('Validate the CSV before committing');
 const csv=validatedCSV;validatedCSV=null;const r=await request('/api/import',{csv,preview:false});
 $('import-result').textContent=`Committed ${r.rows} operations. Export the book to retain a portable record.`;
},'Import committed atomically.'));
