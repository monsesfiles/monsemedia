"use strict";
(()=>{
 const $=id=>document.getElementById(id), route=(native)=>window.MonseStudioBookings.route(native,()=>{throw Error('Native booking is not active. Use the existing Studio projects for legacy appointments.');});
 const select=$('bookingProject'), form=$('bookingForm'), fields=$('bookingFieldset'), cancelSession=$('bookingCancelSession'), cancelInquiry=$('bookingCancelInquiry');
 const make=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
 const report=(text,error=false)=>{$('bookingStatus').textContent=text;$('bookingStatus').classList.toggle('error',error);};
 let alive=true,busy=false,records=new Map();
 const visible=()=>records.get(select.value);
 function paint(){
  const p=visible(),a=p?.appointment,f=form.elements;
  $('bookingFields').hidden=!p;
  if(!p)return;
  form.reset();
  if(a){f.date.value=a.date||'';f.time.value=(a.time||'').slice(0,5);f.timezone.value=a.timezone||'America/Chicago';f.location.value=a.location||'';}
  fields.disabled=busy||!['pending','more_info','approved','signed'].includes(p.status);
  cancelSession.hidden=a?.status!=='confirmed';cancelSession.disabled=busy;
  cancelInquiry.hidden=Boolean(a&&a.status!=='cancelled')||!['pending','more_info','approved'].includes(p.status);cancelInquiry.disabled=busy;
  $('bookingSummary').textContent=a?.status==='confirmed'?'Confirmed: '+[a.date,a.time,a.timezone,a.location].filter(Boolean).join(' · '):a?.status==='cancelled'?'Previous session cancelled.':'No confirmed session.';
 }
 async function load(preferred){
  const d=await route(call=>call({action:'owner-list'}));if(!alive)return;
  records=new Map(d.projects.map(x=>[x.id,x]));select.replaceChildren(make('','Choose a project'));
  for(const p of records.values())select.append(make(p.id,[p.name,p.service,p.event_type].filter(Boolean).join(' · ')||'Untitled project'));
  if(records.has(preferred))select.value=preferred;
  $('bookingArea').hidden=false;paint();
 }
 async function change(action,data={}){
  const p=visible();if(!alive||busy||!p)return;
  busy=true;select.disabled=true;fields.disabled=true;cancelSession.disabled=true;cancelInquiry.disabled=true;
  try{
   await route(call=>call({action,project:p.id,confirm:true,...data}));
   if(!alive)return;
   await load(p.id);report(action==='schedule'?'Session confirmed. No notice was sent.':action==='cancel-inquiry'?'Inquiry cancelled. Records retained.':'Session cancelled. No notice was sent.');
  }catch(e){if(alive)report(e.message,true);}
  finally{busy=false;if(alive){select.disabled=false;fields.disabled=!['pending','more_info','approved','signed'].includes(visible()?.status);cancelSession.disabled=false;cancelInquiry.disabled=false;}}
 }
 select.onchange=paint;
 form.onsubmit=e=>{
  e.preventDefault();if(!visible()||busy)return;
  const f=form.elements,date=f.date.value,time=f.time.value,timezone=f.timezone.value.trim(),location=f.location.value.trim();
  const starts_at=window.MonseStudioBookings.startAt(date,time,timezone);
  if(!starts_at)return report('Choose a valid local time that is not repeated or skipped by a clock change.',true);
  if(!confirm('Confirm this date, time, and location? No message will be sent.'))return;
  void change('schedule',{date,time,timezone,location,starts_at,expected_revision:visible().appointment?.revision??null});
 };
 cancelSession.onclick=()=>{if(visible()?.appointment?.status==='confirmed'&&confirm('Cancel this session only? No refund or notification will be sent.'))void change('cancel-session',{expected_revision:visible().appointment.revision});};
 cancelInquiry.onclick=()=>{if(visible()&&confirm('Cancel this unsigned inquiry and revoke its native invitation? This keeps payment history and sends no notice.'))void change('cancel-inquiry');};
 addEventListener('pagehide',()=>{alive=false;records.clear();select.replaceChildren();form.reset();$('bookingArea').hidden=true;});
 addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 load(new URLSearchParams(location.search).get('project')).then(()=>{if(alive)report('Choose a project to review.');}).catch(e=>{if(alive)report(e.message,true);});
})();
