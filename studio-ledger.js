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
 const config=$('ledgerPaymentConfig'),configFields=$('ledgerPaymentConfigFields'),configSection=$('ledgerPaymentConfigSection'),alternates=$('ledgerAlternatePayments');
 const paymentNames={cash:'Cash',check:'Check',cash_app:'Cash App',paypal:'PayPal',zelle:'Zelle',chime:'Chime',onepay:'OnePay',other:'Other'};
 const values=(select,allowNone)=>{select.append(el('option',allowNone?'No preferred method':'Choose a method'));select.options[0].value='';for(const [value,name] of Object.entries(paymentNames)){const opt=el('option',name);opt.value=value;select.append(opt);}};
 const text=v=>typeof v==='string'?v:'';
 const nullable=v=>v.trim()||null;
 const label=(name,input)=>{const l=el('label',name);l.append(input);return l;};
 const refs=new Map();
 values(config.elements.preferred,true);
 function alternate(data={}){
  const row=el('fieldset'),select=el('select'),url=el('input'),note=el('textarea'),remove=el('button','Remove payment option');
  row.append(el('legend','Additional payment option'));
  values(select,false);select.value=text(data.method);url.type='text';url.inputMode='url';url.maxLength=500;url.value=text(data.url);note.maxLength=500;note.rows=2;note.value=text(data.note);
  remove.type='button';remove.className='secondary';remove.onclick=()=>{refs.delete(row);row.remove();$('ledgerAddAlternate').focus();};
  row.append(label('Method',select),label('Official payment link',url),label('Payment instructions',note),remove);
  refs.set(row,{select,url,note});alternates.append(row);return select;
 }
 function configValues(){
  const e=config.elements;
  return {deposit_due:e.depositDue.value||null,balance_due:e.balanceDue.value||null,recipient:{method:e.preferred.value||null,url:nullable(e.preferredLink.value),note:nullable(e.preferredNote.value),alternates:[...refs.values()].map(x=>({method:x.select.value,url:nullable(x.url.value),note:nullable(x.note.value)}))}};
 }
 function fillConfig(p){
  const e=config.elements;
  e.depositDue.value=text(p.deposit_due);e.balanceDue.value=text(p.balance_due);e.preferred.value=text(p.payment_method);
  e.preferredLink.value=text(p.payment_url);e.preferredNote.value=text(p.payment_note);
  for(const row of Array.isArray(p.payment_options)?p.payment_options:[])alternate(row||{});
  initialConfig=configValues();configSection.hidden=false;configFields.disabled=!writable;
 }
 let initialConfig=null,epoch=0,alive=true,revision=null,writes=false,writable=false,pending=null;
 function report(message,failed=false){const t=$('ledgerStatus');t.textContent=message;t.classList.toggle('error',failed);}
 async function send(body){
  const r=await fetch('/api/studio-ledger',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>null);
  if(!r.ok||!d?.ok)throw Object.assign(Error(d?.error||'Unable to reach the Studio ledger.'),{status:r.status});
  return d;
 }
 const visible=(at,id)=>alive&&at===epoch&&id===select.value;
 function clear(){initialConfig=null;configFields.disabled=true;configSection.hidden=true;config.reset();alternates.replaceChildren();refs.clear();epoch++;details.hidden=true;section.hidden=true;entries.replaceChildren();plan.reset();payment.reset();$('ledgerBalance').textContent='';revision=null;writable=false;}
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
    $('ledgerBalance').textContent=(writable?'Verified net payments: ':'Recovered ledger snapshot: ')+money(net)+(p.total_cents==null?' · No quote set':writable?' · Remaining: '+money(Math.max(0,p.total_cents-net)):' · Confirm current balance before accepting payment');
    section.hidden=false;fillConfig(p);
   }
   for(const b of details.querySelectorAll('button,input,select,textarea'))b.disabled=!writable;
   details.hidden=false;report(writable?(data.native?'New Cloudflare project · ledger active.':'Project loaded.'):data.native?'New Cloudflare project · payment changes paused.':'Recovered ledger snapshot · read-only until the old ledger is verified.');
  }catch(e){if(visible(at,project))fail(e);}
 }
 async function mutate(project,data,success){
  if(writes||!writable||!alive||!project||select.value!==project)return;
  writes=true;select.disabled=true;configFields.disabled=true;
  for(const b of details.querySelectorAll('button'))b.disabled=true;
  const at=epoch;
  try{
   await send({...data,project});if(!visible(at,project))return;
   if(data.action==='payment')pending=null;
   await load(project);if(alive&&select.value===project&&!details.hidden)report(success);
  }catch(e){if(visible(at,project))fail(e);}
  finally{writes=false;if(alive){select.disabled=false;configFields.disabled=!writable;for(const b of details.querySelectorAll('button,input,select,textarea'))b.disabled=!writable;}}
 }
 $('ledgerAddAlternate').onclick=()=>{if(!writable||writes)return;if(refs.size>=7){report('Choose up to seven additional methods.',true);return;}alternate().focus();};
 config.onsubmit=e=>{
  e.preventDefault();if(!writable||writes||!initialConfig)return;
  const values=configValues(),configPatch={};
  for(const k of ['deposit_due','balance_due'])if(values[k]!==initialConfig[k])configPatch[k]=values[k];
  const recipientChanged=JSON.stringify(values.recipient)!==JSON.stringify(initialConfig.recipient);
  if(recipientChanged){
   if(!confirm('Confirm these recipient details belong to your business and are safe to share with the linked client when project tracking is enabled.'))return;
   configPatch.recipient=values.recipient;
  }
  if(!Object.keys(configPatch).length){report('No payment settings changed.');return;}
  void mutate(select.value,{action:'payment-config',revision,config:configPatch,confirm_recipient:recipientChanged},'Payment settings saved. No money moved.');
 };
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
   const row=el('option',([p.client,p.service||p.event_type,p.event_date].filter(Boolean).join(' · ')||'Untitled project')+(p.writable?' · Active ledger':' · Read-only'));
   row.value=p.id;select.append(row);
  }
  workspace.hidden=false;select.disabled=false;
  const requested=new URLSearchParams(location.search).get('project');
  if(requested){if(data.projects.some(p=>p.id===requested)){select.value=requested;void load(requested);}else report('This exact project is unavailable. Choose a project explicitly.',true);}
  else report(data.projects.length?'Choose the project to review.':'No Cloudflare projects found.');
 }).catch(e=>{if(alive)fail(e);});
})();
