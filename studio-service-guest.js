"use strict";
(async()=>{
 const $=id=>document.getElementById(id);
 const currentToken=()=>new URLSearchParams(location.hash.slice(1)).get("token");
 const token=currentToken();
 const native=new URLSearchParams(location.search).get("source")==="cloudflare";
 const nativeContent=$("svNativeContent");
 if(native&&!nativeContent)return;
 window.addEventListener("hashchange",()=>{
  if(currentToken()===token)return;
  $("svContent").hidden=true;
  if(native)nativeContent.hidden=true;
  $("svStatus").hidden=false;
  $("svStatus").textContent="Checking your invitation…";
  location.reload();
 });
 if(native){
  // This link format belongs only to the native reader. Never fall back to Supabase.
  const fail=text=>{if(currentToken()===token){nativeContent.hidden=true;$("svStatus").textContent=text;}};
  if(!/^[0-9a-f]{64}$/.test(token||"")){fail("This service invitation is invalid, expired or revoked. Please contact Monse Media for a new link.");return;}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  window.addEventListener("pagehide",()=>{controller.abort();nativeContent.hidden=true;$("svNativeService").textContent="";$("svNativeDate").textContent="";$("svNativeStage").textContent="";});
  window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
  try{
   const reply=await fetch("/api/studio-service-invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error",signal:controller.signal});
   if(controller.signal.aborted||currentToken()!==token)return;
   if(reply.status===404){fail("This service invitation is invalid, expired or revoked. Please contact Monse Media for a new link.");return;}
   if(!reply.ok){fail("This service invitation is temporarily unavailable. Please contact Monse Media.");return;}
   const x=await reply.json();
   if(controller.signal.aborted||currentToken()!==token)return;
   const labels={pending:"In review",more_info:"More details needed",approved:"Approved for planning",signed:"Agreement signed"};
   if(!x||typeof x.service!=="string"||!Object.hasOwn(labels,x.status))throw Error("Invalid service response");
   $("svNativeService").textContent=[x.category,x.service].filter(Boolean).join(" · ");
   $("svNativeStage").textContent=labels[x.status];
   if(typeof x.requested_date==="string"&&/^\d{4}-\d\d-\d\d$/.test(x.requested_date)){
    const date=new Date(x.requested_date+"T00:00:00Z");
    if(Number.isFinite(date.valueOf())){
     $("svNativeDate").textContent="Requested date: "+new Intl.DateTimeFormat("en-US",{dateStyle:"long",timeZone:"UTC"}).format(date);
     $("svNativeDate").hidden=false;
    }
   }
   $("svStatus").hidden=true;nativeContent.hidden=false;
  }catch{fail("This service invitation is temporarily unavailable. Please contact Monse Media.");}
  finally{clearTimeout(timer);}
  return;
 }
 try{
  if(!token||! /^[0-9a-f]{64}$/.test(token))throw Error("Invalid invitation");
  const x=await window.MonseAPI.guestService(token);
  if(currentToken()!==token)return;
  if(!x)throw Error("Unavailable invitation");
  $("svName").textContent=x.name?"Welcome, "+x.name:"Your service";
  $("svService").textContent=[x.category,x.service].filter(Boolean).join(" · ");
  $("svStage").textContent="Project progress: "+(window.MonseProductionCore?.stages[x.stage]||String(x.status||"pending").replaceAll("_"," "));
  const rows=Array.isArray(x.payments)?x.payments:[];
  if(!window.MonseProduction)throw Error("Payment view unavailable");
  const plan={...x,payment_method:x.guest_payment_options_shared===true?x.payment_method:null,payment_url:x.guest_payment_options_shared===true?x.payment_url:null,payment_note:x.guest_payment_options_shared===true?x.payment_note:null,payment_options:x.guest_payment_options_shared===true?x.payment_options:[]};
  window.MonseProduction.paymentSummary($("svPaymentExperience"),plan,rows,{status:x.status,appointment:x.appointment,event_date:x.date,event_date_end:x.date_end},true);
  window.MonseProduction.history($("svPayments"),rows);
  if(x.contract){$("svAgreement").hidden=false;$("svContract").textContent=x.contract;}
  $("svNext").textContent=x.signed?"Agreement signed.":x.contract?"Your agreement is ready to review. Sign through a verified Client Space account after Monse Media links your project.":"Monse Media is preparing your agreement.";
  if(window.MonseWorkflow)window.MonseWorkflow.guest(token,x);
  $("svContent").hidden=false;$("svStatus").hidden=true;
 }catch(e){$("svStatus").textContent="This service invitation is invalid, expired or revoked. Please contact Monse Media for a new link.";}
})();
