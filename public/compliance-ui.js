export function setupCompliance({request,mutate,money,escape,time,cents}){
 const $=id=>document.getElementById(id),form=$('limit-form');
 function bps(value){if(value==='')return null;if(!/^\d+(\.\d{1,2})?$/.test(value))throw new Error('Percent must have at most two decimals');return Math.round(Number(value)*100);}
 form.addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const account=$('account').value;if(!account)throw new Error('Create or select an account first');
  const f=new FormData(form),restrictedSymbols=f.get('restricted').split(/[\s,]+/).filter(Boolean);
  const rules={maxOrderNotional:f.get('max')===''?null:cents(f.get('max')),maxPositionBps:bps(f.get('position')),minCashBps:bps(f.get('cash')),restrictedSymbols};
  await request('/api/compliance',{account,rules,reason:f.get('reason')});form.elements.reason.value='';
 },'Account rules saved and audited. Working fills use the new rules.');});
 function summary(r){return `Order: ${r.maxOrderNotional===null?'disabled':money(r.maxOrderNotional)}; position: ${r.maxPositionBps===null?'disabled':r.maxPositionBps/100+'%'}; cash: ${r.minCashBps===null?'disabled':r.minCashBps/100+'%'}; restricted buys: ${r.restrictedSymbols.join(', ')||'none'}`;}
 function render(state,account){
  const rules=state.ruleProfiles.find(r=>r.account===account)?.rules;
  form.elements.max.value=rules?.maxOrderNotional==null?'':(rules.maxOrderNotional/100).toFixed(2);
  form.elements.position.value=rules?.maxPositionBps==null?'':rules.maxPositionBps/100;
  form.elements.cash.value=rules?.minCashBps==null?'':rules.minCashBps/100;
  form.elements.restricted.value=rules?.restrictedSymbols.join(', ')||'';
  const violations=state.portfolioAlerts.find(r=>r.account===account)?.violations||[];
  $('portfolio-alerts').innerHTML=violations.length?violations.map(v=>`<li><strong>${escape(v.code)}${v.symbol?' · '+escape(v.symbol):''}</strong> — ${escape(v.detail)}</li>`).join(''):`<li>${account?'No current portfolio violations.':'Create an account to configure rules.'}</li>`;
  $('rule-audit').innerHTML=state.ruleAudit.filter(r=>r.account===account).reverse().map(r=>`<tr><td>${time(r.at)}</td><td>${escape(summary(r.after))}</td><td>${escape(r.reason)}</td></tr>`).join('')||'<tr><td colspan="3">No rule changes for this account.</td></tr>';
 }
 return {render};
}
