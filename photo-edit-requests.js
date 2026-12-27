/* Monse Media | Client Space — private, photo-specific revision requests */
"use strict";
(() => {
 const ENDPOINT="https://shbecujbizdpikbdgqgb.supabase.co/functions/v1/photo-edit-requests";
 const API_KEY="sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc";
 const types={retouch:["Retouching","Retoque"],background:["Background / object removal","Fondo / eliminar objetos"],color:["Color / lighting","Color / iluminación"],crop:["Crop / framing","Recorte / encuadre"],other:["Other","Otro"]};
 const states={submitted:["Submitted","Enviada"],in_progress:["In progress","En progreso"],completed:["Completed","Completada"],declined:["Declined","Rechazada"]};
 const openStates=new Set(["submitted","in_progress"]);
 const isSpanish=()=>document.documentElement.lang==="es";
 const tr=(en,es)=>isSpanish()?es:en;
 const local=(map,key)=>map[key]?.[isSpanish()?1:0]||key;
 const create=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
 const btn=(text,cls="secondary")=>{const node=create("button",text,cls);node.type="button";return node;};
 const label=(text,control)=>{const node=create("label",text);node.append(control);return node;};
 const safe=(value)=>{try{const u=new URL(value);return u.origin==="https://shbecujbizdpikbdgqgb.supabase.co"&&u.pathname.startsWith("/storage/v1/object/sign/private-deliveries/")?u.href:null;}catch{return null;}};
 const setStatus=(node,text,error=false)=>{node.textContent=text;node.classList.toggle("error",error);};
 const date=(value)=>new Date(value).toLocaleDateString(isSpanish()?"es-US":"en-US",{month:"short",day:"numeric",year:"numeric"});
 const take=r=>{if(r.error)throw Error(r.error.message||"Request failed.");return r.data;};
 async function request(action,body={},token=""){
  const headers={"Content-Type":"application/json",apikey:API_KEY};
  if(!token){const s=await window.MonseAPI.deliveryClient();const session=take(await s.auth.getSession()).session;if(!session)throw Error(tr("Please sign in.","Inicia sesión."));headers.Authorization="Bearer "+session.access_token;}
  const response=await fetch(ENDPOINT,{method:"POST",headers,body:JSON.stringify({action,...body,...(token?{token}:{})}),cache:"no-store"});
  const data=await response.json();if(!response.ok)throw Error(data.error||tr("Request unavailable.","Solicitud no disponible."));return data;
 }
 function chip(state){const node=create("span",local(states,state),"mm-edit-chip");node.dataset.state=state;return node;}
 function requestCard(row, title){
  const article=create("article",undefined,"mm-edit-card");
  const top=create("div",undefined,"mm-edit-row");
  const heading=create("strong",title||local(types,row.category));
  top.append(heading,chip(row.status));
  article.append(top);
  if(title)article.append(create("small",local(types,row.category)+" · "+date(row.created_at)));
  else article.append(create("small",date(row.created_at)));
  const note=create("p",row.note,"mm-edit-note");note.setAttribute("data-no-translate","");article.append(note);
  if(row.studio_reply){const reply=create("p",undefined,"mm-edit-reply");reply.append(create("strong",tr("Studio reply: ","Respuesta del estudio: ")));const words=create("span",row.studio_reply);words.setAttribute("data-no-translate","");reply.append(words);article.append(reply);}
  return article;
 }
 function mountGallery({gallery,token,files,viewer,openPhoto,onBeforeOpen,loadPhoto}){
  const summary=document.getElementById("galleryEditRequests"),list=summary.querySelector(".mm-edit-list"),summaryStatus=summary.querySelector("[role=status]"),refresh=summary.querySelector("[data-edit-refresh]");
  const dialog=create("dialog",undefined,"mm-edit-dialog");dialog.id="photoEditDialog";dialog.setAttribute("aria-labelledby","photoEditHeading");
  const title=create("h2",tr("Request a photo edit","Solicitar una edición"));title.id="photoEditHeading";
  const close=btn(tr("Close","Cerrar"));close.className="secondary mm-edit-close";close.addEventListener("click",()=>dialog.close());
  const header=create("div",undefined,"mm-edit-row");header.append(title,close);
  const preview=create("img");preview.alt=tr("Selected photo","Foto seleccionada");preview.className="mm-edit-preview";preview.hidden=true;
  const history=create("div",undefined,"mm-edit-list");
  const form=create("form");
  const category=create("select");category.name="category";category.required=true;
  const empty=create("option",tr("Choose an edit type","Elige el tipo de edición"));empty.value="";empty.disabled=true;empty.selected=true;category.append(empty);
  for(const key of Object.keys(types)){const o=create("option",local(types,key));o.value=key;category.append(o);}
  const note=create("textarea");note.name="note";note.required=true;note.maxLength=1200;note.rows=4;note.placeholder=tr("Example: Could you remove the person in the background on the left?","Ejemplo: ¿Podrías eliminar a la persona del fondo a la izquierda?");
  const counter=create("small","0 / 1200");note.addEventListener("input",()=>counter.textContent=note.value.length+" / 1200");
  const info=create("p",tr("Your request goes directly to Monse Media. Additional edits may require a separate quote; submitting does not authorize a charge.","Tu solicitud se envía directamente a Monse Media. Las ediciones adicionales pueden requerir una cotización; enviar no autoriza ningún cobro."),"mm-edit-help");
  const submit=create("button",tr("Submit request","Enviar solicitud"));submit.type="submit";
  const feedback=create("p");feedback.setAttribute("role","status");feedback.setAttribute("aria-live","polite");
  form.append(label(tr("What would you like changed?","¿Qué te gustaría cambiar?"),category),label(tr("Describe the specific edit","Describe la edición específica"),note),counter,info,submit);
  dialog.append(header,preview,history,form,feedback);document.body.append(dialog);
  let rows=[],selected=null,submitting=false,loadGen=0,loaded=false;
  const byFile=id=>rows.filter(row=>row.file_id===id);
  function showSelected(){
   if(!selected)return;history.replaceChildren();
   const related=byFile(selected.id);for(const row of related)history.append(requestCard(row));
   form.hidden=related.some(row=>openStates.has(row.status));
   if(!loaded&&!form.hidden)setStatus(feedback,tr("Request history is unavailable. You can still submit if the service is online.","El historial no está disponible. Puedes enviar si el servicio está en línea."));
  }
  function renderList(){
   list.replaceChildren();
   if(!rows.length){if(loaded)list.append(create("p",tr("No edit requests yet. Open any photo to request a change.","No hay solicitudes. Abre una foto para solicitar un cambio.")));return;}
   for(const row of rows){
    const idx=files.findIndex(f=>f.id===row.file_id);
    const article=requestCard(row,idx>=0?tr("Photo ","Foto ")+(idx+1):tr("Gallery photo","Foto de la galería"));
    if(idx>=0){const go=btn(tr("View photo","Ver foto"));go.addEventListener("click",()=>openPhoto(files[idx]));article.append(go);}
    list.append(article);
   }
  }
  async function reload(){
   const gen=++loadGen;refresh.disabled=true;setStatus(summaryStatus,tr("Loading requests…","Cargando solicitudes…"));
   try{const data=await request("list",{gallery},token);if(gen!==loadGen)return;rows=data.requests||[];loaded=true;setStatus(summaryStatus,"");renderList();if(dialog.open)showSelected();}
   catch(error){if(gen===loadGen){loaded=false;setStatus(summaryStatus,error.message,true);}}
   finally{if(gen===loadGen)refresh.disabled=false;}
  }
  refresh.addEventListener("click",reload);
  summary.hidden=false;reload();
  dialog.addEventListener("close",()=>{selected=null;preview.hidden=true;preview.removeAttribute("src");setStatus(feedback,"");});
  function open(file){
   if(!file)return;onBeforeOpen?.();selected=file;form.reset();counter.textContent="0 / 1200";setStatus(feedback,"");preview.hidden=true;preview.removeAttribute("src");showSelected();
   dialog.showModal();
   // Use the selected photo's own preview. Never rely on a possibly stale carousel image.
   if(loadPhoto){const temp=new Image();loadPhoto(temp,file).then(()=>{if(dialog.open&&selected?.id===file.id){preview.src=temp.src;preview.hidden=false;}}).catch(()=>{});}
   else {const url=safe(file.preview);if(url){preview.src=url;preview.hidden=false;}}
   reload();
  }
  form.addEventListener("submit",async event=>{
   event.preventDefault();if(submitting||!selected)return;
   const file=selected,description=note.value.trim();
   if(!description||!category.value){setStatus(feedback,tr("Choose an edit type and describe the change.","Elige el tipo de edición y describe el cambio."),true);return;}
   submitting=true;submit.disabled=true;close.disabled=true;setStatus(feedback,tr("Submitting…","Enviando…"));
   try{
    const data=await request("submit",{gallery,file:file.id,category:category.value,note:description},token);
    ++loadGen;loaded=true;rows=[data.request,...rows.filter(r=>r.id!==data.request.id)];renderList();
    setStatus(summaryStatus,tr("Request submitted.","Solicitud enviada."));refresh.disabled=false;
    if(dialog.open&&selected?.id===file.id){showSelected();setStatus(feedback,tr("Request submitted. The studio will review it.","Solicitud enviada. El estudio la revisará."));form.reset();counter.textContent="0 / 1200";}
   }catch(error){if(dialog.open&&selected?.id===file.id)setStatus(feedback,error.message,true);else setStatus(summaryStatus,error.message,true);}
   finally{submitting=false;submit.disabled=false;close.disabled=false;}
  });
  dialog.addEventListener("cancel",e=>{if(submitting)e.preventDefault();});
  window.addEventListener("monse-language-change",()=>{renderList();if(dialog.open)showSelected();});
  return {open,reload};
 }
 function mountDashboard({workspace}){
  const section=document.getElementById("clientEditRequests");if(!section)return;
  const list=section.querySelector(".mm-edit-list"),status=section.querySelector("[role=status]"),refresh=section.querySelector("[data-edit-refresh]");
  let generation=0,loaded=false;
  async function load(force=false){if(workspace.hidden){generation++;loaded=false;list.replaceChildren();setStatus(status,"");return;}if(loaded&&!force)return;loaded=true;const gen=++generation;refresh.disabled=true;setStatus(status,tr("Loading…","Cargando…"));
   try{const data=await request("list");if(gen!==generation||workspace.hidden)return;list.replaceChildren();const names=new Map((data.galleries||[]).map(g=>[g.id,g.title]));for(const row of data.requests||[]){const article=requestCard(row,names.get(row.gallery_id)||tr("Private gallery","Galería privada"));const link=create("a",tr("View photo","Ver foto"),"mm-edit-link");link.href="private-gallery.html?gallery="+encodeURIComponent(row.gallery_id)+"&photo="+encodeURIComponent(row.file_id);article.append(link);list.append(article);}if(!data.requests?.length)list.append(create("p",tr("No edit requests yet. Open a delivered photo to request a change.","No hay solicitudes. Abre una foto entregada para solicitar un cambio.")));setStatus(status,"");}
   catch(e){if(gen===generation){loaded=false;setStatus(status,e.message,true);}}
   finally{if(gen===generation)refresh.disabled=false;}
  }
  refresh.addEventListener("click",()=>load(true));new MutationObserver(()=>load()).observe(workspace,{attributes:true,attributeFilter:["hidden","class"]});load();
 }
 function mountStudio({s,galleries,clients}){
  const section=document.getElementById("studioEditRequests");if(!section)return;
  const list=section.querySelector(".mm-edit-list"),status=section.querySelector("[role=status]"),filter=section.querySelector("select"),refresh=section.querySelector("[data-edit-refresh]"),more=section.querySelector("[data-edit-more]");
  let page=0,gen=0;const size=15;
  async function photoInfo(fileId){const f=take(await s.from("delivery_files").select("id,path,filename,mime,part_count").eq("id",fileId).maybeSingle());if(!f)return null;let url=null;const bucket=s.storage.from("private-deliveries");for(const path of [f.path+".preview.jpg",...(Number(f.part_count)===1?[f.path]:[])]){const preview=await bucket.createSignedUrl(path,600);url=safe(preview.data?.signedUrl);if(url)break;}return {filename:f.filename,url};}
  async function load(){const current=++gen;refresh.disabled=true;more.disabled=true;list.replaceChildren();setStatus(status,"Loading edit requests…");
   try {
    let query=s.from("photo_edit_requests").select("*").order("created_at",{ascending:false}).order("id").range(page*size,page*size+size);
    if(filter.value==="open")query=query.in("status",["submitted","in_progress"]);else if(filter.value!=="all")query=query.eq("status",filter.value);
    const rows=take(await query);if(current!==gen)return;
    if(!rows.length&&page>0){page=0;return load();}
    const display=rows.slice(0,size);
    for(const row of display){
     const g=galleries().find(x=>x.id===row.gallery_id),c=clients().find(x=>x.id===g?.client_id);
     const article=requestCard(row,g?.title||"Private gallery");
     const identity=create("small",c?[c.first_name,c.last_name,c.email].filter(Boolean).join(" · "):"Client");
     identity.setAttribute("data-no-translate","");article.prepend(identity);
     const photo=create("div",undefined,"mm-edit-admin-photo");photo.append(create("p","Loading photo reference…"));article.append(photo);
     photoInfo(row.file_id).then(f=>{if(current!==gen||!photo.isConnected)return;photo.replaceChildren();if(f?.url){const image=create("img");image.alt="Requested photo";image.loading="lazy";image.src=f.url;photo.append(image);}photo.append(create("strong",f?.filename||"Photo unavailable"));}).catch(()=>{if(photo.isConnected)photo.textContent="Photo could not be loaded.";});
     const form=create("form");const selection=create("select");for(const key of Object.keys(states)){const opt=create("option",states[key][0]);opt.value=key;selection.append(opt);}selection.value=row.status;
     const reply=create("textarea");reply.rows=3;reply.maxLength=1200;reply.value=row.studio_reply||"";reply.placeholder="Optional message visible to the client";
     const submit=create("button","Save status");submit.type="submit";
     const message=create("p");message.setAttribute("role","status");
     form.append(label("Request status",selection),label("Reply to client",reply),submit,message);
     form.addEventListener("submit",async event=>{event.preventDefault();submit.disabled=true;setStatus(message,"Saving…");try{
      const saved=take(await s.from("photo_edit_requests").update({status:selection.value,studio_reply:reply.value.trim(),updated_at:new Date().toISOString()}).eq("id",row.id).eq("updated_at",row.updated_at).select("id").maybeSingle());
      if(!saved)throw Error("This request was changed elsewhere. Refresh and try again.");
      await load();setStatus(status,"Request updated.");
     }catch(e){setStatus(message,e.message,true);}finally{submit.disabled=false;}});
     article.append(form);const manage=create("a","Open gallery","mm-edit-link");manage.href="admin-deliveries.html?gallery="+encodeURIComponent(row.gallery_id);article.append(manage);list.append(article);
    }
    more.hidden=rows.length<=size;section.querySelector("[data-edit-back]").hidden=page===0;
    setStatus(status,display.length?"Displaying "+(page*size+1)+"–"+(page*size+display.length):"No matching edit requests.");
   }catch(e){if(current===gen)setStatus(status,e.message,true);}
   finally{if(current===gen){refresh.disabled=false;more.disabled=false;}}
  }
  filter.addEventListener("change",()=>{page=0;load();});refresh.addEventListener("click",()=>load());more.addEventListener("click",()=>{page++;load();});section.querySelector("[data-edit-back]").addEventListener("click",()=>{page=Math.max(0,page-1);load();});load();
 }
 window.MonsePhotoEdits=Object.freeze({mountGallery,mountDashboard,mountStudio});
})();
