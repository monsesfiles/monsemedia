(() => {
 "use strict";
 const api="/api/delivery-records", by=id=>document.getElementById(id);
 const raster=/^image\/(jpeg|png|webp|gif|avif|bmp)$/;
 let data=null, gallery=null, rows=[], partSize=0, paid=false, busy=false, ticket=null, loadEpoch=0;
 const controls=["projectChoice","galleryTitle","sessionDate","createDraft","galleryChoice","photoFiles","upload","publish","revoke","rotate","copyLink","backupConfirmed"];
 const message=(value,error=false)=>{const el=by("notice");el.textContent=value;el.toggleAttribute("data-error",error);};
 const setupLabels={
  deliveryEnabled:"Enable native gallery delivery after setup is verified",
  clientDatabase:"Connect the private client records database",
  clientSchema:"Finish the client records schema",
  clientMigration:"Verify the client records migration",
  gallerySchema:"Install the native gallery tables",
  storageConfigured:"Configure the private Backblaze bucket and quota database",
  quotaSafeguards:"Install and verify upload quota safeguards",
  quotaBucketMatched:"Verify the quota ledger is bound to this Backblaze bucket",
  signingConfigured:"Configure the private download-link signing secret",
  paymentsVerified:"Reconcile and verify the payment ledger cutover",
  ledgerAuthoritative:"Confirm the authoritative payment ledger",
  writesEnabled:"Enable gallery writes after a successful rehearsal",
  retentionSchema:"Install automatic 72-hour retention safeguards",
  retentionActive:"Verify the scheduled retention worker is running"
 };
 async function checkSetup(){
  const button=by("checkGallerySetup"),report=by("gallerySetupReport"),status=by("gallerySetupStatus"),list=by("gallerySetupItems");
  if(!button||!report||!status||!list||button.disabled)return;
  button.disabled=true;report.hidden=false;list.replaceChildren();status.textContent="Checking configuration and safeguards…";
  try{
   const r=await fetch("/api/gallery-readiness",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:"{}"});
   if(!r.ok)throw Error(r.status===401?"Sign in to Studio again to check setup.":"Setup status could not be checked.");
   const data=await r.json();
   if(!data.checks||Object.keys(setupLabels).some(id=>![true,false,null].includes(data.checks[id])))throw Error("Setup status could not be checked.");
   let ready=0;
   for(const [id,label] of Object.entries(setupLabels)){
    const value=data.checks[id];
    if(value===true){ready++;continue;}
    const row=document.createElement("li");row.textContent=label+(value===null?" — not verified":" — needs setup");list.append(row);
   }
   status.textContent=ready===Object.keys(setupLabels).length?"All listed configuration checks passed. Retry gallery delivery.":"Completed checks: "+ready+" of "+Object.keys(setupLabels).length+". No changes were made.";
  }catch(err){status.textContent=err.message||"Setup status could not be checked.";}
  finally{button.disabled=false;}
 }
 function clearLink(){ticket=null;by("shareUrl").value="";by("linkBox").hidden=true;by("deadline").textContent="";}
 function clearPreview(){by("ownerPreviewImage").removeAttribute?.("src");by("ownerPreview").hidden=true;}
 const copyActive=()=>gallery?.state==="published"&&gallery.expires_at>Date.now();
 const focused=()=>document.activeElement?.id;
 function updateControls(){
  for(const id of controls)by(id).disabled=busy;
  const canWrite=data?.writable===true;
  by("createDraft").disabled=busy||!canWrite||!by("projectChoice").value;
  by("upload").disabled=busy||!canWrite||gallery?.state!=="draft"||!by("photoFiles").files.length;
  by("publish").disabled=busy||!canWrite||gallery?.state!=="draft"||!paid||!rows.length||!by("backupConfirmed").checked;
  by("revoke").disabled=busy||!canWrite||gallery?.state!=="published";
  by("rotate").disabled=busy||!canWrite||!paid||gallery?.state!=="published"||!(gallery.expires_at>Date.now());
  by("copyLink").disabled=busy||!ticket;
 }
 async function call(action,options={}){
  let r;
  if(action==="upload"){
   const params=new URLSearchParams({gallery:options.gallery,file:options.file,part:String(options.part)});
   r=await fetch(api+"?"+params,{method:"PUT",credentials:"same-origin",cache:"no-store",body:options.chunk,headers:{"Content-Type":"application/octet-stream"}});
  } else {
   r=await fetch(api,{method:"POST",credentials:"same-origin",cache:"no-store",body:JSON.stringify({action,...options}),headers:{"Content-Type":"application/json"}});
  }
  let response;try{response=await r.json();}catch{throw Error("Gallery service didn’t respond. Try again.");}
  if(!r.ok)throw Object.assign(Error(response.error||"Gallery service didn’t complete the request."),{status:r.status});
  return response;
 }
 function setOptions(el,items,label,value,labelFor){
  const empty=document.createElement("option");empty.value="";empty.textContent=label;
  el.replaceChildren(empty);
  for(const item of items){const option=document.createElement("option");option.value=item.id;option.textContent=labelFor(item);el.append(option);}
  el.value=items.some(i=>i.id===value)?value:"";
 }
 const displayNum=g=>"MM-"+String(g.sequence).padStart(4,"0");
 const fmtDate=x=>new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Chicago"}).format(x);
 function trustedTicket(value){const u=new URL(value,location.origin);if(u.origin!==location.origin||u.pathname!==api||!u.searchParams.has("ticket")||u.hash)throw Error("Invalid private media link.");return u.href;}
 function render(){
  const el=by("uploadList");el.replaceChildren();
  by("ownerCopyHint").hidden=!copyActive();
  for(const f of rows){
   const li=document.createElement("li");li.textContent=f.filename+" · "+(f.bytes/1048576).toFixed(1)+" MB";
   if(copyActive()){
    const button=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=start(action);li.append(b);};
    if(f.parts===1&&raster.test(f.mime))button("Preview",async()=>{
     const result=await call("owner-copy",{gallery:gallery.id,file:f.id,preview:true});const url=trustedTicket(result.url);
     by("ownerPreviewImage").src=url;by("ownerPreview").hidden=false;message("Viewing your Studio copy.");
    });
    button("Download original",async()=>{
     const result=await call("owner-copy",{gallery:gallery.id,file:f.id});
     if(result.url){const a=document.createElement("a");a.href=trustedTicket(result.url);a.download=f.filename;a.click();return;}
     if(!Array.isArray(result.urls)||result.urls.length!==f.parts||f.bytes>200*1024*1024)throw Error("For very large originals, use your independent backup.");
     const pieces=[];let bytes=0;
     for(const value of result.urls){const response=await fetch(trustedTicket(value),{credentials:"same-origin",cache:"no-store",redirect:"error"});if(!response.ok)throw Error("Download interrupted. Try again before expiry.");const chunk=await response.arrayBuffer();bytes+=chunk.byteLength;pieces.push(chunk);}
     if(bytes!==f.bytes)throw Error("Download size did not match the original.");
     const url=URL.createObjectURL(new Blob(pieces,{type:f.mime}));const a=document.createElement("a");a.href=url;a.download=f.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    });
   }
   el.append(li);
  }
  by("galleryMeta").textContent=gallery?displayNum(gallery)+" · "+gallery.state+(gallery.state==="published"&&gallery.expires_at?" · Deadline "+fmtDate(gallery.expires_at)+" Central":""):"";
  by("paymentMeta").textContent=gallery?paid?"Full confirmed payment verified.":"Not ready for release. Check the verified project and payment ledger.":"";
  by("draftTools").hidden=gallery?.state!=="draft"||!data?.writable;
  by("publishedTools").hidden=gallery?.state!=="published"||!data?.writable;
  updateControls();
 }
 async function loadFiles(){
  const epoch=++loadEpoch,value=by("galleryChoice").value;
  gallery=data?.galleries.find(row=>row.id===value)||null;clearPreview();by("backupConfirmed").checked=false;rows=[];partSize=0;paid=false;by("photoFiles").value="";
  if(ticket?.id!==gallery?.id)clearLink();
  render();
  if(!gallery)return;
  const result=await call("owner-files",{gallery:gallery.id});
  if(epoch!==loadEpoch||value!==by("galleryChoice").value)return;
  rows=result.files;partSize=result.partBytes;paid=result.releaseReady===true;
  render();
 }
 async function refresh(selected=by("galleryChoice").value){
  const old=by("projectChoice").value;
  data=await call("owner-list");
  setOptions(by("projectChoice"),data.projects,"Choose a verified project",old,p=>{
   const name=[p.first_name,p.last_name].filter(Boolean).join(" ");
   return [name&&name+" ("+p.email+")"||p.email,p.service,p.event_date].filter(Boolean).join(" · ");
  });
  setOptions(by("galleryChoice"),data.galleries,"Choose a gallery",selected,g=>displayNum(g)+" · "+g.title+" · "+g.state);
  by("workspace").hidden=false;by("signIn").hidden=true;by("galleryRecovery").hidden=true;
  await loadFiles();
 }
 function start(work){
  return async event=>{event?.preventDefault();if(busy)return;const active=focused();busy=true;updateControls();
   try{await work();}catch(err){
    if(err.status===401){data=null;gallery=null;loadEpoch++;clearLink();clearPreview();by("workspace").hidden=true;by("signIn").hidden=false;}
    if(by("workspace").hidden){
     by("galleryRecovery").hidden=false;
     if(by("checkGallerySetup"))by("checkGallerySetup").hidden=err.status!==503;
     const hints={
      "Cloudflare gallery delivery is off.":"Cloudflare gallery delivery is not enabled yet.",
      "Client records are being verified.":"Client records have not finished verification.",
      "Gallery delivery is paused until payments are verified.":"Gallery delivery will open when the payment ledger is verified."
     };
     message(hints[err.message]||err.message||"Couldn’t load galleries.",true);
     by("galleryRecoveryHint").textContent=err.status===503?"New gallery creation is paused. Existing records have not been changed. Use Existing galleries for the original records.":"Gallery records have not been changed.";
    }else message(err.message||"Couldn’t complete that action.",true);
   }finally{busy=false;updateControls();if(active&&document.activeElement===document.body&&!by(active).disabled&&!by(active).closest("[hidden]"))by(active).focus();}
  };
 }
 function showLink(result){
  const u=new URL(result.url,location.origin);
  if(u.origin!==location.origin||u.pathname!=="/private-gallery.html"||u.search!=="?delivery=b2"||!/^#token=[a-f0-9]{64}$/.test(u.hash))throw Error("The private link couldn’t be verified.");
  const end=Date.parse(result.gallery?.delivery_expires_at);
  if(!Number.isFinite(end)||end<=Date.now())throw Error("The private link expired.");
  ticket={id:gallery.id};by("shareUrl").value=u.href;by("deadline").textContent="Download deadline: "+fmtDate(end)+" Central time.";
  by("linkBox").hidden=false;
 }
 by("projectChoice").onchange=()=>{
  const p=data?.projects.find(row=>row.id===by("projectChoice").value);
  if(p&&!by("galleryTitle").value&&p.service)by("galleryTitle").value=p.service;
  updateControls();
 };
 by("galleryChoice").onchange=start(loadFiles);
 by("photoFiles").onchange=updateControls;by("backupConfirmed").onchange=updateControls;by("closePreview").onclick=clearPreview;
 by("newGallery").onsubmit=start(async()=>{
  const p=data.projects.find(row=>row.id===by("projectChoice").value);
  if(!p)throw Error("Choose the verified client’s project.");
  const result=await call("owner-create",{project:p.id,account:p.account_id,title:by("galleryTitle").value,session_date:by("sessionDate").value});
  by("newGallery").reset();await refresh(result.id);message("Created "+result.number+". Add the gallery photos below.");
 });
 by("upload").onclick=start(async()=>{
  if(gallery?.state!=="draft"||!Number.isSafeInteger(partSize)||partSize<1)throw Error("Choose an open draft first.");
  const photos=Array.from(by("photoFiles").files),names=new Set();
  // Keep the displayed selection deterministic. A retry may only reuse the
  // registered name, length and type. Backblaze verifies exact part digests
  // and will not overwrite different bytes already reserved for that key.
  const nameOf=file=>file.name.trim().replace(/[\u0000-\u001f\u007f]/g,"_").slice(0,160);
  for(const photo of photos){
   const name=nameOf(photo);
   if(!raster.test(photo.type)||!name||photo.size<1||photo.size>8000000000)throw Error("Choose supported JPEG, PNG, WebP, GIF, AVIF or BMP photos under 8 GB.");
   if(names.has(name))throw Error("Rename photos with matching file names before uploading.");
   names.add(name);
   const match=rows.filter(f=>f.filename===name);
   if(match.length>1||match.some(f=>f.bytes!==photo.size||f.mime!==photo.type))throw Error("Choose the exact original for "+name+", or rename it before adding it as a different photo.");
  }
  let count=0;
  try{
   for(const photo of photos){
    const name=nameOf(photo),existing=rows.find(f=>f.filename===name);
    const f=existing||await call("owner-add-file",{gallery:gallery.id,filename:name,mime:photo.type,bytes:photo.size});
    const parts=Math.ceil(photo.size/partSize);
    if(f.parts!==parts||f.partBytes&&f.partBytes!==partSize)throw Error("Upload settings changed. Reload this page and resume.");
    for(let part=1;part<=parts;part++){
     message("Uploading "+(count+1)+" of "+photos.length+": "+name+" (part "+part+" of "+parts+")…");
     await call("upload",{gallery:gallery.id,file:f.id,part,chunk:photo.slice((part-1)*partSize,part*partSize)});
    }
    count++;
   }
  }catch(err){
   await loadFiles().catch(()=>{});
   throw Object.assign(Error((err.message||"Upload stopped.")+" To resume, select the same originals again."),{status:err.status});
  }
  await loadFiles();message(count===1?"Photo uploaded.":count+" photos uploaded.");
 });
 by("publish").onclick=start(async()=>{
  if(!gallery||!by("backupConfirmed").checked||!confirm("Publish this gallery with a 72-hour deadline? Your separate backup must be kept. You will share the link yourself."))return;
  const result=await call("owner-publish",{gallery:gallery.id,confirm:true,backupConfirmed:true});await refresh(gallery.id);showLink(result);message("Gallery published. The link has not been sent.");
 });
 by("rotate").onclick=start(async()=>{
  if(!gallery||!confirm("Replace this link? The current guest link will stop working, and the deadline will not change."))return;
  const result=await call("owner-rotate-link",{gallery:gallery.id});showLink(result);message("New link ready. The deadline did not change.");
 });
 by("revoke").onclick=start(async()=>{
  if(!gallery||!confirm("End access for this gallery now? This does not delete photos or the service record."))return;
  await call("owner-revoke",{gallery:gallery.id});clearLink();await refresh(gallery.id);message("Gallery access ended. Nothing was deleted.");
 });
 by("copyLink").onclick=start(async()=>{
  if(!ticket)return;
  try{await navigator.clipboard.writeText(by("shareUrl").value);message("Private link copied.");}
  catch{by("shareUrl").focus();by("shareUrl").select();message("Select and copy this private link.");}
 });
 window.addEventListener("pagehide",()=>{loadEpoch++;clearLink();clearPreview();by("uploadList").replaceChildren();by("workspace").hidden=true;});
 const boot=start(async()=>{
  by("galleryRecovery").hidden=true;by("signIn").hidden=true;
  if(by("checkGallerySetup"))by("checkGallerySetup").hidden=true;
  if(by("gallerySetupReport"))by("gallerySetupReport").hidden=true;
  message("Checking Studio access…");
  const session=await window.MonseStudioAuth.status();
  if(session.mode!=="independent"){
   message("This workspace needs the independent Studio sign-in. Use Existing galleries for the original system.",true);
   by("galleryRecovery").hidden=false;return;
  }
  if(session.authenticated!==true)throw Object.assign(Error("Sign in to Studio to manage galleries."),{status:401});
  await refresh();
  if(!data.writable)message("Gallery creation is paused. Existing records are read-only.");
  else if(!data.ledgerAuthoritative)message("You can prepare drafts. Publishing is paused until the payment ledger is verified.");
  else if(!data.projects.length)message("No verified client projects are linked. Link a project in Studio before creating a gallery.");
  else message("Choose a verified client project to get started.");
 });
 by("retryGallery").onclick=boot;
 if(by("checkGallerySetup"))by("checkGallerySetup").onclick=checkSetup;
 window.addEventListener("pageshow",event=>{if(event.persisted)boot();});
 boot();
})();