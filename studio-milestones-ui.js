(()=>{
  'use strict';
  const panel=document.getElementById('studioProjectMilestones'),ws=document.getElementById('workspace'),core=window.MonseMilestones;
  if(!panel||!ws||!core)return;
  const fields=panel.querySelector('fieldset'),rows=panel.querySelector('[data-milestone-rows]'),
    status=panel.querySelector('[data-milestone-status]'),count=panel.querySelector('[data-milestone-count]'),
    save=panel.querySelector('[data-milestone-save]');
  const bridge=()=>window.MonsePrivateProjectMilestones, current=()=>ws.hidden?null:bridge()?.get(),
    today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const controls=new Map();
  let active='',error='';
  for(const [key,title] of Object.entries(core.steps)){
    const row=document.createElement('div'), check=document.createElement('input'),
      checkLabel=document.createElement('label'),date=document.createElement('input'),
      dateLabel=document.createElement('label'),state=document.createElement('span');
    row.dataset.milestoneRow=key;
    check.type='checkbox';checkLabel.append(check,document.createTextNode(title));
    date.type='date';date.max='9999-12-31';date.setAttribute('aria-label',title+' deadline');
    dateLabel.append(date);state.className='admin-muted';row.append(checkLabel,dateLabel,state);rows.append(row);
    controls.set(key,{check,date,state});
    for(const input of [check,date])input.addEventListener('change',()=>{
      const s=current();if(!s?.ready||s.saving||active!==s.projectId)return;
      const due=core.date(date.value);
      if(!date.validity.valid||(date.value&&!due)){error='Enter a valid deadline or clear the date.';date.focus();status.textContent=error;save.disabled=true;return;}
      try{ error='';bridge().stage(active,[...s.items.filter(item=>item.key!==key),{key,due,done:check.checked}]); }
      catch(e){error=e.message;}
      render();
    });
  }
  function render(){
    const s=current(), id=s?.projectId||'';
    if(id!==active){active=id;error='';panel.open=false;}
    panel.hidden=!id;fields.disabled=!s?.ready||s.saving;
    save.disabled=!s?.ready||s.saving||!s.changed||!!error;
    status.textContent=!id?'':error||(s.status||'');
    count.textContent=s?.ready?' · '+s.items.filter(x=>x.done).length+' of '+controls.size+' complete':'';
    const now=today();
    for(const [key,{check,date,state}] of controls){
      const item=s?.items.find(x=>x.key===key)||{done:false,due:''};
      check.checked=item.done;if(date.value!==item.due)date.value=item.due;
      state.textContent=s?.ready?core.timing(item,now):'';
      state.dataset.overdue=String(state.textContent==='Overdue');
    }
  }
  save.addEventListener('click',async()=>{if(!save.disabled&&active){error='';await bridge().save(active);render();}});
  for(const event of ['monse-selected-project-change','monse-owner-workspace-change','monse-shot-save-state'])window.addEventListener(event,render);
  new MutationObserver(render).observe(ws,{attributes:true,attributeFilter:['hidden']});
  render();
})();
