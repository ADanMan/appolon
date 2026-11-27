export function setupDemos({request,mutate,escape,time}){
 const $=id=>document.getElementById(id);let latest=null,created=null;
 function sync(){$('fresh-demo').disabled=!latest||latest.demoSessions.length>=latest.demoSessionLimit;}
 $('fresh-demo').addEventListener('click',()=>mutate(async()=>{const session=await request('/api/demo-sessions',{});created=session.id;},'Fresh demo ready. Open its link in Book data. Current book is unchanged.'));
 function render(state){latest=state;const ephemeral=state.workspace.ephemeral;$('workspace-kind').textContent=ephemeral?'EPHEMERAL DEMO':'LOCAL BOOK';$('sandbox-banner').hidden=!ephemeral;$('sandbox-banner').textContent='Ephemeral demo sandbox. Export JSON to keep your work. This book disappears when its owning server stops; other books are unchanged.';
  $('demo-sessions').innerHTML=state.demoSessions.length?`<ul>${state.demoSessions.map(s=>`<li>${/^http:\/\/127\.0\.0\.1:\d+$/.test(s.url)?`<a class="button-link" href="${escape(s.url)}" target="_blank" rel="noopener">Open ${s.id===created?'new ':''}demo · ${time(s.createdAt)}</a>`:'Unavailable demo link'}<small>Separate in-memory book · export to retain</small></li>`).join('')}</ul>`:'<p class="muted">No separate demo sandboxes running.</p>';
  $('demo-capacity').textContent=`${state.demoSessions.length} / ${state.demoSessionLimit} demo sandboxes active. Original and earlier demo books are retained until the owner server stops.`;sync();
 }
 return {render,sync};
}
