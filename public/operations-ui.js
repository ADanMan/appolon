export function setupOperations({getState,request,mutate,money,escape,time,cents}){
 const $=id=>document.getElementById(id);
 const allowed={PENDING:['MATCHED','FAILED'],MATCHED:['SETTLED','FAILED'],FAILED:['MATCHED'],SETTLED:[]};
 function choices(){const trade=getState()?.settlements.find(s=>s.reference===$('settlement-reference').value);$('settlement-status').innerHTML=(allowed[trade?.status]||[]).map(status=>`<option>${status}</option>`).join('');}
 function render(state,account){
  const balance=state.settledBalances.find(p=>p.account===account),trades=state.settlements.filter(t=>t.account===account);
  $('settled-summary').innerHTML=`<div><span>Settled cash</span><strong>${money(balance.cash)}</strong></div><div><span>Unsettled trades</span><strong>${trades.filter(t=>t.status!=='SETTLED').length}</strong></div><div><span>Settled units</span><strong>${escape(Object.entries(balance.positions).map(([s,q])=>`${s}: ${q}`).join(' · ')||'None')}</strong></div>`;
  $('settlements').innerHTML=trades.map(t=>`<tr><td>${escape(t.reference)}</td><td>${escape(t.kind)} ${escape(t.symbol)}</td><td class="numeric">${Math.abs(t.quantity)}</td><td class="numeric">${money(t.cash)}</td><td><span class="badge">${escape(t.status)}</span></td></tr>`).join('')||'<tr><td colspan="5">No executed trades.</td></tr>';
  const selected=$('settlement-reference').value;
  $('settlement-reference').innerHTML=trades.filter(t=>t.status!=='SETTLED').map(t=>`<option value="${escape(t.reference)}">${escape(t.reference)} · ${escape(t.status)}</option>`).join('');
  if(trades.some(t=>t.reference===selected&&t.status!=='SETTLED'))$('settlement-reference').value=selected;
  choices();
  $('reconciliation-results').innerHTML=state.reconciliations.filter(r=>r.account===account).reverse().map(r=>`<article class="comparison"><div class="panel-heading"><h3>${escape(r.reference)} · ${escape(r.result.status)}</h3><span>${escape(r.view)} · ${time(r.at)} · book event ${r.as_of}</span></div><p>Cash: book ${money(r.result.cash.actual)}, statement ${money(r.result.cash.expected)}, difference ${money(r.result.cash.delta)}</p><div class="table-wrap"><table><thead><tr><th>Instrument</th><th class="numeric">Book units</th><th class="numeric">Statement units</th><th class="numeric">Difference</th></tr></thead><tbody>${r.result.positions.map(p=>`<tr><td>${escape(p.symbol)}</td><td class="numeric">${p.actual}</td><td class="numeric">${p.expected}</td><td class="numeric">${p.delta}</td></tr>`).join('')||'<tr><td colspan="4">No instrument positions.</td></tr>'}</tbody></table></div></article>`).join('')||'<p class="muted">No statement comparisons recorded.</p>';
 }
 $('settlement-reference').addEventListener('change',choices);
 $('settlement-form').addEventListener('submit',event=>{event.preventDefault();mutate(()=>{const f=new FormData(event.target);return request('/api/settlements',{reference:f.get('reference'),status:f.get('status'),note:f.get('note')});},'Settlement status recorded. Trade-date book unchanged.');});
 $('reconcile-form').addEventListener('submit',event=>{event.preventDefault();mutate(()=>{
  const f=new FormData(event.target),positions=Object.create(null);
  for(const line of f.get('positions').split(/\r?\n/).filter(l=>l.trim())){
   const parts=line.split(',').map(x=>x.trim());if(parts.length!==2||!parts[0]||!/^\d+$/.test(parts[1])||!Number.isSafeInteger(Number(parts[1])))throw new Error('Each position line must contain SYMBOL,NONNEGATIVE_WHOLE_UNITS');
   if(Object.hasOwn(positions,parts[0]))throw new Error('Duplicate statement instrument');positions[parts[0]]=Number(parts[1]);
  }
  const cash=cents(f.get('cash'),true);
  return request('/api/reconcile',{account:$('account').value,reference:f.get('reference'),view:f.get('view'),cash,positions});
 },'Comparison recorded. Review differences below.');});
 return {render};
}
