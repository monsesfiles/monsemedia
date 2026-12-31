"use strict";
(()=>{
 let sticky=false;
 async function call(data){
  const cfg={method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error'};
  if(data){cfg.headers={'Content-Type':'application/json'};cfg.body=JSON.stringify(data);}
  const r=await fetch('/api/studio-bookings',cfg);
  const d=await r.json().catch(()=>null);
  if(!r.ok||d?.ok!==true)throw Object.assign(Error(d?.error||'Studio booking routing is temporarily unavailable. Nothing was routed to the old system.'),{status:r.status});
  return d;
 }
 async function mode(){
  const d=await call();
  if(!['native','legacy','paused'].includes(d.mode))throw Error('Studio booking routing could not be verified.');
  if(d.mode!=='legacy')sticky=true;
  return d.mode==='legacy'&&sticky?'paused':d.mode;
 }
 function startAt(date,time,timeZone){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{2}:\d{2}$/.test(time))return null;
  const w=Date.parse(date+'T'+time+':00Z');
  if(!Number.isFinite(w)||new Date(w).toISOString().slice(0,16)!==date+'T'+time)return null;
  try{
   const f=new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
   const read=t=>{
    const p=Object.fromEntries(f.formatToParts(t).map(x=>[x.type,x.value]));
    return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');
   };
   const offsets=new Set([-36,-24,-12,0,12,24,36].map(h=>{const t=w+h*3600000;return read(t)-t;}));
   const found=[...offsets].map(o=>w-o).filter(t=>read(t)===w);
   return found.length===1?new Date(found[0]).toISOString():null;
  }catch{return null;}
 }
 async function route(native,legacy){
  const m=await mode();
  if(m==='native'){if(typeof native!=='function')throw Error('Open Studio Sessions to make this change.');return native(call);}
  if(m==='legacy'&&typeof legacy==='function')return legacy();
  throw Error('Cloudflare booking is paused. No legacy change was made.');
 }
 window.MonseStudioBookings=Object.freeze({mode,route,startAt});
})();
