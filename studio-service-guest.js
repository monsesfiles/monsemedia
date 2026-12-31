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
  const agreementPanel=$("svNativeAgreement"),signature=$("svNativeSign"),documentText=$("svNativeContract");
  let currentRevision=null,signing=false;
  const stillHere=()=>!controller.signal.aborted&&currentToken()===token;
  const post=(data,credentials,signal)=>fetch("/api/studio-service-invite",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),credentials,cache:"no-store",referrerPolicy:"no-referrer",redirect:"error",signal});
  const paymentPanel=$("svNativePayment"),paymentAmounts=$("svNativePaymentAmounts");
  const paymentIds=["svNativeTotal","svNativeDeposit","svNativePaid","svNativeBalance"];
  function clearPayment(){
   if(paymentPanel)paymentPanel.hidden=true;
   if(paymentAmounts)paymentAmounts.hidden=true;
   for(const id of paymentIds)if($(id))$(id).textContent="";
   if($("svNativePaymentStatus"))$("svNativePaymentStatus").textContent="";
  }
  async function loadPayment(){
   if(!paymentPanel)return;
   const request=new AbortController(),cancel=()=>request.abort();
   controller.signal.addEventListener("abort",cancel,{once:true});
   const timeout=setTimeout(cancel,8000);
   try{
    const r=await post({token,action:"payment-summary"},"same-origin",request.signal);
    if(!r.ok||!stillHere())return;
    const summary=await r.json();
    if(!stillHere()||request.signal.aborted)return;
    clearPayment();
    const status=$("svNativePaymentStatus");
    if(summary.state==="account-required"){paymentPanel.hidden=false;status.textContent="Sign in to your linked verified Client Space account to see your balance.";return;}
    if(summary.state==="not-ready"){paymentPanel.hidden=false;status.textContent="Your payment summary has not been shared yet.";return;}
    const keys=["total_cents","deposit_cents","paid_cents","balance_cents"];
    if(summary.state!=="available"||keys.some(k=>!(k==="deposit_cents"&&summary[k]===null)&&(!Number.isSafeInteger(summary[k])||summary[k]<0)))return;
    const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
    paymentIds.forEach((id,i)=>$(id).textContent=summary[keys[i]]===null?"Not set":money.format(summary[keys[i]]/100));
    status.textContent="Recorded by Monse Media. This page does not charge or refund payments.";
    paymentAmounts.hidden=false;paymentPanel.hidden=false;
   }catch{}finally{clearTimeout(timeout);controller.signal.removeEventListener("abort",cancel);}
  }
  const clearDocument=()=>{
   currentRevision=null;signature.hidden=true;signature.reset?.();
   documentText.hidden=true;documentText.textContent="";
  };
  function renderAgreement(data){
   if(!stillHere()||!agreementPanel)return;
   clearDocument();
   agreementPanel.hidden=false;
   const banner=$("svNativeAgreementStatus");
   if(data.state==="account-required"){
    banner.textContent="Sign in to the verified Client Space account linked to your service, then reopen this invitation to review your agreement.";
    return;
   }
   if(data.state==="not-ready"){banner.textContent="Your agreement is not ready to review here.";return;}
   if(!["review","signed"].includes(data.state)||typeof data.text!=="string"||!data.text.trim()){banner.textContent="Couldn’t open this agreement. Contact Monse Media.";return;}
   documentText.textContent=data.text;documentText.hidden=false;
   if(data.state==="signed"){banner.textContent="Your agreement is signed. This copy cannot be changed here.";return;}
   if(typeof data.revision!=="string"||!/^[a-f0-9]{64}$/.test(data.revision)){banner.textContent="This agreement cannot be signed here.";return;}
   currentRevision=data.revision;banner.textContent="Review the agreement below before signing.";signature.hidden=false;
  }
  async function loadAgreement(){
   if(!agreementPanel)return;
   try{
    const request=controller.signal;
    const r=await post({token,action:"agreement"},"same-origin",request);
    if(r.ok)renderAgreement(await r.json());
   }catch{}
  }
  if(signature)signature.onsubmit=async event=>{
   event.preventDefault();
   if(signing||!stillHere()||!currentRevision||!$("svNativeConsent").checked)return;
   signing=true;$("svNativeSignButton").disabled=true;
   const banner=$("svNativeAgreementStatus");banner.textContent="Saving your signature…";
   const signRequest=new AbortController();
   const cancel=()=>signRequest.abort();controller.signal.addEventListener("abort",cancel,{once:true});
   const signTimeout=setTimeout(cancel,10000);
   try{
    const request=signRequest.signal;
    const r=await post({token,action:"sign",revision:currentRevision,signed_name:$("svNativeSignedName").value.trim(),consent:true},"same-origin",request);
    if(!stillHere())return;
    if(r.ok){renderAgreement(await r.json());return;}
    clearDocument();
    banner.textContent=r.status===409?"The agreement changed or has already been signed. Reload to review the current copy.":"Couldn’t confirm your signature. Reload to check it before trying again.";
   }catch{
    if(!stillHere())return;
    clearDocument();banner.textContent="Couldn’t confirm your signature. Reload to check it before trying again.";
   }finally{clearTimeout(signTimeout);controller.signal.removeEventListener("abort",cancel);signing=false;$("svNativeSignButton").disabled=false;}
  };
  window.addEventListener("pagehide",()=>{controller.abort();nativeContent.hidden=true;if(agreementPanel)clearDocument();clearPayment();$("svNativeService").textContent="";$("svNativeDate").textContent="";$("svNativeStage").textContent="";});
  window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
  try{
   const reply=await post({token},"omit",controller.signal);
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
   clearTimeout(timer);void loadAgreement();void loadPayment();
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

