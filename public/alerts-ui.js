export function setupAlerts({request,mutate,escape,time}){
 const $=id=>document.getElementById(id);let cases=[],events=[],account=null;
 function sync(){$('record-alert-response').disabled=!cases.some(c=>c.status!=='RESOLVED');}
 function updateResponse(){const selected=cases.find(c=>String(c.id)===$('alert-id').value),previous=$('alert-next').value;$('alert-next').innerHTML=(selected?.status==='OPEN'?['ACKNOWLEDGED','RESOLVED']:selected?.status==='ACKNOWLEDGED'?['RESOLVED']:[]).map(status=>`<option>${status}</option>`).join('')||'<option value="">No response available</option>';if(Array.from($('alert-next').options).some(o=>o.value===previous))$('alert-next').value=previous;}
 $('alert-id').addEventListener('change',updateResponse);
 $('alert-check-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const result=await request('/api/alert-checks',{account:$('account').value,reason:new FormData(event.target).get('reason')});$('alert-check-result').textContent=`Check ${result.checkId} completed. ${result.created} new cases opened. Existing case responses retained.`;
 },'Account control check recorded. Rules and balances are unchanged.');});
 $('alert-response-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const selected=cases.find(c=>String(c.id)===$('alert-id').value);if(!selected)throw new Error('Select an open or acknowledged alert');await request('/api/alert-responses',{id:selected.id,status:$('alert-next').value,note:new FormData(event.target).get('note'),expectedEvent:selected.eventId});
 },'Alert response recorded. Investment controls remain in force.');});
 function render(state,selected){
  if(account!==selected)$('alert-check-result').textContent='Run an explicit control check to capture current portfolio breaches and unreviewed order rejection evidence.';account=selected;cases=state.alertCases.filter(c=>c.account===account);events=state.alertEvents;
  $('alert-account').textContent='Control review account: '+(state.accounts.find(a=>a.id===account)?.name||'Create or select an account');const active=cases.filter(c=>c.status!=='RESOLVED');
  $('alert-counts').textContent=`${active.filter(c=>c.status==='OPEN').length} open · ${active.filter(c=>c.status==='ACKNOWLEDGED').length} acknowledged · ${cases.length-active.length} resolved`;
  const previous=$('alert-id').value;$('alert-id').innerHTML=active.map(c=>`<option value="${c.id}">#${c.id} · ${escape(c.code)} · ${escape(c.symbol||'Cash')} · ${c.status}</option>`).join('')||'<option value="">No unresolved alerts</option>';if(active.some(c=>String(c.id)===previous))$('alert-id').value=previous;updateResponse();if(!active.length)$('alert-response-form').elements.note.value='';sync();
  const current=state.portfolioAlerts.find(p=>p.account===account)?.violations||[];
  $('alert-cases').innerHTML=cases.slice().reverse().map(c=>{const live=c.source==='PORTFOLIO'?current.some(v=>v.code===c.code&&v.symbol===c.symbol):null;return `<tr><td>#${c.id}<small>${escape(c.source)}${c.source_id?' audit #'+c.source_id:''}</small></td><td>${escape(c.severity)}<small>${escape(c.code)} · ${escape(c.symbol||'Cash')}</small></td><td>${escape(c.status)}${live!==null?`<small>Current condition: ${live?'active':'clear'}</small>`:''}</td><td>${escape(c.detail)}<details><summary>Response history</summary><ul>${events.filter(e=>e.alert_id===c.id).map(e=>`<li>${time(e.at)} · ${escape(e.status)} · ${escape(e.note)}</li>`).join('')}</ul></details></td></tr>`;}).join('')||'<tr><td colspan="4">No alert cases captured for this account. Run a control check.</td></tr>';
  $('alert-check-history').innerHTML=state.alertChecks.filter(c=>c.account===account).reverse().map(c=>`<tr><td>${time(c.at)}</td><td>#${c.id} · ${cases.filter(a=>a.check_id===c.id).length} new cases</td><td>${escape(c.reason)}</td></tr>`).join('')||'<tr><td colspan="3">No explicit control checks recorded.</td></tr>';
 }
 return {render,sync};
}
