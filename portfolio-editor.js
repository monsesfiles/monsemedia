"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
 const $=id=>document.getElementById(id),take=r=>{if(r.error)throw Error(r.error.message||"Request failed");return r.data;};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const labels={"all":"All","photography":"Photography","videography":"Videography","graphic-design":"Graphic design","web-design":"Web design"};
 const category=$("editCategory"),filter=$("slotFilter"),dialog=$("photoDialog"),fileInput=$("newPhoto"),permission=$("publishPermission"),preview=$("photoPreview");
 const status=(message,kind="")=>{const n=$("editorStatus");n.textContent=message;n.className="editor-status"+(kind?" "+kind:"");};
 const photoStatus=(message,kind="")=>{const n=$("photoStatus");n.textContent=message;n.className="editor-status"+(kind?" "+kind:"");};
 let s,photos=[],caps=new Map(),urls=new Map(),target=null,url=null,busy=false,visibleLimit=60;
 const num=n=>String(n).padStart(2,"0");
 const original=(cat,n)=>cat==="all"&&n>=1&&n<=30?"images/portfolio-"+num(n)+".jpg":null;
 function rowFor(cat,n){return photos.find(p=>p.category===cat&&p.position===n)||null;}
 function slotCount(cat){const high=photos.reduce((m,p)=>p.category===cat?Math.max(m,p.position):m,0);return Math.min(10000,Math.max(caps.get(cat)||(cat==="photography"||cat==="all"?30:10),high));}
 async function allPhotos(){
  const out=[];for(let offset=0;;offset+=500){const page=take(await s.from("portfolio_photos").select("id,category,position,object_path").order("category").order("position").order("id").range(offset,offset+499));out.push(...page);if(page.length<500)return out;}
 }
 async function refresh(){
  const [manifest,capacity]=await Promise.all([allPhotos(),s.from("portfolio_category_slots").select("category,capacity").then(take)]);
  const signed=new Map();
  for(let i=0;i<manifest.length;i+=100){
   const result=await s.storage.from("portfolio-media").createSignedUrls(manifest.slice(i,i+100).map(r=>r.object_path),3600);
   if(result.error)continue;
   for(const item of result.data||[])if(item.signedUrl&&!item.error)signed.set(item.path,item.signedUrl);
  }
  photos=manifest;caps=new Map(capacity.map(r=>[r.category,r.capacity]));urls=signed;render();
 }
 function setBusy(next){
  busy=next;
  for(const id of ["addSlotsButton","slotAmount","editCategory","slotFilter","showMoreSlots","newPhoto","publishPermission","publishPhoto","cancelPhoto"])$(id).disabled=next;
  for(const b of document.querySelectorAll("#slotGrid button"))b.disabled=next;
 }
 function tile(cat,n,record){
  const originalPath=original(cat,n),path=record?urls.get(record.object_path):originalPath,filled=!!(record||originalPath);
  const card=el("article",undefined,"slot-card"),visual=el("div",undefined,"slot-image"+(filled?"":" empty"));
  visual.append(el("span",num(n),"slot-number"));
  if(path){const image=el("img");image.src=path;image.alt="Portfolio position "+num(n);image.loading="lazy";image.decoding="async";image.addEventListener("error",()=>{image.remove();visual.append(el("span","Preview unavailable"));});visual.append(image);}
  else visual.append(el("span",filled?"Preview unavailable":"Open position"));
  const body=el("div",undefined,"slot-body"),description=el("p",filled?(record?"Published photo":"Original portfolio photo"):"Available for upload");
  const button=el("button",filled?"Replace photo":"＋ Add photo","editor-btn"+(filled?"":" primary"));button.type="button";button.disabled=busy;button.setAttribute("aria-label",(filled?"Replace photo in ":"Add photo to ")+labels[cat]+" position "+n);
  button.addEventListener("click",()=>openEditor(cat,n));body.append(description,button);card.append(visual,body);return card;
 }
 function render(){
  const cat=category.value,limit=slotCount(cat),grid=$("slotGrid"),byPosition=new Map(photos.filter(p=>p.category===cat).map(p=>[p.position,p]));
  let filled=0;const positions=[];
  for(let n=1;n<=limit;n++){const exists=byPosition.has(n)||!!original(cat,n);if(exists)filled++;if(filter.value==="all"||filter.value==="open"&&!exists||filter.value==="filled"&&exists)positions.push(n);}
  $("slotSummary").textContent=limit+" positions · "+filled+" filled · "+(limit-filled)+" open";
  $("viewPortfolio").href="portfolio.html?category="+encodeURIComponent(cat)+"#my-work";
  grid.replaceChildren();
  for(const n of positions.slice(0,visibleLimit))grid.append(tile(cat,n,byPosition.get(n)));
  if(!positions.length)grid.append(el("p","No matching positions.","muted"));
  $("showMoreSlots").hidden=positions.length<=visibleLimit;
 }
 function clearPreview(){if(url){URL.revokeObjectURL(url);url=null;}preview.removeAttribute("src");preview.hidden=true;}
 function openEditor(cat,n){
  if(busy)return;
  const row=rowFor(cat,n),originalPath=original(cat,n),filled=!!(row||originalPath);
  target={cat,n,expected:row?.id||null,filled};
  $("photoForm").reset();clearPreview();photoStatus("");
  $("dialogTitle").textContent=(filled?"Replace photo":"Add photo")+" · "+num(n);
  $("dialogDescription").textContent=labels[cat]+" position "+num(n)+(filled?". This replaces the public photo only; the previous file remains private.":". This photo will appear in the selected portfolio position.");
  const path=row?urls.get(row.object_path):originalPath;
  if(path){preview.src=path;preview.hidden=false;}
  $("publishPhoto").textContent=filled?"Publish replacement":"Publish photo";
  dialog.showModal();
 }
 fileInput.addEventListener("change",()=>{
  const file=fileInput.files[0];clearPreview();photoStatus("");
  if(file){url=URL.createObjectURL(file);preview.src=url;preview.hidden=false;}
 });
 preview.addEventListener("error",()=>{preview.hidden=true;});
 dialog.addEventListener("close",()=>{clearPreview();target=null;});
 dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
 $("cancelPhoto").addEventListener("click",()=>{if(!busy)dialog.close();});
 async function optimized(file){
  let image,object;
  try{
   if(typeof createImageBitmap==="function")try{image=await createImageBitmap(file);}catch{}
   if(!image){object=URL.createObjectURL(file);image=new Image();image.src=object;try{await image.decode();}catch{throw Error("This image could not be opened. Try a JPEG, PNG or WebP file.");}}
   if(!image.width||!image.height)throw Error("The image is empty or unreadable.");
   const scale=Math.min(1,1600/Math.max(image.width,image.height)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image preparation is not available on this device.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.86));
   if(!blob?.size||blob.size>5*1024*1024)throw Error("This photo could not be prepared for the web.");
   return blob;
  }finally{image?.close?.();if(object)URL.revokeObjectURL(object);}
 }
 $("photoForm").addEventListener("submit",async e=>{
  e.preventDefault();if(busy||!target||!permission.checked||!fileInput.files[0])return;
  const {cat,n,expected}=target,id=crypto.randomUUID(),path=id+".jpg",file=fileInput.files[0],bucket=s.storage.from("portfolio-media");
  setBusy(true);photoStatus("Preparing image…");let uploaded=false,published=false;
  try{
   const jpeg=await optimized(file);photoStatus("Uploading new photo…");
   take(await bucket.upload(path,jpeg,{contentType:"image/jpeg",cacheControl:"60",upsert:false}));uploaded=true;
   photoStatus("Saving position "+num(n)+"…");
   const result=await s.rpc("studio_replace_portfolio_slot",{p_id:id,p_category:cat,p_position:n,p_expected:expected});
   if(result.error){
    const check=await s.from("portfolio_photos").select("id,category,position").eq("id",id).maybeSingle();
    if(check.error||!check.data)throw Error(result.error.message||"Could not publish the photo");
   }
   published=true;dialog.close();
   try{await refresh();status(labels[cat]+" position "+num(n)+" updated and published.","success");}
   catch(err){status("Photo published. Reload this page to see the updated preview.","success");}
  }catch(err){
   if(uploaded&&!published){
    const check=await s.from("portfolio_photos").select("id").eq("id",id).maybeSingle();
    if(!check.error&&!check.data){try{await bucket.remove([path]);}catch{}}
   }
   photoStatus("Not published — "+err.message+". Your existing portfolio is unchanged.","error");
  }finally{setBusy(false);}
 });
 $("addSlots").addEventListener("submit",async e=>{
  e.preventDefault();if(busy)return;const cat=category.value,count=Number($("slotAmount").value);
  if(!Number.isInteger(count)||count<1||count>100){status("Choose between 1 and 100 additional slots.","error");return;}
  setBusy(true);status("Adding "+count+" positions…");
  try{
   const updated=take(await s.rpc("studio_extend_portfolio",{p_category:cat,p_count:count}));
   caps.set(cat,updated);filter.value="all";visibleLimit=Math.max(visibleLimit,updated);render();status(count+" new "+labels[cat]+" positions added. "+updated+" total.","success");
  }catch(err){status("Could not add slots — "+err.message,"error");}
  finally{setBusy(false);}
 });
 category.addEventListener("change",()=>{visibleLimit=60;filter.value="all";render();status("");});
 filter.addEventListener("change",()=>{visibleLimit=60;render();});
 $("showMoreSlots").addEventListener("click",()=>{visibleLimit+=60;render();});
 try{
  s=await window.MonseAPI.deliveryClient();const user=take(await s.auth.getUser()).user;
  if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw Error("Please sign in from the studio dashboard first.");
  const requested=new URLSearchParams(location.search).get("category");if(Object.hasOwn(labels,requested))category.value=requested;
  await refresh();$("editorWorkspace").hidden=false;status("");
 }catch(err){status(err.message==="Auth session missing!"?"Please sign in from the studio dashboard first.":err.message,"error");}
});