/* Private Studio calculations shared by the Overview and work calendar. */
((root,factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseActionCore=api;})(typeof window!=='undefined'?window:globalThis,()=>{
  'use strict';
  const today=(now=new Date())=>new Date(now).toLocaleDateString('sv-SE',{timeZone:'America/Chicago'});
  const validDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
  const weekday=d=>validDay(d)?new Date(d+'T12:00:00Z').getUTCDay():null;
  const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(v)?v.slice(0,5):null;
  const formatTime=v=>{const t=time(v);if(!t)return '';const [h,m]=t.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');};
  function workForDay(rows,date){
    if(!Array.isArray(rows)||!validDay(date))return {known:false,shift:null};
    const source=rows.find(r=>r.shift_date===date)||rows.find(r=>r.weekday===weekday(date)&&!r.shift_date);
    if(!source||source.day_off)return {known:true,shift:null};
    const start=time(source.start_time),end=time(source.end_time);
    return start&&end&&start<end?{known:true,shift:{start,end,label:'Work · '+formatTime(start)+' – '+formatTime(end)+' CT',recurring:!source.shift_date}}:{known:false,shift:null};
  }
  const id=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v||'');
  const label=(v,n=90)=>String(v||'').replace(/\s+/g,' ').trim().slice(0,n);
  const project=p=>[label(p?.name)||'Client',label(p?.event_type||p?.service)].filter(Boolean).join(' · ');
  const projectHref=p=>'admin.html?section=business&project='+encodeURIComponent(p.id)+'#studioProjectReview';
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  const active=p=>p&&id(p.id)&&!['cancelled','declined'].includes(p.status);
  function needs({projects,changes,plans,payments,appointments,directGalleries,tasks,production},date){
    const rows={booking:[],payment:[],gallery:[],school:[]},missing=[];
    const map=new Map((projects||[]).map(p=>[p.id,p]));
    if(!Array.isArray(projects)||!Array.isArray(changes))missing.push('booking requests');
    if(Array.isArray(projects))for(const p of projects.filter(p=>active(p)&&p.status==='pending'&&!p.published))rows.booking.push({title:project(p),detail:p.event_date?'Requested '+p.event_date:'No requested date',action:'Review inquiry',href:projectHref(p),key:p.id});
    if(Array.isArray(changes))for(const r of changes){const p=map.get(r.project_id);if(active(p)&&!['delivered'].includes(p.status)&&r.status==='pending')rows.booking.push({title:project(p),detail:'Booking change awaiting review',action:'Review request',href:projectHref(p),key:r.id});}
    if(!Array.isArray(projects)||!Array.isArray(plans)||!Array.isArray(payments)||!Array.isArray(appointments)||!production)missing.push('client payments');
    else for(const p of plans){
      const x=map.get(p.project_id);if(!active(x)||p.stage==='cancelled'||appointments.some(a=>a.project_id===x.id&&a.status==='cancelled')&&!appointments.some(a=>a.project_id===x.id&&a.status==='confirmed'))continue;
      const records=payments.filter(r=>r.project_id===x.id);if(records.some(r=>!Number.isSafeInteger(r.amount_cents)||r.amount_cents<0||!['payment','refund'].includes(r.kind))){if(!missing.includes('some payment amounts'))missing.push('some payment amounts');continue;}
      const balances=production.summarize(p,records),due=[];
      if(p.deposit_due&&p.deposit_due<=date&&balances.depositRemaining>0)due.push({date:p.deposit_due,label:'Deposit '+money(balances.depositRemaining)});
      if(p.balance_due&&p.balance_due<=date&&balances.remaining>0)due.push({date:p.balance_due,label:'Balance '+money(balances.remaining)});
      if(due.length){const earliest=due.map(d=>d.date).sort()[0];rows.payment.push({title:project(x),detail:due.map(v=>v.label+' · '+(v.date<date?'overdue ':'due today ')+v.date).join(' / '),action:'Review payment',href:projectHref(x),key:x.id,due:earliest});}
    }
    rows.payment.sort((a,b)=>a.due.localeCompare(b.due));
    if(!Array.isArray(projects)||!Array.isArray(plans))missing.push('project deliveries');
    else for(const p of plans){const x=map.get(p.project_id);if(active(x)&&!x.published&&x.status!=='delivered'&&p.stage!=='cancelled'&&p.stage!=='delivered'&&(p.stage==='ready'||(p.delivery_due&&p.delivery_due<=date)))rows.gallery.push({title:project(x),detail:p.stage==='ready'?'Marked ready for delivery':(p.delivery_due<date?'Delivery deadline overdue ':'Delivery due today ')+p.delivery_due,action:'Review delivery',href:projectHref(x),key:x.id});}
    if(!Array.isArray(directGalleries))missing.push('direct gallery drafts');
    else for(const g of directGalleries){if(id(g.id)&&!g.published&&g.fileCount>0)rows.gallery.push({title:label(g.title)||'Saved gallery',detail:'Unpublished gallery with uploaded files · check readiness',action:'Review & send',href:'admin-deliveries.html?gallery='+encodeURIComponent(g.id)+'#galleryEditor',key:g.id});}
    if(!Array.isArray(tasks))missing.push('school tasks');
    else for(const t of tasks.filter(t=>!t.done&&t.category==='School'&&validDay(t.due)&&t.due<=date).sort((a,b)=>a.due.localeCompare(b.due)))rows.school.push({title:label(t.title)||'School task',detail:(t.due<date?'Overdue ':'Due today ')+t.due,action:'Review assignment',href:'admin.html?section=calendar#studioPlanningTools',key:String(t.id)});
    return {rows,missing};
  }
  return Object.freeze({today,weekday,time,formatTime,workForDay,needs,validDay});
});
