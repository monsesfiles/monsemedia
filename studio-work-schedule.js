(() => {
 'use strict';
 const $=id=>document.getElementById(id),core=window.MonseWorkSchedule;
 if(!core)return;
 const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
 const dates=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
 const short=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'});
 const date=(s,f=dates)=>f.format(new Date(s+'T12:00:00Z'));
 const hours=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n/60)+' hr';
 const money=n=>n===null?'Not entered':dollars.format(n/100);
 const node=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x;};
 const int=s=>s!==''&&/^\d+$/.test(s)?Number(s):NaN;
 const readMoney=s=>s===''?null:/^\d+(\.\d{1,2})?$/.test(s)?Math.round(Number(s)*100):NaN;
 window.MonseWorkScheduleUI=Object.freeze({mount({get,save}){
  const w=$('workspace'),host=$('studioWorkSchedule');if(!host||!w)return null;
  const status=$('workScheduleStatus'),ready=$('workScheduleReady'),list=$('workSchedulePeriods'),periodForm=$('workPeriodForm'),shiftForm=$('workShiftForm');
  const activePanels=[$('workScheduleSummary'),$('workSchedulePay'),$('workShiftCard'),$('workScheduleEdit')];
  const pF=periodForm.elements,sF=shiftForm.elements, rows=$('workShiftRows'), remove=$('workShiftRemove');
  let selection='',periodEdit=null,shiftEdit=null,busy=false,epoch=0;
  const text=t=>{if(status.textContent!==t)status.textContent=t;};
  const available=()=>{const x=!w.hidden&&get();return x&&!x.legacy&&Array.isArray(x.periods)?core.normalize(x.periods):null;};
  const current=a=>(a||[]).find(p=>p.id===selection);
  function resetEditors(){periodForm.reset();shiftForm.reset();periodForm.hidden=true;shiftForm.hidden=true;periodEdit=null;shiftEdit=null;}
  function active(){const a=available();return a&&current(a);}
  function periodDate(p){return date(p.start)+' to '+date(p.end);}
  function syncBusy(){list.disabled=busy||!current(available());for(const button of ready.querySelectorAll('button'))button.disabled=busy;}
 function render(){
   const arr=available();
   if(!arr){ready.hidden=true;const r=get();if(r?.legacy)text('Work Schedule needs your private Cloudflare workspace. Your existing plan was not changed.');return;}
   ready.hidden=false;
   if(!arr.some(p=>p.id===selection))selection=arr[0]?.id||'';
   const p=current(arr);
   list.replaceChildren();
   if(!p){const option=node('option','No saved pay periods');option.value='';list.append(option);}
   for(const q of arr){const opt=node('option',periodDate(q));opt.value=q.id;list.append(opt);}
   list.value=selection;
   activePanels.forEach(x=>x.hidden=!p);
   rows.replaceChildren();
   if(!p){syncBusy();text('No saved work schedule. Create a pay period to start.');return;}
   const t=core.totals(p);
   $('workHoursDone').textContent=t.workedCount?hours(t.worked):'No hours logged';
   $('workHoursUpcoming').textContent=t.scheduled?hours(t.scheduled)+' scheduled and not yet logged':'No scheduled hours entered';
   $('workPayWorked').textContent=!t.workedCount?'No hours logged':money(t.grossWorked);
   $('workPayProjected').textContent=!p.shifts.length?'No shifts entered':money(t.grossProjected);
   $('workPayNet').textContent=money(p.takeHome);
   $('workPayDeposit').textContent=money(p.deposit);
   $('workShiftEmpty').hidden=Boolean(p.shifts.length);
   for(const s of p.shifts.slice().sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start))){
    const worked=s.status==='worked',d=node('details',undefined,'work-shift'),head=node('summary'),dot=node('span',worked?'✓':'','work-step'+(worked?' worked':''));
    dot.setAttribute('aria-hidden','true');
    const label=node('span'),strong=node('strong',date(s.date,short));
    const sub=node('small',s.start+'–'+s.end+' · '+hours(core.paid(s))+' paid');
    label.append(strong,sub);
    const kind=node('span',worked?'Worked':'Scheduled','work-state');
    head.append(dot,label,kind);
    const below=node('div',undefined,'work-shift-details');
    const note=s.breakMinutes+' min unpaid break'+(p.rate===null?' · No rate entered':' · '+money(Math.round(core.paid(s)*p.rate/60))+(worked?' estimated gross':' projected gross'));
    const edit=node('button','Edit shift','finance-action');edit.type='button';
    edit.addEventListener('click',()=>openShift(s));
    below.append(node('p',note),edit);d.append(head,below);rows.append(d);
   }
   syncBusy();text('Private schedule loaded. Nothing is sent to your saved budget.');
  }
  function openPeriod(p){
   if(busy||!available())return;
   resetEditors();periodEdit=p?.id||null;
   pF.start.value=p?.start||'';pF.end.value=p?.end||'';
   for(const k of ['rate','takeHome','deposit'])pF[k].value=p?.[k]==null?'':String(p[k]/100);
   periodForm.hidden=false;pF.start.focus();
  }
  function openShift(s){
   if(busy)return;const p=active();if(!p)return;
   resetEditors();shiftEdit=s?.id||null;
   sF.date.min=p.start;sF.date.max=p.end;sF.date.value=s?.date||'';
   sF.status.value=s?.status||'scheduled';
   sF.start.value=s?.start||'';sF.end.value=s?.end||'';sF.breakMinutes.value=s?.breakMinutes??'';
   remove.hidden=!shiftEdit;shiftForm.hidden=false;sF.date.focus();
  }
  async function persist(data,select,nextFocus){
   if(busy||!available())return;
   const run=epoch;let next=null;busy=true;syncBusy();ready.setAttribute('aria-busy','true');text('Saving your private work schedule…');
   try{
    const ok=await save(data);if(run!==epoch||w.hidden)return;
    if(!ok)throw Error('Could not save. Wait for the private workspace or reload if it changed in another tab.');
    selection=select;resetEditors();render();text('Work schedule saved. Your finance plan was not changed.');next=$(nextFocus);
   }catch(e){if(run===epoch&&!w.hidden)text(e?.message||'Could not save your schedule. No changes were saved.');}
   finally{if(run===epoch){busy=false;syncBusy();ready.removeAttribute('aria-busy');if(!w.hidden)next?.focus();}}
  }
  list.addEventListener('change',()=>{if(!busy&&available()){selection=list.value;resetEditors();render();}});
  $('workScheduleNew').addEventListener('click',()=>openPeriod());
  $('workScheduleEdit').addEventListener('click',()=>openPeriod(active()));
  $('workShiftAdd').addEventListener('click',()=>openShift());
  host.querySelectorAll('[data-work-close]').forEach(b=>b.addEventListener('click',()=>{if(!busy){resetEditors();$(b.dataset.workClose==='period'?'workScheduleNew':'workShiftAdd').focus();}}));
  periodForm.addEventListener('submit',e=>{
   e.preventDefault();const a=available();if(!a||busy)return;
   const prev=a.find(p=>p.id===periodEdit);
   const v={id:prev?.id||crypto.randomUUID(),start:pF.start.value,end:pF.end.value,rate:readMoney(pF.rate.value),takeHome:readMoney(pF.takeHome.value),deposit:readMoney(pF.deposit.value),shifts:prev?.shifts||[]};
   if(!core.period(v)){text('Check the dates and amounts. Pay periods can cover up to 62 days.');return;}
   if(v.shifts.some(s=>!core.shift(s,v))){text('These dates would leave a saved shift outside its period. Move or remove that shift first.');return;}
   if(a.some(p=>p.id!==v.id&&p.start<=v.end&&v.start<=p.end)){text('That overlaps a saved pay period. Open the existing period instead.');return;}
   if(!prev&&a.length>=core.limits.periods){text('The schedule has reached its 26-period limit. No data was replaced.');return;}
   persist(a.filter(p=>p.id!==v.id).concat(v),v.id,'workScheduleNew');
  });
  shiftForm.addEventListener('submit',e=>{
   e.preventDefault();const a=available(),p=current(a);if(!p||busy)return;
   const v={id:shiftEdit||crypto.randomUUID(),date:sF.date.value,start:sF.start.value,end:sF.end.value,breakMinutes:int(sF.breakMinutes.value),status:sF.status.value};
   if(!core.shift(v,p)){text('Check the shift date, same-day times, and break length.');return;}
   if(p.shifts.some(s=>core.overlaps(v,s))){text('That shift overlaps another entry in this period.');return;}
   if(!shiftEdit&&p.shifts.length>=core.limits.shifts){text('This period already has 64 shifts. No data was replaced.');return;}
   persist(a.map(x=>x.id===p.id?{...p,shifts:p.shifts.filter(s=>s.id!==v.id).concat(v)}:x),p.id,'workShiftAdd');
  });
  remove.addEventListener('click',()=>{
   const a=available(),p=current(a);if(!p||busy||!shiftEdit||!confirm('Remove this shift from the private work schedule?'))return;
   persist(a.map(x=>x.id===p.id?{...p,shifts:p.shifts.filter(s=>s.id!==shiftEdit)}:x),p.id,'workShiftAdd');
  });
  function clear(){epoch++;selection='';busy=false;ready.hidden=true;ready.removeAttribute('aria-busy');rows.replaceChildren();list.replaceChildren();
   for(const id of ['workHoursDone','workHoursUpcoming','workPayWorked','workPayProjected','workPayNet','workPayDeposit'])$(id).textContent='';
   resetEditors();syncBusy();text('Loading your private schedule…');}
  return {render,clear,unavailable(){clear();text('Couldn’t load the private work schedule. Reopen Studio or reload your private workspace.');}};
 }});
})();
