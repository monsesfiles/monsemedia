/* Shared, browser-local ACE allowance state and read-only studio commands. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id),zone='America/Chicago';
  // Reuse the original voice quota key so existing devices retain a known reset.
  const key='monse-ace-natural-voice-reset-v1';
  const nextReset=(now=new Date())=>Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+1);
  let memory=0,timer=0;
  function resetAt(){
    let saved=0;try{saved=Number(localStorage.getItem(key));}catch{}
    const value=Math.max(memory,Number.isFinite(saved)?saved:0);
    return value>Date.now()&&value<=nextReset()?value:0;
  }
  function message(){
    const reset=resetAt();if(!reset)return '';
    const time=new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(reset));
    return 'Cloudflare’s free AI allowance has been used up. It resets at '+time+'. Groq text chat (when connected), local commands and compatible device voice remain available.';
  }
  function sync(){
    clearTimeout(timer);const reset=resetAt();
    for(const id of ['aceCloudStatus','aceBriefingCloudStatus']){
      const el=$(id);if(el){el.textContent=message();el.hidden=!reset;}
    }
    document.dispatchEvent(new Event('ace:quota-change'));
    if(reset)timer=setTimeout(sync,Math.max(1,reset-Date.now()+50));
  }
  function remember(serverReset){
    const candidate=Number(serverReset),reset=nextReset();
    memory=Number.isFinite(candidate)&&candidate>Date.now()&&candidate<=reset?candidate:reset;
    try{localStorage.setItem(key,String(memory));}catch{}
    sync();return message();
  }
  const isDailyLimit=data=>['ai_daily_limit','voice_daily_limit'].includes(data?.code);
  window.MonseAceQuota={resetAt,message,remember,isDailyLimit};
  window.addEventListener('storage',event=>{if(event.key===key||event.key===null)sync();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
  const normalized=text=>String(text||'').toLowerCase().replace(/[’']/g,'').replace(/[.!?]+$/,'').trim().replace(/^(?:hey )?ace[, ]+|^please /,'');
  function command(text){
    const q=normalized(text);
    if(/^(?:briefing|studio briefing|daily briefing|(?:give me|read|show me) (?:my |the )?(?:daily |studio )?briefing|what(?:s| is) (?:my |the )?studio update)$/.test(q))return 'briefing';
    if(/^(?:reminders|tasks|(?:my |todays )?(?:tasks|reminders|to do list)|(?:show|read|list|tell me about) (?:my |the )?(?:tasks|reminders)|what (?:tasks|reminders) do i have)$/.test(q))return 'tasks';
    if(/^(?:inquiries|(?:new|pending|my) inquiries|(?:show|check|list) (?:my |the )?(?:new |pending )?inquiries|how many (?:new |pending )?inquiries(?: do i have)?)$/.test(q))return 'inquiries';
    if(/^(?:next session|upcoming sessions|(?:what|when)(?:s| is) my next (?:session|shoot|booking)|(?:show|check) (?:my )?(?:next session|upcoming sessions|schedule))$/.test(q))return 'sessions';
    if(/^(?:active projects|(?:show|check) (?:my )?(?:active )?projects|how many active projects(?: do i have)?)$/.test(q))return 'projects';
    if(/^(?:help|local commands|what can you do(?: locally)?)$/.test(q))return 'help';
    return '';
  }

  /* Flexible, rules-based matching (English and Spanish). No AI and no network.
     It only reads numbers and states the studio already shows, never names or task text.
     Anything it does not recognise still goes to ACE exactly as before. */
  const plain=text=>String(text||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,'').replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey |oye |hola )?ace /,'').replace(/^(?:please |por favor )/,'');
  const NEEDS_AI=/\b(draft|write|rewrite|reply|respond|email|message|edit|change|update|create|website|photo|picture|image|explain|why|should|redacta|escribe|escribir|responde|correo|mensaje|cambia|crea|foto|imagen|explica|por que|deberia)\b/;
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:zone});
  const addDays=(iso,n)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const monthEnd=iso=>{const d=new Date(iso+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10);};
  const CATEGORIES=[['Business',/\b(business|negocio|trabajo)\b/],['School',/\b(school|academics?|class|classes|homework|assignments?|escuela|tarea|tareas|clase|clases)\b/],['Finances',/\b(finances?|money|finanzas|dinero)\b/],['Ash',/\b(ash)\b/],['Personal',/\b(personal|goals?|metas?)\b/]];
  const intents=q=>{
    const words=q.split(' ').length;
    if(!q||words>14||NEEDS_AI.test(q))return '';
    if(/\b(attention|urgent|priority|priorities|important|need to know|focus on|what should i (?:do|focus)|atencion|urgente|prioridad|prioridades)\b/.test(q))return 'attention';
    if(/\b(overdue|past due|behind|late tasks?|atrasad[oa]s?|vencid[oa]s?|retrasad[oa]s?)\b/.test(q))return 'overdue';
    if(/\b(booking changes?|change requests?|unpaid deadlines?|deadlines? due|cambios de reserva)\b/.test(q))return 'workflow';
    if(/\b(notifications?|alerts?|notificaciones|alertas)\b/.test(q))return 'notifications';
    if(/\b(goals?|metas?|objetivos?)\b/.test(q)&&!/\btasks?\b/.test(q))return 'goals';
    if(/\b(payments?|bills?|debt|ledger|pagos?|deuda|facturas)\b/.test(q)||/\bfinances?\b/.test(q)&&!/\btasks?\b/.test(q))return 'finance';
    if(/\b(due|deadline|deadlines|this week|this month|today|todays|hoy|esta semana|este mes|vence|vencen|pendientes?)\b/.test(q)&&/\b(tasks?|things|what|anything|tareas?|que|algo|pendientes?)\b/.test(q))return 'due';
    if(/\b(tasks?|todo|tareas?)\b/.test(q)&&CATEGORIES.some(([,re])=>re.test(q)))return 'due';
    if(/\b(how many|any|cuantos?|cuantas?|hay)\b/.test(q)&&/\b(inquir|consult|pregunt|solicitud)/.test(q))return 'inquiries';
    if(/\b(how many|any|cuantos?|cuantas?|hay)\b/.test(q)&&/\b(projects?|proyectos?)\b/.test(q))return 'projects';
    if(/\b(next|upcoming|proxima|proximo|siguiente)\b/.test(q)&&/\b(session|sessions|shoot|booking|sesion|sesiones|reserva)\b/.test(q))return 'sessions';
    return '';
  };
  const workspace=()=>window.MonseDesktopWorkspace?.snapshot?.()||null;
  const openTasks=()=>(workspace()?.tasks||[]).filter(t=>!t.done);
  const unavailable='That information is not loaded yet. Open the studio overview and try again.';
  const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
  function smart(kind,q){
    const t=today();
    switch(kind){
      case 'overdue':{
        if(!workspace())return unavailable;
        const late=openTasks().filter(x=>x.due&&x.due<t);
        const f=window.MonseFinanceLocal?.briefing?.(t,t);
        return (late.length?'You have '+plural(late.length,'overdue task')+'.':'You have no overdue tasks.')+(f&&f.overdue?' '+plural(f.overdue,'planned payment')+' overdue.':'');
      }
      case 'due':{
        if(!workspace())return unavailable;
        const end=/\bmonth|mes\b/.test(q)?monthEnd(t):/\bweek|semana\b/.test(q)?addDays(t,6):t;
        const when=end===t?'today':end===addDays(t,6)?'in the next seven days':'by the end of the month';
        const cat=CATEGORIES.find(([,re])=>re.test(q))?.[0];
        const list=openTasks().filter(x=>x.due&&x.due>=t&&x.due<=end&&(!cat||x.category===cat));
        return (list.length?'You have '+plural(list.length,(cat?cat+' ':'')+'task')+' due '+when+'.':'Nothing'+(cat?' in '+cat:'')+' is due '+when+'.');
      }
      case 'finance':{
        const f=window.MonseFinanceLocal?.briefing?.(t,monthEnd(t));
        if(!f)return 'No current-month ledger is available yet. Open Finances to check it.';
        return f.completed+' of '+f.total+' planned payments are marked complete this month. '+plural(f.due,'unpaid payment')+' due in this period and '+f.overdue+' overdue.';
      }
      case 'goals':{
        const s=workspace();if(!s)return unavailable;
        const open=(s.goals||[]).filter(g=>Number(g.progress)<100);
        const soon=open.filter(g=>g.due&&g.due>=t&&g.due<=addDays(t,30)).length;
        return open.length?'You have '+plural(open.length,'goal')+' in progress; '+soon+' with a target date in the next 30 days.':'No goals are in progress.';
      }
      case 'notifications':{
        const n=window.MonseNotifications?.unread?.();
        return Number.isInteger(n)?(n===0?'You have no unread studio notifications.':'You have '+plural(n,'unread studio notification')+'.'):'Notifications are not loaded yet.';
      }
      case 'workflow':{
        const b=window.MonseWorkflow?.briefing?.();
        return b?b.pending+' booking change request(s) awaiting review and '+b.due+' unpaid deadline(s) due or overdue.':'Booking workflow information is not loaded yet.';
      }
      case 'attention':{
        const items=[],s=workspace();
        const inq=Number(textOf('studioInquiryCount'));if(Number.isInteger(inq)&&inq>0)items.push(plural(inq,'pending inquiry','pending inquiries'));
        if(s){const late=openTasks().filter(x=>x.due&&x.due<t).length,dueToday=openTasks().filter(x=>x.due===t).length;if(late)items.push(plural(late,'overdue task'));if(dueToday)items.push(plural(dueToday,'task')+' due today');}
        const f=window.MonseFinanceLocal?.briefing?.(t,t);if(f&&f.overdue)items.push(plural(f.overdue,'overdue payment'));
        const b=window.MonseWorkflow?.briefing?.();if(b){if(b.pending)items.push(plural(b.pending,'booking change request')+' to review');if(b.due)items.push(plural(b.due,'unpaid deadline')+' due or overdue');}
        const n=window.MonseNotifications?.unread?.();if(Number.isInteger(n)&&n>0)items.push(plural(n,'unread notification'));
        return items.length?'Needs your attention: '+items.join('; ')+'.':'Nothing urgent right now. No overdue items, pending inquiries or unread notifications.';
      }
      case 'inquiries':return count('studioInquiryCount','pending inquiry','pending inquiries');
      case 'projects':return count('studioActiveCount','active project');
      case 'sessions':return [count('studioUpcomingCount','upcoming confirmed session'),$('plannerNextSession')?.querySelector('small')?.textContent?.trim()||''].filter(Boolean).join(' ');
      default:return '';
    }
  }
  const textOf=id=>$(id)?.textContent?.trim()||'';
  const count=(id,label,plural=label+'s')=>{const raw=textOf(id);return /^\d+$/.test(raw)?Number(raw)+' '+(Number(raw)===1?label:plural)+'.':'The '+label+' count is not confirmed yet. Check the dashboard.';};

  /* Small talk, clock, weather and how-to answers. Fixed replies, no AI, no network. */
  const NAMES=['ma’am','Menace','Monse','Mindy','love'];
  const callName=()=>{let v='';try{v=localStorage.getItem('monse-ace-greeting-name-v1')||'';}catch{}return v==='rotate'?NAMES[Math.floor(Math.random()*NAMES.length)]:NAMES.includes(v)?v:'ma’am';};
  const pick=list=>list[Math.floor(Math.random()*list.length)];
  const SPANISH=/\b(hola|buenos|buenas|gracias|como|quien|adios|hasta|clima|pronostico|cual|fecha|hora|dia|donde|puedo|hago|tareas?|recordatorios?|pagos?|paraguas|chaqueta|estas|tal)\b/;
  function chat(q){
    if(!q||q.split(' ').length>10||/\b(draft|write|rewrite|reply|email|redacta|escribe|escribir|responde|correo)\b/.test(q))return '';
    const es=SPANISH.test(q),n=callName(),T=(en,sp)=>es?sp:en;
    if(/^(?:hi|hello|hey|hola|good (?:morning|afternoon|evening)|buenos dias|buenas tardes)(?: ace)?$/.test(q))return pick(es?['Hola, '+n+'. ¿En qué te ayudo?','Hola, '+n+'. Aquí estoy.']:['Hello, '+n+'. What can I do for you?','Hi, '+n+'. I’m here whenever you need me.']);
    if(/^(?:how are you(?: doing)?|hows it going|como estas|que tal)(?: today| hoy)?(?: ace)?$/.test(q))return T('I’m doing well, '+n+'. Ready when you are.','Muy bien, '+n+'. Lista cuando tú lo estés.');
    if(/^(?:thanks|thank you|thanks so much|thank you so much|gracias|muchas gracias)(?: ace)?$/.test(q))return pick(es?['Con gusto, '+n+'.','Para eso estoy.']:['Of course, '+n+'.','Anytime.']);
    if(/^(?:who are you|what are you|what is your name|whats your name|quien eres|como te llamas)$/.test(q))return T('I’m ACE, your studio assistant. I can read your briefing, tasks, sessions and more without cloud AI. Say help to see what I can do.','Soy ACE, tu asistente del estudio. Puedo leer tu resumen, tareas y sesiones sin IA en la nube. Di ayuda o help para ver lo que puedo hacer.');
    if(/^(?:bye|goodbye|see you later|good night|goodnight|buenas noches|adios|hasta luego)(?: ace)?$/.test(q))return pick(es?['Hasta luego, '+n+'.','Descansa, '+n+'.']:['Good night, '+n+'.','Until next time, '+n+'.']);
    if(/\b(?:what time is it|whats the time|what is the time|current time|que hora es)\b/.test(q))return T('It is '+new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date())+'.','Son las '+new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date())+'.');
    if(/\b(?:what day is it|whats the date|what is the date|whats todays date|what is todays date|que dia es|cual es la fecha)\b/.test(q))return (es?'Hoy es ':'Today is ')+new Intl.DateTimeFormat(es?'es-US':'en-US',{timeZone:zone,weekday:'long',month:'long',day:'numeric'}).format(new Date())+'.';
    if(/\b(weather|forecast|jacket|umbrella|raining|what should i wear|what do i wear|clima|pronostico|paraguas|que me pongo)\b/.test(q)){
      const clothing=textOf('studioWeatherClothing');
      if(clothing&&/^Today/.test(textOf('studioWeatherDate')))return 'Weather: '+clothing+(/saved forecast/i.test(textOf('studioWeatherStatus'))?' This is based on a saved forecast.':'');
      return T('Today’s forecast is not loaded yet. Open the studio overview and try again.','El pronóstico de hoy aún no está cargado. Abre el resumen del estudio e inténtalo de nuevo.');
    }
    if(/\b(?:how (?:do|can) i|where (?:do|can) i|como (?:puedo|hago)|donde (?:puedo|esta))\b/.test(q)){
      if(/\b(tasks?|reminders?|todo|tareas?|recordatorios?)\b/.test(q))return T('Open the Studio Planner to add or update tasks and reminders. All dated tasks shows everything that has a due date.','Abre el Planificador del estudio para agregar o actualizar tareas y recordatorios.');
      if(/\b(payments?|finances?|bills?|ledger|pagos?|finanzas)\b/.test(q))return T('Open Finances to see and manage this month’s planned payments.','Abre Finanzas para ver y administrar los pagos planeados de este mes.');
      if(/\b(briefing|voice|audio|greeting|resumen|voz)\b/.test(q))return T('In the briefing panel you can switch between daily, weekly and monthly, tap Hear briefing, turn the automatic briefing on or off, and choose the name I use. Voice settings and preview has the voice options.','En el panel del resumen puedes cambiar entre diario, semanal y mensual, tocar Hear briefing, activar o desactivar el resumen automático y elegir el nombre que uso. Voice settings and preview tiene las opciones de voz.');
    }
    return '';
  }
  function answer(text){
    if($('workspace')?.hidden!==false)return '';
    switch(command(text)){
      case 'briefing': return [textOf('aceBriefingTitle'),textOf('aceBriefingText')].filter(Boolean).join(' ')||'The studio briefing is still loading.';
      case 'tasks': {
        const summary=textOf('planningBriefingSummary'),planner=$('plannerTasks'),fields=$('plannerFields'),state=textOf('plannerStatus');
        const ready=planner?.children.length&&(!fields?.disabled||/Saving|Unsaved|Planner saved/i.test(state));
        const pending=ready?[...planner.querySelectorAll('.studio-planner-task')].filter(row=>row.dataset.complete!=='true').map(row=>row.querySelector('input[type="text"]')?.value.trim()).filter(Boolean):null;
        return [summary,pending===null?'Studio planner tasks are not confirmed yet.':pending.length?'Studio planner: '+pending.slice(0,8).join('; ')+(pending.length>8?'; and '+(pending.length-8)+' more.':'.'):'No unfinished studio planner tasks.', 'Open All dated tasks or Studio Planner to manage reminders.'].filter(Boolean).join(' ');
      }
      case 'inquiries':return count('studioInquiryCount','pending inquiry','pending inquiries');
      case 'sessions':return [count('studioUpcomingCount','upcoming confirmed session'),$('plannerNextSession')?.querySelector('small')?.textContent?.trim()||''].filter(Boolean).join(' ');
      case 'projects':return count('studioActiveCount','active project');
      case 'help':return 'I can read your studio briefing, reminders, inquiries, upcoming sessions and active projects without cloud AI. I can also tell you what is overdue or due today, this week or this month (by Business, School, Finances, Ash or Personal), this month\u2019s payments, goals, unread notifications, booking changes, and what needs your attention. I can chat, tell you the time, the date and today\u2019s weather, and point you to where things are in the studio. Try Morning protocol, Studio protocol, Week ahead, End of day protocol, Creative protocol or System diagnostics for a private routine. Open the planner to add or update tasks. Advanced chat, photo analysis, drafts and website edits need cloud AI.';
      default:{const p=plain(text),kind=intents(p);return kind?smart(kind,p):chat(p);}
    }
  }
  window.MonseAceLocal={matches:text=>!!command(text)||!!intents(plain(text))||!!chat(plain(text)),answer};
  sync();
})();

