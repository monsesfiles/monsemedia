/* Owner-only portable creative drafts; no network or persistence here. */
(function(root){
  'use strict';
  const LIMIT=100, types=['idea','post'], states=['draft','ready','reviewed'], rights=['unknown','personal','owner-confirmed'];
  const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
  function validDate(x){
    if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x))return '';
    const d=new Date(x+'T12:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===x?x:'';
  }
  function entry(raw={}){
    if(!raw||typeof raw!=='object'||!types.includes(raw.type)||typeof raw.id!=='string'||!/^[\w-]{1,80}$/.test(raw.id))return null;
    const title=clean(raw.title,120),date=validDate(raw.date);
    if(!title||(raw.type==='post'&&!date))return null;
    return {id:raw.id,type:raw.type,title,date:raw.type==='post'?date:'',tags:clean(raw.tags,180),
      note:clean(raw.note,1000),reference:clean(raw.reference,240),channel:raw.type==='post'?clean(raw.channel,60):'',
      state:states.includes(raw.state)?raw.state:'draft',rights:rights.includes(raw.rights)?raw.rights:'unknown',archived:raw.archived===true};
  }
  function week(value){
    const date=validDate(value);
    if(!date)return [];
    const start=new Date(date+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
    return Array.from({length:7},(_,i)=>{const d=new Date(start);d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10);});
  }
  function merge(raw,current=[]){
    if(typeof raw!=='string'||raw.length>600000)throw Error('Choose a small Creative Desk JSON backup.');
    let data;try{data=JSON.parse(raw);}catch{throw Error('Invalid JSON backup.');}
    if(data?.schema!=='monse-creative-desk-v1'||!Array.isArray(data.entries)||data.entries.length>LIMIT*types.length)throw Error('This is not a supported Creative Desk backup.');
    const rows=data.entries.map(entry);
    if(rows.some(x=>!x)||new Set(rows.map(x=>x.id)).size!==rows.length)throw Error('Backup has invalid or duplicate entries.');
    const result=current.slice(),existing=new Set(result.map(x=>x.id));let added=0;
    for(const row of rows){if(!existing.has(row.id)){result.push(row);existing.add(row.id);added++;}}
    if(types.some(type=>result.filter(x=>x.type===type).length>LIMIT))throw Error('A desk holds 100 ideas and 100 planned posts. Nothing was imported.');
    return {entries:result,added};
  }
  const api=Object.freeze({LIMIT,entry,week,merge});
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MonseCreativeDeskCore=api;
})(globalThis);
