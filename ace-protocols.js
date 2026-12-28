/* ACE owner-only, deterministic protocols. Reads the authenticated Studio's
   already-loaded state; never makes a network request or changes records. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id), zone='America/Chicago';
  const routes=Object.freeze({
    overview:['Studio overview','admin.html?section=overview#studioDesktop'],
    calendar:['Calendar & dated tasks','admin.html?section=calendar#studioPlanningTools'],
    business:['Projects & inquiries','admin.html?section=business#studioProjects'],
    workflow:['Booking & payment inbox','admin.html?section=business#workflowStudio'],
    notifications:['Studio notifications','admin.html?section=business#studioNotificationInbox'],
    school:['Academics','admin.html?section=school#studioSchool'],
    finances:['Finances','admin.html?section=finances#studioFinances'],
    personal:['Personal goals','admin.html?section=personal#studioPersonal'],
    ash:['Operation: Ash','admin.html?section=ash#studioAsh'],
    portfolio:['Portfolio tools','admin.html?section=business#studioPortfolio'],
    galleries:['Client galleries','admin-deliveries.html']
  });
  const aliases=[
    ['morning',/^(?:morning protocol|morning routine|protocolo (?:de la manana|matutino))$/],
    ['studio',/^(?:studio protocol|studio routine|protocolo (?:del estudio|de estudio))$/],
    ['week',/^(?:weekly protocol|week ahead|plan (?:my |the )?week|plan (?:my |the )?next seven days|protocolo semanal|planifica (?:mi )?semana)$/],
    ['evening',/^(?:end of day protocol|evening protocol|daily debrief|end of day review|protocolo (?:de cierre|nocturno)|resumen del dia)$/],
    ['creative',/^(?:creative protocol|creative routine|protocolo creativo)$/],
    ['diagnostics',/^(?:system diagnostics|diagnostic protocol|diagnostics|system status|diagnostico (?:del sistema|de ace)|diagnostico)$/]
  ];
  function parse(text){
    const q=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9 ]+/g,' ').trim().replace(/\s+/g,' ')
      .replace(/^(?:(?:hey|hi|oye|hola)\s+)?ace\s+/,'')
      .replace(/^(?:please|por favor)\s+/,'')
      .replace(/^(?:initiate|activate|start|run|begin|inicia|activa|ejecuta)(?:\s+(?:the|el))?\s+/,'')
      .replace(/\s+(?:please|por favor)$/,'').trim();
    return aliases.find(([,re])=>re.test(q))?.[0]||'';
  }
  const textOf=id=>$(id)?.textContent?.trim()||'';
  const safe=fn=>{try{return fn()??null;}catch{return null;}};
  const validCount=x=>Number.isSafeInteger(x)&&x>=0?x:null;
  const count=id=>{const raw=textOf(id);return /^\d+$/.test(raw)?validCount(Number(raw)):null;};
  const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&safe(()=>new Date(s+'T12:00:00Z').toISOString().slice(0,10))===s;
  const addDays=(d,days)=>{const dt=new Date(d+'T12:00:00Z');dt.setUTCDate(dt.getUTCDate()+days);return dt.toISOString().slice(0,10);};
  const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:zone});
  const categories=['Business','School','Finances','Personal','Ash'];
  const plural=(n,one,many=({'pending inquiry':'pending inquiries','booking change awaiting review':'booking changes awaiting review','unpaid booking deadline due or overdue':'unpaid booking deadlines due or overdue','task due today':'tasks due today','business task due today':'business tasks due today'}[one]||one+'s'))=>n+' '+(n===1?one:many);
  function snapshot(t,end=t){
    const workspace=safe(()=>window.MonseDesktopWorkspace?.snapshot?.());
    const tasks=Array.isArray(workspace?.tasks)?workspace.tasks.filter(x=>x&&typeof x==='object'):null;
    const open=tasks?.filter(x=>x.done!==true)??null;
    const workflow=safe(()=>window.MonseWorkflow?.briefing?.());
    const finance=safe(()=>window.MonseFinanceLocal?.briefing?.(t,end));
    return {tasks,open,workspace,workflow:{changes:validCount(workflow?.pending),payments:validCount(workflow?.due)},
      finance:{overdue:validCount(finance?.overdue),due:validCount(finance?.due)},
      inquiries:count('studioInquiryCount'),sessions:count('studioUpcomingCount'),projects:count('studioActiveCount'),
      unread:validCount(safe(()=>window.MonseNotifications?.unread?.())),next:$('plannerNextSession')?.querySelector?.('small')?.textContent?.trim()||''};
  }
  function dated(tasks,from,to){return tasks?.filter(x=>validDate(x.due)&&x.due>=from&&x.due<=to)??null;}
  function overdue(tasks,t){return tasks?.filter(x=>validDate(x.due)&&x.due<t)??null;}
  function groups(rows){
    if(!rows?.length)return '';
    const values=categories.map(c=>[c,rows.filter(r=>r.category===c).length]);
    const others=rows.length-values.reduce((n,[,v])=>n+v,0);
    if(others)values.push(['Other',others]);
    return values.filter(([,v])=>v).map(([c,v])=>c+' '+v).join(' · ');
  }
  function metric(n,label,missing,labelMissing=label){if(n===null){missing.add(labelMissing);return '';}return n?plural(n,label):'';}
  function listTasks(rows){
    if(!rows?.length)return '';
    return rows.slice().sort((a,b)=>a.due.localeCompare(b.due)).slice(0,3).map(r=>{
      const title=String(r.title||'Untitled task').trim().replace(/\s+/g,' ').slice(0,120);
      return '• '+r.due+' — '+title+' ('+(categories.includes(r.category)?r.category:'Other')+')';
    }).join('\n');
  }
  function weather(){
    const condition=textOf('studioWeatherCondition'),clothing=textOf('studioWeatherClothing');
    if(!/^Today\b/.test(textOf('studioWeatherDate'))||(!condition&&!clothing))return 'Today’s forecast is not loaded or a different day is selected. Check the weather panel.';
    return 'Weather: '+[condition,clothing].filter(Boolean).join(' · ')+(/last saved|saved forecast/i.test(textOf('studioWeatherStatus'))?' (saved forecast; refresh for current conditions).':'.');
  }
  function coverage(missing){return missing.size?'Not confirmed: '+[...missing].join(', ')+'. Missing records are not treated as zero.':'';}
  function priorities(s,t,missing,includePersonal=true){
    const items=[];
    const add=(n,label,m)=>{const x=metric(n,label,missing,m);if(x)items.push(x);};
    add(s.inquiries,'pending inquiry','inquiries');add(s.workflow.changes,'booking change awaiting review','booking changes');
    add(s.workflow.payments,'unpaid booking deadline due or overdue','booking deadlines');
    add(s.unread,'unread Studio notification','notifications');
    const late=overdue(s.open,t),due=dated(s.open,t,t);
    if(includePersonal){add(late?.length??null,'overdue dated task','dated tasks');add(due?.length??null,'task due today','dated tasks');add(s.finance.overdue,'overdue planned payment','personal ledger');}
    else{add(late?.filter(x=>x.category==='Business').length??null,'overdue business task','dated tasks');add(due?.filter(x=>x.category==='Business').length??null,'business task due today','dated tasks');}
    return items.length?'Review first: '+items.join('; ')+'.':'No urgent items in the loaded records.';
  }
  function sessionLine(s,missing){
    if(s.sessions===null)missing.add('confirmed session count');
    if(s.sessions===0)return 'No upcoming confirmed sessions in the loaded schedule.';
    if(s.sessions===null)return s.next?'Next session listed in planner: '+s.next+'.':'';
    return plural(s.sessions,'upcoming confirmed session')+(s.next?'. Next: '+s.next:'. Open the calendar to verify exact dates')+'.';
  }
  function result(lines,keys){
    // Links are fixed Studio destinations, never taken from user content or AI.
    return {text:lines.filter(Boolean).join('\n\n'),actions:[...new Set(keys)].map(k=>({label:routes[k][0],href:routes[k][1]}))};
  }
  function answer(text,diagnostics={}){
    if($('workspace')?.hidden!==false)return null;
    const kind=parse(text);if(!kind)return null;
    const t=today(),tomorrow=addDays(t,1),end=addDays(t,6),missing=new Set();
    if(kind==='diagnostics'){
      const provider=typeof diagnostics.provider==='string'?diagnostics.provider.slice(0,300):'AI connection has not been checked in this dialog.';
      const music=textOf('adminMusicStatus')||'Soundtrack state unavailable.';
      const quota=safe(()=>window.MonseAceQuota?.message?.());
      const s=snapshot(t);
      return result(['SYSTEM DIAGNOSTICS · current browser session',provider,quota||'No locally recorded Cloudflare daily pause (this is not a live quota check).','Music: '+music,
        'Data: '+(s.tasks===null?'private task workspace not loaded':'private task workspace loaded')+'; '+(s.inquiries===null?'inquiry count not confirmed':'inquiry count loaded')+'; '+(s.workflow.changes===null?'booking workflow not confirmed':'booking workflow loaded')+'.',
        'Use the existing Test Groq button for a fresh provider check. This diagnostic does not scan links, run deployments, or inspect server logs.'],['overview']);
    }
    const s=snapshot(t,kind==='week'?end:t),due=dated(s.open,t,t),late=overdue(s.open,t);
    if(kind==='morning'){
      const urgent=priorities(s,t,missing),sessions=sessionLine(s,missing);
      if(s.finance.due===null)missing.add('planned payments due today');
      return result(['MORNING PROTOCOL · '+new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'long',month:'long',day:'numeric'}).format(new Date()),
        urgent,sessions,due?.length?'Today by category: '+groups(due)+'.':'',listTasks([...(late||[]),...(due||[])]),
        s.finance.due?'Planned ledger: '+plural(s.finance.due,'unpaid payment')+' due today.':'',weather(),coverage(missing),
        'Suggested order: review anything overdue, verify confirmed sessions, then choose the next dated task. No appointments or tasks were changed.'],['calendar','business','workflow','school','finances','personal','ash']);
    }
    if(kind==='studio'){
      const urgent=priorities(s,t,missing,false),sessions=sessionLine(s,missing);
      const projects=metric(s.projects,'active project',missing,'active projects');
      const business=dated(s.open?.filter(x=>x.category==='Business')??null,t,end);
      return result(['STUDIO PROTOCOL',urgent,sessions,projects?projects+' in the loaded project list.':s.projects===0?'No active projects in the loaded project list.':'',
        business?.length?plural(business.length,'business task')+' dated in the next seven days.':'',listTasks(business),coverage(missing),
        'Suggested next step: review inquiries and bookings, then production deadlines. A pending inquiry or deposit alone is not a confirmed session.'],['business','workflow','calendar','notifications','galleries']);
    }
    if(kind==='week'){
      const upcoming=dated(s.open,t,end),sessions=sessionLine(s,missing);
      if(upcoming===null)missing.add('dated tasks');
      if(s.finance.due===null)missing.add('planned ledger');
      const days=[];
      for(let d=t;d<=end;d=addDays(d,1)){
        const rows=upcoming?.filter(x=>x.due===d);
        if(rows?.length)days.push(d+' — '+groups(rows)+' ('+plural(rows.length,'task')+')');
      }
      return result(['WEEK AHEAD · '+t+' through '+end,
        upcoming===null?'Task workspace is not loaded.':upcoming.length?plural(upcoming.length,'open dated task')+' in the next seven days. '+groups(upcoming)+'.':'No open dated tasks in this seven-day range.',
        days.join('\n'),late?.length?plural(late.length,'overdue task')+' from earlier dates also need review.':'',listTasks([...(late||[]),...(upcoming||[])]),
        sessions,s.finance.due?'Current-month ledger: '+plural(s.finance.due,'unpaid payment')+' due in this range.':'',coverage(missing),
        'This is a task plan, not a free-time forecast. Confirm work shifts, class times, appointments, travel and editing durations before assigning time blocks.'],['calendar','school','business','finances','personal']);
    }
    if(kind==='evening'){
      const datedToday=dated(s.tasks,t,t),next=dated(s.open,tomorrow,tomorrow);
      if(datedToday===null)missing.add('dated tasks');
      return result(['END-OF-DAY PROTOCOL',datedToday===null?'Task checklist not loaded.':datedToday.length?datedToday.filter(x=>x.done===true).length+' of '+datedToday.length+' tasks dated today are marked complete.':'No tasks dated today in the current checklist.',
        'This reflects checklist status, not a timestamped history of when work was completed.',
        due?.length?plural(due.length,'task')+' dated today '+(due.length===1?'remains':'remain')+' open.':'',late?.length?plural(late.length,'task')+' from earlier dates '+(late.length===1?'remains':'remain')+' overdue.':'',
        next?.length?'Tomorrow: '+plural(next.length,'open dated task')+' · '+groups(next)+'.':next?'No open tasks dated tomorrow in the loaded checklist.':'',listTasks(next),coverage(missing),
        'Suggested closeout: review tomorrow’s calendar and check any incomplete tasks. No due dates or completion records were changed.'],['calendar','business','school','personal']);
    }
    if(kind==='creative'){
      const business=dated(s.open?.filter(x=>x.category==='Business')??null,t,end);
      if(business===null)missing.add('business tasks');if(s.projects===null)missing.add('active projects');
      return result(['CREATIVE PROTOCOL',s.projects===null?'':s.projects?plural(s.projects,'active project')+' available in the loaded Studio list.':'No active projects in the loaded Studio list.',
        listTasks(business),sessionLine(s,missing),coverage(missing),'Start by choosing an existing project. Suggested planning: concept, references, lighting, shot list, location and delivery requirements. Private boards and AI-generated shot lists are a later workflow; this routine only opens existing tools.'],['business','portfolio','galleries','calendar']);
    }
    return null;
  }
  window.MonseAceProtocols=Object.freeze({matches:t=>!!parse(t),answer});
})();
