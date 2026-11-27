export function setupOverview({money,escape,time,request,mutate}){
 const $=id=>document.getElementById(id),cash=v=>v===null?'Unavailable':money(v),weight=v=>v===null?'Unavailable':(v/100).toFixed(2)+'%',colors=['#9fdfbd','#93b5ff','#d5b5ff','#ffd494','#f1acba','#92d9e7','#a1b2c8'];
 $('book-valuation-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);await request('/api/valuation-batches',{reference:f.get('reference'),reason:f.get('reason')});},'All account valuations archived at one timestamp. Ledger and orders are unchanged.');});
 let hasAccounts=false;function sync(){$('book-valuation-form').querySelector('button').disabled=!hasAccounts;}
 function allocation(o){
  if(o.total===null||o.total<=0||o.allocations.some(a=>a.value===null))return '<p class="muted">Allocation needs a positive NAV within the supported monetary range.</p>';
  const all=o.allocations.filter(a=>a.value>0).sort((a,b)=>b.value-a.value),rows=all.slice(0,6);if(all.length>6)rows.push({name:'Other holdings',value:all.slice(6).reduce((s,a)=>s+a.value,0)});
  let offset=0;const circumference=2*Math.PI*60;const slices=rows.map((r,i)=>{const length=r.value/o.total*circumference,start=offset;offset+=length;return `<circle cx="75" cy="75" r="60" fill="none" stroke="${colors[i]}" stroke-width="24" stroke-dasharray="${length} ${circumference}" stroke-dashoffset="${-start}" transform="rotate(-90 75 75)"/>`;});
  return `<div class="allocation-layout"><svg class="allocation-ring" viewBox="0 0 150 150" role="img" aria-label="Whole-book allocation at current manual marks. Values and weights appear in the adjacent legend.">${slices.join('')}<text x="75" y="72" text-anchor="middle">USD</text><text x="75" y="88" text-anchor="middle">allocation</text></svg><ul class="allocation-legend">${rows.map((r,i)=>`<li><svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" fill="${colors[i]}"/></svg><span>${escape(r.name)}<small>${cash(r.value)} · ${(r.value/o.total*100).toFixed(2)}%</small></span></li>`).join('')}</ul></div>`;
 }
 function render(state,account){
  const o=state.overview;hasAccounts=!!o.accounts.length;sync();$('book-summary').innerHTML=[['Total AUM / NAV',cash(o.total)],['Cash across accounts',cash(o.cash)],['Archived daily gain',cash(o.daily.gain)],['Accounts',o.accounts.length]].map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join('');
  $('daily-gain-note').textContent=o.daily.gain===null?`Daily gain unavailable. ${o.daily.reason} Missing marks are never inferred.`:`Daily gain: ${time(o.daily.fromAt)} to ${time(o.daily.toAt)}. ${o.daily.method}`;
  $('book-accounts').innerHTML=o.accounts.map(a=>`<tr><td>${escape(a.name)}<small>${escape(a.account)}</small></td><td class="numeric">${cash(a.total)}</td><td class="numeric">${cash(a.cash)}</td><td class="numeric" title="${escape(a.daily.reason||`${a.daily.fromAt} to ${a.daily.toAt}`)}">${cash(a.daily.gain)}</td></tr>`).join('')||'<tr><td colspan="4">No accounts. Create your first account in Book setup.</td></tr>';
  $('allocation-donut').innerHTML=allocation(o);
  $('top-holdings').innerHTML=o.topHoldings.map(h=>`<tr><td>${escape(h.symbol)}<small>${escape(h.name)}</small></td><td class="numeric">${h.quantity??'Unavailable'}</td><td class="numeric">${cash(h.value)}</td><td class="numeric">${o.total>0&&h.value!==null?weight(h.value/o.total*10000):'Unavailable'}</td></tr>`).join('')||'<tr><td colspan="4">No held instruments.</td></tr>';
  const conditions=state.portfolioAlerts.reduce((s,a)=>s+a.violations.length,0),cases=state.alertCases.filter(c=>c.status!=='RESOLVED').length;
  $('book-alert-summary').innerHTML=`${conditions} current portfolio control conditions · ${cases} unresolved review cases. <a class="button-link" href="#control-review">Review alerts</a>`;
  const drift=o.accounts.find(a=>a.account===account)?.drift;
  $('model-drift-note').textContent=drift?`${drift.model.name} · ${drift.model.model} v${drift.model.version}. Actual weights use current holdings and cash; working orders are excluded. Drift is actual minus target in percentage points. Zero NAV has no weight.`:'No model assigned to this account. Assign an exact version in Construction to monitor drift.';
  $('model-drift-rows').innerHTML=drift?drift.rows.map(r=>`<tr><td>${r.symbol===null?'USD cash':escape(r.symbol)}</td><td class="numeric">${cash(r.value)}</td><td class="numeric">${weight(r.actualBps)}</td><td class="numeric">${weight(r.targetBps)}</td><td class="numeric">${r.driftBps===null?'Unavailable':(r.driftBps/100).toFixed(2)}</td></tr>`).join(''):'<tr><td colspan="5">No pinned model comparison.</td></tr>';
 }
 return {render,sync};
}
