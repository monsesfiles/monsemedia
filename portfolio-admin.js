"use strict";
document.addEventListener("DOMContentLoaded", async ()=>{
 const $=id=>document.getElementById(id);
 const take=r=>{if(r.error)throw Error(r.error.message||"Request failed.");return r.data;};
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const status=(text,error=false)=>{$("portfolioStatus").textContent=text;$("portfolioStatus").classList.toggle("error",error);};
 const categories=["photography","videography","graphic-design","web-design"];
 const raster=f=>/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i.test(f.mime||"")&&!String(f.filename).startsWith(".");
 const sourceKey=(type,id)=>type+":"+id;
 const categoryFor=service=>{const v=String(service||"").toLowerCase();return /video|film/.test(v)?"videography":/graphic|brand/.test(v)?"graphic-design":/web/.test(v)?"web-design":"photography";};
 const picker=$("portfolioGallery"),cat=$("portfolioCategory"),permission=$("portfolioPermission"),save=$("portfolioSave"),search=$("portfolioSearch");
 let s,galleries=[],current=null,files=[],saved=[],chosen=new Set(),urls=new Map(),previewPaths=new Map(),busy=false,version=0;
 const pathFor=row=>row.id+".jpg";
 async function rows(table,columns,filter){
  const out=[];for(let start=0;;start+=500){
   let q=s.from(table).select(columns).order("id").range(start,start+499);
   if(filter)q=filter(q);
   const page=take(await q)||[];out.push(...page);if(page.length<500)return out;
  }
 }
 async function signed(bucket,paths){
  const result=new Map(),unique=[...new Set(paths.filter(Boolean))];
  for(let i=0;i<unique.length;i+=100){
   const data=take(await s.storage.from(bucket).createSignedUrls(unique.slice(i,i+100),900))||[];
   for(const item of data)if(item.signedUrl&&!item.error)result.set(item.path,item.signedUrl);
  }return result;
 }
 function changeSummary(){
  const existing=new Set(saved.map(r=>r.file_id));
  const add=[...chosen].filter(id=>!existing.has(id)).length;
  const remove=saved.filter(r=>!chosen.has(r.file_id)).length;
  const move=!!current&&cat.value!==current.category;
  return {add,remove,move};
 }
 function controls(){
  const change=changeSummary();
  $("slotCount").textContent=chosen.size+" / 20 selected · "+(20-chosen.size)+" available · "+saved.length+" currently on the website";
  const grid=$("slotGrid");grid.replaceChildren();
  const reserved=new Set(saved.filter(r=>chosen.has(r.file_id)).map(r=>r.slot));
  let unsaved=change.add;
  for(let i=1;i<=20;i++){
   const filled=reserved.has(i)||(!reserved.has(i)&&unsaved>0);
   if(filled&&!reserved.has(i))unsaved--;
   const cell=el("div",filled?"✓ "+i:String(i).padStart(2,"0"));cell.className="portfolio-slot"+(filled?" filled":"");cell.setAttribute("aria-label","Slot "+i+(filled?" selected":" available"));grid.append(cell);
  }
  $("portfolioChanges").textContent=change.add+" to add · "+change.remove+" to remove"+(change.move?" · category change":"");
  $("portfolioView").href="portfolio.html?category="+encodeURIComponent(cat.value)+"#my-work";
  save.disabled=busy||!current||!(change.add||change.remove||change.move)||((change.add||change.move&&chosen.size)&&!permission.checked);
  picker.disabled=busy;cat.disabled=busy;search.disabled=busy;permission.disabled=busy;
  for(const checkbox of $("portfolioPicker").querySelectorAll("input[type=checkbox]")){
   checkbox.checked=chosen.has(checkbox.value);
   checkbox.disabled=busy||(!checkbox.checked&&(!current?.published||chosen.size>=20));
   checkbox.closest(".portfolio-tile").classList.toggle("selected",checkbox.checked);
  }
 }
 function renderPhotos(){
  const list=$("portfolioPicker");list.replaceChildren();
  const q=search.value.trim().toLowerCase(),previous=new Map(saved.map(r=>[r.file_id,r]));
  // Existing selections remain removable even if the private gallery no longer exists.
  const all=[...files];
  for(const row of saved)if(!all.some(f=>f.id===row.file_id))all.push({id:row.file_id,filename:"Published portfolio copy",orphan:true});
  for(const f of all.filter(f=>String(f.filename||"").toLowerCase().includes(q))){
   const label=el("label");label.className="portfolio-tile";
   const address=urls.get(f.id);
   if(address){const img=el("img");img.src=address;img.alt=f.filename;img.loading="lazy";img.decoding="async";
    img.addEventListener("error",()=>{const fallback=el("div","Preview unavailable");fallback.className="no-preview";img.replaceWith(fallback);});label.append(img);}
   else{const no=el("div","Preview unavailable");no.className="no-preview";label.append(no);}
   const line=el("span");line.className="pick-row";const box=el("input");box.type="checkbox";box.value=f.id;box.setAttribute("aria-label","Select "+f.filename);
   box.addEventListener("change",()=>{
    if(box.checked){if(!current.published||chosen.size>=20){box.checked=false;return;}chosen.add(f.id);}else chosen.delete(f.id);
    controls();
   });
   line.append(box,el("span",f.filename));label.append(line);
   if(previous.has(f.id)){const tag=el("span","On portfolio · slot "+previous.get(f.id).slot);tag.className="public-label";label.append(tag);}
   list.append(label);
  }
  if(!list.children.length)list.append(el("p",q?"No matching photos.":"No supported photos in this gallery."));
  controls();
 }
 async function fetchGalleries(preferred){
  const [delivery,projects,allSources,publicPhotos]=await Promise.all([
   rows("delivery_galleries","id,title,session_date,published,portfolio_category"),
   rows("projects","id,name,service,event_date,published,signed_at"),
   rows("portfolio_photo_sources","id,source_type,gallery_id,file_id,slot"),
   rows("portfolio_photos","id,category")
  ]);
  const publicById=new Map(publicPhotos.map(p=>[p.id,p]));
  const hasSelection=new Set(allSources.map(r=>sourceKey(r.source_type,r.gallery_id)));
  galleries=[
   ...delivery.filter(g=>g.published||hasSelection.has(sourceKey("delivery",g.id))).map(g=>({type:"delivery",id:g.id,title:g.title,date:g.session_date,published:g.published,category:g.portfolio_category})),
   ...projects.filter(g=>g.published&&g.signed_at||hasSelection.has(sourceKey("project",g.id))).map(g=>({type:"project",id:g.id,title:[g.name,g.service].filter(Boolean).join(" · "),date:g.event_date,published:!!(g.published&&g.signed_at),category:categoryFor(g.service)}))
  ];
  for(const row of allSources)if(!galleries.some(g=>g.type===row.source_type&&g.id===row.gallery_id))
   galleries.push({type:row.source_type,id:row.gallery_id,title:"Archived portfolio selection",date:null,published:false,category:publicById.get(row.id)?.category||"photography"});
  for(const g of galleries){const matches=allSources.filter(r=>r.source_type===g.type&&r.gallery_id===g.id);g.count=matches.length;g.category=publicById.get(matches[0]?.id)?.category||g.category;}
  galleries.sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||String(a.title).localeCompare(String(b.title)));
  picker.replaceChildren();
  const first=el("option",galleries.length?"Choose a completed gallery":"No completed galleries yet");first.value="";picker.append(first);
  for(const g of galleries){
   const option=el("option",g.title+(g.date?" · "+g.date:"")+" · "+g.count+"/20"+(g.published?"":" · archived"));option.value=sourceKey(g.type,g.id);picker.append(option);
  }
  picker.value=galleries.some(g=>sourceKey(g.type,g.id)===preferred)?preferred:"";
 }
 async function loadGallery(key){
  const token=++version;current=galleries.find(g=>sourceKey(g.type,g.id)===key)||null;
  $("portfolioEditor").hidden=!current;permission.checked=false;search.value="";files=[];saved=[];chosen=new Set();urls=new Map();previewPaths=new Map();
  if(!current){status(galleries.length?"Choose a completed gallery.":"Publish a private gallery first to open its 20 portfolio slots.");return;}
  const g=current;cat.value=categories.includes(g.category)?g.category:"photography";
  busy=true;controls();status("Loading gallery photos…");$("portfolioPicker").replaceChildren();
  try{
   const old=await rows("portfolio_photo_sources","id,file_id,slot",q=>q.eq("source_type",g.type).eq("gallery_id",g.id));
   // Unpublished/deleted sources may remove existing public copies, but cannot add photos.
   let found=[];
   if(g.published){
    const data=g.type==="delivery"?await rows("delivery_files","id,path,filename,mime,bytes,part_count,created_at",q=>q.eq("gallery_id",g.id)):
     await rows("files","id,stored,filename,mime,bytes,created_at",q=>q.eq("project_id",g.id).eq("kind","gallery"));
    found=data.filter(raster).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.filename).localeCompare(String(b.filename)));
   }
   if(token!==version)return;
   saved=old;files=found;chosen=new Set(saved.map(r=>r.file_id));
   const bucket=g.type==="delivery"?"private-deliveries":"client-files";
   if(g.type==="delivery"){
    // Ask only for known preview object names. Older unsplit photos can use originals.
    const existing=new Set();
    for(let offset=0;;offset+=100){
     const result=await s.storage.from(bucket).list(g.id,{limit:100,offset,sortBy:{column:"name",order:"asc"}});
     if(result.error)break;const batch=result.data||[];
     for(const x of batch)if(x.id&&x.name.endsWith(".preview.jpg"))existing.add(g.id+"/"+x.name);
     if(batch.length<100)break;
    }
    for(const f of files)previewPaths.set(f.id,existing.has(f.path+".preview.jpg")?f.path+".preview.jpg":Number(f.part_count||1)===1?f.path:null);
   }else for(const f of files)previewPaths.set(f.id,f.stored);
   const [publicUrls,privateUrls]=await Promise.all([
    signed("portfolio-media",saved.map(pathFor)),
    signed(bucket,[...previewPaths.values()])
   ]);
   if(token!==version)return;
   for(const f of files)if(privateUrls.has(previewPaths.get(f.id)))urls.set(f.id,privateUrls.get(previewPaths.get(f.id)));
   for(const row of saved)if(!urls.has(row.file_id)&&publicUrls.has(pathFor(row)))urls.set(row.file_id,publicUrls.get(pathFor(row)));
   status(g.published?"Select the photos you want to feature.":"This gallery is no longer published. Existing portfolio copies can still be removed.");
  }catch(error){status(error.message,true);$("portfolioEditor").hidden=true;}
  finally{if(token===version){busy=false;renderPhotos();}}
 }
 async function sourceBlob(g,f){
  const bucket=s.storage.from(g.type==="delivery"?"private-deliveries":"client-files");
  const preview=previewPaths.get(f.id);
  if(g.type==="delivery"&&preview?.endsWith(".preview.jpg")){
   const r=await bucket.download(preview);if(!r.error&&r.data?.size)return new Blob([r.data],{type:"image/jpeg"});
  }
  const parts=g.type==="delivery"&&Number(f.part_count)>1?Array.from({length:Number(f.part_count)},(_,i)=>f.path+".part-"+(i+1)):
    [g.type==="delivery"?f.path:f.stored];
  const blobs=[];let size=0;
  for(const path of parts){const blob=take(await bucket.download(path));blobs.push(blob);size+=blob.size;}
  if(size!==Number(f.bytes))throw Error("Original size could not be verified.");
  return new Blob(blobs,{type:f.mime});
 }
 // Render a new web-sized JPEG; never expose the original or its embedded metadata.
 async function optimized(blob){
  let img,url;
  try{
   if(typeof createImageBitmap==="function")try{img=await createImageBitmap(blob);}catch{}
   if(!img){url=URL.createObjectURL(blob);img=new Image();img.src=url;await img.decode();}
   const w=img.width,h=img.height;if(!w||!h)throw Error("This photo cannot be decoded in your browser.");
   const scale=Math.min(1,1600/Math.max(w,h)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing unavailable.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.86));
   if(!jpeg?.size||jpeg.size>5*1024*1024)throw Error("Could not prepare a small portfolio preview.");
   return jpeg;
  }finally{img?.close?.();if(url)URL.revokeObjectURL(url);}
 }
 async function addPhoto(g,f,category){
  const id=crypto.randomUUID(),path=id+".jpg",bucket=s.storage.from("portfolio-media");
  const jpeg=await optimized(await sourceBlob(g,f));
  take(await bucket.upload(path,jpeg,{contentType:"image/jpeg",cacheControl:"60",upsert:false}));
  const r=await s.rpc("studio_add_portfolio_photo",{p_id:id,p_source:g.type,p_gallery:g.id,p_file:f.id,p_category:category});
  if(r.error){
   // A lost response might mean the transaction succeeded; only remove a confirmed unregistered copy.
   const check=await s.from("portfolio_photo_sources").select("id").eq("id",id).maybeSingle();
   if(!check.error&&check.data)return;
   if(!check.error&&!check.data)await bucket.remove([path]);
   take(r);
  }
 }
 async function removePhoto(row){
  // Delete the public copy first. Keep the source mapping if storage removal fails, so retry remains possible.
  take(await s.storage.from("portfolio-media").remove([pathFor(row)]));
  take(await s.from("portfolio_photo_sources").delete().eq("id",row.id).select("id").single());
 }
 save.addEventListener("click",async ()=>{
  if(busy||save.disabled||!current)return;
  const g=current,key=sourceKey(g.type,g.id),category=cat.value,change=changeSummary();
  if(chosen.size>20||((change.add||change.move&&chosen.size)&&!permission.checked))return;
  const desired=new Set(chosen),old=new Map(saved.map(r=>[r.file_id,r])),newFiles=files.filter(f=>desired.has(f.id)&&!old.has(f.id));
  const removed=saved.filter(r=>!desired.has(r.file_id));
  if(!g.published&&newFiles.length)return;
  if((newFiles.length||removed.length||change.move)&&!confirm("Update your PUBLIC portfolio? "+newFiles.length+" photo(s) to add, "+removed.length+" to remove"+(change.move?", change category":"")+". Private gallery files and delivery links stay unchanged."))return;
  busy=true;controls();let added=0,removedCount=0,moved=false;const errors=[];
  try{
   for(const row of removed){
    status("Removing portfolio selection "+(removedCount+1)+" of "+removed.length+"…");
    try{await removePhoto(row);removedCount++;}catch(err){errors.push("Removal: "+err.message);}
   }
   if(change.move||newFiles.length){
    try{take(await s.rpc("studio_move_portfolio_gallery",{p_source:g.type,p_gallery:g.id,p_category:category}));moved=change.move;}
    catch(err){errors.push("Category: "+err.message);throw Error("Category update failed; new photos were not added.");}
   }
   for(const f of newFiles){
    status("Preparing public copy "+(added+1)+" of "+newFiles.length+"…");
    try{await addPhoto(g,f,category);added++;}catch(err){errors.push(f.filename+": "+err.message);}
   }
  }catch(err){if(!errors.length)errors.push(err.message);}
  finally{
   busy=false;
   try{await fetchGalleries(key);await loadGallery(picker.value);}
   catch(err){errors.push("Refresh: "+err.message);}
   status("Portfolio saved: "+added+" added, "+removedCount+" removed"+(moved?", category updated":"")+(errors.length?". "+errors.length+" issue(s): "+errors.slice(0,3).join("; "):". Private client galleries are unchanged."),!!errors.length);
  }
 });
 picker.addEventListener("change",()=>{if(!busy)void loadGallery(picker.value);});
 cat.addEventListener("change",controls);permission.addEventListener("change",controls);search.addEventListener("input",renderPhotos);
 try{
  s=await window.MonseAPI.deliveryClient();const user=take(await s.auth.getUser()).user;
  if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw Error("Please sign in from the studio dashboard first.");
  const query=new URLSearchParams(location.search),type=query.get("source")==="project"?"project":"delivery",id=query.get("gallery");
  await fetchGalleries(id?sourceKey(type,id):"");
  $("portfolioWorkspace").hidden=false;await loadGallery(picker.value);
 }catch(error){status(error.message==="Auth session missing!"?"Please sign in from the studio dashboard first.":error.message,true);}
});
