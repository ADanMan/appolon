export function setupBook({request,mutate,money,escape,time,cents}){
 const $=id=>document.getElementById(id);
 $('account-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);const r=await request('/api/accounts',{id:f.get('id'),name:f.get('name'),reason:f.get('reason')});const option=document.createElement('option');option.value=r.id;option.textContent=r.name;$('account').append(option);$('account').value=r.id;event.target.reset();},'Account created and selected. Record funding to start.');});
 $('instrument-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);await request('/api/instruments',{symbol:f.get('symbol'),name:f.get('name'),price:cents(f.get('price')),reason:f.get('reason')});event.target.reset();},'Instrument added. Select it in the order ticket.');});
 $('deposit-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const account=$('account').value;if(!account)throw new Error('Create or select an account first');const f=new FormData(event.target);await request('/api/deposits',{account,amount:cents(f.get('amount')),reference:f.get('reference')});event.target.reset();},'Funding recorded in the selected account.');});
 $('price-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{const f=new FormData(event.target);await request('/api/prices',{symbol:f.get('symbol'),price:cents(f.get('price')),reason:f.get('reason')});event.target.reset();},'Reference price updated. Cash and quantities unchanged.');});
 function render(state,account){
  $('funding-account').textContent=state.accounts.find(a=>a.id===account)?.name||'Create an account first.';
  const selected=$('price-symbol').value;$('price-symbol').innerHTML=state.instruments.map(s=>`<option value="${escape(s.symbol)}">${escape(s.symbol)} · ${money(s.price)}</option>`).join('');
  if(state.instruments.some(s=>s.symbol===selected))$('price-symbol').value=selected;
  $('master-audit').innerHTML=state.masterAudit.slice(-100).reverse().map(r=>`<tr><td>${time(r.at)}</td><td>${escape(r.kind)}</td><td>${escape(r.target)}</td><td>${r.kind==='PRICE_UPDATED'?`${money(r.before.price)} to ${money(r.after.price)}`:escape(r.after.name)}</td><td>${escape(r.reason)}</td></tr>`).join('')||'<tr><td colspan="5">No manual reference-data changes.</td></tr>';
 }
 return {render};
}
