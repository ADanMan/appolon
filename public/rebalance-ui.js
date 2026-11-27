export function setupRebalance({request,mutate,money,escape,cents}){
 const $=id=>document.getElementById(id),form=$('rebalance-form');let reviewed=null,latest=null,account=null,instruments='';
 function sync(){$('create-rebalance').disabled=!reviewed||reviewed.plan.orders.length===0;}
 function invalidate(){reviewed=null;sync();$('rebalance-result').innerHTML='<p class="muted">Targets or book changed. Preview again before creating drafts.</p>';}
 form.addEventListener('input',invalidate);
 $('rebalance-current').addEventListener('click',()=>{
  const p=latest?.portfolios.find(p=>p.account===account);if(!p)return;
  for(const input of form.querySelectorAll('[data-weight-symbol]')){const h=p.holdings.find(h=>h.symbol===input.dataset.weightSymbol),bps=p.total?Number(BigInt(h?.value||0)*10000n/BigInt(p.total)):0;input.value=(bps/100).toFixed(2);}
  invalidate();
 });
 form.addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  reviewed=null;const targets=Array.from(form.querySelectorAll('[data-weight-symbol]')).map(input=>({symbol:input.dataset.weightSymbol,weightBps:cents(input.value,true)}));
  const allocation={reference:form.elements.reference.value,account:$('account').value,targets};const plan=await request('/api/rebalance',{allocation,preview:true});reviewed={allocation,plan,signature:JSON.stringify(latest)};
  const orders=new Map(plan.orders.map(o=>[o.symbol,o]));
  $('rebalance-result').innerHTML=`<h3>Rebalance preview · ${escape(plan.reference)}</h3><div class="scenario-summary"><div><span>Current NAV</span><strong>${money(plan.nav)}</strong></div><div><span>Cash after hypothetical fills</span><strong>${money(plan.cashAfter)}</strong></div><div><span>Target cash before rounding</span><strong>${(plan.cashWeightBps/100).toFixed(2)}%</strong></div></div><p>${plan.requiresSales?'Sales must execute before the complete buy basket can be funded.':'Current cash covers the buy basket at these reference prices.'}</p><div class="table-wrap"><table><thead><tr><th>Instrument</th><th class="numeric">Target</th><th class="numeric">Current units</th><th class="numeric">Target units</th><th>Draft action</th><th>Current submission checks</th></tr></thead><tbody>${plan.rows.map(r=>{const order=orders.get(r.symbol);return `<tr><td>${escape(r.symbol)}</td><td class="numeric">${(r.weightBps/100).toFixed(2)}%</td><td class="numeric">${r.currentQuantity}</td><td class="numeric">${r.targetQuantity}</td><td>${order?`${escape(order.side)} ${order.quantity} @ ${money(order.limit)}`:'No change'}</td><td>${order?(order.warnings.map(escape).join('<br>')||'No current rule warnings'):'—'}</td></tr>`;}).join('')}</tbody></table></div><h3>Hypothetical portfolio controls</h3>${plan.projectedViolations.length?`<ul>${plan.projectedViolations.map(v=>`<li>${escape(v.symbol?v.symbol+': ':'')}${escape(v.detail)}</li>`).join('')}</ul>`:'<p>No projected cash-floor, concentration or restricted-holding alerts.</p>'}<p class="muted">${escape(plan.assumptions)}</p><p>${plan.orders.length} drafts proposed. No orders submitted and no fills recorded.</p>`;
 },'Rebalance preview ready. Review weights, rounding and funding before creating drafts.');});
 $('create-rebalance').addEventListener('click',()=>mutate(async()=>{
  if(!reviewed)throw new Error('Preview the rebalance first');const pending=reviewed;reviewed=null;const result=await request('/api/rebalance',{allocation:{...pending.allocation,expected:pending.plan.review},preview:false});$('rebalance-result').innerHTML=`<p>${result.orders.length} drafts created for ${escape(result.reference)}. Review and submit each order in the blotter. Cash and holdings are unchanged.</p><a class="button-link" href="#orders">Review draft orders</a>`;
 },'Rebalance drafts created atomically. Review each order before submitting.'));
 function render(state,selected){
  latest=state;
  const key=JSON.stringify(state.instruments.map(i=>[i.symbol,i.name]));
  if(selected!==account||key!==instruments){account=selected;instruments=key;$('rebalance-weights').innerHTML=state.instruments.map(i=>`<tr><td>${escape(i.symbol)}<small>${escape(i.name)}</small></td><td><label class="target-weight-label"><span class="sr-only">${escape(i.symbol)} target percent</span><input type="number" min="0" max="100" step="0.01" value="0" required data-weight-symbol="${escape(i.symbol)}" aria-label="${escape(i.symbol)} target percent"></label></td></tr>`).join('');invalidate();}
  $('rebalance-account').textContent='Allocation account: '+(state.accounts.find(a=>a.id===selected)?.name||'Create or select an account');
  if(reviewed&&(reviewed.allocation.account!==selected||reviewed.signature!==JSON.stringify(state)))invalidate();sync();
 }
 return {render,sync};
}
