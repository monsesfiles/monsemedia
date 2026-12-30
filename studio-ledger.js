"use strict";
(()=>{
 const $=id=>document.getElementById(id), select=$('ledgerProject'), workspace=$('ledgerWorkspace'),details=$('ledgerDetails'),plan=$('ledgerPlan'),payment=$('ledgerPayment'),entries=$('ledgerEntries'),section=$('ledgerPaymentSection');
 const el=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;};
 const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
 const money=c=>fmt.format(c/100);
 const cents=s=>{
  const v=s.trim();if(!v)return null;
  if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(v))throw Error('Enter a dollar amount with at most two decimal places.');
  const [a,b='']=v.split('.'),n=Number(a)*100+Number(b.padEnd(2,'0'));
  if(n>100000000)throw Error('Enter an amount of $1,000,000 or less.');return n;
 };
 let epoch=0,alive=true,revision=null,writes=false,writable=false,pending=null;
 function report(message,failed=false){const t=$('ledgerStatus');t.textContent=message;t.classList.toggle('error',failed);}
 async function send(body){
  const r=await fetch('/api/studio-ledger',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d?.ok)throw Object.assign(Error(d?.error||'Unable to reach the Studio ledger.'),{status:r.status});
  return d;
 }
 const visible=(at,id)=>alive&&at===epoch&&id===select.value;
 function clear(){epoch++;details.hidden=true;section.hidden=true;entries.replaceChildren();plan.reset();payment.reset();$('ledgerBalance').textContent='';revision=null;writable=false;}
 function fail(e){if(e.status===401){clear();select.replaceChildren(el('option','Sign in to Studio'));workspace.hidden=true;}report(e.message,true);}
 async function load(project){
  clear();if(!project)return;
  const at=epoch;report('Loading project…');
  try{
   const data=await send({action:'read',project});
   if(!visible(at,project))return;
   revision=data.revision;writable=data.writable===true;
   if(data.plan){
    const p=data.plan;
    plan.elements.stage.value=p.stage;
    plan.elements.total.value=p.total_cents==null?'':(p.total_cents/100).toFixed(2);
    plan.elements.deposit.value=p.deposit_cents==null?'':(p.deposit_cents/100).toFixed(2);
    plan.elements.due.value=p.delivery_due||'';plan.elements.visible.checked=p.client_visible===true;
    let net=0;
    for(const x of data.payments){
      if(!x.voided_at)net+=x.kind==='refund'?-x.amount_cents:x.amount_cents;
      const card=el('article');card.className='records-card';
      card.append(el('h3',x.kind==='refund'?'Refund':'Payment'),el('p',[money(x.amount_cents),x.method.replaceAll('_',' '),x.received_on,x.voided_at?'Voided':'Confirmed'].join(' · ')));
      if(!x.voided_at&&writable){
       const b=el('button','Void this record');b.type='button';b.className='secondary';
       b.onclick=()=>{if(confirm('Void this ledger record? This does not refund or charge anyone.'))void mutate(project,{action:'void',id:x.id,confirm:true},'Transaction record voided.');};
       card.append(b);
      }
      entries.append(card);
    }
    $('ledgerBalance').textContent='Verified net payments: '+money(net)+(p.total_cents==null?' · No quote set':' · Remaining: '+money(Math.max(0,p.total_cents-net)));
    section.hidden=false;
   }
   for(const b of details.querySelectorAll('button'))b.disabled=!writable;
   details.hidden=false;report(writable?'Project loaded.':'Read-only review. Payment changes are paused until the old ledger is verified.');
  }catch(e){if(visible(at,project))fail(e);}
 }
 async function mutate(project,data,success){
  if(writes||!writable||!alive||!project||select.value!==project)return;
  writes=true;select.disabled=true;
  for(const b of details.querySelectorAll('button'))b.disabled=true;
  const at=epoch;
  try{
   await send({...data,project});if(!visible(at,project))return;
   if(data.action==='payment')pending=null;
   await load(project);if(alive&&select.value===project&&!details.hidden)report(success);
  }catch(e){if(visible(at,project))fail(e);}
  finally{writes=false;if(alive){select.disabled=false;for(const b of details.querySelectorAll('button'))b.disabled=!writable;}}
 }
 select.onchange=()=>void load(select.value);
 plan.onsubmit=e=>{
  e.preventDefault();if(!writable)return;
  const f=plan.elements;
  try{
   const quote={stage:f.stage.value,total_cents:cents(f.total.value),deposit_cents:cents(f.deposit.value),delivery_due:f.due.value||null,client_visible:f.visible.checked};
   if(!confirm('Save this project plan? A changed total can affect whether the gallery is available.'))return;
   void mutate(select.value,{action:'plan',revision,plan:quote},'Project plan saved.');
  }catch(err){fail(err);}
 };
 payment.onsubmit=e=>{
  e.preventDefault();const f=payment.elements;
  try{
   const amount=cents(f.amount.value);if(!amount||!f.verified.checked)throw Error('Confirm the completed transaction and enter a positive amount.');
   const txn={kind:f.kind.value,amount_cents:amount,method:f.method.value,received_on:f.received.value};
   const key=JSON.stringify([select.value,txn]);if(!pending||key!==pending.key)pending={key,id:crypto.randomUUID()};
   void mutate(select.value,{action:'payment',confirm:true,payment:{id:pending.id,...txn}},'Transaction recorded. No money moved.');
  }catch(err){fail(err);}
 };
 window.addEventListener('pagehide',()=>{alive=false;pending=null;clear();select.replaceChildren();workspace.hidden=true;report('');});
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
 send({action:'list'}).then(data=>{
  if(!alive)return;
  for(const p of data.projects){
   const row=el('option',[p.client,p.service||p.event_type,p.event_date].filter(Boolean).join(' · ')||'Untitled project');
   row.value=p.id;select.append(row);
  }
  workspace.hidden=false;select.disabled=false;report(data.projects.length?'Choose the project to review.':'No Cloudflare projects found.');
 }).catch(e=>{if(alive)fail(e);});
})();
