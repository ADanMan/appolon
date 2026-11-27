export function setupCorporate({request,mutate,money,escape,time,cents}){
 const $=id=>document.getElementById(id),form=$('corporate-form');let reviewed=null;
 function sync(){$('commit-corporate').disabled=!reviewed;}
 function invalidate(){reviewed=null;sync();$('corporate-preview').innerHTML='<p class="muted">Action or book changed. Preview again before committing.</p>';}
 function toggle(){const dividend=form.elements.kind.value==='DIVIDEND';$('dividend-terms').hidden=!dividend;$('split-terms').hidden=dividend;for(const el of $('dividend-terms').querySelectorAll('input,select'))el.disabled=!dividend;for(const el of $('split-terms').querySelectorAll('input'))el.disabled=dividend;}
 form.addEventListener('input',invalidate);form.addEventListener('change',()=>{toggle();invalidate();});toggle();
 function input(){const f=new FormData(form);const action={reference:f.get('reference'),symbol:f.get('symbol'),kind:f.get('kind'),reason:f.get('reason')};if(action.kind==='DIVIDEND'){action.rate=cents(f.get('rate'));action.basis=f.get('basis');}else{action.numerator=Number(f.get('numerator'));action.denominator=Number(f.get('denominator'));}return action;}
 function details(a){
  const p=a.payload;
  const allocation=a.kind==='DIVIDEND'?`<thead><tr><th>Account</th><th class="numeric">Eligible units</th><th class="numeric">Cash credit</th></tr></thead><tbody>${p.allocations.map(row=>`<tr><td>${escape(row.account)}</td><td class="numeric">${row.eligible}</td><td class="numeric">${money(row.cash)}</td></tr>`).join('')}</tbody>`:`<thead><tr><th>Account</th><th class="numeric">Old units</th><th class="numeric">New units</th></tr></thead><tbody>${p.allocations.map(row=>`<tr><td>${escape(row.account)}</td><td class="numeric">${row.quantityBefore}</td><td class="numeric">${row.quantityAfter}</td></tr>`).join('')}</tbody>`;
  return `<p>${a.kind==='DIVIDEND'?`${money(a.rate)} per unit on ${escape(a.basis)} holdings`:`Split ${a.numerator} for ${a.denominator}; reference price ${money(p.priceBefore)} to ${money(p.priceAfter)}`}</p><div class="table-wrap"><table>${allocation}</table></div>${p.replacements.length?`<p>${p.replacements.length} working order remainder(s) replaced by reviewable drafts:</p><ul>${p.replacements.map(r=>`<li>${escape(r.original.slice(0,12))}: ${r.quantity} units at ${money(r.limit)}; replacement ${escape(r.replacement.slice(0,12))}</li>`).join('')}</ul>`:''}<p class="muted">${escape(p.reason)}</p>`;
 }
 form.addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{reviewed=null;const action=input(),result=await request('/api/corporate',{action,preview:true});reviewed={action,review:result.review};$('corporate-preview').innerHTML=`<h3>Preview · ${escape(result.reference)}</h3>${details(result)}<p class="muted">Nothing has been posted. Review all affected accounts before committing.</p>`;},'Corporate action preview ready. No changes posted.');});
 $('commit-corporate').addEventListener('click',()=>mutate(async()=>{
  if(!reviewed)throw new Error('Preview the action first');const pending=reviewed;reviewed=null;
  await request('/api/corporate',{action:{...pending.action,expected:pending.review},preview:false});$('corporate-preview').innerHTML='<p>Action committed. All postings and order replacements are in the journal.</p>';
 },'Corporate action committed atomically. Review any replacement order drafts.'));
 function render(state){
  const selected=$('corporate-symbol').value;$('corporate-symbol').innerHTML=state.instruments.map(s=>`<option value="${escape(s.symbol)}">${escape(s.symbol)} · ${escape(s.name)}</option>`).join('');if(state.instruments.some(s=>s.symbol===selected))$('corporate-symbol').value=selected;
  if(reviewed){const r=reviewed.review,current={events:state.events.at(-1)?.id||0,settlements:state.settlementRevision,orders:state.audit.at(-1)?.id||0,settings:state.masterAudit.at(-1)?.id||0,price:state.instruments.find(s=>s.symbol===reviewed.action.symbol)?.price};if(Object.entries(current).some(([key,value])=>r[key]!==value))invalidate();}
  $('corporate-history').innerHTML=state.corporateActions.slice().reverse().map(a=>`<details class="comparison"><summary>${escape(a.reference)} · ${escape(a.kind)} · ${escape(a.symbol)} · ${time(a.at)}</summary><div class="section-body">${details(a)}</div></details>`).join('')||'<p class="muted">No corporate actions posted.</p>';sync();
 }
 return {render,sync};
}
