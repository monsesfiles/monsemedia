"use strict";
(async()=>{
 const $=id=>document.getElementById(id), money=c=>c==null?"Not set":(Number(c)/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
 const token=new URLSearchParams(location.hash.slice(1)).get("token");
 try{
  if(!token||! /^[0-9a-f]{64}$/.test(token))throw Error("Invalid invitation");
  const x=await window.MonseAPI.guestService(token);
  if(!x)throw Error("Unavailable invitation");
  $("svName").textContent=x.name?"Welcome, "+x.name:"Your service";
  $("svService").textContent=[x.category,x.service,x.date_end?x.date+" to "+x.date_end:x.date].filter(Boolean).join(" · ");
  const paid=Number(x.paid_cents)||0;
  $("svTotal").textContent=money(x.total_cents);$("svPaid").textContent=money(paid);
  $("svDeposit").textContent=x.deposit_cents==null?"Not set":money(Math.max(0,x.deposit_cents-paid));
  $("svBalance").textContent=x.total_cents==null?"Not set":money(Math.max(0,x.total_cents-paid));
  $("svStage").textContent="Project status: "+String(x.stage||x.status||"pending").replaceAll("_"," ");
  const rows=Array.isArray(x.payments)?x.payments:[];
  if(!rows.length)$("svPayments").textContent="No confirmed payments recorded yet.";
  for(const item of rows){const row=document.createElement("div"),label=document.createElement("span"),value=document.createElement("strong");row.className="sc-payment-row";label.textContent=[item.received_on,String(item.method).replaceAll("_"," "),item.kind].join(" · ");value.textContent=money((item.kind==="refund"?-1:1)*item.amount_cents);row.append(label,value);$("svPayments").append(row);}
  if(x.contract){$("svAgreement").hidden=false;$("svContract").textContent=x.contract;}
  $("svNext").textContent=x.signed?"Agreement signed.":x.contract?"Your agreement is ready to review. Sign through a verified Client Space account after Monse Media links your project.":"Monse Media is preparing your agreement.";
  if(window.MonseWorkflow)window.MonseWorkflow.guest(token,x);
  $("svContent").hidden=false;$("svStatus").hidden=true;
 }catch(e){$("svStatus").textContent="This service invitation is invalid, expired or revoked. Please contact Monse Media for a new link.";}
})();
