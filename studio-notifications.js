/* Private, server-generated booking and payment notices. No booking mutations. */
(() => {
"use strict";
const $=id=>document.getElementById(id),make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const take=r=>{if(r.error)throw new Error("Notifications are temporarily unavailable.");return r.data;};
const entries={studio:{workspace:"workspace",panel:"studioNotificationInbox"},client:{workspace:"dashboardWorkspace",panel:"clientNotificationInbox"}};
let count=null,epoch=0,loading=false,prefEpoch=0,prefAccount=null;
const locale=()=>document.documentElement.lang?.startsWith("es")?"es":"en";
const label=(en,es)=>locale()==="es"?es:en;
function button(text,fn){const b=make("button",text,"workflow-button notice-button");b.type="button";b.addEventListener("click",fn);return b;}
async function db(mode){const s=await window.MonseAPI.deliveryClient(),u=take(await s.auth.getUser()).user;if(!u?.email_confirmed_at)throw Error("Sign in to view notifications.");if(mode==="studio"&&!take(await s.from("studio_admins").select("user_id").eq("user_id",u.id).maybeSingle()))throw Error("Studio access required.");return {s,u};}
function reset(mode){epoch++;loading=false;const panel=$(entries[mode]?.panel);if(panel){panel.hidden=true;panel.replaceChildren();}if(mode==="studio"){count=null;window.dispatchEvent(new Event("monse-notifications-updated"));}}
function active(mode){const w=$(entries[mode]?.workspace);return !!w&&!w.hidden&&!w.classList.contains("hidden");}
function getQuery(s,u,mode,cols,opts){let q=s.from("studio_notifications").select(cols,opts).eq("audience",mode);if(mode==="client")q=q.eq("account_id",u.id);return q;}
async function refresh(mode,supersede=false){
 const panel=$(entries[mode]?.panel);if(!panel||!active(mode)||(loading&&!supersede))return;
 const id=++epoch;loading=true;panel.hidden=false;
 try{
  const {s,u}=await db(mode);
  const [rr,cc]=await Promise.all([getQuery(s,u,mode,"id,project_id,kind,title,message,deadline,created_at,read_at,email_state").order("created_at",{ascending:false}).limit(30),getQuery(s,u,mode,"id",{count:"exact",head:true}).is("read_at",null)]);
  const rows=take(rr)||[];if(cc.error)throw Error("Notifications are temporarily unavailable.");
  if(id!==epoch||!active(mode))return;
  if(mode==="studio"){count=cc.count||0;window.dispatchEvent(new Event("monse-notifications-updated"));}
  panel.replaceChildren();
  const header=make("div",null,"notice-header"),heading=make("div"),h=make("h2",label("Notifications","Notificaciones")),sub=make("p",label((cc.count||0)+" unread",(cc.count||0)+" sin leer"),"workflow-muted");
  heading.append(h,sub);header.append(heading,button(label("Refresh","Actualizar"),()=>refresh(mode)));
  panel.append(header);
  const status=make("p","","notice-status");status.setAttribute("role","status");
  const unread=rows.filter(r=>!r.read_at);
  let marking=false;
  const markControls=[];
  function markButton(text,ids){
   const control=button(text,()=>mark(ids));markControls.push(control);return control;
  }
  async function mark(ids){
   if(!active(mode)||(mode==="studio"&&marking))return;
   marking=mode==="studio";
   if(mode==="studio"){
    for(const control of markControls)control.disabled=true;
    status.textContent=label("Marking as read…","Marcando como leídas…");
   }
   try{
    const auth=await db(mode);
    if(auth.u.id!==u.id||(mode==="studio"&&!active(mode)))throw Error();
    let q=auth.s.from("studio_notifications").update({read_at:new Date().toISOString()}).in("id",ids).eq("audience",mode).is("read_at",null);
    if(mode==="client")q=q.eq("account_id",u.id);
    if((await q).error)throw Error();
    // A visibility/timer poll may have read older rows while the write was in
    // flight. Supersede that read so its stale result cannot restore unread UI.
    await refresh(mode,mode==="studio");
   }catch{status.textContent=label("Could not mark as read. Please try again.","No se pudo marcar como leída.");}
   finally{marking=false;for(const control of markControls)control.disabled=false;}
  }
  const actions=make("div",null,"notice-actions");
  if(unread.length)actions.append(markButton(label("Mark shown as read","Marcar visibles como leídas"),unread.map(r=>r.id)));
  if(mode==="client"){const prefs=make("a",label("Email preferences","Preferencias de correo"));prefs.href="client-settings.html#booking-email-notifications";actions.append(prefs);}
  panel.append(actions,status);
  if(rows.length===0){panel.append(make("p",label("You're all caught up. New booking updates will appear here.","Estás al día. Aquí aparecerán nuevas actualizaciones."),"workflow-muted"));return;}
  const list=make("div",null,"notice-list");
  for(const r of rows){const item=make("article",null,"notice-item"+(!r.read_at?" notice-unread":"")),top=make("div",null,"notice-header"),title=make("strong",r.title),time=make("time",new Date(r.created_at).toLocaleString(locale()==="es"?"es-US":"en-US",{timeZone:"America/Chicago",dateStyle:"medium",timeStyle:"short"}));time.dateTime=r.created_at;top.append(title,time);item.append(top,make("p",r.message));if(r.deadline)item.append(make("p",label("Deadline: ","Fecha límite: ")+r.deadline,"workflow-muted"));
   const buttons=make("div",null,"notice-actions");
   const link=make("a",label("Review project","Ver proyecto"));link.href=mode==="studio"?"admin.html?section=business&project="+encodeURIComponent(r.project_id)+"#studioProjectReview":"#productionClient";buttons.append(link);
   if(!r.read_at)buttons.append(markButton(label("Mark read","Marcar leída"),[r.id]));
   if(mode==="studio"&&r.email_state==="unknown")buttons.append(make("span","Email delivery unconfirmed","workflow-muted"));
   item.append(buttons);list.append(item);
  }panel.append(list);if((cc.count||0)>unread.length)panel.append(make("p",label("Only the latest 30 updates are shown.","Solo se muestran las últimas 30 actualizaciones."),"workflow-muted"));
 }catch{if(id===epoch&&active(mode)){panel.replaceChildren(make("p",label("Notifications are temporarily unavailable.","Notificaciones no disponibles temporalmente.")),button(label("Try again","Reintentar"),()=>refresh(mode)));if(mode==="studio"){count=null;window.dispatchEvent(new Event("monse-notifications-updated"));}}}
 finally{if(id===epoch)loading=false;}
}
function prefReset(){prefEpoch++;prefAccount=null;const f=$("bookingEmailFields");if(f){f.disabled=true;$("bookingUpdatesEmail").checked=false;$("paymentReminderEmail").checked=false;$("bookingEmailStatus").textContent="";}}
async function loadPrefs(){const w=$("settingsWorkspace"),f=$("bookingEmailFields");if(!w||w.hidden||w.classList.contains("hidden")||!f)return;const generation=++prefEpoch;f.disabled=true;try{const {s,u}=await db("client");const row=take(await s.from("studio_notification_preferences").select("booking_updates,payment_reminders").eq("account_id",u.id).maybeSingle());if(generation!==prefEpoch||w.hidden)return;prefAccount=u.id;$("bookingUpdatesEmail").checked=row?.booking_updates===true;$("paymentReminderEmail").checked=row?.payment_reminders===true;f.disabled=false;$("bookingEmailStatus").textContent="";}catch{if(generation===prefEpoch)$("bookingEmailStatus").textContent=label("Preferences are temporarily unavailable.","Preferencias no disponibles.");}}
function init(){for(const mode of Object.keys(entries)){const w=$(entries[mode].workspace);if(!w)continue;let unlocked=false;const watch=()=>{const yes=active(mode);if(yes&&!unlocked){unlocked=true;refresh(mode);}else if(!yes&&unlocked){unlocked=false;reset(mode);}};new MutationObserver(watch).observe(w,{attributes:true,attributeFilter:["hidden","class"]});watch();setInterval(()=>{if(!document.hidden&&active(mode))refresh(mode);},60000);}
 const w=$("settingsWorkspace"),form=$("bookingEmailForm");if(w&&form){let unlocked=false;const watch=()=>{const yes=!w.hidden&&!w.classList.contains("hidden");if(yes&&!unlocked){unlocked=true;loadPrefs();}else if(!yes&&unlocked){unlocked=false;prefReset();}};new MutationObserver(watch).observe(w,{attributes:true,attributeFilter:["hidden","class"]});watch();form.addEventListener("submit",async e=>{e.preventDefault();const f=$("bookingEmailFields"),status=$("bookingEmailStatus");if(f.disabled||!prefAccount)return;const generation=prefEpoch,account=prefAccount,data={account_id:account,booking_updates:$("bookingUpdatesEmail").checked,payment_reminders:$("paymentReminderEmail").checked,updated_at:new Date().toISOString()};f.disabled=true;try{const {s,u}=await db("client");if(u.id!==account||generation!==prefEpoch)throw Error();take(await s.from("studio_notification_preferences").upsert(data,{onConflict:"account_id"}).select("account_id").single());if(generation===prefEpoch)status.textContent=label("Preferences saved.","Preferencias guardadas.");}catch{if(generation===prefEpoch)status.textContent=label("Unable to save. Try again.","No se pudieron guardar las preferencias.");}finally{if(generation===prefEpoch)f.disabled=false;}});}
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)for(const mode of Object.keys(entries))if(active(mode))refresh(mode);});window.addEventListener("pagehide",()=>{for(const mode of Object.keys(entries))reset(mode);prefReset();});window.addEventListener("pageshow",e=>{if(e.persisted){for(const mode of Object.keys(entries))if(active(mode))refresh(mode);loadPrefs();}});
}
window.MonseNotifications={refresh,unread:()=>count};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();