/* Private owner commands. No cloud AI, external speech API, or automatic changes. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), w=$('workspace');
  if(!w)return;
  const plain=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const clean=s=>String(s||'').trim().replace(/^(?:(?:hey|hola|oye)\s+)?ace[,:\s]+/i,'').replace(/^(?:please|por favor)\s+/i,'').trim();
  const routes=[
    [/^(?:overview|dashboard|inicio|resumen)$/, 'Studio overview','admin.html?section=overview'],
    [/^(?:business|negocio|studio|monse media)$/, 'Business','admin.html?section=business'],
    [/^(?:finances?|finanzas|financial intelligence|budget|presupuesto)$/, 'Finances','admin.html?section=finances'],
    [/^(?:academics?|school|escuela|academico[s]?)$/, 'Academics','admin.html?section=school'],
    [/^(?:personal(?: goals)?|metas personales|goals|metas)$/, 'Personal goals','admin.html?section=personal'],
    [/^(?:ash|operation ash)$/, 'Ash','admin.html?section=ash'],
    [/^(?:calendar|planner|calendario|agenda)$/, 'Calendar','admin.html?section=calendar'],
    [/^(?:client management|clients|clientes|galleries|galerias)$/, 'Clients & galleries','admin-deliveries.html'],
    [/^(?:archived galleries|sent galleries|gallery archive|galerias archivadas|galerias enviadas)$/, 'Sent galleries','admin-deliveries.html?archive=1#galleryHistory'],
    [/^(?:projects|proyectos)$/, 'Projects','admin.html?section=business#studioProjects'],
    [/^(?:portfolio|portafolio)$/, 'Portfolio','admin.html?section=business#studioPortfolio'],
    [/^(?:inquiries|consultas|solicitudes)$/, 'Inquiries','admin.html?section=overview#studioOverview']
  ];
  function parse(text){
    const raw=clean(text), q=plain(raw).replace(/[.!?]+$/,'').trim();
    if(window.MonseAceAutopilot?.matches(raw))return {kind:'autopilot',text:raw};
    if(/^(remember|save (?:a |this )?memory|recuerda|recuerdame|guarda (?:una |esta )?memoria)\b/.test(q)){
      const note=raw.replace(/^(?:remember(?: that)?|save (?:a |this )?memory|recuerda(?: que)?|recuérdame(?: que)?|guarda (?:una |esta )?memoria)\s*[:,-]?\s*/i,'').trim();
      return {kind:'remember',note};
    }
    if(/^(?:forget|delete (?:a |my |all )?memor|clear (?:my )?memor|olvida|borra (?:mis |la )?memoria)/.test(q))return {kind:'memory'};
    if(/^(?:memories|my memories|show (?:me )?(?:my )?memories|list (?:my )?memories|what do you remember(?: about me)?|recall(?: my memories)?|mis recuerdos|mis memorias|que recuerdas|muestra (?:mis )?recuerdos)$/.test(q))return {kind:'memory'};
    const search=raw.match(/^(?:find|search(?: for)?|look up|busca|buscar)\s+(?:a |the |la )?(?:gallery|galería|galeria)\s*[:,-]?\s*(.*)$/i);
    if(search)return {kind:'gallery',query:search[1].trim()};
    const open=q.match(/^(?:open|go to|take me to|show|abre|abrir|ve a|ir a|muestra)\s+(?:me |my |the |mis |mi |el |la |las |los )?(.*)$/);
    if(open){const route=routes.find(r=>r[0].test(open[1]));if(route)return {kind:'nav',label:route[1],href:route[2]};}
    if(/^(?:priorities|today'?s priorities|what needs (?:my )?attention(?: today)?|what should i focus on(?: today)?|what is urgent(?: today)?|prioridades(?: de hoy)?|que necesita mi atencion(?: hoy)?|que es urgente(?: hoy)?)$/.test(q))return {kind:'priorities'};
    if(/^(?:daily debrief|end of day review|what did i (?:finish|complete) today|resumen del dia|que termine hoy)$/.test(q))return {kind:'debrief'};
    if(/^(?:executive commands|private commands|ace executive|comandos privados)$/.test(q))return {kind:'help'};
    return null;
  }
  const safeError='Unable to access your private Studio records. Check your sign-in and try again.';
  const take=r=>{if(r.error)throw Error(safeError);return r.data;};
  async function owner(){
    if(w.hidden)throw Error(safeError);
    const s=await window.MonseAPI.deliveryClient();
    const user=take(await s.auth.getUser())?.user;
    if(!user?.email_confirmed_at||user.is_anonymous||!take(await s.from('studio_admins').select('user_id').eq('user_id',user.id).maybeSingle())||w.hidden)throw Error(safeError);
    return {s,id:user.id};
  }
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  function priority(){
    const t=today(), rows=[],missing=[],counts={inquiries:null,payments:null,changes:null,notifications:null,overdue:null};
    if(w.hidden||w.classList?.contains('hidden'))return {rows,missing:['Studio records'],counts};
    const add=(n,label,href,key)=>{
      const known=Number.isSafeInteger(n)&&n>=0;
      if(key&&known)counts[key]=n;
      if(known&&n>0)rows.push({label:n+' '+label,href});
    };
    const tasks=window.MonseDesktopWorkspace?.snapshot?.();
    if(tasks){const open=tasks.tasks.filter(x=>!x.done);add(open.filter(x=>x.due&&x.due<t).length,'overdue tasks','admin.html?section=calendar','overdue');add(open.filter(x=>x.due===t).length,'tasks due today','admin.html?section=calendar');}else missing.push('tasks');
    const f=window.MonseFinanceLocal?.briefing?.(t,t);
    if(f){add(f.overdue,'overdue planned payments','admin.html?section=finances');add(f.due,'unpaid payments in today’s ledger','admin.html?section=finances');}else missing.push('ledger');
    const b=window.MonseWorkflow?.briefing?.();
    if(b){add(b.due,'projects with booking payments due or overdue','admin.html?section=business#workflowStudio','payments');add(b.pending,'booking changes awaiting review','admin.html?section=business#workflowStudio','changes');}else missing.push('booking workflow');
    const count=id=>{const value=$(id)?.textContent.trim();return /^\d+$/.test(value||'')?Number(value):null;};
    const n=count('studioInquiryCount');if(n===null)missing.push('inquiries');else add(n,'new inquiries','admin.html?section=business#studioProjects','inquiries');
    const u=window.MonseNotifications?.unread?.();if(Number.isInteger(u))add(u,'unread Studio notifications','admin.html?section=business#studioNotificationInbox','notifications');else missing.push('notifications');
    if(tasks){add((tasks.care||[]).filter(x=>x.next&&x.next<=t).length,'care entries due or overdue','admin.html?section=ash');add((tasks.goals||[]).filter(x=>Number(x.progress)<100&&x.due&&x.due<=t).length,'goal target dates due or overdue','admin.html?section=personal');}
    return {rows,missing,counts};
  }
  const noteSecret=/\b(?:password|passcode|api[ -]?key|secret key|access token|social security|ssn|card number|cvv|contrase[ñn]a|clave secreta)\b/i;
  const isUuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  async function answer(text){
    const cmd=parse(text);if(!cmd)throw Error('Unknown private command.');
    const {s,id}=await owner();
    if(cmd.kind==='autopilot')return window.MonseAceAutopilot.answer(s,cmd.text);
    if(cmd.kind==='nav')return {text:'Of course, ma’am. Open '+cmd.label+' using the link below.',actions:[{label:'Open '+cmd.label,href:cmd.href}],speak:true};
    if(cmd.kind==='help')return {text:'Try: Open finances · Open archived galleries · Find gallery [session name] · What needs my attention today? · Daily debrief · Prepare my next shoot · Prepare me for tomorrow’s photoshoot · Plan my next 7 days · Remember that [note] · Show my memories. These commands work without cloud AI.'};
    if(cmd.kind==='priorities'){
      const {rows,missing}=priority();
      return {text:(rows.length?rows.map((r,i)=>(i+1)+'. '+r.label).join('\n'):'No urgent items in the loaded records.')+(missing.length?'\nNot confirmed: '+missing.join(', ')+'.':'')+'\nCounts may overlap.',actions:rows.map(r=>({label:r.label,href:r.href}))};
    }
    if(cmd.kind==='debrief'){
      const snap=window.MonseDesktopWorkspace?.snapshot?.();
      if(!snap)return {text:'Your task records have not loaded yet.'};
      const t=today(),due=snap.tasks.filter(x=>x.due===t),done=due.filter(x=>x.done).length;
      return {text:due.length?done+' of '+due.length+' tasks dated today are marked complete. This is a current checklist, not a timestamped record of when you completed them.':'No tasks dated today were found.',actions:[{label:'Open task calendar',href:'admin.html?section=calendar'}]};
    }
    if(cmd.kind==='remember'){
      const note=cmd.note;
      if(!note||note.length>500||noteSecret.test(note))return {text:'Use “Remember that …” with a preference or note of 1–500 characters. Do not store passwords, credentials, card numbers or private client details.'};
      return {text:'Save this private memory? “'+note+'”\nOnly save non-sensitive preferences or notes. It is never attached to cloud AI requests.',actions:[{label:'Save memory',run:async()=>{const current=await owner();if(current.id!==id)throw Error(safeError);take(await current.s.from('ace_owner_memory').insert({note}));return 'Memory saved.';}}]};
    }
    if(cmd.kind==='memory'){
      const list=take(await s.from('ace_owner_memory').select('id,note,created_at').eq('owner_id',id).order('created_at',{ascending:false}).limit(50));
      return {text:list.length?list.map((m,i)=>(i+1)+'. '+m.note).join('\n')+'\nShowing up to 50 most recent memories. Select an individual memory to forget it.':'No private memories saved yet.',actions:list.map((m,i)=>({label:'Forget memory '+(i+1),run:async()=>{const current=await owner();if(current.id!==id)throw Error(safeError);const removed=take(await current.s.from('ace_owner_memory').delete().eq('id',m.id).eq('owner_id',id).select('id'));if(!removed.length)throw Error('Memory is no longer available.');return 'Memory removed. Open memories again to refresh the list.';}}))};
    }
    if(cmd.kind==='gallery'){
      if(!cmd.query||cmd.query.length>120)return {text:'Try “Find gallery” followed by the session name.',actions:[{label:'Browse sent galleries',href:'admin-deliveries.html?archive=1#galleryHistory'}]};
      const escaped=cmd.query.replace(/[\\%_]/g,'\\$&');
      const rows=take(await s.from('delivery_galleries').select('id,title,session_date,published').ilike('title','%'+escaped+'%').order('created_at',{ascending:false}).limit(12));
      return {text:rows.length?'Matching saved galleries. Choose an owner-only preview.':'No galleries matched that session name.',actions:rows.filter(r=>isUuid(r.id)).map(r=>({label:r.title+' · '+(r.session_date||'No date')+(r.published?'':' · unpublished'),href:'private-gallery.html?gallery='+encodeURIComponent(r.id)+'&studio_preview=1',newTab:true}))};
    }
  }
  window.MonseAceExecutive=Object.freeze({matches:t=>!!parse(t),answer,priority});
  // Add a separate priority panel inside the existing collapsible briefing; untouched by legacy briefing rendering.
  const details=$('aceBriefingDetails');
  if(details){
    const panel=document.createElement('section'),heading=document.createElement('h3'),list=document.createElement('ul'),note=document.createElement('p');
    heading.textContent='Priority review';note.className='ace-note';panel.append(heading,list,note);details.append(panel);panel.hidden=true;
    let previous='';
    function refresh(){
      if(w.hidden){panel.hidden=true;list.replaceChildren();note.textContent='';previous='';return;}
      if(details.hidden)return;
      const info=priority(),key=JSON.stringify(info);if(key===previous)return;previous=key;
      panel.hidden=false;list.replaceChildren();
      for(const r of info.rows){const li=document.createElement('li'),a=document.createElement('a');a.href=r.href;a.className='ace-link';a.textContent=r.label;li.append(a);list.append(li);}
      note.textContent=(info.rows.length?'Counts may overlap.':'No urgent items in loaded records.')+(info.missing.length?' Not confirmed: '+info.missing.join(', ')+'.':'');
    }
    const observer=new MutationObserver(refresh);observer.observe(w,{attributes:true,attributeFilter:['hidden']});observer.observe(details,{attributes:true,attributeFilter:['hidden']});
    for(const id of ['studioInquiryCount']){const node=$(id);if(node)observer.observe(node,{childList:true,subtree:true,characterData:true});}
    window.addEventListener('monse-workflow-updated',refresh);window.addEventListener('monse-notifications-updated',refresh);
    setInterval(()=>{if(!document.hidden)refresh();},15000);refresh();
  }
})();


