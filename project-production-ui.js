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
  const linkHints={
    cash_app:'Use your business Cash App $Cashtag link, for example https://cash.app/$YourBusiness. Confirm it opens the correct profile.',
    paypal:'Use your business PayPal.Me link or official PayPal payment page. Confirm your recipient and Goods & Services settings.',
    zelle:'Optional: paste the exact recipient QR URL issued by your bank (enroll.zellepay.com/qr-codes/ with its data parameter). Clients may need to scan it from their banking app. Otherwise enter your enrolled business payment details.',
    chime:'Enter your eligible $ChimeSign or agreed payment instructions. No generic direct payment link is assumed.',
    onepay:'Enter your eligible OnePay recipient instructions. One to One payments are arranged in the app; no generic direct link is assumed.',
    cash:'Enter how and when the client should pay cash. No QR or app link is needed.',
    check:'Enter the payee and handoff arrangements. Do not include account numbers.',
    other:'Enter the agreed payment instructions.'
  };
  const linkedMethods=new Set(['cash_app','paypal','zelle']);
  function qrCanvas(method,url){
    // Only encode a locally validated URL; no remote QR service, redirect or analytics.
    const safe=C.paymentLink(method,url),Q=window.qrcodegen?.QrCode;
    if(!safe||!Q)return null;
    try{
      const code=Q.encodeText(safe,Q.Ecc.MEDIUM),border=4,scale=6,size=(code.size+border*2)*scale;
      const canvas=E('canvas',null,'production-qr');canvas.width=size;canvas.height=size;
      canvas.setAttribute('role','img');canvas.setAttribute('aria-label',C.paymentMethods[method]+' payment QR code');
      const ctx=canvas.getContext('2d');if(!ctx)return null;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);ctx.fillStyle='#000';
      for(let y=0;y<code.size;y++)for(let x=0;x<code.size;x++)if(code.getModule(x,y))ctx.fillRect((x+border)*scale,(y+border)*scale,scale,scale);
      return canvas;
    }catch{return null;}
  }
  function paymentAnchor(option,preview=false){
    const a=E('a',null,'production-pay-link');
    a.href=option.url;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';
    const qr=qrCanvas(option.method,option.url);
    if(qr){a.append(qr);a.classList.add('has-qr');}
    const label=option.method==='zelle'?'Open Zelle bank instructions':'Open '+C.paymentMethods[option.method];
    a.append(E('span',preview?'Preview '+label.replace(/^Open /,'')+' link':label,'production-pay-action'));
    return a;
  }
  function paintLinkPreview(method,input,hint,host){
    host.replaceChildren();
    hint.textContent=linkHints[method]||'Choose a preferred payment method.';
    input.disabled=!linkedMethods.has(method);
    if(!input.value.trim())return;
    try{
      const url=C.paymentLink(method,input.value);
      if(url){host.append(paymentAnchor({method,url},true),E('p','Scan or tap to check the intended recipient. No payment is sent automatically.','production-muted'));}
    }catch(error){host.append(E('p',error.message,'production-pay-error'));}
  }
  function primaryPreview(){paintLinkPreview($('productionPayMethod').value,$('productionPayURL'),$('productionPayHint'),$('productionPayPreview'));}
  function addAlternate(initial={}){
    const host=$('productionPayAlternates');
    if(host.children.length>=7){setStatus('Up to seven additional methods are allowed.');return;}
    const row=E('div',null,'production-pay-option-editor');
    const grid=E('div',null,'production-form-grid'),method=E('select'),url=E('input'),note=E('textarea');
    method.dataset.payField='method';url.dataset.payField='url';note.dataset.payField='note';method.append(Object.assign(E('option','Choose method'),{value:''}));
    options(method,C.paymentMethods);method.value=initial.method||'';method.required=true;
    url.type='url';url.maxLength=500;url.value=initial.url||'';url.placeholder='https://…';
    note.rows=2;note.maxLength=500;note.value=initial.note||'';
    const label=(title,field)=>{const l=E('label',title);l.append(field);return l;};
    grid.append(label('Payment method',method),label('Provider-issued payment link',url));
    const help=E('p',null,'production-muted'),preview=E('div',null,'production-pay-preview');
    const update=()=>paintLinkPreview(method.value,url,help,preview);
    method.addEventListener('change',()=>{url.value='';update();});url.addEventListener('input',update);
    const remove=E('button','Remove method','production-button secondary');remove.type='button';remove.onclick=()=>row.remove();
    row.append(grid,help,label('Payment instructions',note),preview,remove);host.append(row);update();
  }
  function readAlternates(primary){
    const items=[...$('productionPayAlternates').children].map(row=>({method:row.querySelector('[data-pay-field=method]').value,url:row.querySelector('[data-pay-field=url]').value,note:row.querySelector('[data-pay-field=note]').value}));
    return C.normalizePaymentOptions(items,primary);
  }
  function clientPayOption(option){
    const card=E('div',null,'production-pay-option');
    card.append(E('h5',C.paymentMethods[option.method]||'Payment instructions'));
    if(option.url){
      card.append(paymentAnchor(option),E('small',option.method==='zelle'?'Scan from your bank’s Zelle feature if supported.':'Scan from another device or tap to open the provider.','production-muted'));
    }
    if(option.note){
      card.append(E('p',option.note,'production-pay-instructions'));
      const b=E('button','Copy payment instructions','production-button secondary');b.type='button';const status=E('small',null,'production-muted');status.setAttribute('role','status');
      b.onclick=async()=>{try{await navigator.clipboard.writeText(option.note);status.textContent='Copied.';}catch{status.textContent='Select and copy the instructions above.';}};
      card.append(b,status);
    }else if(!option.url)card.append(E('p','Contact Monse Media to arrange this payment method.','production-muted'));
    return card;
  }
  // Payment planning is display-only. No action here transfers money or changes ledger records.
  const tr=(en,es)=>document.documentElement.lang?.startsWith('es')?es:en;
  function paymentSummary(host,plan,records,project={},guest=false){
    const state=C.paymentSchedule(plan,records,project,localDate()),{totals,action}=state;
    const panel=E('section',null,'production-payment-overview');
    const head=E('div',null,'production-payment-head'),next=E('div');
    const nextLabel=state.kind==='deposit'?tr('Next payment · deposit','Próximo pago · depósito'):state.kind==='balance'?tr('Next payment · remaining balance','Próximo pago · saldo restante'):plan.total_cents==null?tr('Quote pending','Cotización pendiente'):totals.remaining===0?tr('No payment due','Sin pago pendiente'):tr('Payment status','Estado del pago');
    next.append(E('p',nextLabel,'production-payment-kicker'),E('strong',state.amount==null?(totals.remaining===0?C.money(0):'—'):C.money(state.amount),'production-next-amount'));
    const bookingLabels={confirmed:tr('Date confirmed','Fecha confirmada'),completed:tr('Session complete','Sesión completada'),cancelled:tr('Project cancelled','Proyecto cancelado'),'cancelled-session':tr('Session cancelled','Sesión cancelada'),'awaiting-deposit':tr('Deposit pending · date not reserved','Depósito pendiente · fecha sin reservar'),tentative:tr('Date not confirmed','Fecha sin confirmar')};
    const badge=E('span',bookingLabels[state.booking],'production-state-badge');badge.dataset.state=state.booking;
    head.append(next,badge);panel.append(head);
    const a=project.appointment;
    if(a?.status==='confirmed'||a?.status==='completed'){
      panel.append(E('p',tr('Session: ','Sesión: ')+dateLabel(a.date)+(a.time?' · '+String(a.time).slice(0,5):'')+(a.timezone?' ('+a.timezone+')':''),'production-muted'));
    }else if(project.event_date){
      const dates=dateLabel(project.event_date)+(project.event_date_end&&project.event_date_end!==project.event_date?' – '+dateLabel(project.event_date_end):'');
      panel.append(E('p',tr('Requested date: ','Fecha solicitada: ')+dates+' · '+tr('Not a reservation','No es una reserva'),'production-muted'));
    }
    if(state.kind){
      const timing=state.timing==='overdue'?tr('Overdue','Vencido'):state.timing==='today'?tr('Due today','Vence hoy'):state.timing==='upcoming'?tr('Due','Vence'):tr('No deadline set','Sin fecha límite');
      const due=E('p',timing+(state.deadline?' · '+dateLabel(state.deadline):''),'production-due-status');due.dataset.timing=state.timing;panel.append(due);
    }
    const metrics=E('div',null,'production-payment-grid');
    const amounts=[[tr('Agreed quote','Cotización acordada'),C.money(plan.total_cents)],[tr('Verified payments (net)','Pagos verificados (netos)'),C.money(totals.paid)],[tr('Remaining balance','Saldo restante'),C.money(totals.remaining)]];
    for(const [name,value] of amounts){const card=E('div',null,'production-payment-stat');card.append(E('small',name),E('strong',value));metrics.append(card);}
    panel.append(metrics);
    if(plan.total_cents>0){const percent=Math.max(0,Math.min(100,Math.floor(totals.paid/plan.total_cents*100)));const meter=E('progress',null,'production-payment-meter');meter.max=100;meter.value=percent;meter.setAttribute('aria-label',tr('Percentage paid','Porcentaje pagado'));panel.append(meter,E('p',percent+'% '+tr('verified paid','pagado y verificado'),'production-muted'));}
    const deposit=state.depositStatus==='waived'?tr('Deposit waived','Depósito exento'):state.depositStatus==='satisfied'?tr('Deposit satisfied','Depósito cubierto'):state.depositStatus==='not-set'?tr('Deposit not set','Depósito sin definir'):tr('Deposit still due: ','Depósito pendiente: ')+C.money(totals.depositRemaining);
    if(plan.deposit_cents!=null&&plan.deposit_cents>0)panel.append(E('p',tr('Required deposit: ','Depósito requerido: ')+C.money(plan.deposit_cents),'production-muted'));
    panel.append(E('p',deposit+(plan.deposit_due&&state.depositStatus==='due'?' · '+dateLabel(plan.deposit_due):''),'production-deposit-line'));
    if(totals.remaining>0&&plan.balance_due)panel.append(E('p',tr('Final balance deadline: ','Fecha límite del saldo final: ')+dateLabel(plan.balance_due),'production-muted'));
    if(totals.credit>0)panel.append(E('p',tr('Overpayment / credit recorded: ','Pago excedente / crédito registrado: ')+C.money(totals.credit),'production-deposit-line'));
    if(state.kind==='deposit')panel.append(E('p',tr('The deposit is part of the total, not an extra charge. Only Monse Media can confirm your session date.','El depósito forma parte del total; no es un cargo adicional. Solo Monse Media puede confirmar tu fecha.'),'production-muted'));
    host.append(panel);
    const pay=E('section',null,'production-pay-section');pay.append(E('h4',tr('Payment options','Opciones de pago')));
    if(!action.available){
      let reason=tr('No remaining balance is recorded.','No hay saldo pendiente registrado.');
      if(plan.stage==='cancelled'||['cancelled','declined'].includes(project.status))reason=tr('This project is cancelled. Contact Monse about payment arrangements.','Este proyecto está cancelado. Contacta a Monse para acordar pagos.');
      else if(project.appointment?.status==='cancelled')reason=tr('The session was cancelled. Contact Monse before sending another payment.','La sesión fue cancelada. Contacta a Monse antes de enviar otro pago.');
      else if(totals.remaining==null)reason=tr('Payment options will appear after Monse sets your quote.','Las opciones aparecerán cuando Monse confirme tu cotización.');
      pay.append(E('p',reason,'production-muted'));
    }else{
      const payOptions=C.paymentOptions(plan);
      if(payOptions.length||plan.payment_note){
        const choose=E('fieldset',null,'production-payment-planner'),legend=E('legend',tr('Choose an amount to pay','Elige un monto para pagar'));
        const field=E('label',tr('Amount (USD)','Monto (USD)')),input=E('input');input.type='number';input.inputMode='decimal';input.min='0.01';input.max=C.dollars(totals.remaining);input.step='0.01';input.value=C.dollars(state.amount);field.append(input);
        const actions=E('div',null,'production-payment-actions'),status=E('p',null,'production-muted');status.setAttribute('role','status');
        const button=(text,fn)=>{const b=E('button',text,'production-button secondary');b.type='button';b.onclick=fn;return b;};
        if(totals.depositRemaining>0)actions.append(button(tr('Use deposit amount','Usar monto del depósito'),()=>{input.value=C.dollars(totals.depositRemaining);status.textContent='';}));
        actions.append(button(tr('Use full remaining balance','Usar saldo completo'),()=>{input.value=C.dollars(totals.remaining);status.textContent='';}));
        actions.append(button(tr('Copy amount','Copiar monto'),async()=>{
          try{
            const cents=C.parseCents(input.value);if(cents<=0||cents>totals.remaining)throw Error(tr('Enter an amount greater than zero and no more than your remaining balance.','Ingresa un monto mayor que cero y no superior a tu saldo.'));
            try{await navigator.clipboard.writeText(C.dollars(cents));status.textContent=tr('Amount copied. Enter it in your payment provider.','Monto copiado. Ingrésalo en tu proveedor de pago.');}catch{input.focus();status.textContent=tr('Copy this amount manually: ','Copia este monto manualmente: ')+C.dollars(cents);}
          }catch(e){status.textContent=e.message;}
        }));
        choose.append(legend,field,actions,E('p',tr('Pay the deposit, make a partial payment, or pay the full remaining balance. This amount is for planning only; enter it yourself in your chosen provider.','Puedes pagar el depósito, hacer un pago parcial o pagar el saldo completo. Este monto solo sirve de guía; ingrésalo en el proveedor que elijas.'),'production-muted'),status);pay.append(choose);
        if(!plan.payment_method&&plan.payment_note)pay.append(E('p',plan.payment_note,'production-pay-instructions'));
        if(payOptions.length){const grid=E('div',null,'production-pay-options');for(const option of payOptions)grid.append(clientPayOption(option));pay.append(grid);}
        pay.append(E('p',tr('Check the recipient and amount before sending. Opening a link or scanning a QR code never sends money or marks your balance paid.','Verifica el destinatario y el monto antes de enviar. Abrir un enlace o escanear un QR no envía dinero ni marca tu saldo como pagado.'),'production-muted'));
      }else{
        const info=guest?tr('Payment instructions have not been shared on this private invitation. Ask Monse or open Client Space.','No se han compartido instrucciones de pago en esta invitación. Pregúntale a Monse o abre el portal de clientes.'):tr('Monse has not added payment instructions yet. Contact the studio to arrange payment.','Monse aún no ha agregado instrucciones. Contacta al estudio para acordar el pago.');
        pay.append(E('p',info,'production-muted'));
      }
    }
    const help=E('div',null,'production-payment-help');help.append(E('strong',tr('Already paid?','¿Ya pagaste?')),E('p',tr('Do not pay twice. If you paid in cash or through another method, contact Monse with the payment date, amount and method. Your balance updates after she verifies and records it.','No pagues dos veces. Si pagaste en efectivo o por otro medio, contacta a Monse con la fecha, el monto y el método. Tu saldo se actualizará cuando lo verifique y registre.'),'production-muted'));
    const aHelp=E('a',tr('Contact Monse','Contactar a Monse'),'production-button secondary');aHelp.href='contact.html#contact';help.append(aHelp);pay.append(help);host.append(pay);
  }
  let adminEpoch=0, context=null, pending=false, draftPaymentId=null, selectedProject=null;
  const admin=$('productionAdmin');
  function resetAdmin(){
    adminEpoch++;context=null;pending=false;draftPaymentId=null;selectedProject=null;
    if(!admin)return;
    admin.hidden=true;$('productionAccountStatus').textContent='';$('productionLinkAccount').hidden=true;
    $('productionPlan').reset();$('productionPayment').reset();$('productionStatus').textContent='';$('productionPayAlternates').replaceChildren();$('productionPayPreview').replaceChildren();$('productionPayHint').textContent='';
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
    $('productionDeposit').value=C.dollars(plan?.deposit_cents);$('productionDue').value=plan?.delivery_due||'';$('productionDepositDue').value=plan?.deposit_due||'';$('productionBalanceDue').value=plan?.balance_due||'';
    $('productionShare').checked=plan?.client_visible===true;
    $('productionGuestPay').checked=plan?.guest_payments_visible===true&&plan?.client_visible===true;$('productionGuestPay').disabled=!$('productionShare').checked;
    $('productionPayMethod').value=plan?.payment_method||'';$('productionPayURL').value=plan?.payment_url||'';$('productionPayNote').value=plan?.payment_note||'';primaryPreview();$('productionPayAlternates').replaceChildren();for(const p of Array.isArray(plan?.payment_options)?plan.payment_options:[])addAlternate(p);
    $('productionPermission').value=project.portfolio_permission||'legacy';$('productionPermission').querySelector('option[value=legacy]').disabled=project.portfolio_permission!=='legacy';
    summary($('productionSummary'),plan||{},records);progress($('productionProgress'),plan?.stage||'inquiry');
    history($('productionHistory'),records,voidPayment);window.MonseWorkflow?.financialDownloads($('productionHistory'),project,plan,records);busy(false);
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
      const method=$('productionPayMethod').value||null,link=C.paymentLink(method,$('productionPayURL').value),note=$('productionPayNote').value.trim()||null,alternates=readAlternates(method);
      const oldOptions=JSON.stringify(C.paymentOptions(c.plan||{}));
      const nextOptions=JSON.stringify(C.paymentOptions({payment_method:method,payment_url:link,payment_note:note,payment_options:alternates}));
      if(oldOptions!==nextOptions&&(method||alternates.length)&&!confirm('Confirm every payment option belongs to your business and is eligible to receive business payments. Client sharing makes these recipient details visible to the linked client.'))return;
      if(note&&!method&&note!==c.plan?.payment_note&&!confirm('Confirm these general payment instructions are correct and do not include private account credentials.'))return;
      const guestShare=$('productionShare').checked&&$('productionGuestPay').checked;
      if(guestShare&&(!c.plan?.guest_payments_visible||oldOptions!==nextOptions||note!==c.plan?.payment_note)&&!confirm('Show these configured payment instructions on the private service invitation? Anyone holding its active link can see them. Confirm they contain only business payment details.'))return;
      const changes={guest_payments_visible:guestShare,stage:$('productionStage').value,total_cents:total,deposit_cents:deposit,delivery_due:$('productionDue').value||null,deposit_due:$('productionDepositDue').value||null,balance_due:$('productionBalanceDue').value||null,client_visible:$('productionShare').checked,payment_method:method,payment_url:link,payment_note:note,payment_options:alternates};
      busy(true);setStatus('Saving project tracking…');
      const query=c.plan?c.s.from('project_production').update(changes).eq('project_id',c.id).eq('updated_at',c.plan.updated_at):c.s.from('project_production').insert({project_id:c.id,...changes});
      const row=take(await query.select().maybeSingle());
      if(!row)throw Error('This project changed elsewhere. Reload before saving.');
      if(c.token!==adminEpoch)return;
      c.plan=row;c.records=await readPayments(c.s,c.id);if(c.token!==adminEpoch)return;
      paintAdmin();void window.MonseWorkflow?.refreshStudio();setStatus('Saved. '+(row.client_visible?'Clients with the linked account can view this record.':'Visible to studio only.'));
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
      draftPaymentId=null;$('productionPayment').reset();$('productionDate').value=localDate();paintAdmin();void window.MonseWorkflow?.refreshStudio();setStatus('Confirmed transaction recorded.');
    }catch(e){if(c.token===adminEpoch){setStatus(e.message||'Unable to record transaction.');busy(false);}}
  }
  async function voidPayment(row){
    if(!context||pending||!confirm('Void this record? This corrects a ledger entry and does not refund money.'))return;const c=context;busy(true);
    try{
      const updated=take(await c.s.from('project_payment_records').update({voided_at:new Date().toISOString()}).eq('id',row.id).eq('project_id',c.id).is('voided_at',null).select().maybeSingle());
      if(!updated)throw Error('Record changed elsewhere. Reload.');
      if(c.token!==adminEpoch)return;
      c.records=await readPayments(c.s,c.id);if(c.token!==adminEpoch)return;
      paintAdmin();void window.MonseWorkflow?.refreshStudio();setStatus('Record voided. No money was transferred.');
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
    $('productionPayMethod').addEventListener('change',()=>{$('productionPayURL').value='';primaryPreview();});$('productionPayURL').addEventListener('input',primaryPreview);$('productionPayAdd').onclick=()=>addAlternate();
    $('productionLinkAccount').onclick=linkAccount;
    options($('productionStage'),C.stages);options($('productionMethod'),C.methods);
    $('productionShare').addEventListener('change',()=>{if(!$('productionShare').checked)$('productionGuestPay').checked=false;$('productionGuestPay').disabled=!$('productionShare').checked;});
    $('productionPlan').addEventListener('submit',savePlan);$('productionPayment').addEventListener('submit',recordPayment);
    $('productionReload').onclick=()=>{if(selectedProject&&confirm('Reload saved values and discard any unsaved changes?'))loadAdmin(selectedProject);};
    resetAdmin();
  }
  let clientEpoch=0,lastData=null;
  function resetClient(){
    clientEpoch++;lastData=null;
    window.MonseClientExperience?.setTracking([], 'loading');
    if($('productionClient')){$('productionClientList').replaceChildren();$('productionClientStatus').textContent='';}
  }
  const hasPaymentInstructions=plan=>C.paymentOptions(plan).some(entry=>Boolean(entry.url||entry.note))||
    (!plan.payment_method&&typeof plan.payment_note==='string'&&plan.payment_note.trim().length>0);
  // Called only after the owning project's private details have loaded.
  async function loadProjectPayment(project){
    if(!project?.id)return null;
    const id=String(project.id);
    let plan,records;
    if(window.MonseAPI.cloudflareClient===true){
      const native=await window.MonseAPI.account('/tracking');
      if((native?.pending||[]).some(p=>String(p)===id))throw Error('Payment records are being reconciled. Contact Monse before sending payment.');
      const match=(Array.isArray(native?.tracking)?native.tracking:[]).find(item=>String(item.id)===id);
      plan=match?.plan;
      records=match?.records;
    }else{
      const {s,user}=await getDb();
      if(user.id!==project.account_id)throw Error('Account changed.');
      plan=take(await s.from('project_production').select('*').eq('project_id',id).eq('client_visible',true).maybeSingle());
      if(plan?.client_visible===true)records=await readPayments(s,id);
    }
    if(plan?.client_visible!==true)return null;
    if(!Array.isArray(records)||records.some(record=>String(record?.project_id)!==id))throw Error('Payment records unavailable.');
    return {plan,records,state:C.paymentSchedule(plan,records,project,localDate()),hasInstructions:hasPaymentInstructions(plan)};
  }
  async function loadClient(data){
    if(!$('productionClient'))return;resetClient();lastData=data;const token=clientEpoch;
    const list=$('productionClientList'),status=$('productionClientStatus');status.textContent='Loading project progress…';
    try{
      const native=window.MonseAPI.cloudflareClient===true;
      const legacy=native?null:await getDb();if(legacy&&legacy.user.id!==data.profile.id)throw Error('Account changed.');
      const recovered=native?await window.MonseAPI.account('/tracking'):null;
      const byId=new Map((recovered?.tracking||[]).map(item=>[item.id,item]));
      const pending=new Set(recovered?.pending||[]);
      const s=legacy?.s;
      const projects=[...data.upcoming,...data.requests,...data.past];
      const unique=new Map(projects.map(p=>[p.id,p]));
      const cards=[],tracking=[];
      for(const [id,p] of unique){
        if(native&&pending.has(id)){const card=E('article',null,'production-client-card');card.append(E('h3',p.event_type||p.service||'Creative project'),E('p',tr('Payment history is being reconciled. Contact Monse before sending payments.','El historial de pagos se está conciliando. Comunícate con Monse antes de enviar pagos.'),'production-muted'));cards.push(card);continue;}
        const plan=native?byId.get(id)?.plan:take(await s.from('project_production').select('*').eq('project_id',id).eq('client_visible',true).maybeSingle());
        if(token!==clientEpoch)return;
        if(!plan)continue;
        const records=native?(byId.get(id)?.records||[]):await readPayments(s,id);if(token!==clientEpoch)return;
        const state=C.paymentSchedule(plan,records,p,localDate());
        tracking.push({id:String(id),stage:plan.stage,total:plan.total_cents,paid:state.totals.paid,remaining:state.totals.remaining,depositStatus:state.depositStatus,kind:state.kind,amount:state.amount,deadline:state.deadline,booking:state.booking,paymentAvailable:state.action.available===true&&hasPaymentInstructions(plan)});
        const card=E('article',null,'production-client-card');
        card.append(E('h3',p.event_type||p.service||'Creative project'),E('p',C.stages[plan.stage]||'Project update','production-stage'),E('p',tr('Estimated delivery: ','Entrega estimada: ')+dateLabel(plan.delivery_due),'production-muted'));
        paymentSummary(card,plan,records,p);
        const details=E('details');details.append(E('summary',tr('Payment history & receipts','Historial de pagos y recibos')+' · '+records.filter(r=>!r.voided_at).length));const entries=E('div');history(entries,records);details.append(entries);window.MonseWorkflow?.financialDownloads(details,p,plan,records);card.append(details);
        const timeline=E('details');timeline.append(E('summary',tr('Project timeline','Cronograma del proyecto')));const step=E('div');progress(step,plan.stage);timeline.append(step);card.append(timeline);
        cards.push(card);
      }
      if(token!==clientEpoch)return;
      list.replaceChildren(...cards);status.textContent=cards.length?'':'No project tracking has been shared by the studio yet.';
      window.MonseClientExperience?.setTracking(tracking,pending.size?'unavailable':'ready');
    }catch(e){if(token===clientEpoch){list.replaceChildren();status.textContent='Project tracking is temporarily unavailable. Your existing sessions and galleries are unaffected.';window.MonseClientExperience?.setTracking([],'unavailable');}}
  }
  if($('productionClientReload'))$('productionClientReload').onclick=()=>{if(lastData)loadClient(lastData);};
  window.MonseProduction=Object.freeze({loadAdmin,resetAdmin,loadClient,resetClient,paymentSummary,history,loadProjectPayment});
})();

