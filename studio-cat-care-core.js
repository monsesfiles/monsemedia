/* Pure planning for My Cat. Nothing schedules or sends notices. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.MonseStudioCatCare=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const chores=['litter','filter'],supplyKinds=['litter','food','treats'],noteKinds=['vet','vaccine','weight','food'];
 const cap=120,maxCents=1000000;
 const validMonth=x=>typeof x==='string'&&/^[2-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(x);
 function validDate(x){
  if(typeof x!=='string'||!validMonth(x.slice(0,7))||!/^\d{4}-\d{2}-(?:0[1-9]|[12]\d|3[01])$/.test(x))return false;
  const d=new Date(x+'T00:00:00Z');return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===x;
 }
 const requireDate=(x,label='date')=>{if(!validDate(x))throw Error('Choose a valid '+label+'.');return x;};
 const text=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
 const number=value=>{
  if(typeof value!=='number'&&(typeof value!=='string'||!/^\d+(?:\.\d{1,2})?$/.test(value.trim())))return null;
  const n=Number(value);return Number.isFinite(n)&&n>0?n:null;
 };
 function weightOf(v){const n=number(v);return n===null||n<.1||n>200?null:Math.round(n*100)/100;}
 const array=x=>Array.isArray(x)?x.slice(0,cap):[];
 function normalize(input={}){
  const state={schedule:{litter:null,filter:null},history:[],supplies:[],notes:[],low:{litter:false,food:false,treats:false},nextVetDate:null};
  for(const k of chores)if(validDate(input?.schedule?.[k]))state.schedule[k]=input.schedule[k];
  const seen=new Set();
  for(const r of array(input?.history)){
   if(!chores.includes(r?.kind)||!validDate(r.due)||!validDate(r.completed))continue;
   const key=r.kind+'|'+r.completed;
   if(seen.has(key))continue;seen.add(key);
   state.history.push({kind:r.kind,due:r.due,completed:r.completed});
  }
  for(const r of array(input?.supplies)){
   const label=text(r?.label,70);
   if(label&&validDate(r.date)&&Number.isSafeInteger(r.cents)&&r.cents>0&&r.cents<=maxCents)state.supplies.push({date:r.date,label,cents:r.cents});
  }
  for(const r of array(input?.notes)){
   if(!noteKinds.includes(r?.kind)||!validDate(r.date))continue;
   const weight=r.kind==='weight'?weightOf(r.weight):null;
   if(r.kind==='weight'&&weight===null)continue;
   state.notes.push({kind:r.kind,date:r.date,note:text(r.note,240),weight});
  }
  for(const k of supplyKinds)state.low[k]=input?.low?.[k]===true;
  if(validDate(input?.nextVetDate))state.nextVetDate=input.nextVetDate;
  return state;
 }
 function available(start){
  const d=new Date(requireDate(start)+'T00:00:00Z');
  for(let i=0;i<7;i++,d.setUTCDate(d.getUTCDate()+1)){
   if([1,3].includes(d.getUTCDay()))return requireDate(d.toISOString().slice(0,10));
  }
 }
 function nextMonth(x){
  const y=Number(x.slice(0,4)),m=Number(x.slice(5,7));
  return (m===12?y+1:y)+'-'+String(m===12?1:m+1).padStart(2,'0')+'-01';
 }
 const last=(state,kind,today)=>state.history.reduce((most,r)=>r.kind===kind&&r.completed<=today&&r.completed>most?r.completed:most,'')||null;
 function next(input,today){
  requireDate(today,'reference date');const s=normalize(input),out={};
  for(const kind of chores){
   const lastCompleted=last(s,kind,today),start=lastCompleted&&nextMonth(lastCompleted)>today?nextMonth(lastCompleted):today;
   out[kind]={date:s.schedule[kind]||available(start),lastCompleted};
  }
  return out;
 }
 const checkKind=kind=>{if(!chores.includes(kind))throw Error('Choose litter or filter care.');};
 function move(input,kind,date,today){
  checkKind(kind);requireDate(today,'reference date');requireDate(date,'care date');
  if(date<today)throw Error('Choose today or a future care date.');
  const s=normalize(input);s.schedule[kind]=date;return s;
 }
 function complete(input,kind,today){
  checkKind(kind);requireDate(today,'completion date');
  const s=normalize(input),current=next(s,today)[kind];
  if(s.history.some(x=>x.kind===kind&&x.completed>=today))throw Error('This care item is already logged for today or later.');
  if(s.history.length>=cap)throw Error('The care log is full.');
  s.history.unshift({kind,due:current.date,completed:today});
  // Schedules follow the month in which care was done, not an early appointment.
  s.schedule[kind]=available(nextMonth(today));
  return s;
 }
 function addSupply(input,{date,label,amount}={},today){
  const s=normalize(input);requireDate(today,'reference date');requireDate(date,'purchase date');
  const title=text(label,70),n=number(amount),c=n===null?null:Math.round(n*100);
  if(date>today)throw Error('Log actual purchases using today or an earlier date.');
  if(!title||!c||c>maxCents)throw Error('Enter a purchase type and an actual amount from $0.01 to $10,000.');
  if(s.supplies.length>=cap)throw Error('The purchase log is full.');
  s.supplies.unshift({date,label:title,cents:c});return s;
 }
 function spending(input,month){
  if(!validMonth(month))throw Error('Choose a valid spending month.');
  const rows=normalize(input).supplies.filter(r=>r.date.slice(0,7)===month);
  return {cents:rows.reduce((sum,r)=>sum+r.cents,0),count:rows.length};
 }
 function addCareNote(input,{kind,date,note,weight}={},today){
  const s=normalize(input);requireDate(today,'reference date');requireDate(date,'care date');
  if(!noteKinds.includes(kind))throw Error('Choose a care history type.');
  if(date>today)throw Error('Log care history using today or an earlier date.');
  const lb=kind==='weight'?weightOf(weight):null;
  if(kind==='weight'&&lb===null)throw Error('Enter a weight greater than zero, in pounds.');
  if(s.notes.length>=cap)throw Error('The care notes are full.');
  s.notes.unshift({kind,date,note:text(note,240),weight:lb});return s;
 }
 function setLow(input,key,low){
  if(!supplyKinds.includes(key)||typeof low!=='boolean')throw Error('Choose a valid supply status.');
  const s=normalize(input);s.low[key]=low;return s;
 }
 function setVet(input,date,today){
  requireDate(today,'reference date');const s=normalize(input);
  if(date===null||date===''){s.nextVetDate=null;return s;}
  requireDate(date,'appointment date');
  if(date<today)throw Error('Choose today or a future appointment date.');
  s.nextVetDate=date;return s;
 }
 function nextVet(input,today){
  requireDate(today,'reference date');const date=normalize(input).nextVetDate;
  return date&&date>=today?date:null;
 }
 return Object.freeze({normalize,next,move,complete,addSupply,spending,addCareNote,setLow,setVet,nextVet,validDate,validMonth});
});
