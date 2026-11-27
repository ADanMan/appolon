export function setupModels({request,mutate,escape,time,readTargets,loadTargets,invalidate}){
 const $=id=>document.getElementById(id);let state=null,account=null;
 const selected=()=>state?.modelVersions.find(v=>String(v.id)===$('model-version').value);
 const assignment=()=>state?.modelAssignments.filter(a=>a.account===account).at(-1);
 function details(){const version=selected();$('model-detail').textContent=version?`${version.name} · ${version.model} v${version.version} · `+version.targets.map(t=>`${t.symbol} ${(t.weightBps/100).toFixed(2)}%`).join(', ')+` · cash ${((10000-version.targets.reduce((sum,t)=>sum+t.weightBps,0))/100).toFixed(2)}%`: 'No saved model versions. Enter target weights below, then save a model.';}
 $('model-version').addEventListener('change',details);
 $('model-load').addEventListener('click',()=>{const version=selected();if(!version)return;$('model-form').elements.model.value=version.model;$('model-form').elements.name.value=version.name;loadTargets(version.targets);invalidate();});
 $('model-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const f=new FormData(event.target),model=f.get('model'),latest=state.modelVersions.filter(v=>v.model===model).at(-1);
  await request('/api/models',{model,name:f.get('name'),reason:f.get('reason'),targets:readTargets(),expectedVersion:latest?.version||0});
 },'Model version saved. Existing account assignments keep their pinned version.');});
 $('model-assignment-form').addEventListener('submit',event=>{event.preventDefault();mutate(async()=>{
  const version=selected();if(!version)throw new Error('Save or select a model version first');await request('/api/model-assignments',{account,model:version.model,version:version.version,reason:new FormData(event.target).get('reason'),expectedAssignment:assignment()?.id||0});
 },'Exact model version assigned. Orders and balances are unchanged.');});
 $('model-unassign').addEventListener('click',()=>mutate(async()=>{
  await request('/api/model-assignments',{account,model:null,version:null,reason:$('model-assignment-form').elements.reason.value,expectedAssignment:assignment()?.id||0});
 },'Model assignment removed. Prior assignment history retained.'));
 function render(next,selectedAccount){
  state=next;account=selectedAccount;const previous=$('model-version').value;
  $('model-version').innerHTML=state.modelVersions.map(v=>`<option value="${v.id}">${escape(v.name)} · ${escape(v.model)} v${v.version}</option>`).join('');if(state.modelVersions.some(v=>String(v.id)===previous))$('model-version').value=previous;else if(state.modelVersions.length)$('model-version').value=String(state.modelVersions.at(-1).id);details();
  const current=assignment();$('model-assigned').textContent=current?.model?`Pinned assignment: ${current.model} v${current.version}`:'No model assigned to this account.';
  $('model-assignment-history').innerHTML=state.modelAssignments.filter(a=>a.account===account).reverse().map(a=>`<tr><td>${time(a.at)}</td><td>${a.model?escape(a.model)+' v'+a.version:'Assignment removed'}</td><td>${escape(a.reason)}</td></tr>`).join('')||'<tr><td colspan="3">No assignment history.</td></tr>';
  $('model-history').innerHTML=state.modelVersions.slice().reverse().map(v=>`<tr><td>${time(v.at)}</td><td>${escape(v.name)}<small>${escape(v.model)} v${v.version}</small></td><td>${escape(v.reason)}</td></tr>`).join('')||'<tr><td colspan="3">No model versions.</td></tr>';
 }
 return {render};
}
