"use strict";
document.addEventListener("DOMContentLoaded",()=>{
const $=id=>document.getElementById(id);
if(($("deliveryWorkspace")&&(!$("manageClient")||!$("sendQueuedNow")))||($("guestPhotos")&&(!$("guestActions")||!$("cameraRollDialog")))){const next=new URL(location.href);if(next.searchParams.get("v")!=="20261216-8"){next.searchParams.set("v","20261216-8");location.replace(next.href);}return;}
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
const take=r=>{if(r.error)throw new Error(r.error.message||"Request failed.");return r.data;};
const guard=fn=>async e=>{e?.preventDefault();try{await fn(e);}catch(err){status(err.message||"Request failed.",true);}};
const endpoint="https://shbecujbizdpikbdgqgb.supabase.co/functions/v1/private-gallery";
async function call(action,body={},token=""){
 const headers={"Content-Type":"application/json","apikey":"sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc"};
 if(!token){const s=await getDeliveryClient();const session=take(await s.auth.getSession()).session;if(!session)throw new Error("Please sign in.");headers.Authorization="Bearer "+session.access_token;}
 const r=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify({action,...body,...(token?{token}:{})}),cache:"no-store"});
 const data=await r.json();if(!r.ok)throw new Error(data.error||"Gallery unavailable.");return data;
}
const sha=async token=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
// A logical file can contain multiple private storage objects, with no application-level size cap.
const PART_BYTES=16*1024*1024, SINGLE_BYTES=32*1024*1024;
const raster=m=>/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(m||"");
const fileMime=f=>f.type||({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif",avif:"image/avif",bmp:"image/bmp",tiff:"image/tiff",tif:"image/tiff",heic:"image/heic",heif:"image/heif",pdf:"application/pdf",mp4:"video/mp4",mov:"video/quicktime",zip:"application/zip"}[f.name.split(".").pop().toLowerCase()]||"application/octet-stream");
const partPaths=f=>Number(f.part_count)>1?Array.from({length:Number(f.part_count)},(_,i)=>f.path+".part-"+(i+1)): [f.path];
async function readDelivery(d,mime,expected){
 const urls=d.urls||[d.url],parts=[];let size=0;
 for(const url of urls){const response=await fetch(safeURL(url),{cache:"no-store"});if(!response.ok)throw Error("A file part could not be retrieved. Try downloading again.");const blob=await response.blob();size+=blob.size;parts.push(blob);}
 if(Number.isFinite(Number(expected))&&size!==Number(expected))throw Error("File size verification failed. Please retry.");
 return new Blob(parts,{type:mime||"application/octet-stream"});
}
function saveBlob(blob,name){const href=URL.createObjectURL(blob),a=el("a");a.href=href;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}

function safeURL(value){const u=new URL(value);if(u.origin!=="https://shbecujbizdpikbdgqgb.supabase.co"||!u.pathname.startsWith("/storage/v1/object/sign/private-deliveries/"))throw new Error("Invalid photo address.");return u.href;}
if($("openDeliveryCalendar"))$("openDeliveryCalendar").onclick=()=>{
 const input=$("deliverySessionDate");
 if(typeof input.showPicker==="function"){try{input.showPicker();return;}catch{}}
 input.focus();input.click();
};
if($("deliveryWorkspace"))guard(async()=>{
 const s=await getDeliveryClient(), user=take(await s.auth.getUser()).user;
 if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw new Error("Please sign in from the studio dashboard first.");
 let clients=[],galleries=[],selected=null,busy=false,storageRows=[],currentInvitation=null,pollTimer=null,pollGeneration=0;
 const run=fn=>guard(async e=>{if(busy)return;busy=true;try{await fn(e);}finally{busy=false;}});
 const clientOf=g=>clients.find(c=>c.id===g.client_id);
 const clientName=c=>c?c.first_name+" "+c.last_name:"Unknown client";
 const fmtBytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+" GB":n>=1048576?(n/1048576).toFixed(1)+" MB":Math.round(n/1024)+" KB";
 async function allRows(table,columns){let out=[];for(let offset=0;;offset+=500){const rows=take(await s.from(table).select(columns).order("id").range(offset,offset+499));out.push(...rows);if(rows.length<500)return out;}}
 function renderHistory(){const q=$("gallerySearch").value.trim().toLowerCase(),history=$("deliveryHistory");history.replaceChildren();const filtered=galleries.filter(g=>[g.title,clientName(clientOf(g)),clientOf(g)?.email].join(" ").toLowerCase().includes(q));if(!filtered.length)history.append(el("p",q?"No matching galleries.":"No galleries yet."));
 for(const g of filtered){const item=el("article"), label=el("div"),title=el("strong",g.title),desc=el("p",clientName(clientOf(g))+" · "+(g.session_date||"No date")+" · "+(g.published?"Published":"Draft")+" · "+(g.token_hash&&Date.parse(g.invite_expires_at)>Date.now()?"Guest link active":g.published?"Guest link expired or revoked":storageRows.some(f=>f.gallery_id===g.id)?"Ready to publish":"Upload photos first")+" · "+storageRows.filter(f=>f.gallery_id===g.id).length+" photos");label.append(title,desc);const button=el("button","Manage");button.type="button";button.onclick=run(()=>edit(g.id));const actions=el("div");actions.className="delivery-actions";const del=el("button","Delete");del.type="button";del.className="secondary danger";del.setAttribute("aria-label","Delete "+g.title);del.onclick=run(()=>deleteGallery(g.id));actions.append(button,del);item.append(label,actions);history.append(item);}}
 function showClientEditor(){const c=clients.find(x=>x.id===$("manageClient").value),form=$("editClientForm");form.hidden=!c;if(!c)return;for(const key of ["first_name","last_name","email","phone"])form.elements[key].value=c[key]||"";const locked=!!c.account_id||galleries.some(g=>g.client_id===c.id&&g.published);form.elements.email.readOnly=locked;$("clientEditNote").textContent=locked?"Email is locked because this client is linked to an account or has a published gallery. Contact details and name can still be edited.":"Edit the invitation email only after confirming it belongs to this client.";}
 async function refresh(){
 clients=(await allRows("delivery_clients","*")).sort((a,b)=>a.first_name.localeCompare(b.first_name));
 galleries=(await allRows("delivery_galleries","*")).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 storageRows=await allRows("delivery_files","id,gallery_id,bytes");
 $("deliveryStorage").textContent=storageRows.length+" photos · "+fmtBytes(storageRows.reduce((n,x)=>n+Number(x.bytes),0))+" stored in direct galleries (excludes other website files).";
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
 async function edit(id,keepShare=false){selected=galleries.find(g=>g.id===id);if(!selected)throw new Error("Gallery not found.");
 $("galleryEditor").hidden=false;$("editTitle").textContent=selected.title;$("editClient").textContent=clientName(clientOf(selected))+" · "+clientOf(selected).email;
 $("editGalleryForm").elements.title.value=selected.title;$("editGalleryForm").elements.session_date.value=selected.session_date||"";
 $("deleteDelivery").disabled=false;
 const metrics=$("galleryMetrics");metrics.replaceChildren();const rows=storageRows.filter(x=>x.gallery_id===id);
 for(const [label,value] of [["Views",selected.view_count],["Download requests",selected.download_count],["Photos / storage",rows.length+" · "+fmtBytes(rows.reduce((n,x)=>n+Number(x.bytes),0))],["Last viewed",selected.last_viewed_at?new Date(selected.last_viewed_at).toLocaleString():"Not viewed"]]){const m=el("div");m.append(el("strong",String(value)),el("span",label));metrics.append(m);}
 const pending=await refreshInvitation(id);if(pending&&["pending","processing"].includes(pending.status))watchInvitation(id);if(!keepShare){$("shareBox").hidden=true;$("shareUrl").value="";$("emailInvite").removeAttribute("href");}
 const list=$("fileList");list.replaceChildren();const photos=(await allRows("delivery_files","*")).filter(x=>x.gallery_id===id).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
 const favoriteMetric=el("div");favoriteMetric.append(el("strong",String(photos.filter(x=>x.favorite).length)),el("span","Favorites"));metrics.append(favoriteMetric);
 const previewPaths=photos.filter(f=>raster(f.mime)&&Number(f.part_count||1)===1).map(f=>f.path);const previews=previewPaths.length?take(await s.storage.from("private-deliveries").createSignedUrls(previewPaths,300)):[];const urls=new Map(previews.map(x=>[x.path,x.signedUrl]));
 for(const f of photos){const item=el("article"),label=el("div",f.filename+(f.favorite?" · ♥ Favorite":""));label.className="delivery-file-title";
 if(urls.get(f.path)){const img=el("img");img.className="delivery-thumb";img.alt=f.filename;img.src=safeURL(urls.get(f.path));img.loading="lazy";item.append(img);}
 const cover=el("button",selected.cover_file_id===f.id?"Cover selected":"Set as cover");cover.type="button";cover.className="secondary";cover.disabled=selected.cover_file_id===f.id||!raster(f.mime)||Number(f.part_count||1)>1;cover.onclick=run(async()=>{take(await s.from("delivery_galleries").update({cover_file_id:f.id}).eq("id",id).select("id").single());await refresh();await edit(id);status("Gallery cover updated.");});
 const remove=el("button","Remove");remove.type="button";remove.disabled=selected.published;remove.onclick=run(async()=>{if(!confirm("Remove this photo permanently?"))return;take(await s.storage.from("private-deliveries").remove(partPaths(f)));take(await s.from("delivery_files").delete().eq("id",f.id));await refresh();await edit(id);status("Photo removed.");});item.append(label,cover,remove);list.append(item);}
 $("publishInvite").disabled=!photos.length;$("publishReadiness").textContent=photos.length?(selected.published?"Gallery published. Generate or rotate a guest link below.":photos.length+" photos ready. Click Publish & generate link to share them."):"Upload photos first. Publishing becomes available as soon as at least one photo is uploaded.";
 if(!photos.length)list.append(el("p","No photos uploaded."));$("uploadDelivery").querySelectorAll("button,input[type=file]").forEach(control=>control.disabled=selected.published);$("galleryEditor").scrollIntoView({behavior:"smooth",block:"nearest"});
 }
 $("gallerySearch").oninput=renderHistory;$("manageClient").onchange=showClientEditor;
 $("editClientForm").onsubmit=run(async e=>{const c=clients.find(x=>x.id===$("manageClient").value);if(!c)return;const data=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(data))data[k]=data[k].trim();data.email=data.email.toLowerCase();if(c.account_id||galleries.some(g=>g.client_id===c.id&&g.published))delete data.email;take(await s.from("delivery_clients").update(data).eq("id",c.id).select("id").single());const id=selected?.id;await refresh();if(id)await edit(id);status("Client details saved.");});
 $("editGalleryForm").onsubmit=run(async e=>{const id=selected.id,data=Object.fromEntries(new FormData(e.target));data.title=data.title.trim();data.session_date=data.session_date||null;take(await s.from("delivery_galleries").update(data).eq("id",id).select("id").single());await refresh();await edit(id);status("Session details saved.");});
 async function deleteGallery(id){
 const g=galleries.find(x=>x.id===id);if(!g)throw Error("Gallery not found.");
 const warning="Permanently delete \""+g.title+"\" for "+clientName(clientOf(g))+" and all its photos? "+(g.published?"This will revoke client access immediately. ":"")+"This cannot be undone.";
 if(!confirm(warning))return;
 status("Deleting gallery and stored photos…");
 take(await s.from("delivery_galleries").update({published:false,token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());
 const photos=(await allRows("delivery_files","id,gallery_id,path,part_count")).filter(f=>f.gallery_id===id);
 const paths=new Set(photos.flatMap(partPaths));for(let offset=0;;offset+=100){const batch=take(await s.storage.from("private-deliveries").list(id,{limit:100,offset,sortBy:{column:"name",order:"asc"}}));for(const entry of batch){if(entry.id&&entry.name)paths.add(id+"/"+entry.name);}if(batch.length<100)break;}
 const stored=[...paths];for(let i=0;i<stored.length;i+=50)take(await s.storage.from("private-deliveries").remove(stored.slice(i,i+50)));
 for(let i=0;i<photos.length;i+=50)take(await s.from("delivery_files").delete().in("id",photos.slice(i,i+50).map(f=>f.id)));
 take(await s.from("delivery_galleries").delete().eq("id",id).eq("published",false).select("id").single());
 const previous=selected?.id;await refresh();if(previous===id){selected=null;$("galleryEditor").hidden=true;}else if(previous){await edit(previous);}status("Gallery deleted. The client record and other galleries were retained.");
 }
 $("deleteDelivery").onclick=run(()=>selected?deleteGallery(selected.id):Promise.resolve());
 $("newClient").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(f))f[k]=f[k].trim();f.email=f.email.toLowerCase();const c=take(await s.from("delivery_clients").insert(f).select("id").single());e.target.reset();await refresh();$("deliveryClients").value=c.id;status("Client added.");});
 $("newGallery").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));f.title=f.title.trim();f.session_date=f.session_date||null;const g=take(await s.from("delivery_galleries").insert(f).select("id").single());e.target.reset();await refresh();await edit(g.id);status("Gallery created. Upload photos to continue.");});
 // Cap network concurrency across files and parts, rather than starting an unbounded number of requests.
 const uploadLimit=6,fileLimit=3,partLimit=3;
 function limiter(max){let active=0;const queue=[];const drain=()=>{while(active<max&&queue.length){const {fn,resolve,reject}=queue.shift();active++;Promise.resolve().then(fn).then(resolve,reject).finally(()=>{active--;drain();});}};return fn=>new Promise((resolve,reject)=>{queue.push({fn,resolve,reject});drain();});}
 async function workers(count,limit,work){let next=0;await Promise.all(Array.from({length:Math.min(count,limit)},async()=>{while(next<count){const i=next++;await work(i);}}));}
 $("uploadDelivery").onsubmit=run(async e=>{
 const id=selected.id,form=e.target,photos=[...Array.from(form.elements.photos.files),...Array.from(form.elements.folder?.files||[])];if(!photos.length){status("Choose files or a folder to upload.",true);return;}
 const settings={location:form.elements.removeLocation?.checked??true,device:form.elements.removeDevice?.checked??true},privacy=$("privacyStatus");
 if((settings.location||settings.device)&&!window.MonsePhotoPrivacy)throw Error("Privacy processor has not loaded. Refresh the gallery page before uploading.");
 if(!settings.location&&!settings.device&&!confirm("Upload the original, unchanged image files? They may include private metadata such as GPS and device identifiers."))return;
 const unsupported=photos.filter(f=>fileMime(f)!=="image/jpeg");
 const allowOriginal=!(settings.location||settings.device)||!unsupported.length||confirm(unsupported.length+" selected file(s) are not JPEGs. These formats can be uploaded in their original quality, but their metadata cannot be checked or cleaned by the current privacy processor. Upload those files unchanged? Select Cancel to skip them and upload only JPEGs.");
 let uploaded=0,cleaned=0,originals=0,alreadyClean=0,finished=0,confirmedBytes=0,activeFiles=0;const failures=[],failedFiles=[];const button=form.querySelector("button");button.disabled=true;
 const inputs=[form.elements.photos,form.elements.folder].filter(Boolean);inputs.forEach(input=>input.disabled=true);
 const queue=limiter(uploadLimit);
 const progress=()=>{const message="Uploading "+photos.length+" files · "+uploaded+" saved · "+finished+" of "+photos.length+" processed · "+fmtBytes(confirmedBytes)+" saved"+(activeFiles?" · "+activeFiles+" active":"");status(message);privacy.textContent=message;};
 try{
 progress();
 await workers(photos.length,fileLimit,async i=>{
  const f=photos[i],path=id+"/"+crypto.randomUUID();activeFiles++;progress();
  try{
   if(!f.size)throw Error("The file is empty.");
   const mime=fileMime(f),original=f.type===mime?f:new File([f],f.name,{type:mime,lastModified:f.lastModified});
   let result={file:original,changed:false,unchanged:true};
   if(settings.location||settings.device){
    if(mime==="image/jpeg"){try{result=await window.MonsePhotoPrivacy.process(original,settings);}catch(error){if(!confirm(f.name+": "+error.message+" Upload the original unchanged instead? Private metadata may remain."))throw error;}}
    else if(!allowOriginal)throw Error("Skipped because metadata privacy could not be checked.");
   }
   const image=result.file,parts=image.size>SINGLE_BYTES?Math.ceil(image.size/PART_BYTES):1,stored=[];let partError=null;
   try{
    // Wait for in-flight parts before cleanup. Never leave successful parts from a failed file intentionally.
    await workers(parts,partLimit,async p=>{
     if(partError)return;
     const key=parts>1?path+".part-"+(p+1):path;
     const payload=parts>1?image.slice(p*PART_BYTES,Math.min(image.size,(p+1)*PART_BYTES),"application/octet-stream"):image;
     const type=parts===1&&raster(mime)?mime:"application/octet-stream";
     try{await queue(async()=>{if(partError)return;take(await s.storage.from("private-deliveries").upload(key,payload,{contentType:type,upsert:false}));stored.push(key);});}catch(error){partError=partError||error;}
    });
    if(partError)throw partError;
    take(await s.from("delivery_files").insert({gallery_id:id,path,filename:image.name,mime,bytes:image.size,part_count:parts}));
   }catch(error){if(stored.length)await s.storage.from("private-deliveries").remove(stored);throw error;}
   uploaded++;confirmedBytes+=image.size;if(result.changed)cleaned++;else if(result.unchanged)originals++;else alreadyClean++;
  }catch(error){failures.push(f.name+": "+(error.message||"Upload failed."));failedFiles.push({file:f,index:i});}
  finally{activeFiles--;finished++;progress();}
 });
 if(uploaded){inputs.forEach(input=>input.value="");if(failedFiles.length&&typeof DataTransfer==="function"){try{const transfer=new DataTransfer();failedFiles.sort((a,b)=>a.index-b.index).forEach(x=>transfer.items.add(x.file));form.elements.photos.files=transfer.files;}catch{}}await refresh();await edit(id);}
 const summary=uploaded+" uploaded · "+cleaned+" privacy-processed · "+alreadyClean+" checked with no matching private fields · "+originals+" unchanged";
 const details=failures.length?" · "+failures.length+" not uploaded. "+failures.join("; "):"";
 privacy.textContent=summary+details;privacy.classList.toggle("error",!!failures.length);status(summary+details,!!failures.length);
 }finally{button.disabled=!!selected?.published;inputs.forEach(input=>input.disabled=!!selected?.published);}
 });
 $("publishInvite").onclick=run(async()=>{if(!selected)return;const id=selected.id;status("Checking photos and generating private link…");const photos=(await allRows("delivery_files","id,gallery_id,mime,part_count")).filter(f=>f.gallery_id===id);if(!photos.length)throw new Error("Upload photos first.");if(selected.token_hash&&!confirm("Replace the prior guest link?"))return;const token=random(),expiry=new Date(Date.now()+Number($("inviteDays").value)*86400000).toISOString();take(await s.from("delivery_galleries").update({published:true,cover_file_id:selected.cover_file_id||photos.find(f=>raster(f.mime)&&Number(f.part_count)===1)?.id||null,token_hash:await sha(token),invite_expires_at:expiry}).eq("id",id).select("id").single());await refresh();await edit(id);const url=new URL("https://monsemedia.pages.dev/private-gallery?v=20261216-12");url.hash="token="+token;const c=clientOf(selected);$("shareUrl").value=url.href;const body="Hi "+c.first_name+",\n\nYour Monse Media gallery is ready! View and download your photos here:\n"+url.href+"\n\nYou can also create a verified account using this email to view your past galleries.\n\nThank you,\nMonse Media";$("emailInvite").href="mailto:"+encodeURIComponent(c.email)+"?subject="+encodeURIComponent("Your Monse Media gallery is ready")+"&body="+encodeURIComponent(body)+(c.email.toLowerCase()!=="mindymonserrath@gmail.com"?"&bcc="+encodeURIComponent("mindymonserrath@gmail.com"):"");$("queueInvite").disabled=false;$("shareBox").hidden=false;status("Gallery published. Send the invitation email or copy the link.");});
 $("queueInvite").onclick=run(async()=>{if(!selected||!$("shareUrl").value)return;const id=selected.id,token=new URLSearchParams(new URL($("shareUrl").value).hash.slice(1)).get("token");const row=take(await s.from("delivery_emails").insert({gallery_id:id,token}).select("id,status,created_at").single());$("queueInvite").disabled=true;displayInvitation(row);status("Invitation saved. Starting email delivery…");await requestDispatch(row.id);watchInvitation(id);});
 $("copyInvite").onclick=run(async()=>{await navigator.clipboard.writeText($("shareUrl").value);status("Private link copied.");});
 $("revokeInvite").onclick=run(async()=>{if(!selected||!confirm("Revoke the guest link? Account access remains available."))return;const id=selected.id;take(await s.from("delivery_galleries").update({token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());await refresh();await edit(id);status("Guest link revoked.");});
 $("unpublishDelivery").onclick=run(async()=>{if(!selected||!confirm("Unpublish this gallery for all clients?"))return;const id=selected.id;take(await s.from("delivery_galleries").update({published:false,token_hash:null,invite_expires_at:null}).eq("id",id).select("id").single());await refresh();await edit(id);status("Gallery unpublished.");});
 s.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){location.replace("admin.html");}});
 await refresh();$("deliveryWorkspace").hidden=false;status("Ready.");
})();
if($("guestPhotos"))guard(async()=>{
 const token=new URLSearchParams(location.hash.slice(1)).get("token")||"",gallery=new URLSearchParams(location.search).get("gallery")||"";
 const data=await call("view",{gallery},token);
 $("guestTitle").textContent=data.gallery.title;$("guestDate").textContent=data.gallery.session_date||"";
 $("guestAccount").hidden=!token;$("guestActions").hidden=false;$("downloadNote").hidden=false;
 const cover=data.files.find(f=>f.id===data.gallery.cover_file_id&&f.preview);if(cover){$("guestCover").src=safeURL(cover.preview);$("guestCover").hidden=false;}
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
  try{clearCamera();status("Preparing "+f.filename+" for your camera roll…");const r=await call("download",{gallery,file:f.id},token);
   const blob=await readDelivery(r,f.mime,f.bytes);cameraFile=new File([blob],f.filename,{type:f.mime||blob.type});cameraURL=URL.createObjectURL(cameraFile);
   $("cameraRollImage").src=cameraURL;$("cameraRollImage").alt=f.filename;$("downloadCameraRoll").href=cameraURL;$("downloadCameraRoll").download=f.filename;
   const supported=!!(navigator.share&&navigator.canShare?.({files:[cameraFile]}));$("shareCameraRoll").hidden=!supported;
   $("cameraRollStatus").textContent=supported?"Tap Save to Photos / Share, then choose Save Image or your device’s photo-saving option.":"Touch and hold the photo, then choose Save Image, or use Download original.";
   cameraDialog.showModal();status("Original photo ready to save.");
  }finally{cameraBusy=false;}
 }
 let favoritesOnly=false;const cards=new Map();function filter(){for(const f of data.files)cards.get(f.id).hidden=favoritesOnly&&!f.favorite;$("showAllPhotos").setAttribute("aria-pressed",String(!favoritesOnly));$("showFavoritePhotos").setAttribute("aria-pressed",String(favoritesOnly));status(favoritesOnly?data.files.filter(f=>f.favorite).length+" favorites":data.files.length+" photos");}
 $("showAllPhotos").onclick=()=>{favoritesOnly=false;filter();};$("showFavoritePhotos").onclick=()=>{favoritesOnly=true;filter();};
 for(const f of data.files){const card=el("article");card.className="delivery-photo";cards.set(f.id,card);
 if(f.preview&&raster(f.mime)){const image=el("img");image.src=safeURL(f.preview);image.alt=f.filename;image.loading="lazy";const open=el("button","View photo");open.type="button";open.className="secondary";open.onclick=()=>{$("fullPhoto").src=image.src;$("photoDialog").showModal();};card.append(image,open);}else if(raster(f.mime)&&Number(f.part_count)>1){const open=el("button","View full photo");open.className="secondary";open.onclick=guard(async()=>{open.disabled=true;try{const d=await call("download",{gallery,file:f.id},token);const blob=await readDelivery(d,f.mime,f.bytes);const url=URL.createObjectURL(blob);$("fullPhoto").src=url;$("photoDialog").addEventListener("close",()=>URL.revokeObjectURL(url),{once:true});$("photoDialog").showModal();}finally{open.disabled=false;}});card.append(open);}
 card.append(el("p",f.filename));const actions=el("div");actions.className="delivery-actions";
 const heart=el("button",f.favorite?"♥ Favorited":"♡ Favorite");heart.type="button";heart.className="secondary";heart.setAttribute("aria-pressed",String(!!f.favorite));heart.onclick=guard(async()=>{heart.disabled=true;try{const result=await call("favorite",{gallery,file:f.id,favorite:!f.favorite},token);f.favorite=result.favorite;heart.textContent=f.favorite?"♥ Favorited":"♡ Favorite";heart.setAttribute("aria-pressed",String(f.favorite));filter();}finally{heart.disabled=false;}});
 const btn=el("button","Download");btn.onclick=guard(async()=>{btn.disabled=true;try{const r=await call("download",{gallery,file:f.id},token);if(r.urls){saveBlob(await readDelivery(r,f.mime,f.bytes),f.filename);}else{const a=el("a");a.href=safeURL(r.url);a.click();}}finally{btn.disabled=false;}});const save=el("button","Save to Camera Roll");save.type="button";save.className="secondary camera-roll-button";save.onclick=guard(async()=>{save.disabled=true;try{await prepareCameraRoll(f);}finally{save.disabled=false;}});actions.append(heart,btn);if(raster(f.mime))actions.append(save);card.append(actions);$("guestPhotos").append(card);}
 const groups=[];let group=[],size=0;const MAX=150*1024*1024;for(const file of data.files){const bytes=Number(file.bytes)||0;if(bytes>MAX)continue;if(group.length&&(size+bytes>MAX||group.length>=100)){groups.push(group);group=[];size=0;}group.push(file);size+=bytes;}if(group.length)groups.push(group);
 if(data.files.some(f=>Number(f.bytes)>MAX))$("zipButtons").append(el("p","Files over 150 MB are available through their individual Download buttons."));let zipBusy=false;for(let i=0;i<groups.length;i++){const batch=groups[i],button=el("button",groups.length===1?"Download all (ZIP)":"Download ZIP "+(i+1)+" of "+groups.length);button.type="button";button.onclick=guard(async()=>{if(zipBusy)return;zipBusy=true;const buttons=$("zipButtons").querySelectorAll("button");buttons.forEach(b=>b.disabled=true);try{const entries=[];let total=0;for(let j=0;j<batch.length;j++){const file=batch[j];status("Preparing ZIP: "+(j+1)+" of "+batch.length+" photos…");const d=await call("download",{gallery,file:file.id},token);const blob=await readDelivery(d,file.mime,file.bytes);const bytes=new Uint8Array(await blob.arrayBuffer());total+=bytes.length;if(total>MAX+52428800)throw Error("ZIP exceeds browser limit; download photos individually.");const name=String(file.filename).replace(/[\\/\x00-\x1f:*?"<>|]/g,"_");entries.push({name:String(j+1).padStart(3,"0")+"-"+name,data:bytes});}const blob=window.MonseZIP.create(entries),href=URL.createObjectURL(blob),a=el("a");a.href=href;a.download="monse-media-gallery"+(groups.length>1?"-part-"+(i+1):"")+".zip";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);status("ZIP prepared. Your browser will download it.");}finally{zipBusy=false;buttons.forEach(b=>b.disabled=false);}});$("zipButtons").append(button);}
 $("closePhoto").onclick=()=>{$("photoDialog").close();$("fullPhoto").removeAttribute("src");};filter();
})();
if($("directDeliveryList")){const workspace=$("dashboardWorkspace"),list=$("directDeliveryList");let loaded=false;
 const update=async()=>{if(workspace.hidden){loaded=false;list.replaceChildren();return;}if(loaded)return;loaded=true;try{const data=await call("list");if(workspace.hidden)return;list.replaceChildren();for(const g of data.galleries){const a=el("a");a.href="private-gallery.html?gallery="+encodeURIComponent(g.id);if(g.cover){const img=el("img");img.alt="";img.src=safeURL(g.cover);img.loading="lazy";a.append(img);}a.append(el("strong",g.title),el("small",g.session_date||"View private gallery"));list.append(a);}if(!data.galleries.length)list.append(el("p","No directly delivered galleries yet."));}catch{list.textContent="Your directly delivered galleries could not be loaded. Refresh to try again.";}};new MutationObserver(update).observe(workspace,{attributes:true,attributeFilter:["hidden","class"]});update();
}
});