"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const E=(tag,content)=>{const n=document.createElement(tag);if(content!=null)n.textContent=content;return n;};
 const status=(id,msg,error=false)=>{const el=$(id);el.textContent=msg;el.classList.toggle("error",error);};
 async function send(data){const r=await fetch("/api/client-records",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const x=await r.json().catch(()=>null);if(!r.ok||!x?.ok)throw Object.assign(new Error(x?.error||"Service unavailable. Please try again."),{status:r.status});return x;}
 const active=$("activateClient");
 if(active){
  const issued=$("issuedAccessKey"),key=$("newAccessKey"),reveal=$("revealAccessKey"),copy=$("copyAccessKey");
  const codeStep=$("accessStepCode"),keyStep=$("accessStepKey"),help=$("activationHelp");
  let live=true,busy=false;
  if(location.hash==="#activationHelp")help.open=true;
  const showKey=value=>{
   key.type=value?"text":"password";
   reveal.textContent=value?"Hide password":"Show password";
   reveal.setAttribute("aria-pressed",String(value));
  };
  window.addEventListener("pagehide",()=>{
   live=false;key.value="";showKey(false);issued.hidden=true;active.reset();status("accessStatus","");
  });
  window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
  reveal.onclick=()=>{if(live&&key.value&&!issued.hidden)showKey(key.type==="password");};
  copy.onclick=async()=>{
   if(!live||!key.value||issued.hidden)return;
   try{
    await navigator.clipboard.writeText(key.value);
    if(live)status("accessStatus","Copied. Save it in your password manager before you leave.");
   }catch{if(live)status("accessStatus","Couldn’t copy automatically. Show the password to copy it yourself.",true);}
  };
  active.addEventListener("submit",async e=>{
   e.preventDefault();if(busy||!live||active.hidden)return;
   const f=new FormData(active),b=active.querySelector("button[type=submit]"),code=String(f.get("code")).trim().toLowerCase();
   if(!/^[a-f0-9]{64}$/.test(code)){status("accessStatus","Paste the full one-time code from Monse.",true);active.elements.code.focus();return;}
   busy=true;b.disabled=true;status("accessStatus","Checking your one-time code…");
   try{
    const result=await send({action:"activate",email:f.get("email"),code});
    if(!live)return;
    if(typeof result.accessKey!=="string"||!/^[a-f0-9]{64}$/.test(result.accessKey)){
     help.open=true;status("accessStatus","Your new password couldn’t be displayed. Ask Monse for a fresh activation code.",true);return;
    }
    active.reset();active.hidden=true;showKey(false);key.value=result.accessKey;issued.hidden=false;
    codeStep.removeAttribute("aria-current");keyStep.setAttribute("aria-current","step");
    status("accessStatus","Access activated. Save your password before leaving.");$("issuedAccessHeading").focus();
   }catch(err){
    if(!live)return;
    if(err.status===400){help.open=true;status("accessStatus","That code didn’t work. Check your email and code, or ask Monse for a fresh one.",true);}
    else if(err.status===429)status("accessStatus","Too many attempts. Wait ten minutes before trying again.",true);
    else status("accessStatus","Activation is temporarily unavailable. Try again before requesting a new code.",true);
   }finally{if(live){active.elements.code.value="";b.disabled=false;busy=false;}}
  });return;
 }
 const workspace=$("recordsWorkspace");if(!workspace)return;
 let alive=true,epoch=0,pendingProjectId=null;
 function clear(){epoch++;workspace.hidden=true;for(const id of ["accountCards","projectCards","galleryCards"])$(id).replaceChildren();$("recordCounts").textContent="";$("addClient").reset();$("newProject")?.reset();$("newProjectAccount")?.replaceChildren();pendingProjectId=null;}
 window.addEventListener("pagehide",()=>{alive=false;clear();});window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
 function card(title){const a=E("article");a.className="records-card";a.append(E("h3",title));return a;}
 function btn(text,fn){const b=E("button",text);b.type="button";b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){if(e.status===401)clear();status("recordsStatus",e.message,true);}finally{b.disabled=false;}};return b;}
 const termsLabels={quote:"Quote and payment terms",duration:"Coverage / duration",deliverables:"Deliverables and scope",turnaround:"Delivery timeframe",cancellation:"Cancellation and rescheduling",usage_rights:"Usage rights and privacy"};
 function contractControls(box,p,accounts){
  const r=p.record,a=accounts.find(x=>x.id===p.owner_id&&!x.disabled);
  if(a&&(r.signed_at||r.status==="approved")&&(r.contract_text||r.signature_contract_text)){
   const controls=E("div");controls.className="agreement-actions";
   controls.append(btn("Copy private agreement link",async()=>{
    const link=new URL("/client.html",location.origin);link.searchParams.set("project",p.id);link.hash="contractSection";
    await navigator.clipboard.writeText(link.href);
    status("recordsStatus","Contract link copied. "+(a.active?"The client can sign in with their existing password.":"Set the client’s password first."));
   }));
   if(r.signed_at)controls.append(btn("Download signed PDF",()=>window.MonseAgreement.download(r)));
   box.append(controls);
   if(!a.active)box.append(E("p","Client has not activated their account yet. Use Client access to set their password. The project link alone never grants access."));
  }
  if(!a||!p.contractEditable){
   if(!r.signed_at&&!p.contractEditable)box.append(E("p","Recovered agreements may be viewed, but edits require migration verification."));
   return;
  }
  const details=E("details"),summary=E("summary",r.contract_text?"Revise unsigned agreement":"Prepare agreement"),form=E("form");
  details.className="agreement-editor";details.append(summary,form);
  form.append(E("p","Enter your reviewed terms. This does not record money received, confirm a booking, or send a notification."));
  const photoUsage=window.MonsePhotoUsage;
  const photoClause=photoUsage?.appliesTo(r.service)?photoUsage.clause(a.preferred_language):"";
  for(const [key,title] of Object.entries(termsLabels)){
   const label=E("label",title),field=E("textarea");field.name=key;field.required=true;field.maxLength=2000;field.rows=3;
   field.value=typeof r[key]==="string"?r[key]:"";
   if(key==="usage_rights"&&photoClause&&!r.contract_text&&!field.value.trim()){
    field.value=photoClause;
    label.append(E("small","Add the permitted uses, such as printing or sharing, alongside the AI-editing clause."));
   }
   label.append(field);form.append(label);
   if(key==="usage_rights"&&photoClause&&r.contract_text&&!field.value.includes(photoClause)){
    form.append(btn("Add AI-editing clause",()=>{
     if(field.value.includes(photoClause))return;
     const next=[field.value.trim(),photoClause].filter(Boolean).join("\n\n");
     if(next.length>field.maxLength)throw Error("Shorten the usage rights text before adding the AI-editing clause.");
     field.value=next;field.focus();
    }));
   }
  }
  const signature=E("label","Your full legal name (owner signature)"),name=E("input");name.type="text";name.name="ownerName";name.required=true;name.maxLength=120;name.autocomplete="name";signature.append(name);form.append(signature);
  const ack=E("label");ack.className="ack";const check=E("input");check.type="checkbox";check.required=true;ack.append(check,document.createTextNode("I reviewed these terms for "+a.email+" and intend my typed name to be my electronic signature. Share the agreement for their signature."));
  const approve=E("button","Sign & approve agreement");approve.type="submit";form.append(ack,approve);
  form.onsubmit=async e=>{
   e.preventDefault();if(!check.checked)return;
   const values=new FormData(form),terms=Object.fromEntries(Object.keys(termsLabels).map(k=>[k,values.get(k)]));
   approve.disabled=true;try{
    await send({action:"owner-contract-approve",project:p.id,revision:p.contractRevision,terms,ownerName:name.value,ownerSign:true,confirm:true});
    await refresh();status("recordsStatus","Agreement approved. Copy its private link from the project card.");
   }catch(err){if(err.status===401)clear();status("recordsStatus",err.message,true);}finally{approve.disabled=false;}
  };
  box.append(details);
 }
 let contactSheetJumpHandled=false;
 async function refresh(){
  const at=++epoch;const data=await send({action:"owner-list"});if(!alive||at!==epoch)return;
  const ac=$("accountCards"),pr=$("projectCards"),ga=$("galleryCards");ac.replaceChildren();pr.replaceChildren();ga.replaceChildren();
  const selection=$("newProjectAccount");if(selection){const current=selection.value,placeholder=E("option","Choose an existing verified client");placeholder.value="";selection.replaceChildren(placeholder);for(const a of data.accounts.filter(a=>!a.disabled&&(a.verified||!a.active))){const o=E("option",a.email);o.value=a.id;selection.append(o);}if(data.accounts.some(a=>a.id===current&&!a.disabled&&(a.verified||!a.active)))selection.value=current;}
  for(const a of data.accounts){
   const box=card([a.first_name,a.last_name].filter(Boolean).join(" ")||a.email);
   box.append(E("p",a.email),E("p",a.disabled?"Disabled":a.active?(a.verified?"Password configured":"Verification pending — private access blocked"):"Password not configured"));
   if(!a.disabled){
    const details=E("details"),form=E("form");
    details.append(E("summary",a.active?"Reset password":"Set password"),form);
    const password=E("input"),repeat=E("input"),l1=E("label","New password (12–128 characters)"),l2=E("label","Confirm password");
    for(const f of [password,repeat]){f.type="password";f.autocomplete="new-password";f.minLength=12;f.maxLength=128;f.required=true;}
    l1.append(password);l2.append(repeat);
    const ack=E("label"),check=E("input");ack.className="ack";check.type="checkbox";check.required=true;ack.append(check,document.createTextNode("I independently verified the identity of this client and will provide the password privately. This will invalidate their old credentials."));
    const submit=E("button","Save password");submit.type="submit";form.append(l1,l2,ack,submit);
    form.onsubmit=async ev=>{ev.preventDefault();if(!form.reportValidity()||password.value!==repeat.value){status("recordsStatus","Enter matching passwords.",true);return;}
     submit.disabled=true;const next=password.value;password.value=repeat.value="";
     try{await send({action:"owner-set-password",id:a.id,password:next,confirm:true});await refresh();status("recordsStatus","Password saved. The client can sign in with email and password.");}
     catch(err){if(err.status===401)clear();status("recordsStatus",err.message,true);}finally{submit.disabled=false;}
    };
    box.append(details);
   }
   ac.append(box);
  }
  for(const p of data.projects){const r=p.record,box=card(r.service||r.event_type||"Project");if(/^[0-9a-f-]{36}$/i.test(p.id))box.id="record-project-"+p.id;box.append(E("p",[r.name,r.email,r.status].filter(Boolean).join(" · ")),E("p",r.event_date||"Date not confirmed"),E("p",r.message||"No inquiry message"));box.append(E("p",r.inquiry_origin==="studio"?"Started by Studio":r.inquiry_origin==="client"?"Started by client":"Inquiry origin not recorded"));if(r.cancelled_at)box.append(E("p","Cancelled by "+(r.cancelled_by==="studio"?"Studio":r.cancelled_by==="client"?"client":"unknown")+" · "+new Date(r.cancelled_at).toLocaleDateString()));const d=E("details");d.append(E("summary","Agreement and service details"),E("pre",[r.contract_text,r.signature_contract_text,r.signed_at?"Signed by "+r.signed_name+" on "+r.signed_at:"Not signed"].filter(Boolean).join("\n\n")));box.append(d);if(p.serviceContact){const saved=E("details");saved.append(E("summary","Recovered private service contact"));if(p.serviceContact.phone)saved.append(E("p","Phone: "+p.serviceContact.phone));if(p.serviceContact.privateNote)saved.append(E("pre",p.serviceContact.privateNote));saved.append(E("p","Historical record only. No old invitation was reactivated."));box.append(saved);}if(p.production){let plan=p.production;const money=v=>Number.isSafeInteger(v)?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(v/100):"Not set";box.append(E("p","Production: "+(plan.stage||"Not set")+" · Quote: "+money(plan.total_cents)+" · Deposit: "+money(plan.deposit_cents)));const paid=(p.payments||[]).filter(x=>!x.voided_at).reduce((sum,x)=>sum+(x.kind==="refund"?-1:1)*x.amount_cents,0);box.append(E("p",(p.paymentWritable?"Verified payment records: ":"Recovered payment snapshot: ")+(p.payments||[]).length+" · Net: "+money(paid)));}if(p.owner_id)box.append(E("p","Linked to "+(data.accounts.find(a=>a.id===p.owner_id)?.email||"a client account")));else{const sel=E("select");sel.setAttribute("aria-label","Verified owner of this project");const placeholder=E("option","Choose verified client");placeholder.value="";sel.append(placeholder);for(const a of data.accounts.filter(a=>!a.disabled&&(a.verified||!a.active))){const o=E("option",a.email);o.value=a.id;sel.append(o);}box.append(sel,btn("Link project to selected client",async()=>{const a=data.accounts.find(a=>a.id===sel.value);if(!a)throw Error("Select a verified client.");if(!confirm("Grant "+a.email+" access to this recovered project and private agreement?"))return;await send({action:"owner-link",project:p.id,id:a.id,confirm:true});await refresh();}));}if(p.canCancelInquiry)box.append(btn("Cancel uncommitted inquiry",async()=>{if(!confirm("Cancel this inquiry? No payment will be moved, and the record will be kept."))return;await send({action:"owner-cancel-inquiry",project:p.id,confirm:true});await refresh();status("recordsStatus","Inquiry cancelled. Its history is preserved.");}));contractControls(box,p,data.accounts);const ledger=E("a","Open project ledger");ledger.href="studio-ledger.html?project="+encodeURIComponent(p.id);box.append(ledger);pr.append(box);}
  for(const g of data.galleries){const box=card(g.title||"Recovered gallery");const c=data.deliveryClients.find(x=>x.id===g.client_id);box.append(E("p",c?[c.first_name,c.last_name,c.email].filter(Boolean).join(" · "):"Client record preserved"),E("p",g.session_date||"No session date"),E("p","Media unavailable — metadata recovered."));ga.append(box);}
  $("recordCounts").textContent=data.counts.map(x=>x.kind.replaceAll("_"," ")+": "+x.total).join(" · ");
  workspace.hidden=false;status("recordsStatus","Cloudflare client records loaded.");
  if(!contactSheetJumpHandled&&location.hash.startsWith("#record-project-")){
   contactSheetJumpHandled=true;
   const exact=document.getElementById(location.hash.slice(1));
   if(exact&&pr.contains(exact)){
    const title=exact.querySelector("h2,h3")||exact;
    title.tabIndex=-1;title.focus({preventScroll:true});exact.scrollIntoView({block:"start",behavior:"instant"});
   }else status("recordsStatus","That exact project could not be found.",true);
  }
 }
 $("addClient").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);if(f.get("verified")!=="on")return;const b=e.target.querySelector("button");b.disabled=true;try{await send({action:"owner-add",email:f.get("email"),first_name:f.get("first_name"),last_name:f.get("last_name")});e.target.reset();await refresh();}catch(err){if(err.status===401)clear();status("recordsStatus",err.message,true);}finally{b.disabled=false;}});
 $("newProject")?.addEventListener("submit",async e=>{
  e.preventDefault();const form=e.target,f=new FormData(form),b=form.querySelector("button");if(f.get("confirmed")!=="on")return;
  if(!pendingProjectId)pendingProjectId=crypto.randomUUID();
  b.disabled=true;try{
   await send({action:"owner-create-project",account:f.get("account"),project:pendingProjectId,service:f.get("service"),event_type:f.get("event_type"),event_date:f.get("event_date"),message:f.get("message"),confirm:true});
   pendingProjectId=null;form.reset();$("newProjectPanel").open=false;await refresh();status("recordsStatus","New project created. Open Prepare agreement on its card.");
  }catch(err){if(err.status===401)clear();if(err.status===409){pendingProjectId=null;await refresh().catch(()=>{});}status("recordsStatus",err.message,true);}finally{b.disabled=false;}
 });
 refresh().catch(e=>{clear();status("recordsStatus",e.status===401?"Sign in to your Studio before opening client records.":e.message,true);});
})();
