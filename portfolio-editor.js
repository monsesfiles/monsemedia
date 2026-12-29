"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
 const $=id=>document.getElementById(id),take=r=>{if(r.error)throw Error(r.error.message||"Request failed");return r.data;};
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const labels={"all":"All","photography":"Photography","videography":"Videography","graphic-design":"Graphic design","web-design":"Web design"};
 const category=$("editCategory"),filter=$("slotFilter"),dialog=$("photoDialog"),fileInput=$("newPhoto"),permission=$("publishPermission"),preview=$("photoPreview");
 const status=(message,kind="")=>{const n=$("editorStatus");n.textContent=message;n.className="editor-status"+(kind?" "+kind:"");};
 const photoStatus=(message,kind="")=>{const n=$("photoStatus");n.textContent=message;n.className="editor-status"+(kind?" "+kind:"");};
 let s,photos=[],caps=new Map(),urls=new Map(),originalPositions=new Map(),target=null,url=null,busy=false,visibleLimit=60;
 let selected=null,drag=null,ignoreClickUntil=0;
 const grid=$("slotGrid");
 const hint="Drag a photo by its Move handle, or tap a photo and then its new position. Dropping on a filled position swaps the two photos. Changes save automatically.";
 const num=n=>String(n).padStart(2,"0");
 const originalNumber=(cat,n)=>cat!=="all"?null:originalPositions.has(n)?originalPositions.get(n):n>=1&&n<=30?n:null;
 const original=(cat,n)=>{const k=originalNumber(cat,n);return k?"images/portfolio-"+num(k)+".jpg":null;};
 function rowFor(cat,n){return photos.find(p=>p.category===cat&&p.position===n)||null;}
 function slotCount(cat){const high=photos.reduce((m,p)=>p.category===cat?Math.max(m,p.position):m,0);return Math.min(10000,Math.max(caps.get(cat)||(cat==="photography"||cat==="all"?30:10),high));}
 async function allPhotos(){
  const out=[];for(let offset=0;;offset+=500){const page=take(await s.from("portfolio_photos").select("id,category,position,object_path").order("category").order("position").order("id").range(offset,offset+499));out.push(...page);if(page.length<500)return out;}
 }
 async function refresh(){
  const [manifest,capacity,originals]=await Promise.all([allPhotos(),s.from("portfolio_category_slots").select("category,capacity").then(take),s.from("portfolio_original_positions").select("position,original_number").then(take)]);
  const signed=new Map();
  for(let i=0;i<manifest.length;i+=100){
   const result=await s.storage.from("portfolio-media").createSignedUrls(manifest.slice(i,i+100).map(r=>r.object_path),3600);
   if(result.error)continue;
   for(const item of result.data||[])if(item.signedUrl&&!item.error)signed.set(item.path,item.signedUrl);
  }
  photos=manifest;caps=new Map(capacity.map(r=>[r.category,r.capacity]));urls=signed;originalPositions=new Map(originals.map(r=>[r.position,r.original_number]));render();
 }
 function setBusy(next){
  busy=next;
  for(const id of ["addSlotsButton","slotAmount","editCategory","slotFilter","showMoreSlots","newPhoto","publishPermission","publishPhoto","cancelPhoto","cancelMove"])$(id).disabled=next;
  for(const b of document.querySelectorAll("#slotGrid button"))b.disabled=next;
 }
 function tile(cat,n,record){
  const originalPath=original(cat,n),path=record?urls.get(record.object_path):originalPath,filled=!!(record||originalPath);
  const card=el("article",undefined,"slot-card"),visual=el("button",undefined,"slot-image"+(filled?"":" empty"));
  card.dataset.position=String(n);visual.type="button";visual.disabled=busy;
  visual.setAttribute("aria-label",(filled?"Move photo in position ":"Open position ")+num(n));
  visual.setAttribute("aria-pressed","false");
  visual.append(el("span",num(n),"slot-number"));
  if(path){const image=el("img");image.src=path;image.alt="Portfolio position "+num(n);image.loading="lazy";image.decoding="async";image.draggable=false;image.addEventListener("error",()=>{image.remove();visual.append(el("span","Preview unavailable"));});visual.append(image);}
  else visual.append(el("span",filled?"Preview unavailable":"Open position"));
  if(filled){const grip=el("span","⠿ Move","move-grip");grip.setAttribute("aria-hidden","true");visual.append(grip);}
  visual.addEventListener("click",()=>{if(busy||Date.now()<ignoreClickUntil)return;if(selected){if(selected.n===n){clearSelection();return;}moveTo(cat,n);return;}if(filled)choose(cat,n);else openEditor(cat,n);});
  if(filled)visual.addEventListener("pointerdown",e=>startDrag(e,cat,n,visual));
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
  $("showMoreSlots").hidden=positions.length<=visibleLimit;updateSelection();
 }
 function stateAt(cat,n){
  const row=rowFor(cat,n);return {cat,n,id:row?.id||null,original:row?null:originalNumber(cat,n)};
 }
 function updateSelection(){
  $("cancelMove").hidden=!selected;
  $("reorderHint").textContent=selected?"Position "+num(selected.n)+" selected. Choose a destination to move or swap the photo.":hint;
  for(const card of grid.querySelectorAll(".slot-card")){
   const active=!!selected&&selected.cat===category.value&&Number(card.dataset.position)===selected.n;
   card.classList.toggle("selected",active);card.querySelector(".slot-image").setAttribute("aria-pressed",String(active));
  }
 }
 function choose(cat,n){const next=stateAt(cat,n);if(!next.id&&!next.original)return;selected=next;updateSelection();}
 function clearSelection(){selected=null;updateSelection();}
 $("cancelMove").addEventListener("click",clearSelection);
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&selected&&!busy&&!dialog.open){endDrag(null,true);clearSelection();}});
 async function moveTo(cat,n){
  if(busy||!selected||selected.cat!==cat||selected.n===n)return;
  const from=selected,to=stateAt(cat,n);
  clearSelection();setBusy(true);
  const swapped=!!(to.id||to.original);
  status((swapped?"Swapping":"Moving")+" position "+num(from.n)+" to "+num(n)+"…");
  try{
   take(await s.rpc("studio_swap_portfolio_slots",{p_category:cat,p_from:from.n,p_to:n,p_from_id:from.id,p_to_id:to.id,p_from_original:from.original,p_to_original:to.original}));
   // Update local state immediately; no media upload or new signed URLs are needed.
   for(const row of photos){if(row.id===from.id)row.position=n;else if(row.id===to.id)row.position=from.n;}
   if(cat==="all"){originalPositions.set(from.n,to.original);originalPositions.set(n,from.original);}
   render();const message=(swapped?"Swapped positions "+num(from.n)+" and "+num(n):"Moved photo to position "+num(n))+". Published to "+labels[cat]+".";status(message,"success");$("reorderHint").textContent=message+" "+hint;
  }catch(err){
   try{await refresh();}catch{}
   status("Could not confirm the move — "+err.message+". Check the refreshed positions before trying again.","error");
  }finally{setBusy(false);}
 }
 function startDrag(e,cat,n,visual){
  if(busy||drag||e.button!==0||!e.isPrimary)return;
  if(e.pointerType==="touch"&&!e.target.closest(".move-grip"))return;
  drag={cat,n,visual,id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false,over:null,ghost:null,frame:0};
  visual.setPointerCapture(e.pointerId);
 }
 function targetAt(x,y){const card=document.elementFromPoint(x,y)?.closest(".slot-card");return card&&grid.contains(card)?card:null;}
 function dragTarget(){
  if(!drag?.active)return;
  const card=targetAt(drag.x,drag.y);
  if(drag.over!==card){drag.over?.classList.remove("drop-target");drag.over=card;card?.classList.add("drop-target");}
  drag.ghost.style.left=drag.x+"px";drag.ghost.style.top=drag.y+"px";
 }
 function dragScroll(){
  if(!drag?.active)return;
  const edge=76,y=drag.y,height=window.innerHeight;
  const amount=y<edge?-Math.ceil((edge-y)/6):y>height-edge?Math.ceil((y-height+edge)/6):0;
  if(amount){window.scrollBy(0,amount);dragTarget();}
  drag.frame=requestAnimationFrame(dragScroll);
 }
 document.addEventListener("pointermove",e=>{
  if(!drag||e.pointerId!==drag.id)return;
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.active){
   if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<7)return;
   drag.active=true;choose(drag.cat,drag.n);grid.classList.add("dragging");
   const ghost=el("div",undefined,"move-ghost"),img=drag.visual.querySelector("img");
   if(img){const copy=el("img");copy.src=img.src;copy.alt="";ghost.append(copy);}else ghost.textContent="Position "+num(drag.n);
   document.body.append(ghost);drag.ghost=ghost;drag.frame=requestAnimationFrame(dragScroll);
  }
  if(e.cancelable)e.preventDefault();dragTarget();
 },{passive:false});
 function endDrag(e,cancel=false){
  if(!drag||(e&&e.pointerId!==drag.id))return;
  const d=drag;drag=null;
  if(d.visual.hasPointerCapture(d.id))d.visual.releasePointerCapture(d.id);
  if(!d.active)return;
  ignoreClickUntil=Date.now()+350;cancelAnimationFrame(d.frame);d.ghost?.remove();d.over?.classList.remove("drop-target");grid.classList.remove("dragging");
  if(!cancel&&e){const card=targetAt(e.clientX,e.clientY),n=Number(card?.dataset.position);if(n&&n!==d.n){moveTo(d.cat,n);return;}}
  if(cancel)clearSelection();
 }
 document.addEventListener("pointerup",e=>endDrag(e));
 document.addEventListener("pointercancel",e=>endDrag(e,true));
 document.addEventListener("lostpointercapture",e=>endDrag(e,true));
 window.addEventListener("blur",()=>endDrag(null,true));
 function clearPreview(){if(url){URL.revokeObjectURL(url);url=null;}preview.removeAttribute("src");preview.hidden=true;}
 function openEditor(cat,n){
  if(busy)return;
  clearSelection();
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
   // Limit only the web derivative. Never modify the source photograph.
   for(const quality of [0.88,0.82,0.76,0.70,0.64]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
    if(blob?.size&&blob.size<=1024*1024)return blob;
   }
   throw Error("This photo exceeds the 1 MiB public derivative target. Export a smaller web copy and try again.");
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
  clearSelection();setBusy(true);status("Adding "+count+" positions…");
  try{
   const updated=take(await s.rpc("studio_extend_portfolio",{p_category:cat,p_count:count}));
   caps.set(cat,updated);filter.value="all";visibleLimit=Math.max(visibleLimit,updated);render();status(count+" new "+labels[cat]+" positions added. "+updated+" total.","success");
  }catch(err){status("Could not add slots — "+err.message,"error");}
  finally{setBusy(false);}
 });
 category.addEventListener("change",()=>{clearSelection();visibleLimit=60;filter.value="all";render();status("");});
 filter.addEventListener("change",()=>{visibleLimit=60;render();});
 $("showMoreSlots").addEventListener("click",()=>{visibleLimit+=60;render();});
 try{
  s=await window.MonseAPI.deliveryClient();const user=take(await s.auth.getUser()).user;
  if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw Error("Please sign in from the studio dashboard first.");
  const requested=new URLSearchParams(location.search).get("category");if(Object.hasOwn(labels,requested))category.value=requested;
  await refresh();$("editorWorkspace").hidden=false;status("");
 }catch(err){status(err.message==="Auth session missing!"?"Please sign in from the studio dashboard first.":err.message,"error");}
});
