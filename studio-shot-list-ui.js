/* Mutations are staged through the owner workspace and saved only on request. */
(()=>{
  'use strict';
  const ws=document.getElementById('workspace'),panel=document.getElementById('studioProjectShots');
  if(!ws||!panel)return;
  const entries=panel.querySelector('ul'),form=panel.querySelector('form'),status=panel.querySelector('[data-shot-status]'),
    save=panel.querySelector('[data-shot-save]'),fields=panel.querySelector('fieldset'),
    blank=panel.querySelector('[data-shot-empty]'),count=panel.querySelector('[data-shot-count]');
  let knownId='',last='',error='';
  const bridge=()=>window.MonsePrivateProjectShots;
  const current=()=>ws.hidden?null:bridge()?.get();
  const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  function change(id,make){
    const s=current();if(!s||s.projectId!==id||!s.ready||s.saving)return false;
    const next=make(s.items);
    try{bridge().stage(id,next);error='';render();return true;}
    catch(e){error=e.message||'Unable to update the draft.';render();return false;}
  }
  function render(){
    const s=current(), id=s?.projectId||'';
    if(id!==knownId){knownId=id;error='';panel.open=false;form.reset();}
    panel.hidden=!id;fields.disabled=!s?.ready||s.saving;
    save.disabled=!s?.ready||s.saving||!s.changed;
    status.textContent=!id?'':error||(!s.ready?(s.status||'Waiting for your private workspace.'):s.status||'');
    const rows=s?.items||[], key=JSON.stringify([id,rows,s?.ready]);
    if(key===last)return;
    last=key;entries.replaceChildren();
    blank.hidden=!!rows.length||!s?.ready;
    count.textContent=s?.ready?rows.filter(row=>row.done).length+' of '+rows.length+' complete':'';
    for(const row of rows){
      const li=el('li'),label=el('label'),check=el('input'),desc=el('span',row.text),edit=el('input'),update=el('button','Update'),remove=el('button','Remove');
      li.dataset.shotId=row.id;
      check.type='checkbox';check.checked=row.done;label.append(check,desc);li.append(label);
      check.addEventListener('change',()=>{if(change(id,rs=>rs.map(x=>x.id===row.id?{...x,done:check.checked}:x))){
        [...entries.querySelectorAll('[data-shot-id]')].find(n=>n.dataset.shotId===row.id)?.querySelector('input[type=checkbox]')?.focus();
      }});
      edit.type='text';edit.value=row.text;edit.maxLength=180;edit.setAttribute('aria-label','Edit '+row.text);
      for(const b of [update,remove]){b.type='button';b.className='admin-button-outline';}
      update.addEventListener('click',()=>{const text=edit.value.trim();if(!text){edit.focus();error='Enter a shot description first.';render();return;}
        if(change(id,rs=>rs.map(x=>x.id===row.id?{...x,text}:x))){
          [...entries.querySelectorAll('[data-shot-id]')].find(n=>n.dataset.shotId===row.id)?.querySelector('button')?.focus();
        }});
      remove.addEventListener('click',()=>{if(change(id,rs=>rs.filter(x=>x.id!==row.id)))form.querySelector('input[name=shot]')?.focus();});
      const actions=el('div');actions.className='project-shot-actions';actions.append(edit,update,remove);li.append(actions);entries.append(li);
    }
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();const input=form.elements.namedItem('shot'),text=input.value.trim(), id=knownId;
    if(text&&change(id,rows=>[...rows,{id:crypto.randomUUID(),text,done:false}])){form.reset();input.focus();}
  });
  save.addEventListener('click',async()=>{
    const id=knownId;if(!id||save.disabled)return;
    error='';await bridge()?.save(id);render();
  });
  for(const event of ['monse-selected-project-change','monse-owner-workspace-change','monse-shot-save-state'])window.addEventListener(event,render);
  new MutationObserver(render).observe(ws,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pagehide',()=>{entries.replaceChildren();form.reset();panel.hidden=true;});
  render();
})();
