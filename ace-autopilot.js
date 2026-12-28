/* ACE Project Autopilot: read-only Studio reports. Never uses cloud AI, sends
   messages, reserves a booking, writes records, or changes payment status. */
(() => {
  'use strict';
  const zone='America/Chicago',calendarLink='admin.html?section=calendar';
  const projectCols='id,name,service,event_type,event_date,event_date_end,event_time,event_location,event_address,status,signed_at';
  const appointmentCols='id,project_id,status,date,time,timezone,location,starts_at';
  const planCols='project_id,stage,total_cents,deposit_cents,deposit_due,balance_due,delivery_due';
  const paymentCols='id,project_id,kind,amount_cents,voided_at';
  const validId=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id||'');
  const dateKey=d=>new Date(d).toLocaleDateString('sv-SE',{timeZone:zone});
  const addDays=(iso,n)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
  const dateLabel=iso=>/^\d{4}-\d{2}-\d{2}$/.test(iso||'')?new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(iso+'T12:00:00Z')):'Date not set';
  const fmtTime=t=>{const m=String(t||'').match(/^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);if(!m||+m[1]>23||+m[2]>59)return 'Time not set';const h=+m[1];return (h%12||12)+':'+m[2]+(h<12?' AM':' PM');};
  const text=(v,max=140)=>String(v||'').replace(/\s+/g,' ').trim().slice(0,max);
  const name=p=>text(p?.name,80)||'Unnamed client';
  const type=p=>text(p?.event_type||p?.service,80)||'Project';
  const projectName=p=>name(p)+' · '+type(p);
  const projectLink=p=>({label:'Review '+projectName(p),href:'admin.html?section=business&project='+encodeURIComponent(p.id)+'#studioProjectReview'});
  const closed=p=>['cancelled','declined','delivered'].includes(p?.status);
  const cancelled=p=>['cancelled','declined'].includes(p?.status);
  const dateWithin=(iso,start,end)=>Boolean(iso&&iso>=start&&iso<=end);
  const plain=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,'').replace(/[.!?]+$/,'').trim().replace(/^(?:(?:hey|oye|hola) )?ace[, ]+/,'').replace(/^(?:please|por favor) /,'');
  function parse(s){
    const q=plain(s);
    if(/^(?:project autopilot|autopilot|prepare (?:me for )?(?:my |the )?next (?:photo ?shoot|shoot|session|booking|project)|(?:get me ready|help me prepare) for (?:my |the )?next (?:photo ?shoot|shoot|session|booking)|prepara(?:me)? (?:para )?(?:mi |la )?proxima sesion)$/.test(q))return 'next';
    if(/^(?:prepare (?:me for )?(?:my |the )?tomorrow(?:s)?(?: (?:photo ?shoots?|shoots?|sessions?|bookings?))?|(?:get me ready|help me prepare) for tomorrow(?:s)?(?: (?:photo ?shoots?|shoots?|sessions?))?|prepara(?:me)? (?:para )?(?:la |mi )?sesion de manana|prepara(?:me)? para manana)$/.test(q))return 'tomorrow';
    if(/^(?:prepare (?:me for )?(?:my |the )?today(?:s)?(?: (?:photo ?shoots?|shoots?|sessions?|bookings?))?|prepare (?:me for )?(?:my |the )?(?:photo ?shoots?|shoots?|sessions?) today|prepara(?:me)? (?:para )?(?:la |mi )?sesion de hoy|prepara(?:me)? para hoy)$/.test(q))return 'today';
    if(/^(?:plan (?:my |the )?(?:next seven days|next 7 days|week)|(?:review|show) (?:my |the )?(?:next seven days|next 7 days|week ahead|upcoming deadlines)|weekly project plan|weekly schedule|planifica (?:mi |la )?semana|plan (?:de |para )?la semana|proximos 7 dias)$/.test(q))return 'week';
    return null;
  }
  function take(response){if(response?.error||!Array.isArray(response?.data))throw Error('Private project records could not be read.');return response.data;}
  // Bounded reads: never silently truncate; require a narrower review if a limit is exceeded.
  async function all(s,table,cols,filter){
    const output=[],pageSize=200,max=2400;
    for(let offset=0;offset<=max;offset+=pageSize){
      let query=s.from(table).select(cols);
      if(filter)query=filter(query);
      const page=take(await query.order(table==='project_production'?'project_id':'id').range(offset,offset+pageSize-1));
      if(output.length+page.length>max)throw Error('Too many records for this review.');
      output.push(...page);if(page.length<pageSize)return output;
    }
    throw Error('Too many records for this review.');
  }
  const unique=rows=>[...new Map(rows.map(r=>[r.id,r])).values()];
  async function byIds(s,table,cols,key,ids){
    const values=[...new Set(ids.filter(validId))],rows=[];
    for(let i=0;i<values.length;i+=60)rows.push(...await all(s,table,cols,q=>q.in(key,values.slice(i,i+60))));
    return rows;
  }
  async function schedule(s,start,end){
    const [rangeAppointments,started,overlapping]=await Promise.all([
      all(s,'appointments',appointmentCols,q=>q.gte('date',start).lte('date',end)),
      all(s,'projects',projectCols,q=>q.gte('event_date',start).lte('event_date',end)),
      all(s,'projects',projectCols,q=>q.lt('event_date',start).gte('event_date_end',start))
    ]);
    const p=unique([...started,...overlapping]),known=new Set(p.map(x=>x.id));
    const projects=unique([...p,...await byIds(s,'projects',projectCols,'id',rangeAppointments.filter(a=>!known.has(a.project_id)).map(a=>a.project_id))]);
    const appointments=await byIds(s,'appointments',appointmentCols,'project_id',projects.map(p=>p.id));
    const allAppointments=unique([...rangeAppointments,...appointments]);
    const confirmed=[],tentative=[];
    for(const p of projects){
      if(closed(p))continue;
      const related=allAppointments.filter(a=>a.project_id===p.id);
      if(related.some(a=>a.status==='confirmed')){
        for(const a of related.filter(a=>a.status==='confirmed'&&dateWithin(a.date,start,end)))confirmed.push({p,a,date:a.date});
        continue; // Do not treat superseded requested dates as additional bookings.
      }
      if(related.some(a=>['cancelled','completed'].includes(a.status)))continue;
      if(p.event_date&&p.event_date<=end&&(p.event_date_end||p.event_date)>=start)tentative.push({p,date:p.event_date,end:p.event_date_end});
    }
    confirmed.sort((x,y)=>x.date.localeCompare(y.date)||String(x.a.starts_at||x.a.time||'').localeCompare(String(y.a.starts_at||y.a.time||'')));
    tentative.sort((x,y)=>x.date.localeCompare(y.date));
    return {confirmed,tentative,projects,appointments:allAppointments};
  }
  async function details(s,ids){
    const get=async fn=>{try{return await fn();}catch{return null;}};
    const [plans,payments,requests]=await Promise.all([
      get(()=>byIds(s,'project_production',planCols,'project_id',ids)),
      get(()=>byIds(s,'project_payment_records',paymentCols,'project_id',ids)),
      get(()=>byIds(s,'studio_service_requests','id,project_id,status','project_id',ids))
    ]);
    return {plans,payments,requests};
  }
  function paymentSummary(plan,records,p,a,today){
    const C=window.MonseProductionCore;
    if(!plan||!records||!C)return null;
    // Never compute paid amounts from malformed or incomplete data.
    if(records.some(r=>!Number.isSafeInteger(r.amount_cents)||r.amount_cents<0||!['payment','refund','deposit'].includes(r.kind)))return null;
    return C.paymentSchedule(plan,records,{...p,appointment:a},today);
  }
  function equipment(project){
    const v=plain([project.service,project.event_type].join(' '));
    if(/web|sitio|graphic|grafico|branding|design/.test(v))return ['Confirm deliverables, reference files and dimensions','Charge laptop; back up working files; prepare design assets'];
    const common=['Charge camera batteries and spare batteries','Check lenses, memory cards and available space','Clean equipment; prepare backup storage'];
    if(/video|film|cinema/.test(v))common.push('Test microphones, audio recording, stabilizer and lights');
    else common.push('Check lighting, flash/trigger and test exposure');
    if(/wedding|boda|event|evento|graduat|graduaci/.test(v))common.push('Review the timeline, must-have group shots and backup equipment');
    if(/product|commercial|business|restaurant|producto|comercial/.test(v))common.push('Confirm product list, shot angles, background and lighting setup');
    if(/portrait|couple|family|maternity|retrato|pareja|familia/.test(v))common.push('Prepare pose references and confirm wardrobe or styling preferences');
    return common;
  }
  function forecastFor(date,p,a,now){
    const weather=window.MonseWeatherData;
    // Reuse the existing fixed Amarillo forecast cache. Never send client addresses
    // or appointment data to a weather service; do not assume an unknown location.
    if(!/\bamarillo\b/i.test([a.location,p.event_location,p.event_address].join(' ')))return 'Location-specific weather not verified. Check the actual shoot location before leaving.';
    if(!weather)return 'Amarillo forecast not loaded; open Studio weather to check.';
    try{
      const cached=JSON.parse(sessionStorage.getItem('monse-amarillo-forecast-v1')||'null');
      const age=now.getTime()-Date.parse(cached?.fetchedAt);
      if(!cached||!Number.isFinite(age)||age<0||age>3*3600000)return 'Amarillo forecast unavailable or older than three hours. Refresh Studio weather.';
      const d=weather.group(cached,now).find(x=>x.key===date);
      if(!d)return 'No Amarillo forecast available for this date yet.';
      return 'Amarillo daily forecast (not venue-specific): '+d.condition+(d.high!=null?' · high '+d.high+'°F':'')+(d.low!=null?' · low '+d.low+'°F':'')+(d.chance!=null?' · up to '+d.chance+'% precipitation':'')+(d.wind?' · wind '+d.wind:'')+'. Recheck close to departure.';
    }catch{return 'Amarillo forecast unavailable; open Studio weather.';}
  }
  function taskNotes(start,end){
    const snap=window.MonseDesktopWorkspace?.snapshot?.();
    if(!snap)return {known:false,rows:[]};
    return {known:true,rows:snap.tasks.filter(t=>!t.done&&dateWithin(t.due,start,end)).sort((x,y)=>x.due.localeCompare(y.due))};
  }
  function readiness(item,data,today,now){
    const {p,a,date}=item;
    const plan=data.plans?.find(x=>x.project_id===p.id);
    const records=data.payments?.filter(x=>x.project_id===p.id);
    const pay=paymentSummary(plan,records,p,a,today),C=window.MonseProductionCore;
    const pending=data.requests?.filter(x=>x.project_id===p.id&&x.status==='pending');
    const flags=[],facts=[];
    facts.push('Confirmed appointment: '+dateLabel(date)+' · '+fmtTime(a.time)+(a.timezone?' ('+text(a.timezone,50)+')':' · time zone not set'));
    facts.push('Location: '+(text(a.location,180)||'Not set in confirmed appointment'));
    if(!a.location||!a.time||!a.timezone)flags.push('Verify missing confirmed session details.');
    if(!p.signed_at)flags.push('No signed agreement is recorded; review before the session.');
    else facts.push('Signed agreement recorded.');
    if(data.plans===null)flags.push('Production plan could not be read.');
    else if(!plan)flags.push('No saved production plan; review quote, deposit and delivery deadline.');
    else{
      facts.push('Production stage: '+(C?.stages[plan.stage]||text(plan.stage)||'Not set'));
      if(plan.stage==='cancelled'||plan.stage==='delivered')flags.push('Production stage conflicts with the confirmed appointment. Review before proceeding.');
      if(plan.total_cents==null)flags.push('Agreed quote not set.');
      if(plan.delivery_due)facts.push('Recorded delivery deadline: '+dateLabel(plan.delivery_due));
      if(pay){
        if(pay.depositStatus==='due')flags.push('Verified deposit remaining: '+C.money(pay.totals.depositRemaining)+(plan.deposit_due?' · due '+dateLabel(plan.deposit_due):' · no deadline set')+'.');
        if(pay.depositStatus==='not-set')flags.push('Deposit requirement not set.');
        if(pay.totals.remaining!==null&&pay.totals.remaining>0)facts.push('Recorded outstanding balance: '+C.money(pay.totals.remaining)+(plan.balance_due?' · final deadline '+dateLabel(plan.balance_due):''));
        else if(pay.totals.remaining===0)facts.push('No outstanding balance in verified records.');
      }else flags.push('Verified payment status unavailable; check records before confirming payments.');
    }
    if(pending===undefined)flags.push('Booking-change requests could not be checked.');
    else if(pending.length)flags.push(pending.length+' pending booking change request(s); review before confirming.');
    const shift=window.MonseWorkSchedule?.forDay(date);if(shift?.shift){facts.push(shift.shift.label+' · private schedule');if(a.timezone===zone&&a.time&&a.time.slice(0,5)>=shift.shift.start&&a.time.slice(0,5)<shift.shift.end)flags.push('The confirmed appointment starts during your saved work shift. Review the conflict.');}else if(shift&&!shift.known)flags.push('Private work schedule could not be verified.');
    facts.push(forecastFor(date,p,a,now));
    return {facts,flags,gear:equipment(p),canDraft:!!(a.date&&a.time&&a.location&&a.timezone&&fmtTime(a.time)!=='Time not set'&&plan&&plan.stage!=='cancelled'&&plan.stage!=='delivered'&&pending&&pending.length===0&&flags.length===0)};
  }
  function draft(item){
    const {p,a,date}=item,first=name(p).split(' ')[0];
    return 'Hi '+first+'! Just a quick check-in for our scheduled '+type(p).toLowerCase()+' on '+dateLabel(date)+' at '+fmtTime(a.time)+' ('+text(a.timezone,50)+') at '+text(a.location,180)+'. Please let me know if anything has changed or if you have any questions before the session. Looking forward to working with you! — Monse Media';
  }
  const tentativeText=x=>projectName(x.p)+' · requested '+dateLabel(x.date)+(x.end&&x.end!==x.date?' to '+dateLabel(x.end):'')+' · not reserved';
  const appointmentText=x=>projectName(x.p)+' · '+fmtTime(x.a.time)+(x.a.timezone?' ('+text(x.a.timezone,50)+')':'')+' · '+(text(x.a.location,100)||'location not set');
  function sameStart(rows){
    const keys=new Set(),duplicate=new Set();
    for(const x of rows){
      const exact=Date.parse(x.a.starts_at);
      const key=Number.isFinite(exact)?String(exact):null;
      if(key){if(keys.has(key))duplicate.add(key);keys.add(key);}
    }
    return duplicate.size>0;
  }
  async function preparation(s,kind,now){
    const today=dateKey(now),start=kind==='tomorrow'?addDays(today,1):today;
    const end=kind==='next'?addDays(today,30):start;
    const scheduleData=await schedule(s,start,end);
    let rows=scheduleData.confirmed.filter(x=>kind!=='next'||!Number.isFinite(Date.parse(x.a.starts_at))||Date.parse(x.a.starts_at)>=now.getTime());
    if(kind==='next'&&rows.length)rows=rows.filter(x=>x.date===rows[0].date);
    const target=rows[0]?.date||start;
    const tentative=scheduleData.tentative.filter(x=>kind==='next'&&!rows.length||x.date<=target&&(x.end||x.date)>=target);
    const tasks=taskNotes(target,target),actions=[],lines=[];
    lines.push(kind==='next'?'Next confirmed session review (next 30 days)':kind==='tomorrow'?'Tomorrow · '+dateLabel(target):'Today · '+dateLabel(target));
    if(!rows.length)lines.push(kind==='next'?'No future confirmed session found in this 30-day window.':'No confirmed appointments found for this date.');
    if(sameStart(rows))lines.push('Attention: two confirmed appointments have the same recorded start time. Check the calendar.');
    if(rows.length){
      const data=await details(s,rows.slice(0,6).map(x=>x.p.id));
      for(const x of rows.slice(0,6)){
        const review=readiness(x,data,today,now);
        lines.push('',projectName(x.p),...review.facts.map(v=>'• '+v));
        if(review.flags.length)lines.push('Review before departure:',...review.flags.map(v=>'• '+v));
        lines.push('Suggested preparation checklist:',...review.gear.map(v=>'• '+v));
        if(rows.length===1&&review.canDraft)lines.push('','Confirmation draft — review before sending:',draft(x));
        actions.push(projectLink(x.p));
      }
      if(rows.length>6)lines.push('More confirmed appointments are in the calendar; showing six here.');
    }
    if(tentative.length){lines.push('','Tentative requests — not confirmed:',...tentative.slice(0,8).map(x=>'• '+tentativeText(x)));for(const x of tentative.slice(0,8))actions.push(projectLink(x.p));if(tentative.length>8)lines.push('More tentative requests exist in this period.');}
    if(tasks.known&&tasks.rows.length)lines.push('','Other open tasks dated '+dateLabel(target)+':',...tasks.rows.slice(0,8).map(t=>'• '+text(t.title,100)+' · '+text(t.category,35)),...(tasks.rows.length>8?['More tasks are in your checklist.']:[]));
    if(!tasks.known)lines.push('Private task checklist was not loaded.');
    if(rows.length)lines.push('Appointment duration and travel time may not be recorded. Check before making additional commitments.');
    actions.push({label:'Open Studio calendar',href:calendarLink},{label:'Open Studio weather',href:'admin.html?section=overview#studioWeather'});
    return {text:lines.join('\n'),actions,speak:false};
  }
  async function week(s,now){
    const start=dateKey(now),end=addDays(start,6),base=await schedule(s,start,end),C=window.MonseProductionCore;
    let deadlinePlans=null,deadlineFacts=[];
    try{
      const result=await Promise.all(['delivery_due','deposit_due','balance_due'].map(key=>all(s,'project_production',planCols,q=>q.gte(key,start).lte(key,end))));
      deadlinePlans=[...new Map(result.flat().map(p=>[p.project_id,p])).values()];
      const ids=deadlinePlans.map(x=>x.project_id);
      const [projects,appointments,payments]=await Promise.all([
        byIds(s,'projects',projectCols,'id',ids),byIds(s,'appointments',appointmentCols,'project_id',ids),byIds(s,'project_payment_records',paymentCols,'project_id',ids)
      ]);
      for(const plan of deadlinePlans){
        const p=projects.find(x=>x.id===plan.project_id);if(!p||cancelled(p)||plan.stage==='cancelled')continue;
        const a=appointments.find(x=>x.project_id===p.id&&x.status==='confirmed')||appointments.find(x=>x.project_id===p.id);
        if(dateWithin(plan.delivery_due,start,end)&&plan.stage!=='delivered'&&p.status!=='delivered')deadlineFacts.push({date:plan.delivery_due,p,label:'Delivery deadline'});
        const pay=paymentSummary(plan,payments.filter(x=>x.project_id===p.id),p,a,start);
        if(pay&&a?.status!=='cancelled'){
          if(pay.totals.depositRemaining>0&&dateWithin(plan.deposit_due,start,end))deadlineFacts.push({date:plan.deposit_due,p,label:'Deposit due · '+C.money(pay.totals.depositRemaining)});
          if(pay.totals.remaining>0&&dateWithin(plan.balance_due,start,end))deadlineFacts.push({date:plan.balance_due,p,label:'Final balance deadline · '+C.money(pay.totals.remaining)});
        }else if(dateWithin(plan.deposit_due,start,end)||dateWithin(plan.balance_due,start,end))deadlineFacts.push({date:dateWithin(plan.deposit_due,start,end)?plan.deposit_due:plan.balance_due,p,label:'Payment deadline recorded · verify balance/booking status'});
      }
    }catch{deadlinePlans=null;deadlineFacts=[];}
    const tasks=taskNotes(start,end),lines=['Seven-day Studio plan · '+dateLabel(start)+' – '+dateLabel(end)],links=new Map();
    let displayed=0;
    for(let i=0;i<7;i++){
      const d=addDays(start,i),bookings=base.confirmed.filter(x=>x.date===d),tentative=base.tentative.filter(x=>(x.date<=d&&(x.end||x.date)>=d)&&(x.date===d||d===start)),deadlines=deadlineFacts.filter(x=>x.date===d),due=tasks.rows.filter(t=>t.due===d);
      const shift=window.MonseWorkSchedule?.forDay(d)?.shift;
      if(!bookings.length&&!tentative.length&&!deadlines.length&&!due.length&&!shift)continue;
      displayed++;
      lines.push('',dateLabel(d));if(shift)lines.push('• '+shift.label);
      if(sameStart(bookings))lines.push('• Overlapping recorded start times — review.');
      for(const x of bookings.slice(0,7)){lines.push('• Confirmed: '+appointmentText(x));links.set(x.p.id,projectLink(x.p));}
      for(const x of tentative.slice(0,5)){lines.push('• Tentative: '+tentativeText(x));links.set(x.p.id,projectLink(x.p));}
      for(const x of deadlines.slice(0,7)){lines.push('• '+x.label+' — '+projectName(x.p));links.set(x.p.id,projectLink(x.p));}
      for(const t of due.slice(0,7))lines.push('• Task: '+text(t.title,100)+' · '+text(t.category,35));
      if(bookings.length>7||tentative.length>5||deadlines.length>7||due.length>7)lines.push('• More items in Studio records.');
    }
    if(!displayed)lines.push('No dated items found in the available records.');
    if(deadlinePlans===null)lines.push('Project deadlines could not be fully verified. Check the booking and payment inbox.');
    if(!tasks.known)lines.push('Private task checklist is not loaded.');
    if(!window.MonseWorkSchedule?.forDay(start)?.known)lines.push('Private work schedule was not verified.');
    lines.push('','This is a planning view, not a booking reservation or an availability guarantee. Payment figures are owner-recorded; deposit and final balance deadlines can overlap. Class meeting times and travel duration may not be tracked.');
    return {text:lines.join('\n'),actions:[{label:'Open Studio calendar',href:calendarLink},{label:'Review business projects',href:'admin.html?section=business#studioProjects'},...Array.from(links.values()).slice(0,12)],speak:false};
  }
  async function answer(s,input,now=new Date()){
    const kind=parse(input);if(!kind)throw Error('Unknown Autopilot command.');
    return kind==='week'?week(s,now):preparation(s,kind,now);
  }
  window.MonseAceAutopilot=Object.freeze({matches:s=>!!parse(s),answer});
})();
