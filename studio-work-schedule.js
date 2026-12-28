/* Owner-only work shifts; deliberately separate from public booking availability. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),w=$('workspace'),form=$('studioWorkShiftForm'),core=window.MonseActionCore;
  if(!w||!form||!core)return;
  const mode=$('workShiftMode'),weekday=$('workShiftWeekday'),date=$('workShiftDate'),off=$('workShiftOff'),start=$('workShiftStart'),end=$('workShiftEnd'),status=$('workShiftStatus'),list=$('workShiftList'),save=$('workShiftSave'),remove=$('workShiftRemove');
  const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'],table='studio_owner_work_shifts',cols='id,weekday,shift_date,start_time,end_time,day_off';
  const take=r=>{if(r.error)throw Error('Work schedule unavailable. Check your private Studio connection.');return r.data;};
  let rows=null,ownerId=null,epoch=0,busy=false;
  const E=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n;};
  const dateMode=()=>mode.value==='date';
  const current=()=>rows?.find(r=>dateMode()?r.shift_date===date.value:r.weekday===Number(weekday.value)&&!r.shift_date);
  function enabled(){
    $('workShiftWeeklyWrap').hidden=dateMode();$('workShiftDateWrap').hidden=!dateMode();$('workShiftOffWrap').hidden=!dateMode();
    weekday.disabled=dateMode()||busy;date.disabled=!dateMode()||busy;date.required=dateMode();off.disabled=!dateMode()||busy;
    start.disabled=busy||(dateMode()&&off.checked);end.disabled=start.disabled;start.required=!start.disabled;end.required=!end.disabled;
    mode.disabled=busy;save.disabled=busy||rows===null;remove.disabled=busy||!current();
  }
  function emit(){window.dispatchEvent(new Event('monse-work-shifts-updated'));}
  function repaint(){
    list.replaceChildren();
    if(rows===null){enabled();return;}
    const sorted=[...rows].sort((a,b)=>a.shift_date&&b.shift_date?a.shift_date.localeCompare(b.shift_date):a.shift_date?1:b.shift_date?-1:a.weekday-b.weekday);
    const visible=sorted.filter(r=>!r.shift_date||r.shift_date>=core.today()).slice(0,24);
    for(const r of visible){const p=E('p',(r.shift_date||days[r.weekday])+' · '+(r.day_off?'Day off':core.formatTime(r.start_time)+' – '+core.formatTime(r.end_time)+' CT'));const b=E('button','Edit');b.type='button';b.className='admin-button-outline';b.disabled=busy;b.addEventListener('click',()=>{mode.value=r.shift_date?'date':'weekly';if(r.shift_date)date.value=r.shift_date;else weekday.value=String(r.weekday);loadFields();});p.append(' ',b);list.append(p);}
    if(!visible.length)list.append(E('p','No upcoming private work shifts saved.'));
    if(sorted.filter(r=>!r.shift_date||r.shift_date>=core.today()).length>visible.length)list.append(E('p','More scheduled dates are saved. Choose a date above to edit one.'));
    enabled();
  }
  function loadFields(){const r=current();off.checked=!!r?.day_off;start.value=core.time(r?.start_time)||'12:00';end.value=core.time(r?.end_time)||'22:00';enabled();}
  async function admin(){
    const s=await window.MonseAPI.deliveryClient(),u=take(await s.auth.getUser())?.user;
    if(!u?.email_confirmed_at||u.is_anonymous||!take(await s.from('studio_admins').select('user_id').eq('user_id',u.id).maybeSingle())||w.hidden)throw Error('Verified Studio sign-in required.');
    return {s,id:u.id};
  }
  async function load(message='Work schedule loaded.'){
    const run=++epoch;busy=true;enabled();
    try{
      const {s,id}=await admin(),records=[];
      for(let offset=0;;offset+=200){const page=take(await s.from(table).select(cols).eq('owner_id',id).order('id').range(offset,offset+199));records.push(...page);if(page.length<200)break;if(records.length>=2500)throw Error('Too many saved shifts.');}
      if(run!==epoch||w.hidden)return;
      ownerId=id;rows=records;status.textContent=message;loadFields();
    }catch{if(run===epoch&&!w.hidden){ownerId=null;rows=null;status.textContent='Private work shifts are unavailable. No availability changes were made.';}}
    finally{if(run===epoch){busy=false;repaint();emit();}}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||rows===null||w.hidden||!form.reportValidity())return;
    const dateSpecific=dateMode(),dayOff=dateSpecific&&off.checked,a=core.time(start.value),b=core.time(end.value);
    if((dateSpecific&&!core.validDay(date.value))||(!dateSpecific&&(!Number.isInteger(Number(weekday.value))||Number(weekday.value)<0||Number(weekday.value)>6))||(!dayOff&&(!a||!b||a>=b))){status.textContent='Choose a valid date or weekday and an end time after the start time.';return;}
    const previous=current(),pending={start_time:dayOff?null:a,end_time:dayOff?null:b,day_off:dayOff},run=epoch;
    busy=true;repaint();status.textContent='Saving private work shift…';
    try{
      const {s,id}=await admin();if(id!==ownerId||run!==epoch||w.hidden)throw Error('Studio session changed.');
      const result=previous?await s.from(table).update(pending).eq('owner_id',id).eq('id',previous.id).select('id').single():await s.from(table).insert({...pending,weekday:dateSpecific?null:Number(weekday.value),shift_date:dateSpecific?date.value:null}).select('id').single();
      take(result);if(run===epoch&&!w.hidden)await load('Work shift saved. Both month calendars have been updated. Client booking hours were not changed.');
    }catch{if(run===epoch&&!w.hidden){status.textContent='Could not save work shift. Refresh the Studio and try again.';busy=false;repaint();}}
  });
  remove.addEventListener('click',async()=>{
    const previous=current();if(busy||!previous||w.hidden)return;
    const run=epoch;busy=true;repaint();
    try{const {s,id}=await admin();if(id!==ownerId||run!==epoch||w.hidden)throw Error('Studio session changed.');take(await s.from(table).delete().eq('owner_id',id).eq('id',previous.id).select('id').single());if(run===epoch&&!w.hidden)await load('Work rule removed. Calendar updated.');}
    catch{if(run===epoch&&!w.hidden){status.textContent='Could not remove work rule. Refresh and try again.';busy=false;repaint();}}
  });
  for(const x of [mode,weekday,date])x.addEventListener('change',loadFields);off.addEventListener('change',enabled);
  date.value=core.today();enabled();
  window.MonseWorkSchedule=Object.freeze({forDay:d=>core.workForDay(w.hidden?null:rows,d)});
  new MutationObserver(()=>{if(w.hidden){epoch++;rows=null;ownerId=null;busy=false;list.replaceChildren();status.textContent='';loadFields();emit();}else void load();}).observe(w,{attributes:true,attributeFilter:['hidden']});
  $('studioAvailability')?.addEventListener('toggle',()=>{if(!w.hidden&&!busy&&rows===null)void load();});
  if(!w.hidden)void load();
})();
