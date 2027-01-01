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
  const modules={
    Photography:{es:'Fotografía',categories:['Wedding','Graduation','Events','Portraits','Couples / engagement','Family','Maternity','Commercial / business','Product','Fashion / editorial','Concert / live','Creative / conceptual','Real estate','Automotive','Restaurant'],en:'Identify coverage hours, locations, image selection, edited image count, gallery access and printing rights. Specify whether RAW files are excluded.',clauseEs:'Definir horas, lugares, selección de fotos, cantidad de imágenes editadas, acceso a la galería y derechos de impresión. Especificar si se excluyen los archivos RAW.'},
    Videography:{es:'Videografía',categories:['Wedding','Event','Business / promotional','Music video','Social media','Documentary','Real estate','Automotive'],en:'Identify coverage, final video length, format, audio licensing, revisions and delivery. Specify whether unedited footage and project files are excluded.',clauseEs:'Definir cobertura, duración y formato del video final, licencias de audio, revisiones y entrega. Especificar si se excluyen grabaciones sin editar y archivos del proyecto.'},
    'Graphic Design':{es:'Diseño gráfico',categories:['Logo / identity','Branding','Print design','Marketing collateral','Social media','Packaging','Editorial'],en:'Identify concepts, approved revisions, final file formats, source files if included, third-party font or stock licensing, and usage rights. Printing or production costs are separate unless approved.',clauseEs:'Definir conceptos, revisiones aprobadas, formatos finales, archivos fuente si se incluyen, licencias de terceros y derechos de uso. Los costos de impresión o producción se acuerdan por separado.'},
    Website:{es:'Sitio web',categories:['Portfolio','Business website','Landing page','E-commerce','Redesign','Maintenance'],en:'Identify pages, functionality, accessibility review, content provided by client, hosting and domain responsibilities, third-party services, maintenance, handoff and revisions. Privacy, security and ongoing costs require separate review.',clauseEs:'Definir páginas, funciones, revisión de accesibilidad, contenido del cliente, alojamiento, dominio, servicios de terceros, mantenimiento, entrega y revisiones. Revisar por separado privacidad, seguridad y costos continuos.'}
  };
  function categories(){const list=$('planningContractCategories');list.replaceChildren();for(const name of modules[val('planningContractService')]?.categories||[]){const option=document.createElement('option');option.value=name;list.append(option);}}
  $('planningContractService').addEventListener('change',()=>{$('planningContractCategory').value='';categories();});categories();
  $('planningContract').addEventListener('submit',e=>{
    e.preventDefault();if(workspace.hidden)return;
    const service=val('planningContractService'),module=modules[service],category=val('planningContractCategory'),scope=val('planningContractScope'),spanish=val('planningContractLang')==='es';
    if(!module)return;
    const q=calculateDraftQuote(),timeline=val('planningContractTimeline'),revisions=val('planningContractRevisions'),permission=val('planningContractPermission');
    const permissionText={pending:['Separate approval pending','Aprobación independiente pendiente'],private:['Private; no promotional use','Privado; sin uso promocional'],approved:['Owner reports separate approval; confirm documentation','El propietario indica aprobación independiente; verificar documentación']}[permission];
    const photoUsage=window.MonsePhotoUsage;
    const photoTerms=photoUsage?.appliesTo(service)?[photoUsage.clause(spanish?'es':'en')]:[];
    const pending=spanish?'Por acordar':'To be agreed';
    $('planningContractResult').textContent=(spanish?[
      'BORRADOR — NO FIRMAR — REVISIÓN LEGAL PENDIENTE','Monse Media | Acuerdo de servicios creativos','Servicio: '+module.es,'Categoría: '+(category||pending),'Alcance y entregables: '+(scope||pending),'Precio estimado / depósito / saldo: '+q,
      'Módulo de servicio (puntos para acordar): '+module.clauseEs,'Plazo de entrega: '+(timeline||pending),'Revisiones incluidas: '+(revisions||pending),
      'Cancelación y reprogramación: acordar plazos, reembolsos, clima o cierres, costos ya incurridos y consecuencias de cancelación por cualquiera de las partes con revisión legal.',
      'Privacidad: '+permissionText[1]+'. La opción privada propuesta de $20 solo se incluye en el presupuesto si fue seleccionada. No se presume autorización de publicación.',
      'Entrega y pago: acordar fechas, métodos, verificación de pago completo y excepciones aplicables. No se cobra ni se solicita una firma aquí.',
      ...photoTerms,
      'Derechos y firmas: revisar propiedad intelectual, alcance de licencias, obligaciones y consentimiento electrónico con asesoría legal antes de emitir un acuerdo final.'
    ]:[
      'DRAFT — DO NOT SIGN — PENDING LEGAL REVIEW','Monse Media | Creative Services Agreement','Service: '+service,'Category: '+(category||pending),'Scope & deliverables: '+(scope||pending),'Estimated price / deposit / balance: '+q,
      'Service module (items to agree): '+module.en,'Delivery timeline: '+(timeline||pending),'Included revisions: '+(revisions||pending),
      'Cancellation and rescheduling: agree on notice, refunds, weather or closures, incurred costs and cancellation by either party with legal review.',
      'Privacy: '+permissionText[0]+'. The proposed $20 private option is included in the estimate only if selected. Promotional consent is not presumed.',
      'Delivery and payment: agree on dates, payment method, full payment verification and applicable exceptions. No payment or signature is collected here.',
      ...photoTerms,
      'Rights and signatures: review intellectual property, license scope, obligations and electronic consent with legal counsel before issuing a final agreement.'
    ]).join('\n\n');
  });
  function calculateDraftQuote(){try{const q=api.quote(val('planningPrice'),val('planningRate'),val('planningFixed'),$('planningPrivacy').checked,val('planningPaid'));return money(q.total)+' / '+money(q.deposit)+' / '+money(q.balance);}catch{return 'TBD — review estimate';}}
  $('planningPrint').addEventListener('click',()=>{if(!workspace.hidden){document.body.classList.add('printing-planning');try{window.print();}finally{document.body.classList.remove('printing-planning');}}});
  function clear(){if(!workspace.hidden)return;for(const f of root.querySelectorAll('form'))f.reset();for(const id of ['planningQuoteResult','planningGradeResult','planningBudgetResult','planningContractResult'])$(id).textContent='';select('overall');categories();}
  new MutationObserver(clear).observe(workspace,{attributes:true,attributeFilter:['hidden']});clear();
})();
