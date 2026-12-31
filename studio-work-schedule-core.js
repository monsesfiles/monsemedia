/* Manual schedule math. No network, storage, payroll or finance-plan reads. */
(function(root,factory){
 const m=factory();if(typeof module==='object'&&module.exports)module.exports=m;else root.MonseWorkSchedule=m;
})(typeof globalThis==='object'?globalThis:this,()=>{
 'use strict';
 const limits=Object.freeze({periods:26,shifts:64,cents:10000000,days:62});
 const id=v=>typeof v==='string'&&/^[a-f0-9-]{36}$/i.test(v);
 const validDate=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
 const ms=v=>Date.parse(v+'T00:00:00Z');
 const cents=v=>Number.isInteger(v)&&v>=0&&v<=limits.cents;
 const minute=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):null;
 const optional=v=>v===null||cents(v);
 function paid(s){
  const a=minute(s?.start),b=minute(s?.end),n=s?.breakMinutes;
  return a!==null&&b!==null&&a<b&&Number.isInteger(n)&&n>=0&&n<=b-a?b-a-n:null;
 }
 function period(p){
  return id(p?.id)&&validDate(p.start)&&validDate(p.end)&&p.start<=p.end&&(ms(p.end)-ms(p.start))/86400000<limits.days&&[p.rate,p.takeHome,p.deposit].every(optional);
 }
 function shift(s,p){
  return id(s?.id)&&validDate(s.date)&&s.date>=p.start&&s.date<=p.end&&['worked','scheduled'].includes(s.status)&&paid(s)!==null;
 }
 const overlaps=(a,b)=>a.id!==b.id&&a.date===b.date&&minute(a.start)<minute(b.end)&&minute(b.start)<minute(a.end);
 function normalize(v){
  const seen=new Set(),out=[];
  for(const p of Array.isArray(v)?v:[]){
   if(!period(p)||seen.has(p.id)||out.length>=limits.periods)continue;
   const ids=new Set(),shifts=[];
   for(const s of Array.isArray(p.shifts)?p.shifts:[]){
    if(!shift(s,p)||ids.has(s.id)||shifts.length>=limits.shifts||shifts.some(x=>overlaps(x,s)))continue;
    ids.add(s.id);shifts.push({id:s.id,date:s.date,start:s.start,end:s.end,breakMinutes:s.breakMinutes,status:s.status});
   }
   seen.add(p.id);out.push({id:p.id,start:p.start,end:p.end,rate:p.rate,takeHome:p.takeHome,deposit:p.deposit,shifts});
  }
  return out.sort((a,b)=>b.end.localeCompare(a.end)||b.start.localeCompare(a.start));
 }
 function totals(p){
  let worked=0,scheduled=0,workedCount=0;
  if(!period(p))return {worked,scheduled,workedCount,grossWorked:null,grossProjected:null};
  for(const s of p.shifts||[]){if(!shift(s,p))continue;if(s.status==='worked'){worked+=paid(s);workedCount++;}else scheduled+=paid(s);}
  return {worked,scheduled,workedCount,grossWorked:p.rate===null?null:Math.round(worked*p.rate/60),grossProjected:p.rate===null?null:Math.round((worked+scheduled)*p.rate/60)};
 }
 return Object.freeze({limits,validDate,period,shift,paid,overlaps,normalize,totals});
});
