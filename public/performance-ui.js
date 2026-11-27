export function setupPerformance({request,mutate,money,escape,time}){
 const $=id=>document.getElementById(id),percent=value=>value===null?'Unavailable':(value*100).toFixed(2)+'%',cash=value=>value===null?'Outside display range':money(value);
 $('valuation-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const f=new FormData(event.target);await request('/api/valuations',{account:$('account').value,reference:f.get('reference'),reason:f.get('reason')});
 },'Valuation archived at current marks and book boundary. Ledger and orders are unchanged.');});
 function chart(observations){
  if(observations.length<2)return '<p class="muted">Record at least two valuations to see the NAV history. Earlier values are not inferred from today’s prices.</p>';
  const values=observations.map(v=>v.payload.total),low=Math.min(...values),high=Math.max(...values),start=Date.parse(observations[0].at),duration=Date.parse(observations.at(-1).at)-start;
  const points=observations.map(v=>`${40+(Date.parse(v.at)-start)/duration*720},${180-(high===low?0.5:(v.payload.total-low)/(high-low))*140}`).join(' ');
  return `<div class="chart-labels"><span>Low ${cash(low)}</span><span>High ${cash(high)}</span></div><svg class="nav-chart" viewBox="0 0 800 200" role="img" aria-label="Archived NAV including external cash flows. Exact observations appear in the history table."><title>Archived NAV · includes external cash flows</title><line x1="40" y1="180" x2="760" y2="180" class="chart-axis"/><polyline points="${points}" class="chart-line"/></svg><div class="chart-labels"><span>${escape(time(observations[0].at))}</span><span>${escape(time(observations.at(-1).at))}</span></div>`;
 }
 function render(state,account){
  const p=state.performance.find(p=>p.account===account);$('valuation-account').textContent='Valuation account: '+(state.accounts.find(a=>a.id===account)?.name||'Create or select an account');
  if(!p){$('performance-summary').innerHTML='<p class="muted">Create an account to begin recording valuations.</p>';$('nav-history').innerHTML='';$('valuation-history').innerHTML='';$('return-history').innerHTML='';return;}
  $('performance-summary').innerHTML=`<div><span>Archived observations</span><strong>${p.observations.length}</strong></div><div><span>Linked Modified Dietz estimate</span><strong>${percent(p.linkedReturn)}</strong></div><div><span>Observed return-index drawdown</span><strong>${percent(p.maxDrawdown)}</strong></div>`;
  $('performance-method').textContent=p.method;$('nav-history').innerHTML=chart(p.observations);
  $('valuation-history').innerHTML=p.observations.slice().reverse().map(v=>`<tr><td>${time(v.at)}</td><td>${escape(v.reference)}</td><td class="numeric">${cash(v.payload.total)}</td><td class="numeric">${cash(v.payload.cash)}</td><td>${escape(v.reason)}<details><summary>Archived holdings & marks</summary><p>Ledger boundary ${v.as_of} · settings boundary ${v.settings_as_of}</p>${v.payload.holdings.length?`<ul>${v.payload.holdings.map(h=>`<li>${escape(h.symbol)} · ${h.quantity} units @ ${cash(h.price)} = ${cash(h.value)}</li>`).join('')}</ul>`:'<p>No held instruments.</p>'}</details></td></tr>`).join('')||'<tr><td colspan="5">No archived valuations. Record an opening observation to start.</td></tr>';
  $('return-history').innerHTML=p.intervals.slice().reverse().map(i=>`<tr><td>${escape(i.from)}<small>to ${escape(i.to)}</small></td><td class="numeric">${cash(i.netFlows)}</td><td class="numeric">${cash(i.gain)}</td><td class="numeric">${cash(i.weightedCapital)}</td><td class="numeric">${percent(i.return)}</td><td>${escape(i.unavailable||'Recorded flow timestamps; approximate return')}</td></tr>`).join('')||'<tr><td colspan="6">Two archived observations are required. No return is inferred before the first observation.</td></tr>';
 }
 return {render};
}
