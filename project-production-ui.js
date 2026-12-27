(() => {
  'use strict';
  const C=window.MonseProductionCore, $=id=>document.getElementById(id);
  if(!C)return;
  const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const take=r=>{if(r.error)throw Error(r.error.message||'Request failed');return r.data;};
  const localDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const dateLabel=iso=>iso?new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z')):'Not set';
  const options=(el,values)=>{for(const [v,label] of Object.entries(values)){const o=E('option',label);o.value=v;el.append(o);}};
  const getDb=async(admin=false)=>{
    const s=await window.MonseAPI.deliveryClient(),user=take(await s.auth.getUser()).user;
    if(!user?.email_confirmed_at)throw Error('Verified sign-in required.');
    if(admin&&!take(await s.from('studio_admins').select('user_id').eq('user_id',user.id).maybeSingle()))throw Error('Studio access required.');
    return {s,user};
  };
  async function readPayments(s,id){
    const result=[];
    for(let offset=0;;offset+=500){
      const page=take(await s.from('project_payment_records').select('id,project_id,kind,amount_cents,method,received_on,recorded_at,voided_at').eq('project_id',id).order('id').range(offset,offset+499));
      result.push(...page);
      if(page.length<500)break;
    }
    return result.sort((a,b)=>b.received_on.localeCompare(a.received_on)||b.recorded_at.localeCompare(a.recorded_at));
  }
  function summary(host,plan,records){
    host.replaceChildren();
    const totals=C.summarize(plan,records);
    const items=[['Quote',C.money(plan.total_cents)],['Deposit required',C.money(plan.deposit_cents)],['Net confirmed payments',C.money(totals.paid)],['Balance remaining',C.money(totals.remaining)],['Deposit remaining',C.money(totals.depositRemaining)]];
    if(totals.credit>0)items.push(['Overpayment / credit',C.money(totals.credit)]);
    for(const [label,value] of items){const card=E('div',null,'production-metric');card.append(E('small',label),E('strong',value));host.append(card);}
  }
  function history(host,records,onVoid){
    host.replaceChildren();
    if(!records.length){host.append(E('p','No confirmed payment records yet.','production-muted'));return;}
    for(const row of records){
      const item=E('div',null,'production-payment-row'),left=E('div'),right=E('div',null,'production-payment-amount');
      left.append(E('strong',C.methods[row.method]||'Other'),E('small',dateLabel(row.received_on)+' · '+(row.kind==='refund'?'Refund':'Payment')+(row.voided_at?' · Voided':'')));
      right.append(E('strong',(row.kind==='refund'?'−':'')+C.money(row.amount_cents)));
      if(row.voided_at)item.classList.add('production-void');
      if(onVoid&&!row.voided_at){const b=E('button','Void record','production-button secondary');b.type='button';b.onclick=()=>onVoid(row);right.append(b);}
      item.append(left,right);host.append(item);
    }
  }
  function progress(host,stage){
    host.replaceChildren();
    if(stage==='cancelled'){host.append(E('p','Cancelled','production-stage'));return;}
    const list=E('ol',null,'production-steps'), keys=Object.keys(C.stages).filter(k=>k!=='cancelled'),active=keys.indexOf(stage);
    keys.forEach((key,i)=>{const el=E('li',C.stages[key]);if(i<active)el.classList.add('complete');if(i===active){el.classList.add('current');el.setAttribute('aria-current','step');}list.append(el);});host.append(list);
  }
  let adminEpoch=0, context=null, pending=false, draftPaymentId=null, selectedProject=null;
  const admin=$('productionAdmin');
  function resetAdmin(){
    adminEpoch++;context=null;pending=false;draftPaymentId=null;selectedProject=null;
    if(!admin)return;
    admin.hidden=true;$('productionAccountStatus').textContent='';$('productionLinkAccount').hidden=true;
    $('productionPlan').reset();$('productionPayment').reset();$('productionStatus').textContent='';
    $('productionSummary').replaceChildren();$('productionHistory').replaceChildren();$('productionProgress').replaceChildren();
    $('productionPlanFields').disabled=true;$('productionPaymentFields').disabled=true;$('productionSavePermission').disabled=true;$('productionInvoice').disabled=true;
  }
  function busy(on){
    pending=on;$('productionPlanFields').disabled=on||!context;
    $('productionPaymentFields').disabled=on||!context?.plan;
    $('productionReload').disabled=on;$('productionLinkAccount').disabled=on;$('productionSavePermission').disabled=on||!context;$('productionInvoice').disabled=on||context?.plan?.total_cents==null;
    for(const b of $('productionHistory').querySelectorAll('button'))b.disabled=on;
  }
  function setStatus(msg){$('productionStatus').textContent=msg;}
  function paintAdmin(){
    const {plan,records,project}=context;
    $('productionAccountStatus').textContent=project.account_id?'Linked to a client account.':'No linked client account. The client must register and verify this project’s email before you can link it.';
    $('productionLinkAccount').hidden=!!project.account_id;
    $('productionStage').value=plan?.stage||'inquiry';$('productionTotal').value=C.dollars(plan?.total_cents);
    $('productionDeposit').value=C.dollars(plan?.deposit_cents);$('productionDue').value=plan?.delivery_due||'';
    $('productionShare').checked=plan?.client_visible===true;
    $('productionPayMethod').value=plan?.payment_method||'';$('productionPayURL').value=plan?.payment_url||'';$('productionPayNote').value=plan?.payment_note||'';
    $('productionPermission').value=project.portfolio_permission||'legacy';$('productionPermission').querySelector('option[value=legacy]').disabled=project.portfolio_permission!=='legacy';
    summary($('productionSummary'),plan||{},records);progress($('productionProgress'),plan?.stage||'inquiry');
    history($('productionHistory'),records,voidPayment);busy(false);
  }
  async function loadAdmin(id){
    if(!admin)return;resetAdmin();selectedProject=id;const token=adminEpoch;admin.hidden=false;$('productionReload').disabled=false;setStatus('Loading saved project records…');
    try{
      const {s}=await getDb(true);
      const project=take(await s.from('projects').select('id,name,email,account_id,portfolio_permission').eq('id',id).single());
      const plan=take(await s.from('project_production').select('*').eq('project_id',id).maybeSingle());
      const records=plan?await readPayments(s,id):[];
      if(token!==adminEpoch)return;
      context={s,id,plan,records,token,project};paintAdmin();$('productionDate').value=localDate();
      setStatus(plan?'Saved project tracking loaded.':'No tracking record yet. Save a stage or quote to begin.');
    }catch(e){if(token===adminEpoch)setStatus('Project tracking unavailable. Existing project controls still work.');}
  }
  async function savePlan(event){
    event.preventDefault();if(!context||pending)return;const c=context;
    try{
      const total=C.parseCents($('productionTotal').value,true), deposit=C.parseCents($('productionDeposit').value,true);
      if(deposit!==null&&(total===null||deposit>total))throw Error('The deposit cannot exceed the quote.');
      const method=$('productionPayMethod').value||null,link=C.paymentLink(method,$('productionPayURL').value),note=$('productionPayNote').value.trim()||null;
      if(link&&link!==c.plan?.payment_url&&!confirm('Confirm this public payment link belongs to your business. It may be visible to the client when sharing is enabled.'))return;
      const changes={stage:$('productionStage').value,total_cents:total,deposit_cents:deposit,delivery_due:$('productionDue').value||null,client_visible:$('productionShare').checked,payment_method:method,payment_url:link,payment_note:note};
      busy(true);setStatus('Saving project tracking…');
      const query=c.plan?c.s.from('project_production').update(changes).eq('project_id',c.id).eq('updated_at',c.plan.updated_at):c.s.from('project_production').insert({project_id:c.id,...changes});
      const row=take(await query.select().maybeSingle());
      if(!row)throw Error('This project changed elsewhere. Reload before saving.');
      if(c.token!==adminEpoch)return;
      c.plan=row;c.records=await readPayments(c.s,c.id);if(c.token!==adminEpoch)return;
      paintAdmin();setStatus('Saved. '+(row.client_visible?'Clients with the linked account can view this record.':'Visible to studio only.'));
    }catch(e){if(c.token===adminEpoch){setStatus(e.message||'Unable to save.');busy(false);}}
  }
  async function recordPayment(event){
    event.preventDefault();if(!context?.plan||pending)return;const c=context;
    try{
      if(!$('productionConfirmed').checked)throw Error('Confirm that funds were received or refunded before recording.');
      const amount=C.parseCents($('productionAmount').value),day=$('productionDate').value;
      if(amount<=0)throw Error('Enter a positive amount.');
      if(!day||day>localDate())throw Error('Choose a date on or before today.');
      const row={id:draftPaymentId||(draftPaymentId=crypto.randomUUID()),project_id:c.id,kind:$('productionKind').value,amount_cents:amount,method:$('productionMethod').value,received_on:day};
      busy(true);setStatus('Recording confirmed transaction…');
      // Retry the same identifier after a network failure; never duplicate a payment.
      const response=await c.s.from('project_payment_records').insert(row).select().single();
      if(response.error){
        const existing=take(await c.s.from('project_payment_records').select('*').eq('id',row.id).eq('project_id',c.id).maybeSingle());
        if(!existing||['kind','amount_cents','method','received_on'].some(key=>existing[key]!==row[key]))throw Error(response.error.message||'Unable to record.');
      }
      if(c.token!==adminEpoch)return;
      c.records=await readPayments(c.s,c.id);if(c.token!==adminEpoch)return;
      draftPaymentId=null;$('productionPayment').reset();$('productionDate').value=localDate();paintAdmin();setStatus('Confirmed transaction recorded.');
    }catch(e){if(c.token===adminEpoch){setStatus(e.message||'Unable to record transaction.');busy(false);}}
  }
  async function voidPayment(row){
    if(!context||pending||!confirm('Void this record? This corrects a ledger entry and does not refund money.'))return;const c=context;busy(true);
    try{
      const updated=take(await c.s.from('project_payment_records').update({voided_at:new Date().toISOString()}).eq('id',row.id).eq('project_id',c.id).is('voided_at',null).select().maybeSingle());
      if(!updated)throw Error('Record changed elsewhere. Reload.');
      if(c.token!==adminEpoch)return;
      c.records=await readPayments(c.s,c.id);if(c.token!==adminEpoch)return;
      paintAdmin();setStatus('Record voided. No money was transferred.');
    }catch(e){if(c.token===adminEpoch){setStatus(e.message||'Unable to void record.');busy(false);}}
  }
  async function linkAccount(){
    if(!context||pending||context.project.account_id)return;
    const c=context;
    if(!confirm('Link this project to the verified account for '+c.project.email+'? The account will gain access to this project and any eligible existing contract or gallery. Confirm this is the correct client.'))return;
    busy(true);setStatus('Checking for a verified account…');
    try{
      const result=take(await c.s.rpc('studio_link_verified_project_account',{p_project:c.id}));
      if(c.token!==adminEpoch)return;
      if(result==='no_verified_match'){setStatus('No matching verified client account. Ask the client to register using the project email and verify it.');busy(false);return;}
      c.project=take(await c.s.from('projects').select('id,name,email,account_id,portfolio_permission').eq('id',c.id).single());
      if(c.token!==adminEpoch)return;
      $('productionAccountStatus').textContent='Linked to a client account.';$('productionLinkAccount').hidden=true;
      setStatus('Account linked. The client can see tracking when sharing is enabled.');busy(false);
    }catch(e){if(c.token===adminEpoch){setStatus('Unable to link the account. Please reload or try again.');busy(false);}}
  }
  async function savePermission(){
    if(!context||pending)return;const c=context,next=$('productionPermission').value;
    if(next==='legacy'||next===c.project.portfolio_permission)return;
    if(next==='approved'&&!confirm('Confirm separate written promotional consent from this client. Payment or contract submission alone is not permission.'))return;
    busy(true);
    try{const row=take(await c.s.from('projects').update({portfolio_permission:next}).eq('id',c.id).select('id,name,email,account_id,portfolio_permission').single());if(c.token!==adminEpoch)return;c.project=row;paintAdmin();setStatus('Publication permission recorded.');}
    catch(e){if(c.token===adminEpoch){setStatus(e.message||'Permission could not be saved.');busy(false);}}
  }
  function invoice(){
    if(!context?.plan||pending)return;
    try{const copy=C.draftInvoice(context.project,context.plan,context.records);const page=window.open('about:blank','_blank');if(!page)throw Error('Allow popups to print the draft.');
      page.opener=null;page.document.title='Monse Media — Draft invoice';
      const body=page.document.body;body.style.cssText='margin:40px;font:14px/1.65 system-ui;color:#141414';const content=page.document.createElement('pre');content.style.cssText='white-space:pre-wrap;font:inherit;max-width:700px';content.textContent=copy;body.append(content);const b=page.document.createElement('button');b.textContent='Print / save as PDF';b.onclick=()=>page.print();body.append(b);
    }catch(e){setStatus(e.message||'Could not prepare draft invoice.');}
  }
  if(admin){
    $('productionSavePermission').onclick=savePermission;$('productionInvoice').onclick=invoice;
    $('productionLinkAccount').onclick=linkAccount;
    options($('productionStage'),C.stages);options($('productionMethod'),C.methods);
    $('productionPlan').addEventListener('submit',savePlan);$('productionPayment').addEventListener('submit',recordPayment);
    $('productionReload').onclick=()=>{if(selectedProject&&confirm('Reload saved values and discard any unsaved changes?'))loadAdmin(selectedProject);};
    resetAdmin();
  }
  let clientEpoch=0,lastData=null;
  function resetClient(){
    clientEpoch++;lastData=null;
    if($('productionClient')){$('productionClientList').replaceChildren();$('productionClientStatus').textContent='';}
  }
  async function loadClient(data){
    if(!$('productionClient'))return;resetClient();lastData=data;const token=clientEpoch;
    const list=$('productionClientList'),status=$('productionClientStatus');status.textContent='Loading project progress…';
    try{
      const {s,user}=await getDb();if(user.id!==data.profile.id)throw Error('Account changed.');
      const projects=[...data.upcoming,...data.requests,...data.past];
      const unique=new Map(projects.map(p=>[p.id,p]));
      const cards=[];
      for(const [id,p] of unique){
        const plan=take(await s.from('project_production').select('*').eq('project_id',id).eq('client_visible',true).maybeSingle());
        if(token!==clientEpoch)return;
        if(!plan)continue;
        const records=await readPayments(s,id);if(token!==clientEpoch)return;
        const card=E('article',null,'production-client-card');
        card.append(E('h3',p.event_type||p.service||'Creative project'),E('p',C.stages[plan.stage]||'Project update','production-stage'),E('p','Estimated delivery: '+dateLabel(plan.delivery_due),'production-muted'));
        const step=E('div');progress(step,plan.stage);const metrics=E('div',null,'production-metrics');summary(metrics,plan,records);
        const details=E('details');details.append(E('summary','Payment history'));const entries=E('div');history(entries,records);details.append(entries);
        card.append(step,metrics,details);
        if(plan.payment_method||plan.payment_note||plan.payment_url){
          const pay=E('div',null,'production-client-card');pay.append(E('h4','Payment arrangements'),E('p',C.methods[plan.payment_method]||'Contact Monse Media','production-muted'));
          if(plan.payment_note)pay.append(E('p',plan.payment_note));
          try{const url=C.paymentLink(plan.payment_method,plan.payment_url);if(url){const a=E('a','Open studio payment link','production-button secondary');a.href=url;a.target='_blank';a.rel='noopener noreferrer';pay.append(a);}}catch{/* Invalid legacy links are not rendered. */}
          pay.append(E('p','Payments are confirmed by the studio separately. The link does not confirm that a payment was received.','production-muted'));card.append(pay);
        }
        cards.push(card);
      }
      if(token!==clientEpoch)return;
      list.replaceChildren(...cards);status.textContent=cards.length?'':'No project tracking has been shared by the studio yet.';
    }catch(e){if(token===clientEpoch){list.replaceChildren();status.textContent='Project tracking is temporarily unavailable. Your existing sessions and galleries are unaffected.';}}
  }
  if($('productionClientReload'))$('productionClientReload').onclick=()=>{if(lastData)loadClient(lastData);};
  window.MonseProduction=Object.freeze({loadAdmin,resetAdmin,loadClient,resetClient});
})();
