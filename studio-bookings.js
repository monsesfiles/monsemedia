"use strict";
(()=>{
 const $=id=>document.getElementById(id), projects=$('project'),form=$('form'),fields=$('fields'),details=$('details'),cancel=$('cancel');
 const report=(msg,failed=false)=>{const status=$('status');status.textContent=msg;status.classList.toggle('error',failed);};
 const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o;};
 let revision=null,writable=false,busy=false,alive=true,epoch=0;
 function clear(){epoch++;revision=null;writable=false;details.hidden=true;fields.disabled=true;cancel.hidden=true;form.reset();$('sessionSummary').textContent='';}
 async function send(data){
  const r=await fetch('/api/studio-bookings',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const out=await r.json().catch(()=>null);
  if(!r.ok||out?.ok!==true)throw Object.assign(Error(out?.error||'Unable to reach Studio sessions.'),{status:r.status});
  return out;
 }
 function fail(e){if(e.status===401){clear();projects.replaceChildren(option('','Sign in to Studio'));projects.disabled=true;}report(e.message,true);}
 async function load(id){
  clear();if(!id||!alive)return;
  const at=epoch;report('Loading session…');
  try{
   const data=await send({action:'read',project:id});
   if(!alive||at!==epoch||projects.value!==id)return;
   const a=data.appointment,f=form.elements;
   revision=data.revision;writable=data.writable===true&&!data.needsPlan;
   if(a){f.date.value=a.date||'';f.time.value=(a.time||'').slice(0,5);f.timezone.value=a.timezone||'America/Chicago';f.location.value=a.location||'';}
   $('sessionSummary').textContent=a?.status==='confirmed'?'Confirmed: '+[a.date,a.time,a.timezone,a.location].filter(Boolean).join(' · '):a?.status==='cancelled'?'The previous session was cancelled.':'No matching confirmed session.';
   cancel.hidden=a?.status!=='confirmed';
   details.hidden=false;fields.disabled=!writable;
   report(data.writable!==true?'Read-only review. Appointment and payment cutover has not been verified.':data.needsPlan?'Set a project plan and deposit in Project ledger first.':'Session loaded.');
  }catch(e){if(alive&&at===epoch)fail(e);}
 }
 async function change(action,extra){
  const project=projects.value,at=epoch;
  if(!alive||busy||!writable||!project)return;
  busy=true;projects.disabled=true;fields.disabled=true;
  try{
   await send({action,project,revision,confirm:true,...extra});
   if(!alive||at!==epoch)return;
   await load(project);
   if(alive&&projects.value===project&&!details.hidden)report(action==='cancel'?'Session cancelled. No notice was sent.':'Session confirmed. No notice was sent.');
  }catch(e){if(alive&&at===epoch)fail(e);}
  finally{busy=false;if(alive&&projects.options.length>1){projects.disabled=false;fields.disabled=!writable;}}
 }
 projects.onchange=()=>void load(projects.value);
 form.onsubmit=event=>{
  event.preventDefault();if(!writable||busy||!confirm('Confirm this session after checking the date, time, and location? No notice will be sent.'))return;
  const f=form.elements;
  void change('schedule',{date:f.date.value,time:f.time.value,timezone:f.timezone.value.trim(),location:f.location.value.trim()});
 };
 cancel.onclick=()=>{if(writable&&!busy&&confirm('Cancel just this session? This does not cancel the inquiry, issue a refund, or send a notice.'))void change('cancel',{});};
 addEventListener('pagehide',()=>{alive=false;clear();projects.replaceChildren(option('','Choose a project'));projects.disabled=true;});
 addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 send({action:'list'}).then(out=>{
  if(!alive)return;
  for(const p of out.projects)projects.append(option(p.id,[p.client,p.service].filter(Boolean).join(' · ')||'Untitled project'));
  projects.disabled=projects.options.length<2;report(projects.disabled?'No recovered projects found.':'Choose a project to review.');
 }).catch(e=>{if(alive)fail(e);});
})();
