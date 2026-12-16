"use strict";
document.addEventListener("DOMContentLoaded",()=>{
const $=id=>document.getElementById(id);
let api=window.MonseAPI;
let retryAdapter;
async function getDeliveryClient(){
 if(typeof api?.deliveryClient!=="function"){
  if(!retryAdapter)retryAdapter=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src=new URL("supabase.js?v=20261216-2",location.href).href;script.onload=()=>{api=window.MonseAPI;typeof api?.deliveryClient==="function"?resolve():reject(new Error("Website update still publishing. Refresh this page in a moment."));};script.onerror=()=>reject(new Error("Secure account services could not load. Refresh this page."));document.head.append(script);});
  await retryAdapter;
 }
 return api.deliveryClient();
}
const status=(message,error=false)=>{const el=$("deliveryStatus");if(el){el.textContent=message;el.classList.toggle("error",error);}};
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
function safeURL(value){const u=new URL(value);if(u.origin!=="https://shbecujbizdpikbdgqgb.supabase.co"||!u.pathname.startsWith("/storage/v1/object/sign/private-deliveries/"))throw new Error("Invalid photo address.");return u.href;}
if($("openDeliveryCalendar"))$("openDeliveryCalendar").onclick=()=>{
 const input=$("deliverySessionDate");
 if(typeof input.showPicker==="function"){try{input.showPicker();return;}catch{}}
 input.focus();input.click();
};
if($("deliveryWorkspace"))guard(async()=>{
 const s=await getDeliveryClient(), user=take(await s.auth.getUser()).user;
 if(!user?.email_confirmed_at||!take(await s.from("studio_admins").select("user_id").eq("user_id",user.id).maybeSingle()))throw new Error("Please sign in from the studio dashboard first.");
 let clients=[],galleries=[],selected=null,busy=false;
 const run=fn=>guard(async e=>{if(busy)return;busy=true;try{await fn(e);}finally{busy=false;}});
 const clientOf=g=>clients.find(c=>c.id===g.client_id);
 const clientName=c=>c?c.first_name+" "+c.last_name:"Unknown client";
 async function refresh(){
 clients=take(await s.from("delivery_clients").select("*").order("first_name"));
 galleries=take(await s.from("delivery_galleries").select("*").order("created_at",{ascending:false}));
 const picker=$("deliveryClients"),old=picker.value;picker.replaceChildren();const prompt=el("option","Choose a client");prompt.value="";picker.append(prompt);
 for(const c of clients){const o=el("option",clientName(c)+" — "+c.email+(c.account_id?" · registered":" · guest / not linked"));o.value=c.id;picker.append(o);}picker.value=old;
 const history=$("deliveryHistory");history.replaceChildren();if(!galleries.length)history.append(el("p","No galleries yet."));
 for(const g of galleries){const item=el("article"), label=el("div"),title=el("strong",g.title),desc=el("p",clientName(clientOf(g))+" · "+(g.published?"Published":"Draft")+" · "+(g.token_hash&&Date.parse(g.invite_expires_at)>Date.now()?"Guest link active":"No active guest link"));label.append(title,desc);const button=el("button","Manage");button.type="button";button.onclick=run(()=>edit(g.id));item.append(label,button);history.append(item);}
 }
 async function edit(id,keepShare=false){selected=galleries.find(g=>g.id===id);if(!selected)throw new Error("Gallery not found.");
 $("galleryEditor").hidden=false;$("editTitle").textContent=selected.title;$("editClient").textContent=clientName(clientOf(selected))+" · "+clientOf(selected).email;
 const queue=take(await s.from("delivery_emails").select("status,created_at").eq("gallery_id",id).order("created_at",{ascending:false}).limit(1));$("emailQueueStatus").textContent=queue.length?"Latest invitation email: "+queue[0].status:"No invitation email queued yet.";if(!keepShare){$("shareBox").hidden=true;$("shareUrl").value="";$("emailInvite").removeAttribute("href");}
 const list=$("fileList");list.replaceChildren();const photos=take(await s.from("delivery_files").select("*").eq("gallery_id",id).order("created_at"));for(const f of photos){const item=el("article",f.filename),remove=el("button","Remove");remove.type="button";remove.disabled=selected.published;remove.onclick=run(async()=>{if(!confirm("Remove this photo?"))return;take(await s.storage.from("private-deliveries").remove([f.path]));take(await s.from("delivery_files").delete().eq("id",f.id));await edit(id);});item.append(remove);list.append(item);}if(!photos.length)list.append(el("p","No photos uploaded."));$("uploadDelivery").querySelector("button").disabled=selected.published;$("galleryEditor").scrollIntoView({behavior:"smooth",block:"nearest"});
 }
 $("newClient").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(f))f[k]=f[k].trim();f.email=f.email.toLowerCase();const c=take(await s.from("delivery_clients").insert(f).select("id").single());e.target.reset();await refresh();$("deliveryClients").value=c.id;status("Client added.");});
 $("newGallery").onsubmit=run(async e=>{const f=Object.fromEntries(new FormData(e.target));f.title=f.title.trim();f.session_date=f.session_date||null;const g=take(await s.from("delivery_galleries").insert(f).select("id").single());e.target.reset();await refresh();await edit(g.id);status("Gallery created. Upload photos to continue.");});
 $("uploadDelivery").onsubmit=run(async e=>{const id=selected.id;const photos=Array.from(e.target.elements.photos.files);if(!photos.length)return;for(const f of photos){if(!["image/jpeg","image/png","image/webp","image/gif"].includes(f.type)||!f.size||f.size>52428800||f.name.length>255)throw new Error("Unsupported file or size: "+f.name);}let n=0;for(const f of photos){status("Uploading "+(n+1)+" of "+photos.length+"…");const path=id+"/"+crypto.randomUUID();take(await s.storage.from("private-deliveries").upload(path,f,{contentType:f.type,upsert:false}));const result=await s.from("delivery_files").insert({gallery_id:id,path,filename:f.name,mime:f.type,bytes:f.size});if(result.error){await s.storage.from("private-deliveries").remove([path]);take(result);}n++;}e.target.reset();await edit(id);status(n+" photos uploaded.");});
 $("publishInvite").onclick=run(async()=>{if(!selected)return;const id=selected.id;const photos=take(await s.from("delivery_files").select("id").eq("gallery_id",id).limit(1));if(!photos.length)throw new Error("Upload photos first.");if(selected.token_hash&&!confirm("Replace the prior guest link?"))return;const token=random(),expiry=new Date(Date.now()+Number($("inviteDays").value)*86400000).toISOString();take(await s.from("delivery_galleries").update({published:true,token_hash:await sha(token),invite_expires_at:expiry}).eq("id",id).select("id").single());await refresh();await edit(id);const url=new URL("private-gallery.html",location.href);url.hash="token="+token;const c=clientOf(selected);$("shareUrl").value=url.href;const body="Hi "+c.first_name+",\n\nYour Monse Media gallery is ready! View and download your photos here:\n"+url.href+"\n\nYou can also create a verified account using this email to view your past galleries.\n\nThank you,\nMonse Media";$("emailInvite").href="mailto:"+encodeURIComponent(c.email)+"?subject="+encodeURIComponent("Your Monse Media gallery is ready")+"&body="+encodeURIComponent(body);$("queueInvite").disabled=false;$("shareBox").hidden=false;status("Gallery published. Send the invitation email or copy the link.");});
 $("queueInvite").onclick=run(async()=>{if(!selected||!$("shareUrl").value)return;const token=new URLSearchParams(new URL($("shareUrl").value).hash.slice(1)).get("token");take(await s.from("delivery_emails").insert({gallery_id:selected.id,token}));$("queueInvite").disabled=true;$("emailQueueStatus").textContent="Latest invitation email: pending";status("Email queued. The scheduled worker will send it; reopen the gallery later to check its status.");});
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
 $("guestAccount").hidden=!token;
 for(const f of data.files){const card=el("article");card.className="delivery-photo";if(f.preview){const image=el("img");image.src=safeURL(f.preview);image.alt=f.filename;image.loading="lazy";const open=el("button","View photo");open.type="button";open.className="secondary";open.onclick=()=>{$("fullPhoto").src=image.src;$("photoDialog").showModal();};card.append(image,open);}card.append(el("p",f.filename));const btn=el("button","Download");btn.onclick=guard(async()=>{btn.disabled=true;try{const r=await call("download",{gallery,file:f.id},token);const a=el("a");a.href=safeURL(r.url);a.click();}finally{btn.disabled=false;}});card.append(btn);$("guestPhotos").append(card);}
 $("closePhoto").onclick=()=>{$("photoDialog").close();$("fullPhoto").removeAttribute("src");};status(data.files.length+" photos");
})();
if($("directDeliveryList")){const workspace=$("dashboardWorkspace"),list=$("directDeliveryList");let loaded=false;
 const update=async()=>{if(workspace.hidden){loaded=false;list.replaceChildren();return;}if(loaded)return;loaded=true;try{const data=await call("list");if(workspace.hidden)return;list.replaceChildren();for(const g of data.galleries){const a=el("a",g.title);a.href="private-gallery.html?gallery="+encodeURIComponent(g.id);a.append(el("small",g.session_date||"View private gallery"));list.append(a);}if(!data.galleries.length)list.append(el("p","No directly delivered galleries yet."));}catch{list.textContent="Your directly delivered galleries could not be loaded. Refresh to try again.";}};new MutationObserver(update).observe(workspace,{attributes:true,attributeFilter:["hidden","class"]});update();
}
});