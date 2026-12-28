/* Private scratchpad: owner estimates and summaries already loaded in Studio. */
(()=>{
  'use strict';
  const workspace=document.getElementById('workspace'),panel=document.getElementById('studioWeeklyCapacity'), api=window.MonseStudioCapacity;
  if(!workspace||!panel||!api)return;
  const form=panel.querySelector('form'), fields=form.elements, body=panel.querySelector('tbody'), table=panel.querySelector('table'),
    status=panel.querySelector('[data-capacity-status]'), total=panel.querySelector('[data-capacity-total]');
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const show=(tag,text,row)=>{const el=document.createElement(tag);el.textContent=text;row.append(el);};
  function reset(){
    form.reset();fields.namedItem('date').value=today();body.replaceChildren();table.hidden=true;status.textContent='';total.textContent='';
  }
  function render(){
    if(workspace.hidden)return;
    const result=api.build({...Object.fromEntries(new FormData(form)),calendar:window.MonseStudioPlanner?.capacitySnapshot?.(),
      tasks:window.MonseDesktopWorkspace?.snapshot()?.tasks});
    status.textContent=!result.days.length?'Choose a date in the week you want to plan.':result.invalid.length?
      'Fix commitment line(s) '+result.invalid.join(', ')+' to calculate capacity. Use a date in this week and split overnight shifts.':'';
    total.textContent=result.total===null?
      (result.days.length?'Capacity not calculated until all four hour estimates are entered and commitment lines are valid.':''):
      (result.total<0?'Over estimate by '+(-result.total)+' h.':result.total+' h estimated remaining.')+' Entered fixed commitments: '+result.fixedHours+' h after merging overlaps.';
    body.replaceChildren();table.hidden=!result.days.length;
    for(const day of result.days){
      const row=document.createElement('tr');body.append(row);
      show('th',day.date,row);row.firstElementChild.scope='row';
      show('td',day.sessions===null?'Not loaded':String(day.sessions),row);
      show('td',day.due===null?'Not loaded':day.due+' due · '+day.school+' school',row);
      show('td',String(day.entries),row);
      const issues=[];
      if(day.overlaps)issues.push(day.overlaps+' overlapping commitment '+(day.overlaps===1?'entry':'entries'));
      if(day.startsInside.length)issues.push('Session starts during commitment: '+day.startsInside.join(', '));
      show('td',issues.length?issues.join('; '):'—',row);
    }
  }
  form.addEventListener('submit',event=>{event.preventDefault();render();});
  form.addEventListener('input',render);
  const grid=document.getElementById('plannerDays');
  if(grid)new MutationObserver(()=>{if(panel.open)render();}).observe(grid,{childList:true});
  window.addEventListener('monse-owner-workspace-change',()=>{if(panel.open)render();});
  panel.addEventListener('toggle',()=>{if(panel.open)render();});
  new MutationObserver(()=>{if(workspace.hidden){panel.open=false;reset();}}).observe(workspace,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pagehide',reset);
  reset();
})();
