/* The pre-production scratchpad is available only inside unlocked Studio. */
(()=>{
  'use strict';
  const model=window.MonseCreativePlanner, workspace=document.getElementById('workspace'), panel=document.getElementById('studioCreativePlanner');
  if(!model||!workspace||!panel)return;
  const form=panel.querySelector('form'), preview=panel.querySelector('[data-creative-preview]'), checks=panel.querySelector('[data-creative-checks]'),
    load=panel.querySelector('[data-creative-template]'), save=panel.querySelector('[data-creative-download]'), status=panel.querySelector('[data-creative-status]');
  let result=null, done=[], fileURL=null, revokeTimer=null;
  function revoke(){
    if(revokeTimer!==null){clearTimeout(revokeTimer);revokeTimer=null;}
    if(fileURL){URL.revokeObjectURL(fileURL);fileURL=null;}
  }
  function clear(){
    result=null;done=[];form.reset();preview.textContent='';checks.replaceChildren();save.disabled=true;status.textContent='';revoke();
  }
  function render(){
    preview.textContent=result?model.asText(result,done):'';
  }
  form.addEventListener('input',()=>{
    if(!result)return;
    result=null;done=[];save.disabled=true;preview.textContent='';checks.replaceChildren();
    status.textContent='Draft inputs changed. Generate an updated call sheet.';
  });
  load.addEventListener('click',()=>{
    if(workspace.hidden)return;
    const field=form.elements.namedItem('shots'), draft=model.template(form.elements.namedItem('type').value).join('\n');
    if(field.value.trim())return status.textContent='Clear the current shot list before loading a new template.';
    field.value=draft;field.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='Template added. Edit the suggested shots before generating your draft.';
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();if(workspace.hidden)return;
    result=model.build(Object.fromEntries(new FormData(form)));done=[];checks.replaceChildren();render();save.disabled=false;
    for(const [i,text] of result.shots.entries()){
      const label=document.createElement('label'), checkbox=document.createElement('input'), span=document.createElement('span');
      checkbox.type='checkbox';span.textContent=text;label.append(checkbox,span);checks.append(label);
      checkbox.addEventListener('change',()=>{if(!result||workspace.hidden)return;done=checkbox.checked?[...done,i]:done.filter(k=>k!==i);render();});
    }
    status.textContent=result.missing.length?'Draft ready. Check the information flagged below.':'Draft ready. Review the tentative timeline before using it.';
  });
  save.addEventListener('click',()=>{
    if(workspace.hidden||!result)return;
    revoke();fileURL=URL.createObjectURL(new Blob([model.asText(result,done)],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=fileURL;link.download='monse-media-draft-call-sheet.txt';document.body.append(link);link.click();link.remove();
    revokeTimer=setTimeout(revoke,1000);
    status.textContent='Download prepared. No files or details were uploaded or sent.';
  });
  new MutationObserver(()=>{if(workspace.hidden)clear();}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pagehide',clear);
})();
