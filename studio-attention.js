/* Studio Today / Needs attention. Reads only already-loaded dashboard summaries. */
(function(root){
  'use strict';
  const count=x=>Number.isSafeInteger(x)&&x>0?x:0;
  const metric=x=>typeof x==='string'&&/^\d+$/.test(x.trim())?count(Number(x)):0;
  function actions(input={}){
    const rows=[];
    const add=(group,n,one,many,href,filter)=>{if(count(n))rows.push({group,n,label:n===1?one:many,href,filter});};
    const today=input.today, dateOk=typeof today==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(today);
    const tasks=dateOk&&Array.isArray(input.tasks)?input.tasks.filter(t=>t?.done===false&&typeof t.due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t.due)):[];
    const booking=dateOk&&input.booking?.asOf===today?input.booking:null;
    add('today',booking?.confirmedToday,'confirmed session','confirmed sessions','#studioPlanner');
    add('today',tasks.filter(t=>t.due===today).length,'task due','tasks due','#studioDatedTasks');
    add('attention',tasks.filter(t=>t.due<today).length,'overdue task','overdue tasks','#studioDatedTasks');
    add('attention',metric(input.inquiries),'open inquiry','open inquiries','#studioProjects','inquiry');
    add('attention',booking?.pending,'pending booking change','pending booking changes','#workflowStudio');
    add('attention',booking?.due,'client payment due or overdue','client payments due or overdue','#workflowStudio');
    add('attention',metric(input.edits),'open photo edit','open photo edits','admin-deliveries.html#studioEditRequests');
    return rows;
  }
  const known=n=>Number.isSafeInteger(n)&&n>=0?n:null;
  const numeric=x=>typeof x==='string'&&/^\d+$/.test(x.trim())?known(Number(x)):null;
  function validDate(s){
    if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
    const d=new Date(s+'T12:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
  }
  const nextPhrase=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim()
    .replace(/^(?:(?:hey|hi|oye|hola) )?(?:ash|ace)\s+/,'');
  const nextMatches=q=>/^(?:what should i (?:do|focus on) next|what should i do first|what needs (?:me|my attention) today|show (?:me )?my top priorities|que (?:debo hacer ahora|hago primero|hago ahora)|que necesita mi atencion hoy|mis prioridades de hoy)$/.test(nextPhrase(q));

  function nextActions(input={},es=false){
    const missing=[],items=[];
    const add=(id,key,n,en,esCopy,href)=>{if(n>0)items.push({key,label:es?esCopy:en,toolId:id,href});};
    const dateOk=validDate(input.today);
    const tasks=dateOk&&Array.isArray(input.tasks)?input.tasks:null;
    const booking=dateOk&&input.booking?.asOf===input.today&&known(input.booking.pending)!==null&&known(input.booking.due)!==null?input.booking:null;
    const inquiries=known(input.inquiries),edits=numeric(input.edits);
    const countLine=(n,one,many)=>n+' '+(n===1?one:many);
    if(!tasks)missing.push(es?'tareas con fecha':'dated tasks');
    if(!booking)missing.push(es?'reservas y pagos':'bookings and payments');
    if(inquiries===null)missing.push(es?'consultas':'inquiries');
    if(edits===null)missing.push(es?'ediciones de fotos':'photo edit requests');
    const open=tasks?.filter(t=>t?.done===false&&validDate(t.due))??[];
    const late=open.filter(t=>t.due<input.today).length;
    const due=open.filter(t=>t.due===input.today).length;
    const taskHref='admin.html?section=calendar#studioDatedTasks',workflow='admin.html?section=business#workflowStudio';
    add('tasks','tasks',late,'Review '+countLine(late,'overdue task','overdue tasks'),'Revisar '+countLine(late,'tarea atrasada','tareas atrasadas'),taskHref);
    if(booking&&(booking.due||booking.pending)){
      const en=[booking.due?countLine(booking.due,'payment deadline','payment deadlines'):'',booking.pending?countLine(booking.pending,'booking change','booking changes'):''].filter(Boolean).join(' and ');
      const sp=[booking.due?countLine(booking.due,'plazo de pago','plazos de pago'):'',booking.pending?countLine(booking.pending,'cambio de reserva','cambios de reserva'):''].filter(Boolean).join(' y ');
      add('workflow','booking',1,'Review '+en,'Revisar '+sp,workflow);
    }
    if(!late)add('tasks','tasks',due,'Review '+countLine(due,'task due today','tasks due today'),'Revisar '+countLine(due,'tarea para hoy','tareas para hoy'),taskHref);
    add('projects','inquiries',inquiries,'Review '+countLine(inquiries,'open inquiry','open inquiries'),'Revisar '+countLine(inquiries,'consulta abierta','consultas abiertas'),'admin.html?section=business#studioProjects');
    if(edits>0)items.push({key:'edits',label:es?'Revisar '+countLine(edits,'solicitud de edición','solicitudes de edición'):'Review '+countLine(edits,'photo edit request','photo edit requests'),externalToolId:'photo-edits',href:'admin-deliveries.html#studioEditRequests'});
    const summary=items.length?(es?'Empezaría por esto, en este orden.':'I’d start here, in this order.'):
      missing.length===4?(es?'No tengo datos confirmados para ordenar tus pendientes.':'I don’t have enough verified information to rank your next steps yet.'):
      (es?'No hay pendientes urgentes en lo que pude verificar.':'Nothing urgent showed up in what I could verify.');
    const more=items.length>3?(es?'Hay más pendientes en Studio.':'There’s more to review in Studio.'):'';
    const limits=missing.length?(es?'No pude verificar: ':'I couldn’t verify: ')+missing.join(', ')+'.':'';
    return {text:[summary,more,limits].filter(Boolean).join(' '),actions:items.slice(0,3).map(({key,...x})=>x)};
  }
  if(typeof module==='object'&&module.exports){module.exports={actions,nextActions,nextMatches};return;}
  const doc=root.document, ws=doc.getElementById('workspace'), host=doc.getElementById('studioAttention');
  if(!ws||!host)return;
  root.MonseStudioAttention=Object.freeze({
    matches:nextMatches,
    answer(question,lang){
      if(ws.hidden||ws.classList.contains('hidden')||!nextMatches(question))return null;
      const safe=read=>{try{return read()??null;}catch{return null;}};
      const inquiry=safe(()=>root.MonseStudioRecords?.snapshot()?.inquiries);
      const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
      const es=lang==='es'||/^(?:que|mis)\b/.test(nextPhrase(question));
      return nextActions({
        today,tasks:safe(()=>root.MonseDesktopWorkspace?.snapshot()?.tasks),
        booking:safe(()=>root.MonseWorkflow?.briefing?.()),
        inquiries:inquiry?.status==='ready'&&Array.isArray(inquiry.rows)?inquiry.rows.length:null,
        edits:doc.getElementById('desktopEditCount')?.textContent
      },es);
    }
  });
  const groups={today:host.querySelector('[data-attention-group="today"]'),attention:host.querySelector('[data-attention-group="attention"]')};
  const status=host.querySelector('[data-attention-status]');
  doc.getElementById('studioTodayAsk')?.addEventListener('click',()=>{if(!ws.hidden)doc.getElementById('aceLaunch')?.click();});
  let last='';
  const text=id=>doc.getElementById(id)?.textContent;
  function render(){
    const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
    const visible=!ws.hidden;
    const input=visible?{today,tasks:root.MonseDesktopWorkspace?.snapshot()?.tasks,
      booking:root.MonseWorkflow?.briefing?.(),inquiries:text('studioInquiryCount'),edits:text('desktopEditCount')}:null;
    const rows=input?actions(input):[];
    if(host.hidden!==!visible)host.hidden=!visible;
    if(status){
      const missing=[];
      if(input){
        if(!Array.isArray(input.tasks))missing.push('dated tasks');
        const {booking}=input;
        if(booking?.asOf!==today||[booking?.confirmedToday,booking?.pending,booking?.due].some(n=>known(n)===null))missing.push('bookings and payments');
        if(numeric(input.inquiries)===null)missing.push('inquiries');
        if(numeric(input.edits)===null)missing.push('photo edits');
      }
      const message=!visible?'Checking Studio summaries…':
        missing.length?'Couldn’t check '+missing.join(', ')+'. '+(rows.length?'Here’s what I could confirm.':'Check again when those records are available.'):
        (rows.length?'':'Nothing due in the Studio lists checked.');
      // Do not re-announce unchanged status when Studio regains focus.
      if(status.textContent!==message)status.textContent=message;
      const connection=host.querySelector('[data-attention-connection]');
      const hideConnection=!missing.length||doc.getElementById('studioDataConnection')?.hidden!==false;
      if(connection&&connection.hidden!==hideConnection)connection.hidden=hideConnection;
    }
    const key=JSON.stringify(rows);if(key===last)return;
    last=key;
    for(const [name,group] of Object.entries(groups)){
      const list=group.querySelector('ul'), items=rows.filter(row=>row.group===name);
      group.hidden=!items.length;
      list.replaceChildren(...items.map(row=>{
        const li=doc.createElement('li'),link=doc.createElement('a');
        link.href=row.href;link.textContent=row.n+' '+row.label+' ↗';
        if(row.filter)link.addEventListener('click',()=>ws.querySelector('[data-command-filter="'+row.filter+'"]')?.click());
        li.append(link);return li;
      }));
    }
  }
  const observer=new MutationObserver(render);
  observer.observe(ws,{attributes:true,attributeFilter:['hidden']});
  const connectionPanel=doc.getElementById('studioDataConnection');
  if(connectionPanel)observer.observe(connectionPanel,{attributes:true,attributeFilter:['hidden']});
  for(const id of ['studioInquiryCount','desktopEditCount']){
    const el=doc.getElementById(id);if(el)observer.observe(el,{childList:true,characterData:true,subtree:true});
  }
  for(const event of ['monse-owner-workspace-change','monse-workflow-updated','focus','pageshow'])root.addEventListener(event,render);
  doc.addEventListener('visibilitychange',render);
  render();
})(globalThis);
