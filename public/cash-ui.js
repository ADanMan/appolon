export function setupCash({request,mutate,money,escape,time,cents}){
 const $=id=>document.getElementById(id),form=$('cash-form');let reviewed=null;
 const amount=value=>value===null?'Outside display range':money(value);
 function sync(){$('commit-cash').disabled=!reviewed;}
 function invalidate(){reviewed=null;sync();$('cash-preview').innerHTML='<p class="muted">Movement or book changed. Preview again before committing.</p>';}
 function toggle(){const transfer=form.elements.kind.value==='TRANSFER';$('cash-destination-label').hidden=!transfer;$('cash-destination').disabled=!transfer;}
 form.addEventListener('input',invalidate);form.addEventListener('change',()=>{toggle();invalidate();});toggle();
 function details(m){return `<p><strong>${escape(m.kind)} · ${money(m.amount)}</strong></p><p>${escape(m.source)}: ${money(m.payload.beforeSource)} to ${money(m.payload.afterSource)}</p>${m.destination?`<p>${escape(m.destination)}: ${money(m.payload.beforeDestination)} to ${money(m.payload.afterDestination)}</p>`:''}<p class="muted">${escape(m.reason)}</p>`;}
 form.addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  reviewed=null;const f=new FormData(form),movement={reference:f.get('reference'),kind:f.get('kind'),source:$('account').value,amount:cents(f.get('amount')),reason:f.get('reason')};if(movement.kind==='TRANSFER')movement.destination=f.get('destination');
  const result=await request('/api/cash',{movement,preview:true});reviewed={movement,review:result.review};$('cash-preview').innerHTML=`<h3>Preview · ${escape(result.reference)}</h3>${details(result)}<p class="muted">Nothing posted. Review both account balances before committing.</p>`;
 },'Cash movement preview ready. No changes posted.');});
 $('commit-cash').addEventListener('click',()=>mutate(async()=>{
  if(!reviewed)throw new Error('Preview the cash movement first');const pending=reviewed;reviewed=null;await request('/api/cash',{movement:{...pending.movement,expected:pending.review},preview:false});$('cash-preview').innerHTML='<p>Cash movement recorded atomically. No bank instruction sent.</p>';
 },'Cash record committed. Account balances updated.'));
 function render(state,account){
  $('cash-source').textContent='Source account: '+(state.accounts.find(a=>a.id===account)?.name||'Create or select an account');
  const available=state.cashAvailability.find(a=>a.account===account);
  $('cash-availability').innerHTML=available?`<div><span>Trade cash after reservations</span><strong>${amount(available.tradeFree)}</strong></div><div><span>Settled cash after commitments</span><strong>${amount(available.settledFree)}</strong></div><div><span>Maximum movable cash</span><strong>${money(available.withdrawable)}</strong></div>`:'<p class="muted">Create an account to begin.</p>';
  const selected=$('cash-destination').value,peers=state.accounts.filter(a=>a.id!==account);$('cash-destination').innerHTML=peers.map(a=>`<option value="${escape(a.id)}">${escape(a.name)} · ${escape(a.id)}</option>`).join('');if(peers.some(a=>a.id===selected))$('cash-destination').value=selected;
  if(reviewed){const r=reviewed.review,current={events:state.events.at(-1)?.id||0,settlements:state.settlementRevision,orders:state.audit.at(-1)?.id||0,settings:state.masterAudit.at(-1)?.id||0};if(reviewed.movement.source!==account||Object.entries(current).some(([key,value])=>r[key]!==value))invalidate();}
  $('cash-history').innerHTML=state.cashMovements.filter(m=>m.source===account||m.destination===account).reverse().map(m=>`<details class="comparison"><summary>${escape(m.reference)} · ${escape(m.kind)} · ${money(m.amount)} · ${time(m.at)}</summary><div class="section-body">${details(m)}</div></details>`).join('')||'<p class="muted">No cash movements for this account.</p>';sync();
 }
 return {render,sync};
}
