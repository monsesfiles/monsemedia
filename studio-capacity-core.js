/* Local weekly capacity math. Times are Studio/Amarillo wall-clock inputs. */
(function(root){
  'use strict';
  const dayRE=/^\d{4}-\d{2}-\d{2}$/;
  function day(value){
    if(typeof value!=='string'||!dayRE.test(value))return null;
    const d=new Date(value+'T12:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?d:null;
  }
  function week(value){
    const d=day(value);
    if(!d)return [];
    d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
    return Array.from({length:7},(_,i)=>{const next=new Date(d);next.setUTCDate(next.getUTCDate()+i);return next.toISOString().slice(0,10);});
  }
  function minute(value){
    const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
    return m?60*Number(m[1])+Number(m[2]):null;
  }
  function hours(value){
    if(typeof value!=='string'||!/^\d{1,3}(?:\.\d{1,2})?$/.test(value.trim()))return null;
    const n=Number(value);
    return n<=168?n:null;
  }
  const names={work:'Work shift',school:'Class',other:'Other commitment'};
  function build(input={}){
    const days=week(input.date), invalid=[], blocks=[];
    for(const [index,line] of String(input.blocks||'').slice(0,3500).split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const m=/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\s+(work|school|other)$/i.exec(line.trim());
      const start=m&&minute(m[2]),end=m&&minute(m[3]);
      if(!m||!days.includes(m[1])||start===null||end===null||end<=start){invalid.push(index+1);continue;}
      blocks.push({date:m[1],start,end,kind:names[m[4].toLowerCase()]});
    }
    const calendar=input.calendar, tasks=Array.isArray(input.tasks)?input.tasks:null, details=[];
    let fixed=0;
    for(const date of days){
      const covered=typeof calendar?.month==='string'&&date.slice(0,7)===calendar.month;
      const sessions=covered&&Array.isArray(calendar?.starts)?calendar.starts.filter(x=>x?.day===date&&minute(x.time)!==null):null;
      const entries=blocks.filter(b=>b.date===date).sort((a,b)=>a.start-b.start||a.end-b.end);
      let until=0, overlaps=0;
      for(const b of entries){if(b.start<until)overlaps++; fixed+=Math.max(0,b.end-Math.max(until,b.start));until=Math.max(until,b.end);}
      const startsInside=sessions?.filter(session=>entries.some(b=>b.start<=minute(session.time)&&minute(session.time)<b.end)).map(s=>s.time)||[];
      const due=tasks?.filter(t=>t?.done===false&&t.due===date)||[];
      details.push({date,sessions:sessions?.length??null,entries:entries.length,overlaps,startsInside,
        due:tasks?due.length:null,school:tasks?due.filter(t=>t.category==='School').length:null});
    }
    const values={budget:hours(input.budget),shoots:hours(input.shoots),editing:hours(input.editing),buffer:hours(input.buffer)};
    const total=days.length&&!invalid.length&&!Object.values(values).includes(null)?
      Math.round((values.budget-values.shoots-values.editing-values.buffer-fixed/60)*100)/100:null;
    return {days:details,invalid,values,total,fixedHours:Math.round(fixed/60*100)/100};
  }
  const api=Object.freeze({build});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseStudioCapacity=api;
})(globalThis);
