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
   reveal.textContent=value?"Hide key":"Show key";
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
   }catch{if(live)status("accessStatus","Couldn’t copy automatically. Show the key to copy it yourself.",true);}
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
     help.open=true;status("accessStatus","Your new key couldn’t be displayed. Ask Monse for a fresh activation code.",true);return;
    }
    active.reset();active.hidden=true;showKey(false);key.value=result.accessKey;issued.hidden=false;
    codeStep.removeAttribute("aria-current");keyStep.setAttribute("aria-current","step");
    status("accessStatus","Access activated. Save your sign-in key before leaving.");$("issuedAccessHeading").focus();
   }catch(err){
    if(!live)return;
    if(err.status===400){help.open=true;status("accessStatus","That code didn’t work. Check your email and code, or ask Monse for a fresh one.",true);}
    else if(err.status===429)status("accessStatus","Too many attempts. Wait ten minutes before trying again.",true);
    else status("accessStatus","Activation is temporarily unavailable. Try again before requesting a new code.",true);
   }finally{if(live){active.elements.code.value="";b.disabled=false;busy=false;}}
  });return;
 }
 const workspace=$("recordsWorkspace");if(!workspace)return;
 let alive=true,epoch=0;
 function clear(){epoch++;workspace.hidden=true;for(const id of ["accountCards","projectCards","galleryCards"])$(id).replaceChildren();$("recordCounts").textContent="";$("addClient").reset();}
 window.addEventListener("pagehide",()=>{alive=false;clear();});window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
 function card(title){const a=E("article");a.className="records-card";a.append(E("h3",title));return a;}
 function btn(text,fn){const b=E("button",text);b.type="button";b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){if(e.status===401)clear();status("recordsStatus",e.message,true);}finally{b.disabled=false;}};return b;}
 async function refresh(){
  const at=++epoch;const data=await send({action:"owner-list"});if(!alive||at!==epoch)return;
  const ac=$("accountCards"),pr=$("projectCards"),ga=$("galleryCards");ac.replaceChildren();pr.replaceChildren();ga.replaceChildren();
  for(const a of data.accounts){const box=card([a.first_name,a.last_name].filter(Boolean).join(" ")||a.email);box.append(E("p",a.email),E("p",a.active?"Account activated":"Awaiting activation"));if(!a.disabled)box.append(btn(a.active?"Issue access replacement code":"Create activation code",async()=>{
   if(!confirm("Only issue a code after verifying the client’s identity and email. Continue for "+a.email+"?"))return;
   const x=await send({action:"owner-invite",id:a.id});if(!alive||at!==epoch)return;
   const field=E("input");field.readOnly=true;field.value=x.code;field.setAttribute("aria-label","One-time activation code");const controls=E("div");controls.className="records-card";controls.append(E("p","Expires in 24 hours. Share only with this verified client. The code will not be sent automatically."),field,btn("Copy activation code",()=>navigator.clipboard.writeText(field.value)));box.querySelector(".issued-code")?.remove();controls.classList.add("issued-code");box.append(controls);
  }));ac.append(box);}
  for(const p of data.projects){const r=p.record,box=card(r.service||r.event_type||"Project");box.append(E("p",[r.name,r.email,r.status].filter(Boolean).join(" · ")),E("p",r.event_date||"Date not confirmed"),E("p",r.message||"No inquiry message"));const d=E("details");d.append(E("summary","Agreement and service details"),E("pre",[r.contract_text,r.signature_contract_text,r.signed_at?"Signed by "+r.signed_name+" on "+r.signed_at:"Not signed"].filter(Boolean).join("\n\n")));box.append(d);if(p.production){let plan=p.production;const money=v=>Number.isSafeInteger(v)?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(v/100):"Not set";box.append(E("p","Production: "+(plan.stage||"Not set")+" · Quote: "+money(plan.total_cents)+" · Deposit: "+money(plan.deposit_cents)));const paid=(p.payments||[]).filter(x=>!x.voided_at).reduce((sum,x)=>sum+(x.kind==="refund"?-1:1)*x.amount_cents,0);box.append(E("p","Verified payment records: "+(p.payments||[]).length+" · Net: "+money(paid)));}if(p.owner_id)box.append(E("p","Linked to "+(data.accounts.find(a=>a.id===p.owner_id)?.email||"a client account")));else{const sel=E("select");sel.setAttribute("aria-label","Verified owner of this project");const placeholder=E("option","Choose verified client");placeholder.value="";sel.append(placeholder);for(const a of data.accounts.filter(a=>!a.disabled)){const o=E("option",a.email);o.value=a.id;sel.append(o);}box.append(sel,btn("Link project to selected client",async()=>{const a=data.accounts.find(a=>a.id===sel.value);if(!a)throw Error("Select a verified client.");if(!confirm("Grant "+a.email+" access to this recovered project and private agreement?"))return;await send({action:"owner-link",project:p.id,id:a.id,confirm:true});await refresh();}));}pr.append(box);}
  for(const g of data.galleries){const box=card(g.title||"Recovered gallery");const c=data.deliveryClients.find(x=>x.id===g.client_id);box.append(E("p",c?[c.first_name,c.last_name,c.email].filter(Boolean).join(" · "):"Client record preserved"),E("p",g.session_date||"No session date"),E("p","Media unavailable — metadata recovered."));ga.append(box);}
  $("recordCounts").textContent=data.counts.map(x=>x.kind.replaceAll("_"," ")+": "+x.total).join(" · ");
  workspace.hidden=false;status("recordsStatus","Cloudflare client records loaded.");
 }
 $("addClient").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target);if(f.get("verified")!=="on")return;const b=e.target.querySelector("button");b.disabled=true;try{await send({action:"owner-add",email:f.get("email"),first_name:f.get("first_name"),last_name:f.get("last_name")});e.target.reset();await refresh();}catch(err){if(err.status===401)clear();status("recordsStatus",err.message,true);}finally{b.disabled=false;}});
 refresh().catch(e=>{clear();status("recordsStatus",e.status===401?"Sign in to your Studio before opening client records.":e.message,true);});
})();
