"use strict";
document.addEventListener("DOMContentLoaded",()=>{
const $=id=>document.getElementById(id);
if(($("deliveryWorkspace")&&(!$("manageClient")||!$("sendQueuedNow")||!$("resumeUpload")))||($("guestPhotos")&&(!$("guestActions")||!$("cameraRollDialog")))){const next=new URL(location.href);if(next.searchParams.get("v")!=="20261216-13"){next.searchParams.set("v","20261216-13");location.replace(next.href);}return;}
let api=window.MonseAPI;
let retryAdapter;
async function getDeliveryClient(){
 if(typeof api?.deliveryClient!=="function"){
  if(!retryAdapter)retryAdapter=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=new URL("supabase.js?v=20261216-2",location.href).href;script.onload=()=>{api=window.MonseAPI;typeof api?.deliveryClient==="function"?resolve():reject(new Error("Website update still publishing. Refresh this page in a moment."));};script.onerror=()=>reject(new Error("Secure account services could not load. Refresh this page."));document.head.append(script);});
  await retryAdapter;
 }
 return api.deliveryClient();
}
const status=(message,error=false)=>{for(const id of ["deliveryStatus","editorStatus"]){const el=$(id);if(el){el.textContent=message;el.classList.toggle("error",error);}}};
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
const take=r=>{if(r.error)throw Object.assign(new Error(r.error.message||"Request failed."),{status:r.error.status||r.error.statusCode});return r.data;};
const guard=fn=>async e=>{e?.preventDefault();try{await fn(e);}catch(err){status(err.message||"Request failed.",true);}};
const legacyEndpoint="https://shbecujbizdpikbdgqgb.supabase.co/functions/v1/private-gallery";
async function callNative(action,body={},token="",signal){
 const r=await fetch("/api/delivery-records",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...body,...(token?{token}:{})}),cache:"no-store",signal});
 const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error||"Gallery unavailable."),{status:r.status,locked:data.locked===true});return data;
}
function call(action,body={},token="",signal){
 return (new URLSearchParams(location.search).get("delivery")==="b2"?callNative:callLegacy)(action,body,token,signal);
}
async function callLegacy(action,body={},token="",signal){
 const headers={"Content-Type":"application/json","apikey":"sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc"};
 if(!token){const s=await getDeliveryClient();const session=take(await s.auth.getSession()).session;if(!session)throw new Error("Please sign in.");headers.Authorization="Bearer "+session.access_token;}
 const endpoint=window.MonseDeliveryStorage?await window.MonseDeliveryStorage.clientEndpoint(legacyEndpoint):legacyEndpoint;
  const r=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify({action,...body,...(token?{token}:{})}),cache:"no-store",signal});
 const data=await r.json();if(!r.ok)throw Object.assign(new Error(data.error||"Gallery unavailable."),{status:r.status,locked:data.locked===true});return data;
}
const sha=async token=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
// A logical file can contain multiple private storage objects, with no application-level size cap.
const PART_BYTES=16*1024*1024, SINGLE_BYTES=32*1024*1024;
const raster=m=>/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(m||"");
const fileMime=f=>f.type||({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif",avif:"image/avif",bmp:"image/bmp",tiff:"image/tiff",tif:"image/tiff",heic:"image/heic",heif:"image/heif",pdf:"application/pdf",mp4:"video/mp4",mov:"video/quicktime",zip:"application/zip"}[f.name.split(".").pop().toLowerCase()]||"application/octet-stream");
const partPaths=f=>Number(f.part_count)>1?Array.from({length:Number(f.part_count)},(_,i)=>f.path+".part-"+(i+1)): [f.path];
const previewKey=f=>f.path+".preview.jpg";
async function makePreview(blob){
 if(!raster(blob.type))return null;
 let img,url;
 try{
  if(typeof createImageBitmap==="function"){try{img=await createImageBitmap(blob);}catch{}}
  if(!img){url=URL.createObjectURL(blob);img=new Image();img.src=url;await img.decode();}
  const w=img.width,h=img.height;if(!w||!h)return null;
  const scale=Math.min(1,1600/Math.max(w,h)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext("2d");if(!ctx)return null;ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  return await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.78));
 }finally{if(img?.close)img.close();if(url)URL.revokeObjectURL(url);}
}
async function readDelivery(d,mime,expected){
 const urls=d.urls||[d.url],parts=[];let size=0;
 for(const url of urls){const response=await fetch(safeURL(url),{cache:"no-store"});if(!response.ok)throw Error("A file part could not be retrieved. Try downloading again.");const blob=await response.blob();size+=blob.size;parts.push(blob);}
 if(Number.isFinite(Number(expected))&&size!==Number(expected))throw Error("File size verification failed. Please retry.");
 return new Blob(parts,{type:mime||"application/octet-stream"});
}
const jpegRights=window.MonseGalleryJpegRights;
const deliveryCopy=(f,blob)=>jpegRights?.copy(blob,f.filename,f.mime)??blob;
function saveBlob(blob,name){const href=URL.createObjectURL(blob),a=el("a");a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}

function safeURL(value){const u=new URL(value);if(u.origin===location.origin&&["/api/delivery-storage","/api/delivery-records"].includes(u.pathname)&&u.searchParams.has("ticket"))return u.href;if(u.origin!=="https://shbecujbizdpikbdgqgb.supabase.co"||!u.pathname.startsWith("/storage/v1/object/sign/private-deliveries/"))throw new Error("Invalid photo address.");return u.href;}
if($("openDeliveryCalendar"))$("openDeliveryCalendar").onclick=()=>{
 const input=$("deliverySessionDate");
 if(typeof input.showPicker==="function"){try{input.showPicker();return;}catch{}}
 input.focus();input.click();
};
if($("deliveryWorkspace"))guard(async()=>{
 const params=new URLSearchParams(location.search);
 const newGallery=location.hash==="#newGallery"||location.hash==="#studioNewGallery";
 const legacyRequested=params.get("legacy")==="1"||params.has("gallery")||!!(location.hash&&!newGallery);
 const recovery=(note,connect=false)=>{
  status(note,true);
  if($("deliveryRecovery")){$("deliveryRecovery").hidden=false;$("deliveryRecoveryText").textContent=connect?"Existing galleries and retouching requests use the original records connection. Your Studio login is separate.":"No gallery records were changed.";
   $("deliveryConnectionLink").hidden=!connect;$("deliveryRetry").onclick=()=>location.reload();}
 };
 let studio=null;
 try{if(window.MonseStudioAuth)studio=await window.MonseStudioAuth.status();}catch{
  // A failed native status check must never masquerade as a valid owner session.
  // Explicit legacy URLs can still use the original verified owner authorization.
  if(!legacyRequested){recovery("Couldn’t check Studio access. Retry or return to Studio.");return;}
 }
 if(studio?.mode==="independent"&&!legacyRequested){
  if(!studio.authenticated){recovery("Sign in to Studio to manage your galleries.");return;}
  location.replace("studio-delivery-b2.html"+(newGallery?"#newGallery":""));return;
 }
 let s,user;
 try{
  s=await getDeliveryClient();user=take(await s.auth.getUser()).user;
  if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle())){
   recovery(studio?.authenticated?"Existing gallery records are not connected.":"Sign in to Studio to manage existing galleries.",studio?.authenticated===true);return;
  }
 }catch(err){
  const noSession=[401,403].includes(Number(err.status))||/session|sign in|jwt|refresh token/i.test(err.message||"");
  recovery(noSession?(studio?.authenticated?"Existing gallery records are not connected.":"Sign in to Studio to manage existing galleries."):"Existing gallery records could not be loaded. Retry or check the connection.",studio?.mode==="independent"&&studio?.authenticated===true);return;
 }
 if($("deliveryRecovery"))$("deliveryRecovery").hidden=true;
 if($("deliveryStatus"))$("deliveryStatus").textContent="Loading existing galleries…";
 const privateStorage=window.MonseDeliveryStorage?.privateBucket(s)||s.storage.from("private-deliveries");
  let clients=[],galleries=[],selected=null,busy=false,storageRows=[],currentInvitation=null,pollTimer=null,pollGeneration=0;
 const run=fn=>guard(async e=>{if(busy)return;busy=true;try{await fn(e);}finally{busy=false;}});
 const clientOf=g=>clients.find(c=>c.id===g.client_id);
 const clientName=c=>c?c.first_name+" "+c.last_name:"Unknown client";
 const fmtBytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+" GB":n>=1048576?(n/1048576).toFixed(1)+" MB":Math.round(n/1024)+" KB";
 async function allRows(table,columns){let out=[];for(let offset=0;;offset+=500){const rows=take(await s.from(table).select(columns).order("id").range(offset,offset+499));out.push(...rows);if(rows.length<500)return out;}}
 function renderHistory(){const q=$("gallerySearch").value.trim().toLowerCase(),history=$("deliveryHistory");history.replaceChildren();const filtered=galleries.filter(g=>[g.title,g.id,clientName(clientOf(g)),clientOf(g)?.email].join(" ").toLowerCase().includes(q));if(!filtered.length)history.append(el("p",q?"No matching galleries.":"No galleries yet."));
 for(const g of filtered){const item=el("article"), label=el("div"),title=el("strong",g.title),desc=el("p",clientName(clientOf(g))+" · "+(g.session_date||"No date")+" · "+(g.published?"Published":"Draft")+" · "+(g.token_hash&&Date.parse(g.invite_expires_at)>Date.now()?"Guest link active":g.published?"Guest link expired or revoked":storageRows.some(f=>f.gallery_id===g.id)?"Ready to publish":"Upload photos first")+" · "+storageRows.filter(f=>f.gallery_id===g.id).length+" photos");label.append(title,desc);const button=el("button","Manage");button.type="button";button.onclick=run(()=>edit(g.id));const actions=el("div");actions.className="delivery-actions";const del=el("button","Delete");del.type="button";del.className="secondary danger";del.setAttribute("aria-label","Delete "+g.title);del.onclick=run(()=>deleteGallery(g.id));actions.append(button,del);item.append(label,actions);history.append(item);}}
 function showClientEditor(){const c=clients.find(x=>x.id===$("manageClient").value),form=$("editClientForm");form.hidden=!c;if(!c)return;for(const key of ["first_name","last_name","email","phone"])form.elements[key].value=c[key]||"";const locked=!!c.account_id||galleries.some(g=>g.client_id===c.id&&g.published);form.elements.email.readOnly=locked;$("clientEditNote").textContent=locked?"Email is locked because this client is linked to an account or has a published gallery. Contact details and name can still be edited.":"Edit the invitation email only after confirming it belongs to this client.";}
 async function refresh(){
 clients=(await allRows("delivery_clients","*")).sort((a,b)=>a.first_name.localeCompare(b.first_name));
 galleries=(await allRows("delivery_galleries","*")).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 storageRows=await allRows("delivery_files","id,gallery_id,bytes");
 $("deliveryStorage").textContent=storageRows.length+" photos · "+fmtBytes(storageRows.reduce((n,x)=>n+Number(x.bytes),0))+" originals stored in direct galleries (excludes optimized previews and other website files).";
 const picker=$("deliveryClients"),old=picker.value;picker.replaceChildren();const prompt=el("option","Choose a client");prompt.value="";picker.append(prompt);
 for(const c of clients){const o=el("option",clientName(c)+" — "+c.email+(c.account_id?" · registered":" · guest / not linked"));o.value=c.id;picker.append(o);}picker.value=old;
 const manager=$("manageClient"),previous=manager.value;manager.replaceChildren();const empty=el("option","Choose a client");empty.value="";manager.append(empty);for(const c of clients){const o=el("option",clientName(c)+" — "+c.email);o.value=c.id;manager.append(o);}manager.value=previous;showClientEditor();renderHistory();
 }
 async function requestDispatch(emailId){
  try{
   const session=take(await s.auth.getSession()).session;if(!session)throw Error("Please sign in.");
   const response=await fetch("https://shbecujbizdpikbdgqgb.supabase.co/functions/v1/gallery-email-dispatch",{method:"POST",headers:{"Content-Type":"application/json","apikey":"sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action:"dispatch",email_id:emailId})});
   const result=await response.json();if(!response.ok)throw Error(result.error||"Fast delivery could not start.");
   if(result.dispatched)status("Email worker started. Waiting for confirmation…");
   else if(result.state==="sent")status("This invitation has already been sent.");
   else status(result.message||"Invitation is already in the delivery queue.");
  }catch(error){status("Email is safely queued. Fast delivery could not start: "+error.message,true);}
 }
 function displayInvitation(row){
  currentInvitation=row||null;
  const label=$("emailQueueStatus");label.textContent=row?"Latest invitation email: "+(row.status==="processing"?"sending…":row.status):"No invitation email queued yet.";
  $("sendQueuedNow").hidden=row?.status!=="pending";
  if(row?.status==="sent")label.textContent+=" ✓";
  if(row?.status==="unknown")label.textContent+=" — delivery could not be confirmed. Check the recipient's inbox before sending again.";
 }
 async function refreshInvitation(id){
  const queue=take(await s.from("delivery_emails").select("id,status,created_at").eq("gallery_id",id).order("created_at",{ascending:false}).limit(1));
  if(selected?.id===id)displayInvitation(queue[0]);return queue[0];
 }
 function watchInvitation(id){
  clearTimeout(pollTimer);const generation=++pollGeneration;
  async function tick(n){
   if(generation!==pollGeneration||selected?.id!==id||$("galleryEditor").hidden)return;
   try{const row=await refreshInvitation(id);if(row&&["pending","processing"].includes(row.status)&&n<30)pollTimer=setTimeout(()=>tick(n+1),4000);else if(row?.status==="sent")status("Invitation accepted by the email provider.");}catch{}
  }
  pollTimer=setTimeout(()=>tick(0),2000);
 }
 $("refreshEmailStatus").onclick=run(async()=>{if(!selected)return;await refreshInvitation(selected.id);});
 $("sendQueuedNow").onclick=run(async()=>{if(!selected||currentInvitation?.status!=="pending")return;const id=selected.id;await requestDispatch(currentInvitation.id);watchInvitation(id);});
 async function paintRelease(g){
  const form=$("galleryReleaseForm");if(!form)return;
  const picker=$("galleryPaymentProject"),permission=$("galleryPortfolioPermission"),note=$("galleryReleaseStatus"),save=$("galleryReleaseSave");
  picker.replaceChildren();const manual=el("option","Existing / manual release (no payment gate)");manual.value="";picker.append(manual);
  permission.value=g.portfolio_permission||"legacy";permission.querySelector('option[value="legacy"]').disabled=g.portfolio_permission!=="legacy";
  picker.disabled=true;save.disabled=true;note.textContent="Loading linked project choices…";
  try{
   const c=clientOf(g);if(!c)throw Error("Client unavailable.");
   const matching=take(await s.from("projects").select("id,event_type,event_date,service,email").eq("email",c.email).order("created_at",{ascending:false}).limit(500));
   let tracked=[];if(matching.length){for(let i=0;i<matching.length;i+=100){const rows=take(await s.from("project_production").select("project_id,total_cents,stage").in("project_id",matching.slice(i,i+100).map(x=>x.id)));tracked.push(...rows);}}
   for(const plan of tracked){const project=matching.find(x=>x.id===plan.project_id);if(!project)continue;const option=el("option",[project.event_type||project.service||"Project",project.event_date||"No date",plan.total_cents==null?"Quote not set":new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(plan.total_cents/100)].join(" · "));option.value=plan.project_id;picker.append(option);}
   if(g.payment_project_id&&!tracked.some(x=>x.project_id===g.payment_project_id)){const o=el("option","Current linked project (review in Studio)");o.value=g.payment_project_id;picker.append(o);}
   picker.value=g.payment_project_id||"";
   picker.disabled=!!(g.published||g.token_hash||g.auto_upload_ids);save.disabled=false;
   note.textContent=g.payment_project_id?"Payment gate enabled. Clients may only access content once the linked project is fully paid, verified from the ledger. Previously issued links expire normally.":picker.disabled?"Unpublish and finish any upload batch before enabling the payment gate.":"Optional: select a project with a saved quote. New private galleries can be linked before publishing.";
  }catch(e){note.textContent="Release settings unavailable: "+e.message;}
 }
 if($("galleryReleaseForm"))$("galleryReleaseForm").onsubmit=run(async e=>{
   if(!selected)return;const g=selected,id=g.id,picker=$("galleryPaymentProject"),permission=$("galleryPortfolioPermission");
   const next=permission.value,project=picker.value||null;
   if(next==="approved"&&g.portfolio_permission!=="approved"&&!confirm("You confirm this client gave separate written promotional permission for these photos. A quote request or payment alone is not permission. Continue?"))return;
   if(!picker.disabled&&project!==g.payment_project_id&&!confirm(project?"Require full payment for this gallery using the selected project ledger? The client will see a locked gallery until full confirmed payment.":"Remove the payment gate from this unpublished gallery?"))return;
   const changes={portfolio_permission:next};if(!picker.disabled)changes.payment_project_id=project;
   take(await s.from("delivery_galleries").update(changes).eq("id",id).select("id").single());
   await refresh();await edit(id);status("Gallery release and portfolio settings saved.");
 });
 async function edit(id,keepShare=false){selected=galleries.find(g=>g.id===id);if(!selected)throw new Error("Gallery not found.");
 const action=$("portfolioGalleryAction"),portfolioLink=$("portfolioGalleryLink");if(action&&portfolioLink){action.hidden=!selected.published||!["legacy","approved"].includes(selected.portfolio_permission);portfolioLink.href="portfolio-admin.html?source=delivery&gallery="+encodeURIComponent(id);}
 await paintRelease(selected);
 $("galleryEditor").hidden=false;$("editTitle").textContent=selected.title;$("editClient").textContent=clientName(clientOf(selected))+" · "+clientOf(selected).email;
 const expiryText=$("studioGalleryDeadline");
 if(expiryText){
  const end=Date.parse(selected.invite_expires_at);
  const deadline=Number.isFinite(end)?new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Chicago"}).format(end):null;
  expiryText.textContent=deadline&&selected.published?"Recorded link deadline: "+deadline+" Central time.":
   selected.published?"No link deadline is recorded. Check access before sharing.":"No active link. Review access before publishing.";
 }
 $("editGalleryForm").elements.title.value=selected.title;$("editGalleryForm").elements.session_date.value=selected.session_date||"";
  const category=$("deliveryProjectCategory");category.value=selected.portfolio_category||"photography";
  const featured=take(await s.from("portfolio_photo_sources").select("id").eq("source_type","delivery").eq("gallery_id",id).limit(1));
  category.disabled=!!selected.auto_upload_ids||featured.length>0;
  $("categoryEditNote").textContent=featured.length?"To change the category of already-featured photos, use Choose portfolio photos below.":selected.auto_upload_ids?"Finish or cancel the pending upload before changing category.":"";
 $("deleteDelivery").disabled=false;
 const metrics=$("galleryMetrics");metrics.replaceChildren();const rows=storageRows.filter(x=>x.gallery_id===id);
 for(const [label,value] of [["Views",selected.view_count],["Download requests",selected.download_count],["Photos / storage",rows.length+" · "+fmtBytes(rows.reduce((n,x)=>n+Number(x.bytes),0))],["Last viewed",selected.last_viewed_at?new Date(selected.last_viewed_at).toLocaleString():"Not viewed"]]){const m=el("div");m.append(el("strong",String(value)),el("span",label));metrics.append(m);}
 const pending=await refreshInvitation(id);if(pending&&["pending","processing"].includes(pending.status))watchInvitation(id);if(!keepShare){$("shareBox").hidden=true;$("shareUrl").value="";$("emailInvite").removeAttribute("href");}
 const list=$("fileList");list.replaceChildren();$("galleryPrintFind")?.reset();if($("galleryPrintFindStatus"))$("galleryPrintFindStatus").textContent="";const photos=(await allRows("delivery_files","*")).filter(x=>x.gallery_id===id).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
 if(typeof storageOption!=="undefined"){const existingB2=photos.some(f=>window.MonseDeliveryStorage?.isB2(f.path)),existingLegacy=photos.some(f=>!window.MonseDeliveryStorage?.isB2(f.path));b2Choice.checked=existingB2;storageOption.hidden=!storageAvailability.writable||existingLegacy;storageOption.style.display=storageOption.hidden?"none":"";}
  const favoriteMetric=el("div");favoriteMetric.append(el("strong",String(photos.filter(x=>x.favorite).length)),el("span","Favorites"));metrics.append(favoriteMetric);
 const storage=privateStorage,existingPreviews=new Set();
 for(let offset=0;;offset+=100){const result=await storage.list(id,{limit:100,offset,sortBy:{column:"name",order:"asc"}});if(result.error)break;const batch=result.data||[];for(const object of batch)if(object.id&&object.name.endsWith(".preview.jpg"))existingPreviews.add(id+"/"+object.name);if(batch.length<100)break;}
 const eligible=photos.filter(f=>raster(f.mime)&&!String(f.filename).startsWith("."));
 const missing=eligible.filter(f=>!existingPreviews.has(previewKey(f)));
 const optimize=el("button","Optimize existing photos ("+missing.length+")");optimize.type="button";optimize.className="secondary";optimize.disabled=!missing.length;metrics.append(optimize);
 optimize.onclick=run(async()=>{optimize.disabled=true;let done=0,failed=0;
  try{for(const f of missing){status("Optimizing existing photos: "+(done+failed+1)+" / "+missing.length+"…");
   try{const parts=[];for(const key of partPaths(f))parts.push(take(await storage.download(key)));
    const original=new Blob(parts,{type:f.mime});if(original.size!==Number(f.bytes))throw Error("Original size mismatch");
    const preview=await makePreview(original);if(!preview)throw Error("Preview not supported");
    take(await storage.upload(previewKey(f),preview,{contentType:"image/jpeg",upsert:true}));done++;
   }catch{failed++;}
  }}finally{await edit(id,true);status(done+" optimized; "+failed+" could not be optimized. Originals were not changed.",!!failed);}
 });
 const selectedPaths=new Map(eligible.map(f=>[f.id,existingPreviews.has(previewKey(f))?previewKey(f):Number(f.part_count||1)===1?f.path:null]));
 const previewPaths=[...selectedPaths.values()].filter(Boolean),urls=new Map();
 for(let i=0;i<previewPaths.length;i+=100){const result=await storage.createSignedUrls(previewPaths.slice(i,i+100),900);for(const x of result.data||[])if(x.signedUrl)urls.set(x.path,x.signedUrl);}
 for(const f of photos){const item=el("article");item.dataset.printPhotoRef=String(f.id).toLowerCase();const label=el("div",f.filename+(f.favorite?" · ♥ Favorite":""));label.className="delivery-file-title";
 if(urls.get(selectedPaths.get(f.id))){const img=el("img");img.className="delivery-thumb";img.alt=f.filename;img.src=safeURL(urls.get(selectedPaths.get(f.id)));img.loading="lazy";item.append(img);}
 const isCover=selected.cover_file_id===f.id,canCover=raster(f.mime)&&!String(f.filename).startsWith(".");
 const cover=el("button",isCover&&selectedPaths.get(f.id)?"Current cover":isCover?"Prepare cover preview":"Set as cover");cover.type="button";cover.className="secondary";cover.disabled=!canCover||(isCover&&!!selectedPaths.get(f.id));cover.setAttribute("aria-label",isCover?"Current cover: "+f.filename:"Set "+f.filename+" as gallery cover");
 cover.onclick=run(async()=>{cover.disabled=true;try{
  if(!selectedPaths.get(f.id)){status("Preparing a lightweight cover preview…");const blobs=[];for(const key of partPaths(f))blobs.push(take(await storage.download(key)));const original=new Blob(blobs,{type:f.mime});if(original.size!==Number(f.bytes))throw Error("Original size mismatch. The previous cover has not changed.");const preview=await makePreview(original);if(!preview)throw Error("Could not prepare this photo as cover. The previous cover has not changed.");take(await storage.upload(previewKey(f),preview,{contentType:"image/jpeg",upsert:true}));}
  take(await s.from("delivery_galleries").update({cover_file_id:f.id}).eq("id",id).select("id").single());await refresh();await edit(id,true);status("Cover updated. The existing gallery link stays valid; clients will see the new cover when they reopen or refresh.");
 }finally{if(cover.isConnected)cover.disabled=false;}});
 const remove=el("button","Remove");remove.type="button";remove.disabled=selected.published||!!selected.auto_upload_ids;remove.onclick=run(async()=>{if(!confirm("Remove this photo permanently?"))return;take(await privateStorage.remove([...partPaths(f),...(existingPreviews.has(previewKey(f))?[previewKey(f)]:[])]));take(await s.from("delivery_files").delete().eq("id",f.id));await refresh();await edit(id);status("Photo removed.");});item.append(label,cover,remove);list.append(item);}
 $("publishInvite").disabled=!photos.length;$("publishReadiness").textContent=photos.length?(selected.published?"Gallery published. Generate or rotate a guest link below.":photos.length+" photos ready. Click Publish & generate link to share them."):"Upload photos first. Publishing becomes available as soon as at least one photo is uploaded.";
 if(!photos.length)list.append(el("p","No photos uploaded."));$("uploadDelivery").querySelectorAll("button,input[type=file]").forEach(control=>control.disabled=selected.published);$("galleryEditor").scrollIntoView({behavior:"smooth",block:"nearest"});await syncQueue();await refreshStorageBudget();
 }
 $("galleryPrintFind")?.addEventListener("submit",event=>{
   event.preventDefault();
   if(!selected||$("deliveryWorkspace").hidden||$("galleryEditor").hidden)return;
   const ref=$("galleryPrintRef").value.trim().toLowerCase(),notice=$("galleryPrintFindStatus");
   if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(ref)){notice.textContent="Paste the photo reference from the request.";return;}
   const match=[...$("fileList").children].find(item=>item.dataset.printPhotoRef===ref);
   if(!match){notice.textContent="No matching photo in this gallery. Check the gallery reference first.";return;}
   match.setAttribute("tabindex","-1");match.focus({preventScroll:true});match.scrollIntoView({block:"center"});
   notice.textContent="Found "+(match.querySelector(".delivery-file-title")?.textContent||"the requested photo")+".";
 });
 $("gallerySearch").oninput=renderHistory;$("manageClient").onchange=showClientEditor;
 $("editClientForm").onsubmit=run(async e=>{const c=clients.find(x=>x.id===$("manageClient").value);if(!c)return;const data=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(data))data[k]=data[k].trim();data.email=data.email.toLowerCase();if(c.account_id||galleries.some(g=>g.client_id===c.id&&g.published))delete data.email;take(await s.from("delivery_clients").update(data).eq("id",c.id).select("id").single());const id=selected?.id;await refresh();if(id)await edit(id);status("Client details saved.");});
 $("editGalleryForm").onsubmit=run(async e=>{const id=selected.id,data=Object.fromEntries(new FormData(e.target));data.title=data.title.trim();data.session_date=data.session_date||null;take(await s.from("delivery_galleries").update(data).eq("id",id).select("id").single());await refresh();await edit(id);status("Session details saved.");});
 async function deleteGallery(id){
 const g=galleries.find(x=>x.id===id);if(!g)throw Error("Gallery not found.");
 if(g.auto_upload_ids||(await getJobs()).some(j=>j.id===id))throw Error("Cancel the pending upload batch before deleting this gallery.");
 const warning="Permanently delete \""+g.title+"\" for "+clientName(clientOf(g))+" and all its photos? "+(g.published?"This will revoke client access immediately. ":"")+"This cannot be undone.";
 if(!confirm(warning))return;
 status("Deleting gallery and stored photos…");
 take(await s.from("delivery_galleries").update({published:false,token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());
 const photos=(await allRows("delivery_files","id,gallery_id,path,part_count")).filter(f=>f.gallery_id===id);
 const paths=new Set(photos.flatMap(partPaths));for(let offset=0;;offset+=100){const batch=take(await privateStorage.list(id,{limit:100,offset,sortBy:{column:"name",order:"asc"}}));for(const entry of batch){if(entry.id&&entry.name)paths.add(id+"/"+entry.name);}if(batch.length<100)break;}
 const stored=[...paths];for(let i=0;i<stored.length;i+=50)take(await privateStorage.remove(stored.slice(i,i+50)));
 for(let i=0;i<photos.length;i+=50)take(await s.from("delivery_files").delete().in("id",photos.slice(i,i+50).map(f=>f.id)));
 take(await s.from("delivery_galleries").delete().eq("id",id).eq("published",false).select("id").single());
 const previous=selected?.id;await refresh();if(previous===id){selected=null;$("galleryEditor").hidden=true;}else if(previous){await edit(previous);}status("Gallery deleted. The client record and other galleries were retained.");
 }
 $("deleteDelivery").onclick=run(()=>selected?deleteGallery(selected.id):Promise.resolve());
 $("newClient").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(f))f[k]=f[k].trim();f.email=f.email.toLowerCase();const c=take(await s.from("delivery_clients").insert(f).select("id").single());e.target.reset();await refresh();$("deliveryClients").value=c.id;status("Client added.");});
 $("newGallery").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));f.title=f.title.trim();f.session_date=f.session_date||null;const g=take(await s.from("delivery_galleries").insert(f).select("id").single());e.target.reset();await refresh();await edit(g.id);status("Gallery created. Upload photos to continue.");});
 // Cap network concurrency across files and parts, rather than starting an unbounded number of requests.
 const uploadLimit=6,fileLimit=3,partLimit=3;
  const storageOption=document.createElement("label");storageOption.hidden=true;storageOption.className="delivery-storage-option";const b2Choice=document.createElement("input");b2Choice.type="checkbox";b2Choice.id="deliveryUseB2";storageOption.append(b2Choice,document.createTextNode(" Store this new gallery in Backblaze B2 (pilot)"));$("uploadDelivery").prepend(storageOption);
  const storageAvailability=await (window.MonseDeliveryStorage?.status()||Promise.resolve({ready:false,writable:false}));storageOption.hidden=!storageAvailability.writable;storageOption.style.display=storageOption.hidden?"none":"";
  const budgetNote=document.createElement("p");budgetNote.hidden=!storageAvailability.writable;budgetNote.style.display=budgetNote.hidden?"none":"";budgetNote.className="delivery-storage-budget";$("uploadDelivery").prepend(budgetNote);
  async function refreshStorageBudget(){
   if(!storageAvailability.writable)return null;
   try{const b=await window.MonseDeliveryStorage.budget(s);const pct=100*b.used/b.limit,level=pct>=100?"Capacity reached":pct>=95?"Critical (95%)":pct>=85?"High (85%)":pct>=70?"Warning (70%)":"Within budget";budgetNote.textContent=level+" · Backblaze upload budget: "+(b.used/1e9).toFixed(2)+" GB reserved of "+(b.limit/1e9).toFixed(2)+" GB · "+(b.remaining/1e9).toFixed(2)+" GB available (includes previews and unfinished uploads)."+(pct>=70?" Verify your backups and plan storage cleanup before uploading more.":"");return b;}
   catch(error){budgetNote.textContent="Backblaze budget unavailable. New Backblaze uploads are paused.";return null;}
  }
  await refreshStorageBudget();
 async function takePromisePreview(path,preview){return take(await privateStorage.upload(path+".preview.jpg",preview,{contentType:"image/jpeg",upsert:true}));}
 function limiter(max){let active=0;const queue=[];const drain=()=>{while(active<max&&queue.length){const {fn,resolve,reject}=queue.shift();active++;Promise.resolve().then(fn).then(resolve,reject).finally(()=>{active--;drain();});}};return fn=>new Promise((resolve,reject)=>{queue.push({fn,resolve,reject});drain();});}
 async function workers(count,limit,work){let next=0;await Promise.all(Array.from({length:Math.min(count,limit)},async()=>{while(next<count){const i=next++;await work(i);}}));}
 // Save the queue locally before transferring anything. No credentials are stored here.
 const localDB=new Promise((resolve,reject)=>{const req=indexedDB.open("monse-upload-queue-v1",1);req.onupgradeneeded=()=>req.result.createObjectStore("jobs",{keyPath:"key"});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error("Local upload queue is unavailable."));});
 async function local(mode,fn){const db=await localDB;return new Promise((resolve,reject)=>{const tx=db.transaction("jobs",mode),req=fn(tx.objectStore("jobs"));tx.oncomplete=()=>resolve(req.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error("Local upload queue could not be saved; free up browser storage."));});}
 const saveJob=j=>local("readwrite",o=>o.put(j)),removeJob=j=>local("readwrite",o=>o.delete(j.key)),getJobs=async()=> (await local("readonly",o=>o.getAll())).filter(j=>j.owner===user.id);
 const form=$("uploadDelivery"), privacy=$("privacyStatus"), resume=$("resumeUpload"), cancel=$("cancelUpload"), auto=form.elements.autoSend;
 let localJob=null, transferring=false;
 function controls(){const pending=!!localJob||!!selected?.auto_upload_ids;resume.hidden=!localJob;cancel.hidden=!pending;resume.disabled=cancel.disabled=transferring;form.querySelectorAll("input,button[type=submit],button:not([type])").forEach(x=>x.disabled=transferring||pending||!!selected?.published);if(selected?.payment_project_id){auto.checked=false;auto.disabled=true;}if(pending){$("publishInvite").disabled=true;$("publishReadiness").textContent="Upload batch pending. Finish or cancel the batch before manually publishing.";}}
 async function syncQueue(){localJob=(await getJobs()).find(j=>j.id===selected?.id)||null;controls();if(localJob&&!transferring)privacy.textContent="Saved upload queue: "+localJob.files.length+" files. Resume uploads on this device.";else if(selected?.auto_upload_ids)privacy.textContent="A batch is pending on another device or browser. Reopen it there or cancel automatic delivery here.";}
 function confirmLeave(e){if(transferring){e.preventDefault();e.returnValue="";}}
 window.addEventListener("beforeunload",confirmLeave);
 async function processJob(job){
  if(transferring)return;
  const work=async()=>{
  if(job.r2)throw Error("The retired R2 upload pilot is disabled. Cancel this queue before starting a new Backblaze draft.");
   if(job.b2&&(!(await window.MonseDeliveryStorage?.status())?.writable||!await refreshStorageBudget()))throw Error("Backblaze B2 is unavailable. The saved upload queue was retained.");
   transferring=true;localJob=job;controls();let completed=0;const failures=[];const queue=limiter(uploadLimit);
  const progress=()=>{const msg="Uploading "+job.files.length+" files · "+completed+" saved"+(failures.length?" · "+failures.length+" failed":"");status(msg);privacy.textContent=msg;};
  try{
   const current=take(await s.from("delivery_galleries").select("id,published,auto_upload_ids,auto_email_id,portfolio_category").eq("id",job.id).single());
   if(current.published){if(!current.auto_email_id&&job.auto)throw Error("Gallery was published outside this upload batch.");if(!job.auto)throw Error("Gallery is already published. Unpublish it before resuming.");await removeJob(job);localJob=null;await requestDispatch(current.auto_email_id);return;}
   if(job.auto){const expected=job.files.map(x=>x.id);if(current.auto_upload_ids){if([...current.auto_upload_ids].sort().join()!==[...expected].sort().join())throw Error("A different auto-send batch is already pending.");}else if(job.armed){throw Error("Automatic delivery was cancelled on another device. Cancel this local queue before starting again.");}else{take(await s.from("delivery_galleries").update({auto_upload_ids:expected,auto_upload_days:job.days,auto_email_id:null,portfolio_category:job.category||current.portfolio_category||"photography"}).eq("id",job.id).eq("published",false).is("auto_upload_ids",null).select("id").single());job.armed=true;await saveJob(job);}}
   progress();
   await workers(job.files.length,fileLimit,async i=>{
    const item=job.files[i],f=item.file,path=job.id+"/"+(job.b2?"b2-":"")+item.id;
    try{
     const existing=take(await s.from("delivery_files").select("id,gallery_id").eq("id",item.id).maybeSingle());if(existing){if(existing.gallery_id!==job.id)throw Error("Upload identifier conflict.");completed++;return;}
     if(!f.size)throw Error("The file is empty.");
     const mime=fileMime(f),original=f.type===mime?f:new File([f],f.name,{type:mime,lastModified:f.lastModified});
     let result={file:original};
     if(job.settings.location||job.settings.device){
      if(mime==="image/jpeg"){try{result=await window.MonsePhotoPrivacy.process(original,job.settings);}catch(error){if(!confirm(f.name+": "+error.message+" Upload unchanged? Private metadata may remain."))throw error;}}
      else if(!job.allowOriginal)throw Error("Metadata could not be checked.");
     }
     const image=result.file,partBytes=job.b2?8*1024*1024:PART_BYTES,singleBytes=job.b2?partBytes:SINGLE_BYTES,parts=image.size>singleBytes?Math.ceil(image.size/partBytes):1;
     await workers(parts,partLimit,async p=>{
      const key=parts>1?path+".part-"+(p+1):path;
      const payload=parts>1?image.slice(p*partBytes,Math.min(image.size,(p+1)*partBytes),"application/octet-stream"):image;
      const type=parts===1&&raster(mime)?mime:"application/octet-stream";
      await queue(async()=>{let error;for(let attempt=0;attempt<3;attempt++){try{take(await privateStorage.upload(key,payload,{contentType:type,upsert:true}));return;}catch(e){error=e;if([400,401,403,409,413,429,503].includes(Number(e.status||e.statusCode)))break;if(attempt<2)await new Promise(r=>setTimeout(r,1000*(attempt+1)));}}throw error;});
     });
     if(raster(mime)){try{const preview=await makePreview(image);if(preview)await queue(()=>takePromisePreview(path,preview));}catch{/* Originals remain deliverable when preview generation fails. */}}
     take(await s.from("delivery_files").insert({id:item.id,gallery_id:job.id,path,filename:image.name,mime,bytes:image.size,part_count:parts}));completed++;
    }catch(error){failures.push(f.name+": "+error.message);}finally{progress();}
   });
   if(failures.length){status("Upload paused. "+completed+" saved; "+failures.length+" need retry. "+failures.join("; "),true);privacy.textContent="Queue retained. Click Resume uploads to retry; completed files won't be duplicated.";return;}
   const latest=take(await s.from("delivery_galleries").select("published,auto_email_id").eq("id",job.id).single());
   if(job.auto&&!latest.published)throw Error("Files saved, but automatic publication has not been confirmed.");
   await removeJob(job);localJob=null;form.reset();await refresh();await edit(job.id);
   if(job.auto&&latest.auto_email_id){status("All files saved. Gallery published and email queued automatically.");await requestDispatch(latest.auto_email_id);watchInvitation(job.id);}
   else status("All files uploaded. Ready to publish.");
  }finally{transferring=false;await refresh();if(selected?.id===job.id){selected=galleries.find(g=>g.id===job.id);await syncQueue();await refreshStorageBudget();}else controls();}
  };
  if(navigator.locks)await navigator.locks.request("monse-gallery-"+job.id,{ifAvailable:true},lock=>lock?work():status("This gallery is already uploading in another tab.",true));else await work();
 }
 form.onsubmit=run(async e=>{
  const photos=[...Array.from(form.elements.photos.files),...Array.from(form.elements.folder?.files||[])].filter(f=>!f.name.startsWith(".")&&!String(f.webkitRelativePath||"").split("/").some(p=>p.startsWith(".")));if(!photos.length)throw Error("Choose files or an entire folder.");
  if(localJob||selected.auto_upload_ids)throw Error("Resume or cancel the existing batch first.");
  const settings={location:form.elements.removeLocation.checked,device:form.elements.removeDevice.checked};
  if((settings.location||settings.device)&&!window.MonsePhotoPrivacy)throw Error("Privacy processor has not loaded. Refresh first.");
  if(!settings.location&&!settings.device&&!confirm("Upload originals unchanged? They may contain private metadata."))return;
  const unsupported=photos.filter(f=>fileMime(f)!=="image/jpeg");
  const allowOriginal=!(settings.location||settings.device)||!unsupported.length||confirm(unsupported.length+" non-JPEG files cannot be privacy-processed. Upload those files unchanged? Cancel keeps this entire batch from starting.");
  if(!allowOriginal)return;
  if(photos.some(f=>!f.size))throw Error("Remove empty files before starting the batch.");
  const storageFiles=take(await s.from("delivery_files").select("path").eq("gallery_id",selected.id));
   const existingB2=storageFiles.some(f=>window.MonseDeliveryStorage?.isB2(f.path)),existingLegacy=storageFiles.some(f=>!window.MonseDeliveryStorage?.isB2(f.path));
   if(existingB2&&existingLegacy)throw Error("Mixed-backend gallery requires a migration review before adding files.");
   const retiringR2=storageFiles.some(f=>/^[^/]+\/r2-/.test(f.path));if(retiringR2)throw Error("This old R2 pilot is not supported by Backblaze. No files were changed.");
   const useB2=existingB2||(!existingLegacy&&b2Choice.checked);
   if(useB2&&(!storageAvailability.writable||!window.MonseDeliveryStorage))throw Error("Backblaze storage is unavailable. Your originals were not changed.");
   if(existingLegacy&&b2Choice.checked)throw Error("Existing galleries retain their original storage. Create a new draft to pilot Backblaze B2.");
   if(useB2){const budget=await refreshStorageBudget();if(!budget)throw Error("Backblaze budget is unavailable. No files were uploaded.");if(photos.reduce((total,f)=>total+f.size,0)>budget.remaining)throw Error("This upload exceeds the available Backblaze budget. Keep the total below 8 GB including previews.");}
   if(useB2&&auto.checked){if(!confirm("Backblaze pilot galleries use manual publishing and invitations after the uploads are checked. Continue?"))return;}
   const job={key:user.id+":"+selected.id,owner:user.id,id:selected.id,b2:useB2,auto:!useB2&&auto.checked&&!selected.payment_project_id,days:Number($("inviteDays").value),category:$("deliveryProjectCategory").value,settings,allowOriginal,files:photos.map(file=>({id:crypto.randomUUID(),file})),armed:false};
  if(job.auto&&!confirm("Automatically publish and email this gallery to "+clientOf(selected).email+" after all "+photos.length+" files are received?"))return;
  status("Saving the upload queue on this device…");try{await navigator.storage?.persist?.();}catch{}
  await saveJob(job);await processJob(job);
 });
 resume.onclick=run(async()=>{if(localJob)await processJob(localJob);});
 cancel.onclick=run(async()=>{if(!selected||!confirm("Cancel the pending upload batch and automatic email? Already uploaded files will remain in the draft."))return;
  const id=selected.id;await (async()=>{take(await s.from("delivery_galleries").update({auto_upload_ids:null,auto_upload_days:null}).eq("id",id).eq("published",false).select("id").single());if(localJob)await removeJob(localJob);})();localJob=null;await refresh();await edit(id);status("Upload batch cancelled. Already saved files remain in the draft.");
 });
 $("publishInvite").onclick=run(async()=>{if(!selected)return;if(selected.auto_upload_ids||localJob)throw Error("Finish or cancel the upload batch first.");const id=selected.id;status("Checking photos and generating private link…");const photos=(await allRows("delivery_files","id,gallery_id,mime,part_count,path")).filter(f=>f.gallery_id===id);if(!photos.length)throw new Error("Upload photos first.");if(selected.token_hash&&!confirm("Replace the prior guest link?"))return;const cloudGallery=photos.some(f=>window.MonseDeliveryStorage?.isB2(f.path));if(cloudGallery&&!(await window.MonseDeliveryStorage.status()).ready)throw Error("Backblaze storage is unavailable; publishing is paused.");if(cloudGallery&&selected.payment_project_id&&!await window.MonseDeliveryStorage.releaseCheck(s,id))throw Error("Confirm full payment before beginning the 72-hour Backblaze delivery window.");if(cloudGallery&&!confirm("Backblaze delivery: clients can download for 72 hours after publication. Confirm your independent backup is complete before publishing."))return;const token=random(),expiry=new Date(Date.now()+(cloudGallery?3:Number($("inviteDays").value))*86400000).toISOString();take(await s.from("delivery_galleries").update({published:true,portfolio_category:$("deliveryProjectCategory").value,cover_file_id:selected.cover_file_id||photos.find(f=>raster(f.mime)&&Number(f.part_count)===1)?.id||null,token_hash:await sha(token),invite_expires_at:expiry}).eq("id",id).select("id").single());await refresh();await edit(id);const url=new URL("https://monsemedia.pages.dev/private-gallery?v=20261216-12");url.hash="token="+token;const c=clientOf(selected);$("shareUrl").value=url.href;const body="Hi "+c.first_name+",\n\n"+(selected.payment_project_id?"Your Monse Media gallery link is available. Access unlocks after full confirmed payment. Open your gallery here:\n":"Your Monse Media gallery is ready! View and download your photos here:\n")+url.href+(cloudGallery?"\n\nYour gallery is available for 72 hours. Please download your files before the link expires.":"\n\nYou can also create a verified account using this email to view your past galleries.")+"\n\nThank you,\nMonse Media";$("emailInvite").href="mailto:"+encodeURIComponent(c.email)+"?subject="+encodeURIComponent("Your Monse Media gallery is ready")+"&body="+encodeURIComponent(body)+(c.email.toLowerCase()!=="mindymonserrath@gmail.com"?"&bcc="+encodeURIComponent("mindymonserrath@gmail.com"):"");$("queueInvite").disabled=cloudGallery;$("shareBox").hidden=false;status(cloudGallery?"Backblaze gallery published for 72 hours. Use the email link or copy the link for manual delivery.":"Gallery published. Send the invitation email or copy the link.");});
 $("queueInvite").onclick=run(async()=>{if(!selected||!$("shareUrl").value)return;const deliveryPaths=take(await s.from("delivery_files").select("path").eq("gallery_id",selected.id));if(deliveryPaths.some(f=>window.MonseDeliveryStorage?.isB2(f.path)))throw Error("Backblaze pilot invitations are sent manually; use the email or copy link button.");const id=selected.id,token=new URLSearchParams(new URL($("shareUrl").value).hash.slice(1)).get("token");const row=take(await s.from("delivery_emails").insert({gallery_id:id,token}).select("id,status,created_at").single());$("queueInvite").disabled=true;displayInvitation(row);status("Invitation saved. Starting email delivery…");await requestDispatch(row.id);watchInvitation(id);});
 $("copyInvite").onclick=run(async()=>{await navigator.clipboard.writeText($("shareUrl").value);status("Private link copied.");});
 $("revokeInvite").onclick=run(async()=>{if(!selected||!confirm("Revoke the guest link? Legacy account access remains available; Backblaze pilot gallery access also ends."))return;const id=selected.id;take(await s.from("delivery_galleries").update({token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());await refresh();await edit(id);status("Guest link revoked.");});
 $("unpublishDelivery").onclick=run(async()=>{if(!selected||!confirm("Unpublish this gallery for all clients?"))return;const id=selected.id;take(await s.from("delivery_galleries").update({published:false,token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());await refresh();await edit(id);status("Gallery unpublished.");});
 s.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){location.replace("admin.html");}});
 await refresh();$("deliveryWorkspace").hidden=false;window.MonsePhotoEdits?.mountStudio({s,galleries:()=>galleries,clients:()=>clients});status("Ready.");try{const requested=new URLSearchParams(location.search).get("gallery");const jobs=await getJobs();const job=jobs.find(j=>galleries.some(g=>g.id===j.id));if(job){await edit(job.id);await run(()=>processJob(job))();}else if(requested){if(galleries.some(g=>g.id===requested))await edit(requested);else status("Requested gallery is not available. Choose a gallery from history.",true);}}catch(error){status("Local upload queue or gallery could not be restored: "+error.message,true);}
})();
if($("guestPhotos"))guard(async()=>{
 const token=new URLSearchParams(location.hash.slice(1)).get("token")||"",gallery=new URLSearchParams(location.search).get("gallery")||"";
 let data;
 try { data=await call("view",{gallery},token); if(!data?.gallery?.id||!Array.isArray(data.files))throw new Error("Gallery response unavailable."); }
 catch(error) {
  const knownExpiry=(error.status===404||error.status===410)&&error.message==="The 72-hour gallery delivery window has ended.";
  const unavailable=error.status===404;
  const locked=error.locked===true||(error.status===403&&error.message==="Gallery pending full confirmed payment.");
  const signIn=!token&&(error.status===401||error.message==="Please sign in.");
  $("guestTitle").textContent=knownExpiry?"Download window ended":locked?"Gallery not ready to download":signIn?"Sign in to open your gallery":unavailable?"This gallery link isn’t available":"Couldn’t load your gallery";
  status(knownExpiry?"Photo downloads are no longer available from this link.":locked?"Downloads open after full payment is confirmed.":signIn?"Use the account that received your gallery.":unavailable?"This link may have expired or been replaced. Contact Monsé for help.":"Try again. If it still won’t open, contact Monsé.",true);
  $("guestErrorActions").hidden=false;
  $("guestRetry").hidden=knownExpiry||locked||unavailable||signIn;
  $("guestRetry").onclick=()=>location.reload();
  $("guestSignIn").hidden=!signIn;
  $("guestGalleryContact").textContent=knownExpiry?"Ask Monsé about another copy":"Contact Monsé";
  $("guestAccount").hidden=false;
  return;
 }
 data.files=data.files.filter(f=>raster(f.mime)&&!String(f.filename).startsWith("."));
 $("guestTitle").textContent=data.gallery.title;
  const sessionDate=data.gallery.session_date||"";const dateValue=/^\d{4}-\d{2}-\d{2}$/.test(sessionDate)?new Date(sessionDate+"T12:00:00Z"):null;
  $("guestDate").textContent=dateValue&&!Number.isNaN(dateValue.valueOf())?new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}).format(dateValue):sessionDate;
  // Consistent, accessible outline icons for client-facing gallery controls.
  const galleryIcons={
    close:["M6 6l12 12M18 6L6 18"],
    left:["M15 5l-7 7 7 7"],right:["M9 5l7 7-7 7"],down:["M5 9l7 7 7-7"],
    heart:["M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"],
    download:["M12 3v12m-5-5 5 5 5-5","M4 16v4h16v-4"],
    share:["M12 15V3m-5 5 5-5 5 5","M5 11H3v10h18V11h-2"],
    edit:["M12 20h9","M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4 10.5-10.5z"],
    play:["M8 5l12 7-12 7V5Z"],pause:["M9 5v14M15 5v14"],
    grid:["M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"]
  };
  function galleryControl(node,key,label,iconOnly=false){
   const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
   for(const [name,value] of Object.entries({viewBox:"0 0 24 24",width:"24",height:"24",fill:"none",stroke:"currentColor","stroke-width":"1.55","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",focusable:"false"}))svg.setAttribute(name,value);
   for(const d of galleryIcons[key]){const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",d);svg.append(path);}
   const caption=el("span",label);caption.className="gallery-control-label";node.classList.add("gallery-icon-control");node.classList.toggle("icon-only",iconOnly);node.replaceChildren(svg,caption);
   if(node.tagName==="BUTTON"){node.type="button";node.setAttribute("aria-label",label);node.title=label;}
   return node;
  }
  galleryControl($("showAllPhotos"),"grid","All photos");
  galleryControl($("closePhoto"),"close","Close photo",true);
 const nativeDelivery=new URLSearchParams(location.search).get("delivery")==="b2";
 $("guestAccount").hidden=false;$("guestActions").hidden=false;$("downloadNote").hidden=false;if($("galleryAiUsage"))$("galleryAiUsage").hidden=!data.files.length;
 if(nativeDelivery)$("downloadNote").textContent="Favorites are shared across your private link and verified account.";
 const printDraft=nativeDelivery?null:window.MonseGalleryPrints?.mount({
   container:$("guestPrintSlot"),kind:"gallery",reference:data.gallery.id,files:data.files.filter(f=>raster(f.mime)),
   isActive:()=>!$("guestActions").hidden
 });
 const cover=data.files.find(f=>f.id===data.gallery.cover_file_id&&f.preview);$("guestCover").fetchPriority="high";
 const cameraDialog=$("cameraRollDialog");let cameraFile=null,cameraURL=null,cameraBusy=false;
 function clearCamera(){if(cameraURL)URL.revokeObjectURL(cameraURL);cameraURL=null;cameraFile=null;$("cameraRollImage").removeAttribute("src");$("downloadCameraRoll").removeAttribute("href");$("shareCameraRoll").hidden=true;}
 cameraDialog.addEventListener("close",clearCamera);
 $("closeCameraRoll").onclick=()=>cameraDialog.close();
 $("shareCameraRoll").onclick=async()=>{if(!cameraFile)return;try{
  if(!navigator.share||!navigator.canShare?.({files:[cameraFile]}))throw Error("File sharing unavailable.");
  await navigator.share({files:[cameraFile]});
  $("cameraRollStatus").textContent="Share menu closed. Check your Photos app if you selected Save Image.";
 }catch(error){if(error.name!=="AbortError")$("cameraRollStatus").textContent="Your browser could not open the share menu. Touch and hold the photo or use Download original."; }
 };
 async function prepareCameraRoll(f){
  if(cameraBusy)return;cameraBusy=true;
  try{clearCamera();status("Preparing your photo for your camera roll…");const r=await call("download",{gallery,file:f.id},token);
   const blob=await deliveryCopy(f,await readDelivery(r,f.mime,f.bytes));cameraFile=new File([blob],f.filename,{type:f.mime||blob.type});cameraURL=URL.createObjectURL(cameraFile);
   $("cameraRollImage").src=cameraURL;$("cameraRollImage").alt="Gallery photograph";$("downloadCameraRoll").href=cameraURL;$("downloadCameraRoll").download=f.filename;
   const supported=!!(navigator.share&&navigator.canShare?.({files:[cameraFile]}));$("shareCameraRoll").hidden=!supported;
   $("cameraRollStatus").textContent=supported?"Tap Open share menu, then choose Save Image or your device’s photo-saving option.":"Touch and hold the photo, then choose Save Image, or use Download original.";
   cameraDialog.showModal();status("Original photo ready to save.");
  }finally{cameraBusy=false;}
 }
 let favoritesOnly=false;const cards=new Map();let active=0,prepared=[],preparedKey="",busy=false,zipBusy=false,shareIndex=0,shareSelectionKey="",zipSelectionKey="",zipIndex=0;
 const grid=$("guestPhotos"),INITIAL_PHOTOS=25;let photoLimit=INITIAL_PHOTOS;
 const morePanel=el("div");morePanel.className="gallery-more-panel";morePanel.hidden=true;
 const moreCount=el("p");moreCount.className="gallery-more-count";moreCount.setAttribute("aria-live","polite");
 const more=galleryControl(el("button"),"down","View more");more.className+=" secondary gallery-more-button";more.setAttribute("aria-controls","guestPhotos");
 morePanel.append(moreCount,more);grid.after(morePanel);
 // Refresh short-lived signed links without replacing the gallery or resetting favorites.
 let previewRefreshedAt=Date.now(),lastRefreshAttempt=0,refreshInFlight=null;
 const previewFiles=new Map(data.files.map(f=>[f.id,f]));
 async function refreshPreviews(force=false){
  if(refreshInFlight)return refreshInFlight;
  const now=Date.now();
  if(!force&&now-previewRefreshedAt<12*60*1000)return;
  if(now-lastRefreshAttempt<15000)return;
  lastRefreshAttempt=now;
  refreshInFlight=(async()=>{const fresh=await call("view",{gallery},token);for(const file of fresh.files||[]){const f=previewFiles.get(file.id);if(f)f.preview=file.preview;}previewRefreshedAt=Date.now();})().finally(()=>{refreshInFlight=null;});
  return refreshInFlight;
 }
 const previewURL=f=>{try{return f.preview?safeURL(f.preview):null;}catch{return null;}};
 function requestImage(img,url){return new Promise((resolve,reject)=>{
  let ended=false;const cleanup=()=>{clearTimeout(timeout);img.removeEventListener("load",loaded);img.removeEventListener("error",failed);};
  const finish=ok=>{if(ended)return;ended=true;cleanup();if(ok)resolve();else{img.removeAttribute("src");reject(Error("Preview unavailable"));}};
  const loaded=()=>finish(true),failed=()=>finish(false),timeout=setTimeout(failed,18000);
  img.addEventListener("load",loaded);img.addEventListener("error",failed);img.loading="eager";img.src=url;
  if(img.complete&&img.naturalWidth)loaded();
 });}
 async function loadPreview(img,f){
  await refreshPreviews().catch(()=>{});
  let url=previewURL(f);
  if(url){try{await requestImage(img,url);return;}catch{}}
  await refreshPreviews(true);
  url=previewURL(f);
  if(!url)throw Error("Preview unavailable");
  await requestImage(img,url);
 }
 const bulk=el("button","Save all to Photos");bulk.type="button";bulk.id="bulkCameraRoll";
 const downloads=el("details");downloads.className="gallery-download-menu";downloads.append(galleryControl(el("summary"),"down","More gallery options"));downloads.append(bulk,$("guestPrintSlot"),$("galleryEditRequests"));$("guestActions").after($("deliveryStatus"),downloads);
 const coverDownload=galleryControl(el("button"),"download","Download all");
 coverDownload.className+=" gallery-cover-download";coverDownload.hidden=true;
 const deadline=el("p");deadline.className="gallery-cover-deadline";deadline.hidden=true;
 const toolbarDeadline=el("p");toolbarDeadline.id="galleryDownloadDeadline";toolbarDeadline.className="gallery-download-deadline";toolbarDeadline.hidden=true;
 $("guestActions").after(toolbarDeadline);
 // Show only a deadline supplied for this authorized view, not a guess from the session date.
 // An expiring legacy guest link does not imply its verified account access ends.
 const expiry=data.gallery.delivery_expires_at||(token?data.gallery.invite_expires_at:null);
 if(typeof expiry==="string"&&/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(expiry)&&Number.isFinite(Date.parse(expiry))&&Date.parse(expiry)>Date.now()){
  const formatted=new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date(expiry));
  for(const note of [deadline,toolbarDeadline]){
   const time=el("time",formatted);time.dateTime=expiry;
   note.append(document.createTextNode("Downloads available until "),time);note.hidden=false;
  }
  $("zipButtons").setAttribute("aria-describedby",toolbarDeadline.id);
 }
 const saveTip=el("p","On iPhone: find your ZIP in Files. To save one picture, tap Save to Camera Roll, then choose Save Image.");
 saveTip.className="gallery-save-tip";
 downloads.before(saveTip);
 grid.addEventListener("click",event=>{if(event.target.closest?.(".gallery-print-add"))downloads.open=true;},true);
 const hero=el("section");hero.className="gallery-hero";$("guestTitle").before(hero);let mirror=null;const coverImage=$("guestCover");const coverOptions=[cover,...data.files.filter(f=>f!==cover&&f.preview&&raster(f.mime))].filter(Boolean);let coverIndex=0;function showCover(){if(coverIndex>=coverOptions.length){coverImage.hidden=true;coverImage.removeAttribute("src");return;}coverImage.hidden=false;coverImage.src=safeURL(coverOptions[coverIndex++].preview);}coverImage.onerror=showCover;hero.append(coverImage);const intro=el("div");intro.className="gallery-intro";intro.append(el("p","MONSE MEDIA"),$("guestTitle"),$("guestDate"));const enter=el("button","View Gallery");enter.type="button";enter.onclick=()=>$("guestActions").scrollIntoView({behavior:"smooth"});intro.append(coverDownload,deadline,enter);hero.append(intro);
 const viewer=$("photoDialog"),controls=el("div");controls.className="gallery-viewer-controls";const back=galleryControl(el("button"),"left","Previous photo",true),forward=galleryControl(el("button"),"right","Next photo",true),fav=galleryControl(el("button"),"heart","Favorite"),get=galleryControl(el("button"),"download","Download"),saveView=galleryControl(el("button"),"share","Save to Camera Roll"),play=galleryControl(el("button"),"play","Slideshow"),position=el("span");position.className="gallery-viewer-count";position.setAttribute("aria-live","polite");const viewerNav=el("div");viewerNav.className="viewer-navigation";viewerNav.append(back,position,forward);const viewerActions=el("div");viewerActions.className="viewer-actions";const requestEdit=galleryControl(el("button"),"edit","Request edit");requestEdit.classList.add("mm-edit-viewer-button");viewerActions.append(fav,get,saveView,play);if(window.MonsePhotoEdits)viewerActions.append(requestEdit);const viewerUsage=el("p","AI editing or alteration is not permitted without prior written permission from Monse Media.");viewerUsage.className="gallery-save-tip gallery-ai-usage";controls.append(viewerNav,viewerActions,viewerUsage);viewer.append(controls);let timer=null;
 let viewerGeneration=0,viewerObjectURL=null;
 const full=$("fullPhoto"),viewerMessage=el("p");viewerMessage.className="gallery-viewer-message";viewerMessage.hidden=true;viewerMessage.setAttribute("role","status");full.after(viewerMessage);
 function clearViewerImage(){viewerGeneration++;full.removeAttribute("src");if(viewerObjectURL){URL.revokeObjectURL(viewerObjectURL);viewerObjectURL=null;}full.style.visibility="hidden";}
 viewer.addEventListener("close",()=>{clearViewerImage();viewerMessage.hidden=true;});
 async function showViewer(){
  const list=visible(),f=list[active];if(!f)return;
  clearViewerImage();const generation=viewerGeneration;
  position.textContent=(active+1)+" / "+list.length;galleryControl(fav,"heart",f.favorite?"Favorited":"Favorite");fav.setAttribute("aria-pressed",String(!!f.favorite));back.disabled=active===0;forward.disabled=active===list.length-1;
  viewerMessage.textContent="Loading photo…";viewerMessage.hidden=false;
  if(!viewer.open)viewer.showModal();
  // Load into a separate image so rapid carousel navigation cannot show the wrong photo.
  const image=new Image();
  try{
   try{await loadPreview(image,f);}catch{
    if(generation!==viewerGeneration)return;
    const d=await call("download",{gallery,file:f.id},token);
    if(generation!==viewerGeneration)return;
    if(d.url){await requestImage(image,safeURL(d.url));}
    else{const blob=await readDelivery(d,f.mime,f.bytes);if(generation!==viewerGeneration)return;const url=URL.createObjectURL(blob);try{await requestImage(image,url);}catch(error){URL.revokeObjectURL(url);throw error;}if(generation!==viewerGeneration){URL.revokeObjectURL(url);return;}viewerObjectURL=url;}
   }
   if(generation!==viewerGeneration)return;
   full.src=image.src;full.style.visibility="visible";viewerMessage.hidden=true;
  }catch{if(generation===viewerGeneration){viewerMessage.textContent="This photo could not load. Try opening it again or download the original.";}}
 }
 function step(n){active=Math.max(0,Math.min(active+n,visible().length-1));showViewer();}
 back.onclick=()=>step(-1);forward.onclick=()=>step(1);fav.onclick=guard(async()=>{const f=visible()[active];if(!f)return;fav.disabled=true;try{const result=await call("favorite",{gallery,file:f.id,favorite:!f.favorite},token);f.favorite=result.favorite;const heart=cards.get(f.id).querySelector(".gallery-heart");galleryControl(heart,"heart",f.favorite?"Remove favorite":"Add to favorites",true);heart.setAttribute("aria-pressed",String(f.favorite));filter();if(visible().length)showViewer();else viewer.close();}finally{fav.disabled=false;}});
 get.onclick=()=>cards.get(visible()[active]?.id)?.querySelector(".gallery-original-download")?.click();saveView.onclick=()=>cards.get(visible()[active]?.id)?.querySelector(".camera-roll-button")?.click();
 function stop(){clearInterval(timer);timer=null;galleryControl(play,"play","Slideshow");play.setAttribute("aria-pressed","false");}play.onclick=()=>{if(timer){stop();return;}galleryControl(play,"pause","Pause");play.setAttribute("aria-pressed","true");timer=setInterval(()=>{if(active>=visible().length-1){stop();return;}step(1);},3500);};viewer.addEventListener("close",stop);let swipe=null;viewer.addEventListener("touchstart",e=>{swipe=e.changedTouches[0].clientX;},{passive:true});viewer.addEventListener("touchend",e=>{if(swipe===null)return;const dx=e.changedTouches[0].clientX-swipe;swipe=null;if(Math.abs(dx)>45)step(dx<0?1:-1);},{passive:true});viewer.addEventListener("keydown",e=>{if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1);});const slideshow=galleryControl(el("button"),"play","Slideshow");slideshow.onclick=()=>{if(!visible().length)return;active=0;showViewer();if(viewer.open&&!timer)play.click();};$("guestActions").append(slideshow);
 const visible=()=>data.files.filter(f=>!favoritesOnly||f.favorite);
 function openSpecificPhoto(file){favoritesOnly=false;active=data.files.indexOf(file);if(active<0)return;filter();showViewer();}
 const edits=nativeDelivery?null:window.MonsePhotoEdits?.mountGallery({gallery:data.gallery.id,token,files:data.files,viewer,openPhoto:openSpecificPhoto,onBeforeOpen:stop,loadPhoto:loadPreview});
 if(edits){requestEdit.onclick=()=>edits.open(visible()[active]);const seeEdits=galleryControl(el("button"),"edit","Edit requests");seeEdits.onclick=()=>$("galleryEditRequests").scrollIntoView({behavior:"smooth"});$("galleryEditRequests").before(seeEdits);}

 function renderWindow(){
  const list=visible(),shown=list.slice(0,photoLimit),shownIds=new Set(shown.map(f=>f.id));
  for(const f of data.files){const card=cards.get(f.id);card.hidden=!shownIds.has(f.id);if(!card.hidden&&card.dataset.state==="idle"){if(previewObserver)previewObserver.observe(card);else enqueuePreview(card);}}
  morePanel.hidden=false;more.hidden=shown.length>=list.length;moreCount.textContent=list.length?"Showing "+shown.length+" of "+list.length+(favoritesOnly?" favorites":" photos"):(favoritesOnly?"No favorites yet. Tap a heart on any photo to save it here.":"No photos are available to download yet.");
 }
 more.onclick=e=>{const list=visible(),firstNew=cards.get(list[photoLimit]?.id);photoLimit=list.length;renderWindow();if(firstNew&&!firstNew.hidden){if(e.detail===0||more.hidden)firstNew.querySelector(".gallery-photo-open")?.focus({preventScroll:true});firstNew.scrollIntoView({block:"nearest"});}};
 function filter(){
  const list=visible();active=Math.max(0,Math.min(active,list.length-1));renderWindow();
  $("showAllPhotos").setAttribute("aria-pressed",String(!favoritesOnly));$("showFavoritePhotos").setAttribute("aria-pressed",String(favoritesOnly));galleryControl($("showFavoritePhotos"),"heart","Favorites ("+data.files.filter(f=>f.favorite).length+")");
  const key=selectionKey(list);if(key!==shareSelectionKey){prepared=[];preparedKey="";shareIndex=0;shareSelectionKey=key;}
  updateBulkLabel();renderZip();mirror?.sync();if(!busy&&!zipBusy)status(list.length+(favoritesOnly?" favorites":" photos"));
 }
 // Prepare originals with limited concurrency. Results stay in gallery order.
 const MIB=1024*1024;
 function selectionKey(list){return (favoritesOnly?"favorites:":"all:")+list.map(f=>f.id).join(",");}
 function splitOriginals(list,maxBytes,maxCount){
  const groups=[],oversize=[];let group=[],size=0;
  for(const f of list){const n=Number(f.bytes);if(!Number.isFinite(n)||n<=0||n>maxBytes){oversize.push(f);continue;}
   if(group.length&&(size+n>maxBytes||group.length>=maxCount)){groups.push(group);group=[];size=0;}
   group.push(f);size+=n;
  }if(group.length)groups.push(group);return {groups,oversize};
 }
 async function fetchBatch(batch,label,convert){
  const results=new Array(batch.length);let next=0,complete=0,failure=null;
  async function worker(){while(!failure&&next<batch.length){const i=next++,f=batch[i];try{
   const d=await call("download",{gallery,file:f.id},token);
   const blob=await readDelivery(d,f.mime,f.bytes);
   results[i]=await convert(f,await deliveryCopy(f,blob),i);status(label+": "+(++complete)+" / "+batch.length+" photos");
  }catch(error){failure=error;}}}
  status(label+": 0 / "+batch.length+" photos");
  await Promise.all(Array.from({length:Math.min(3,batch.length)},worker));
  if(failure)throw failure;return results;
 }
 const shareGroups=()=>splitOriginals(visible().filter(f=>raster(f.mime)),100*MIB,50);
 function updateBulkLabel(){
  const {groups,oversize}=shareGroups();const group=groups[shareIndex];
  const label=favoritesOnly?"Save favorites to Photos":"Save all to Photos";
  bulk.textContent=prepared.length?"Open share menu · "+prepared.length+" photos":shareIndex>0&&group?"Prepare next batch ("+(shareIndex+1)+" of "+groups.length+")":label+(groups.length>1?" · "+groups.length+" batches":"");
  bulk.disabled=busy||zipBusy||!groups.length;
  bulk.title=oversize.length?"Photos larger than 100 MB can be saved individually.":"";
 }
 bulk.onclick=guard(async()=>{
  if(busy||zipBusy)return;
  if(!navigator.share||!navigator.canShare){status("Use ZIP downloads on this browser.",true);return;}
  const key=selectionKey(visible()),{groups,oversize}=shareGroups(),batch=groups[shareIndex];
  if(!batch){status("Use individual downloads for photos too large to share.",true);return;}
  const batchKey=key+":"+shareIndex;
  if(prepared.length&&preparedKey===batchKey){
   busy=true;updateBulkLabel();try{
    await navigator.share({files:prepared});
    if(key!==selectionKey(visible()))return;
    prepared=[];preparedKey="";shareIndex++;
    if(shareIndex>=groups.length){shareIndex=0;status("All batches shared. Check Photos if you selected Save Images."+(oversize.length?" "+oversize.length+" oversized photos can be saved individually.":""));}
    else status("Share menu closed. Prepare the next batch when ready.");
   }catch(e){if(e.name!=="AbortError")status("Sharing unavailable. Try again or use ZIP.",true);}
   finally{busy=false;updateBulkLabel();renderZip();}return;
  }
  busy=true;updateBulkLabel();try{
   const files=await fetchBatch(batch,"Preparing batch "+(shareIndex+1)+" of "+groups.length,(f,blob)=>new File([blob],f.filename,{type:f.mime}));
   if(key!==selectionKey(visible()))return;
   if(!navigator.canShare({files})){status("This phone cannot share the batch. Use ZIP or save individual photos.",true);return;}
   prepared=files;preparedKey=batchKey;status("Tap again to open the share menu and choose Save Images."+(oversize.length?" "+oversize.length+" oversized photos can be saved individually.":""));
  }finally{busy=false;updateBulkLabel();renderZip();}
 });
 $("showAllPhotos").onclick=()=>{if(favoritesOnly)photoLimit=INITIAL_PHOTOS;favoritesOnly=false;active=0;filter();};$("showFavoritePhotos").onclick=()=>{if(!favoritesOnly)photoLimit=INITIAL_PHOTOS;favoritesOnly=true;active=0;filter();};
 const pendingPreviews=[];let previewActive=0;
 function enqueuePreview(card){if(card.hidden||card.dataset.state!=="idle")return;card.dataset.state="queued";pendingPreviews.push(card);drainPreviews();}
 function drainPreviews(){
  while(previewActive<3&&pendingPreviews.length){
   const card=pendingPreviews.shift();if(card.hidden){card.dataset.state="idle";continue;}
   previewActive++;card.dataset.state="loading";const f=previewFiles.get(card.dataset.fileId),image=card.querySelector("img"),message=card.querySelector(".gallery-photo-message"),retry=card.querySelector(".gallery-retry");
   message.textContent="Loading photo…";message.hidden=false;retry.hidden=true;
   loadPreview(image,f).then(()=>{card.dataset.state="ready";message.hidden=true;retry.hidden=true;}).catch(()=>{card.dataset.state="error";message.textContent="Photo not loaded";retry.hidden=false;}).finally(()=>{previewActive--;drainPreviews();});
  }
 }
 const previewObserver=typeof IntersectionObserver==="function"?new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting&&!entry.target.hidden){previewObserver.unobserve(entry.target);enqueuePreview(entry.target);}}},{rootMargin:"180px"}):null;
 for(const f of data.files){
  const card=el("article");card.className="delivery-photo";card.hidden=true;card.dataset.fileId=f.id;card.dataset.state="idle";cards.set(f.id,card);
  const image=el("img");image.alt="";image.decoding="async";image.width=400;image.height=500;
  const open=el("button");open.type="button";open.className="gallery-photo-open";open.setAttribute("aria-label","View photo");open.onclick=()=>{active=visible().indexOf(f);showViewer();};
  const loading=el("span","Loading photo…");loading.className="gallery-photo-message";loading.setAttribute("aria-hidden","true");
  const retry=el("button","Try again");retry.type="button";retry.className="secondary gallery-retry";retry.hidden=true;
  retry.onclick=()=>{card.dataset.state="idle";enqueuePreview(card);};
  card.append(image,loading,open,retry);
 const actions=el("div");actions.className="delivery-actions";
 const heart=el("button");heart.type="button";heart.className="secondary gallery-heart";galleryControl(heart,"heart",f.favorite?"Remove favorite":"Add to favorites",true);heart.setAttribute("aria-pressed",String(!!f.favorite));heart.onclick=guard(async()=>{heart.disabled=true;try{const result=await call("favorite",{gallery,file:f.id,favorite:!f.favorite},token);f.favorite=result.favorite;galleryControl(heart,"heart",f.favorite?"Remove favorite":"Add to favorites",true);heart.setAttribute("aria-pressed",String(f.favorite));filter();}finally{heart.disabled=false;}});
 const btn=el("button");btn.className="gallery-original-download";galleryControl(btn,"download","Download original",true);btn.onclick=guard(async()=>{btn.disabled=true;try{const r=await call("download",{gallery,file:f.id},token);if(r.urls||jpegRights?.isJPEG(f.mime,f.filename)){saveBlob(await deliveryCopy(f,await readDelivery(r,f.mime,f.bytes)),f.filename);}else{const a=el("a");a.href=safeURL(r.url);a.click();}}finally{btn.disabled=false;}});const save=galleryControl(el("button"),"share","Save to Camera Roll");save.type="button";save.className="secondary camera-roll-button";save.onclick=guard(async()=>{save.disabled=true;try{await prepareCameraRoll(f);}finally{save.disabled=false;}});actions.append(heart,btn);if(raster(f.mime))actions.append(save);printDraft?.action(f,actions);card.append(actions);$("guestPhotos").append(card);}
 function renderZip(){
  const host=$("zipButtons"),selection=visible(),key=selectionKey(selection),{groups,oversize}=splitOriginals(selection,150*MIB,100);
  if(zipSelectionKey!==key){zipSelectionKey=key;zipIndex=0;}
  host.replaceChildren();
  coverDownload.hidden=!groups.length;
  coverDownload.onclick=null;
  if(oversize.length)host.append(el("p",oversize.length+" photos over the ZIP size limit are available individually."));
  if(!groups.length)return;
  const label=favoritesOnly?"Download favorites as ZIP":"Download all as ZIP";
  const button=el("button",zipIndex>0?"Download next part ("+(zipIndex+1)+" of "+groups.length+")":label+(groups.length>1?" · "+groups.length+" parts":""));button.type="button";button.disabled=zipBusy||busy;host.append(button);
  galleryControl(coverDownload,"download",button.textContent);coverDownload.disabled=button.disabled;
  coverDownload.onclick=()=>{button.click();$("guestActions").scrollIntoView({block:"start"});};
  button.onclick=guard(async()=>{
   if(zipBusy||busy)return;const index=zipIndex,batch=groups[index],mode=favoritesOnly?"favorites":"gallery";if(!batch)return;
   zipBusy=true;button.disabled=true;coverDownload.disabled=true;updateBulkLabel();
   try{
    const entries=await fetchBatch(batch,"Preparing ZIP part "+(index+1)+" of "+groups.length,async(f,blob,j)=>{
     const name=String(f.filename).replace(/[\\/\x00-\x1f:*?"<>|]/g,"_");
     return {name:String(j+1).padStart(3,"0")+"-"+name,data:new Uint8Array(await blob.arrayBuffer())};
    });
    if(key!==selectionKey(visible())){status("Selection changed. Start a new download.");return;}
    const total=entries.reduce((n,x)=>n+x.data.length,0);if(total>150*MIB)throw Error("ZIP exceeds browser limit; download individual photos.");
    const blob=window.MonseZIP.create(entries);
    saveBlob(blob,"monse-media-"+mode+(groups.length>1?"-part-"+(index+1):"")+".zip");
    zipIndex=index+1;const done=zipIndex>=groups.length;if(done)zipIndex=0;
    status(done?"ZIP ready. On iPhone, open Files and look in Downloads.":"ZIP part "+(index+1)+" ready. Download the next part when you’re ready.");
   }finally{zipBusy=false;updateBulkLabel();renderZip();}
  });
 }

 // Mirror Hall only mounts after the existing authorized response returns previewable photos.
 const jumpToGrid=control=>{
  control.click();
  control.focus({preventScroll:true});
  $("guestActions").scrollIntoView({block:"start"});
 };
 mirror=window.MonseMirrorHall?.mount({
  host:hero,files:data.files.filter(f=>previewURL(f)),cover,load:loadPreview,
  open:openSpecificPhoto,save:prepareCameraRoll,grid:()=>jumpToGrid($("showAllPhotos")),
  favorites:()=>jumpToGrid($("showFavoritePhotos")),
  toggleFavorite:f=>cards.get(f.id)?.querySelector(".gallery-heart")?.click(),
  download:coverDownload,notice:deadline,
  more:()=>{downloads.open=true;downloads.querySelector("summary")?.focus({preventScroll:true});downloads.scrollIntoView({block:"start"});}
 });
 if(mirror){document.body.classList.add("mm-mirror-gallery");hero.className="mm-mirror-guest-hero";intro.className="mm-mirror-guest-info";enter.hidden=true;coverImage.hidden=true;const again=el("button","‹ Back to Mirror Hall");again.type="button";again.className="secondary mm-mirror-return";again.onclick=()=>mirror.focus();$("guestActions").prepend(again);}
 else showCover();
 $("closePhoto").onclick=()=>{$("photoDialog").close();$("fullPhoto").removeAttribute("src");};filter();
 const requestedPhoto=new URLSearchParams(location.search).get("photo");const requestedFile=data.files.find(f=>f.id===requestedPhoto);if(requestedFile)openSpecificPhoto(requestedFile);

})();
if($("directDeliveryList")){
 const workspace=$("dashboardWorkspace"),list=$("directDeliveryList");
 if(!workspace)return;
 window.MonsePhotoEdits?.mountDashboard({workspace});
 let epoch=0,loaded=false,pending=null;
 const closed=()=>workspace.hidden||workspace.classList.contains("hidden");
 const reset=()=>{
  epoch++;loaded=false;pending?.abort();pending=null;list.replaceChildren();
 };
 const update=async()=>{
  if(closed()){reset();return;}
  if(loaded)return;
  loaded=true;
  const id=++epoch,controller=new AbortController();
  pending=controller;
  const current=()=>id===epoch&&!closed()&&!controller.signal.aborted;
  const sources=[{name:"native",request:()=>callNative("list",{},"",controller.signal)},{name:"legacy",request:()=>callLegacy("list",{},"",controller.signal)}];
  function renderSources(){
   if(!current())return;
   const items=[];
   for(const source of sources){
    for(const g of source.rows||[]){
     if(typeof g?.id!=="string"||typeof g.title!=="string")continue;
     const a=el("a");
     a.href="private-gallery.html?"+(source.name==="native"?"delivery=b2&":"")+"gallery="+encodeURIComponent(g.id);
     if(g.cover){try{const img=el("img");img.alt="";img.src=safeURL(g.cover);img.loading="lazy";a.append(img);}catch{}}
     a.append(el("strong",g.title),el("small",(g.session_date?g.session_date+" · ":"")+(g.locked?"Awaiting confirmed payment · Gallery locked":"Delivered · View gallery")));
     items.push(a);
    }
   }
   if(items.length){list.replaceChildren(...items);return;}
   if(sources.some(s=>!s.done)){list.textContent="Checking your delivered galleries…";return;}
   if(sources.some(s=>s.rows)&&!sources[0].problem){list.replaceChildren(el("p","No directly delivered galleries yet."));return;}
   list.textContent="Your directly delivered galleries could not be loaded. Refresh to try again.";
  }
  renderSources();
  try{
   await Promise.all(sources.map(async source=>{
    try{
     const data=await source.request();
     if(!Array.isArray(data?.galleries))throw Error("Gallery list is unavailable.");
     source.rows=data.galleries;
    }catch(error){
     // Native galleries are intentionally optional for legacy-only accounts or
     // while routing is off. A real native failure must not hide legacy cards.
     source.problem=source.name==="native"&&error?.status!==401&&!(error?.status===503&&error.message==="Cloudflare gallery delivery is off.");
    }finally{source.done=true;renderSources();}
   }));
  }finally{
   if(pending===controller)pending=null;
  }
 };
 // Reset synchronously on the dashboard lock, before a pending response may
 // settle. Also recognize a close/reopen batched into one observer callback.
 workspace.addEventListener("monse-dashboard-lock",reset);
 new MutationObserver(records=>{
  if(!closed()&&records.some(r=>r.attributeName==="hidden"?r.oldValue!==null:/(^|\s)hidden(\s|$)/.test(r.oldValue||"")))reset();
  void update();
 }).observe(workspace,{attributes:true,attributeFilter:["hidden","class"],attributeOldValue:true});
 void update();
}
});


