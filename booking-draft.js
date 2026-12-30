"use strict";
(()=>{
 const $=id=>document.getElementById(id), form=()=> $("booking-form"), fields=["service","event_type","event_date","event_date_end","event_time","timezone","event_location","event_address","message","pinterest"];
 const mimeExt={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/heic":"heic","image/heif":"heif"};
 const fileMime=f=>f.type||({"jpg":"image/jpeg","jpeg":"image/jpeg","png":"image/png","webp":"image/webp","heic":"image/heic","heif":"image/heif"})[String(f.name).split(".").pop().toLowerCase()];
 let db=null,owner=null,revision=null,stored=[],pending=[],removed=[],dirty=false,epoch=0,timer=null,job=null,submitting=false,discarding=false,loading=false,enabled=false,accessLocked=false,changed=0;
 const cloud=()=>window.MonseAPI?.cloudflareClient===true;
 const edge=(method,account,data={})=>window.MonseAPI.account('/booking-draft',method,{...data,account});
 const referencesEnabled=()=>{if($("bookingReferences"))$("bookingReferences").disabled=cloud();};
 const take=r=>{if(r.error)throw Error(r.error.message||"Draft request failed");return r.data;};
 const say=(txt,error=false)=>{const el=$("bookingDraftStatus");if(el){el.textContent=txt;el.classList.toggle("is-error",error);}};
 const toggle=state=>{for(const id of ["bookingSaveDraft","bookingSaveExit","bookingDiscardDraft"])if($(id))$(id).disabled=!state;};
 const field=k=>form()?.elements.namedItem(k);
 function snapshot(){return Object.fromEntries(fields.map(k=>[k,String(field(k)?.value||"")]));}
 function validPath(r){return r&&typeof r.path==="string"&&r.path.startsWith(owner+"/")&&/^[0-9a-f-]{36}\.(jpg|png|webp|heic|heif)$/.test(r.path.slice(owner.length+1))&&typeof r.name==="string"&&r.name.length<=200&&mimeExt[r.mime]&&Number.isInteger(r.bytes)&&r.bytes>0&&r.bytes<=10485760;}
 function referenceList(){
  const list=$("bookingSavedReferences");if(!list)return;list.replaceChildren();
  for(const item of [...stored,...pending]){const row=document.createElement("div");row.className="booking-draft-image";const label=document.createElement("span");label.textContent=item.name+(stored.includes(item)?" · saved":" · waiting to save");const remove=document.createElement("button");remove.type="button";remove.className="secondary";remove.textContent="Remove";remove.disabled=!enabled||discarding||submitting||!!job;remove.onclick=()=>{if(job||submitting||discarding)return;if(stored.includes(item)){stored=stored.filter(x=>x!==item);removed.push(item.path);}else pending=pending.filter(x=>x!==item);referenceList();mark();};row.append(label,remove);list.append(row);}
  if($("bookingReferenceSummary"))$("bookingReferenceSummary").textContent=cloud()?"Photo attachments are not available yet. You can still save and submit your text request.":(stored.length+pending.length)?(stored.length+pending.length)+" image(s) attached to this draft.":"No images selected.";
 }
 async function verify(p,client=db){
  if(cloud()){const r=await window.MonseAPI.account('/session');if(r?.authenticated!==true||r.profile?.id!==p)throw Object.assign(Error("Please sign in again to save this draft."),{status:401});return r.profile;}
  const result=await client.auth.getUser();const u=take(result).user;if(!u?.email_confirmed_at||u.id!==p)throw Error("Please sign in again to save this draft.");return u;}
 function mark(){if(!enabled||loading||submitting||discarding)return;dirty=true;changed++;clearTimeout(timer);say("Saving draft…");timer=setTimeout(()=>void save().catch(()=>{}),700);}
 function restore(payload){for(const k of fields){let el=field(k);if(el&&typeof payload?.[k]==="string")el.value=payload[k];}document.dispatchEvent(new CustomEvent("monse:restore-booking-draft",{detail:{time:String(payload?.event_time||"")}}));if($("bookingAcknowledgment"))$("bookingAcknowledgment").checked=false;if($("updateEmailPreferences"))$("updateEmailPreferences").checked=false;}
 async function initialize(profile){
  if(!$("bookingDraftBar"))return;
  if(cloud()&&$("bookingReferenceSummary"))$("bookingReferenceSummary").textContent="Photo attachments are not available yet. You can still save and submit your text request.";
  loading=true;enabled=false;accessLocked=false;toggle(false);say("Checking for a saved draft…");const current=++epoch;
  try{
   const client=cloud()?null:await window.MonseAPI.deliveryClient();if(current!==epoch)return false;
   db=client;
   client?.auth.onAuthStateChange((event,session)=>{if(current===epoch&&(event==="SIGNED_OUT"||session?.user?.id&&session.user.id!==profile.id))lock(true);});
   try{await verify(profile.id,client);}catch{if(current===epoch)lock(true);return false;}
   if(current!==epoch)return false;
   owner=profile.id;
   const row=cloud()?(await edge('GET',owner)).draft:take(await client.from("client_booking_drafts").select("payload,references_list,revision,updated_at").eq("account_id",owner).maybeSingle());if(current!==epoch)return false;
   revision=(cloud()?row?.version:row?.revision)??null;stored=(Array.isArray(row?.references_list)?row.references_list:[]).filter(validPath);pending=[];removed=[];dirty=false;
   if(row){restore(row.payload);say("Draft restored. Your request has not been submitted. Review and confirm it when ready.");}else say("Your progress saves privately to your account. You can return later.");
   enabled=true;toggle(true);referencesEnabled();referenceList();
   return true;
  }catch(e){
   if(current!==epoch)return false;
   say("Saved drafts are unavailable right now. You can still submit this booking. "+e.message,true);referencesEnabled();return true;
  }finally{if(current===epoch)loading=false;}
 }
 async function save(){
  clearTimeout(timer);if(!enabled||submitting||discarding)return;if(job)return job;if(!dirty)return;
  const current=epoch,uid=owner,client=db,stamp=changed,body=snapshot(),selected=[...pending],base=[...stored],deletes=[...removed];const uploaded=[];let writeAttempted=false;
  toggle(false);referenceList();
  job=(async()=>{
   try{
    await verify(uid,client);
    if(current!==epoch)throw Error("Account changed.");
    for(const f of selected){const mime=fileMime(f),path=uid+"/"+crypto.randomUUID()+"."+mimeExt[mime];take(await client.storage.from("booking-drafts").upload(path,f,{contentType:mime,upsert:false}));uploaded.push({path,name:f.name.slice(0,200),mime,bytes:f.size});if(current!==epoch)throw Error("Account changed.");}
    if(current!==epoch)throw Error("Account changed.");
    const next=[...base,...uploaded];const row={payload:body,references_list:next};
    let result;writeAttempted=true;
    if(cloud()){const saved=await edge('PUT',uid,{version:revision,payload:body});result={revision:saved.version};}
    else if(revision===null)result=take(await client.from("client_booking_drafts").insert({account_id:uid,...row}).select("revision,updated_at").single());
    else result=take(await client.from("client_booking_drafts").update(row).eq("account_id",uid).eq("revision",revision).select("revision,updated_at").maybeSingle());
    if(!result)throw Error("This draft was changed on another device. Refresh before editing.");
    if(current!==epoch)return;
    revision=result.revision;stored=next;pending=pending.filter(f=>!selected.includes(f));removed=removed.filter(p=>!deletes.includes(p));dirty=changed!==stamp;
    if(deletes.length)await client.storage.from("booking-drafts").remove(deletes);
    if(current!==epoch)return;
    say(dirty?"Saving latest changes…":"Draft saved privately. You can return anytime.");
   }catch(e){if(cloud()&&e.status===401&&current===epoch){lock(true);throw e;}if(!writeAttempted&&uploaded.length&&current===epoch)try{await client.storage.from("booking-drafts").remove(uploaded.map(x=>x.path));}catch{}if(current===epoch){dirty=true;say("Draft could not be saved. "+e.message,true);}throw e;}
   finally{if(current===epoch){job=null;toggle(enabled&&!discarding&&!submitting);referenceList();if(dirty&&changed!==stamp&&!submitting&&!discarding)timer=setTimeout(()=>void save().catch(()=>{}),700);}}
  })();
  return job;
 }
 async function beforeSubmit(inquiry){
  if(accessLocked)throw Error("Sign in again before submitting this booking.");
  if(discarding)throw Error("Wait for the draft discard to finish before submitting.");
  if(!enabled)return inquiry.reference_files||[];
  const current=epoch,uid=owner,client=db;
  const requireCurrent=()=>{if(current!==epoch||accessLocked)throw Error("Sign in again before submitting this booking.");};
  clearTimeout(timer);submitting=true;toggle(false);if($("bookingReferences"))$("bookingReferences").disabled=true;referenceList();
  try{
   if(job)await job;requireCurrent();
   await verify(uid,client);requireCurrent();
   const files=[];
   if(cloud())return files;
   for(const r of stored){
    if(!validPath(r))throw Error("Invalid saved inspiration file.");
    const blob=take(await client.storage.from("booking-drafts").download(r.path));requireCurrent();
    files.push(new File([blob],r.name,{type:r.mime}));
   }
   files.push(...pending);if(files.length>10)throw Error("Choose up to 10 images.");return files;
  }catch(e){if(current===epoch){if(cloud()&&e.status===401)lock(true);else resumeAfterError();}throw e;}
 }
 async function finishSubmit(){
  clearTimeout(timer);if(!enabled)return;
  const current=epoch,uid=owner,client=db,files=[...stored.map(x=>x.path),...removed];submitting=true;let cleared=false;
  try{
   if(revision!==null){const resp=cloud()?await edge('DELETE',uid,{version:revision}):take(await client.from("client_booking_drafts").delete().eq("account_id",uid).eq("revision",revision).select("account_id").maybeSingle());if(!resp)throw Error("Saved draft was updated elsewhere. It was not discarded.");}
   if(current!==epoch)return;
   if(files.length)await client.storage.from("booking-drafts").remove(files);
   if(current!==epoch)return;
   revision=null;stored=[];pending=[];removed=[];dirty=false;cleared=true;say("Request submitted. Your unfinished draft was cleared.");
  }catch(e){if(current===epoch)say("Your booking was submitted, but the old draft could not be cleared. Do not submit it again.",true);}
  finally{if(current===epoch){enabled=cleared;submitting=false;toggle(cleared);referencesEnabled();referenceList();}}
 }
 function resumeAfterError(){if(!enabled||discarding)return;submitting=false;toggle(true);referencesEnabled();referenceList();if(dirty)mark();}
 async function discard(){
  if(!enabled||submitting||discarding||!confirm("Discard your saved booking draft and inspiration photos?"))return;
  clearTimeout(timer);const current=epoch,uid=owner,client=db;
  discarding=true;form().inert=true;toggle(false);referenceList();say("Discarding draft…");
  try{
   if(job)await job;
   if(current!==epoch)return;
   await verify(uid,client);
   if(current!==epoch)return;
   if(revision!==null){
    const result=cloud()?await edge('DELETE',uid,{version:revision}):take(await client.from("client_booking_drafts").delete().eq("account_id",uid).eq("revision",revision).select("account_id").maybeSingle());
    if(!result)throw Error("The draft changed elsewhere. Reload before discarding.");
   }
   if(current!==epoch)return;
   const paths=[...stored.map(x=>x.path),...removed];
   revision=null;stored=[];pending=[];removed=[];dirty=false;form().reset();referenceList();
   let cleanupFailed=false;
   if(paths.length)try{take(await client.storage.from("booking-drafts").remove(paths));}catch{cleanupFailed=true;}
   if(current===epoch)say(cleanupFailed?"Draft discarded, but some private image copies could not be removed.":"Draft discarded.",cleanupFailed);
  }catch(e){if(cloud()&&e.status===401&&current===epoch)lock(true);else if(current===epoch)say("Draft was not discarded. Your entries are still here. "+e.message,true);}
  finally{if(current===epoch){discarding=false;form().inert=false;toggle(enabled);referenceList();}}
 }
 function lock(notify=false){
  clearTimeout(timer);epoch++;enabled=false;accessLocked=true;loading=false;owner=null;revision=null;db=null;job=null;
  stored=[];pending=[];removed=[];dirty=false;submitting=false;discarding=false;toggle(false);
  if(form()){form().inert=false;form().reset();}
  if($("bookingReferences"))$("bookingReferences").disabled=true;
  say("Sign in to continue. Saved progress stays in your account.");referenceList();
  if(notify)document.dispatchEvent(new Event("monse:booking-draft-locked"));
 }
 document.addEventListener("DOMContentLoaded",()=>{
  if(!form()||!$("bookingDraftBar"))return;
  toggle(false);form().addEventListener("input",e=>{if(fields.includes(e.target.name))mark();});form().addEventListener("change",e=>{if(fields.includes(e.target.name))mark();});
  $("bookingReferences")?.addEventListener("change",e=>{if(cloud()){e.target.value="";return;}if(!enabled){if($("bookingReferenceSummary"))$("bookingReferenceSummary").textContent=e.target.files.length+" image(s) selected; draft saving unavailable.";return;}const files=Array.from(e.target.files||[]);if(stored.length+pending.length+files.length>10||files.some(f=>!mimeExt[fileMime(f)]||!f.size||f.size>10485760)){e.target.value="";say("Choose up to ten supported photos, each up to 10 MB.",true);return;}pending.push(...files);e.target.value="";referenceList();mark();});
  $("bookingSaveDraft").onclick=async()=>{try{await save();}catch{}};
  $("bookingSaveExit").onclick=async()=>{try{if(job)await job;await save();if(dirty||job)throw Error("Still saving. Please wait and retry.");location.href="dashboard.html";}catch(e){say(e.message,true);}};
  $("bookingDiscardDraft").onclick=()=>discard();
  addEventListener("beforeunload",e=>{if(enabled&&dirty&&!submitting){e.preventDefault();e.returnValue="";}});
  addEventListener("pagehide",()=>lock());
  document.addEventListener("visibilitychange",()=>{if(!cloud()||document.visibilityState!=="visible"||!enabled)return;const active=epoch;void verify(owner).catch(e=>{if(e.status===401&&active===epoch)lock(true);});});
 });
 window.MonseBookingDraft=Object.freeze({initialize,lock,beforeSubmit,finishSubmit,resumeAfterError});
})();
