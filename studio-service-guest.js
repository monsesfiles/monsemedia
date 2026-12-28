"use strict";
(async()=>{
 const $=id=>document.getElementById(id);
 const currentToken=()=>new URLSearchParams(location.hash.slice(1)).get("token");
 const token=currentToken();
 window.addEventListener("hashchange",()=>{
  if(currentToken()===token)return;
  $("svContent").hidden=true;
  $("svStatus").hidden=false;
  $("svStatus").textContent="Checking your invitation…";
  location.reload();
 });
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
