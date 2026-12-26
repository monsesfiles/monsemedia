(() => {
  'use strict';
  const $=id=>document.getElementById(id),workspace=$('workspace'),root=$('studioPlanningTools'),api=window.MonsePlanning;
  if(!workspace||!root||!api)return;
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
  const panels=[...root.querySelectorAll('[data-planning-panel]')],buttons=[...root.querySelectorAll('[data-planning-tab]')];
  function select(key){for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.planningTab===key));for(const p of panels)p.hidden=key!=='overall'&&p.dataset.planningPanel!==key;}
  buttons.forEach(b=>b.addEventListener('click',()=>select(b.dataset.planningTab)));
  const val=id=>$(id).value;
  for(const id of ['planningQuote','planningGrade','planningBudget'])$(id).addEventListener('submit',e=>e.preventDefault());
  function calculate(id,fn){try{$(id).textContent=fn();}catch(e){$(id).textContent=e.message;}}
  $('planningQuote').addEventListener('input',()=>calculate('planningQuoteResult',()=>{
    const q=api.quote(val('planningPrice'),val('planningRate'),val('planningFixed'),$('planningPrivacy').checked,val('planningPaid'));
    return 'Approved total (estimate): '+money(q.total)+' · Deposit: '+money(q.deposit)+' · After deposit: '+money(q.afterDeposit)+' · Unpaid balance: '+money(q.balance);
  }));
  $('planningGrade').addEventListener('input',()=>calculate('planningGradeResult',()=>{
    const n=api.grade(val('planningCurrent'),val('planningWeight'),val('planningTarget'));
    return n>100?'This assignment alone cannot reach your target ('+n.toFixed(1)+'% required).':Math.max(0,n).toFixed(1)+'% required on the next assignment.';
  }));
  $('planningBudget').addEventListener('input',()=>calculate('planningBudgetResult',()=>money(api.budget(val('planningIncome'),val('planningBills'),val('planningSavings'),val('planningDebts')))+' left after allocations.'));
  $('planningContract').addEventListener('submit',e=>{
    e.preventDefault();if(workspace.hidden)return;
    const service=val('planningContractService'),category=val('planningContractCategory'),scope=val('planningContractScope'),spanish=val('planningContractLang')==='es';
    const q=calculateDraftQuote();
    $('planningContractResult').textContent=(spanish?[
      'BORRADOR — NO FIRMAR — REVISIÓN LEGAL PENDIENTE',
      'Monse Media | Acuerdo de servicios creativos', 'Servicio: '+(service==='Photography'?'Fotografía':'Videografía'), 'Categoría: '+category,'Alcance y entregables: '+scope,
      'Precio estimado, depósito y saldo: '+q,
      'Cancelación y clima: los pagos de cancelaciones iniciadas por el cliente no son reembolsables, salvo lo dispuesto por la ley o el acuerdo final. Ante clima adverso, condiciones inseguras o cierres inesperados, se propondrá una reprogramación razonable y los pagos se aplicarán a la nueva sesión cuando corresponda.',
      'Edición: la selección, corrección de color y presentación artística forman parte de los entregables acordados. Los archivos RAW y materiales sin editar se excluyen salvo acuerdo escrito.',
      'Privacidad: la opción privada propuesta cuesta $20 por proyecto. La autorización de publicación se deberá obtener por separado; no se presume.',
      'Entrega: el acceso a los archivos finales se habilitará después de verificar el pago completo y preparar los archivos, sujeto a la ley y al acuerdo final.',
      'Firmas: pendientes de revisión y consentimiento electrónico. No se recogen firmas aquí.'
    ]:[
      'DRAFT — DO NOT SIGN — PENDING LEGAL REVIEW','Monse Media | Creative Services Agreement','Service: '+service,'Category: '+category,'Scope & deliverables: '+scope,'Estimated price, deposit and balance: '+q,
      'Cancellation and weather: payments for client-initiated cancellations are non-refundable except as required by law or the final agreement. For adverse weather, unsafe conditions or unexpected venue closures, reasonable rescheduling will be offered and prior payments applied to the rescheduled session where appropriate.',
      'Editing: selection, color correction and creative presentation are part of the agreed deliverables. RAW photographs, unedited footage and project files are excluded unless separately agreed in writing.',
      'Privacy: the proposed private project option is $20. Separate promotional permission is required and is not presumed.',
      'Delivery: final deliverables are released only when full payment is verified and the deliverables are ready, subject to applicable law and the final agreement.',
      'Signatures: pending review and electronic consent. No signatures are collected here.'
    ]).join('\n\n');
  });
  function calculateDraftQuote(){try{const q=api.quote(val('planningPrice'),val('planningRate'),val('planningFixed'),$('planningPrivacy').checked,val('planningPaid'));return money(q.total)+' / '+money(q.deposit)+' / '+money(q.balance);}catch{return 'TBD — review estimate';}}
  const taskList=$('planningTasks'),taskForm=$('planningTaskForm');
  taskForm.addEventListener('submit',e=>{
    e.preventDefault();if(workspace.hidden||!taskForm.reportValidity())return;
    const label=document.createElement('label'),box=document.createElement('input'),span=document.createElement('span');
    box.type='checkbox';label.dataset.category=val('planningTaskCategory');label.dataset.task=val('planningTask');label.dataset.due=val('planningDue');span.textContent=label.dataset.category+' · '+label.dataset.task+' — '+label.dataset.due;label.append(box,span);
    taskList.append(label);box.addEventListener('change',()=>{span.style.textDecoration=box.checked?'line-through':'';updateSummary();});
    const category=val('planningTaskCategory');taskForm.reset();$('planningTaskCategory').value=category;updateSummary();
  });
  function updateSummary(){
    const pending=[...taskList.querySelectorAll('input')].filter(el=>!el.checked).length;
    $('planningBriefingSummary').textContent=pending?pending+' unfinished task(s) in this session.':'No unfinished tasks entered in this session.';
  }
  $('planningPrint').addEventListener('click',()=>{if(!workspace.hidden){document.body.classList.add('printing-planning');try{window.print();}finally{document.body.classList.remove('printing-planning');}}});
  function clear(){if(!workspace.hidden)return;for(const f of root.querySelectorAll('form'))f.reset();taskList.replaceChildren();for(const id of ['planningQuoteResult','planningGradeResult','planningBudgetResult','planningContractResult'])$(id).textContent='';updateSummary();select('overall');}
  new MutationObserver(clear).observe(workspace,{attributes:true,attributeFilter:['hidden']});clear();
})();
