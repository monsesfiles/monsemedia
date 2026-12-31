import {ownerSession} from './studio-auth.js';
const ORIGIN='https://monsemedia.pages.dev';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
const error=(message,status)=>reply({error:message},status);
const dateOK=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T12:00:00Z'))&&new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
const timeOK=t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t);
const shift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const normalizedTime=t=>t.length===5?t+':00':t;
function hours(d){
 if(!d||typeof d.available!=='boolean'||!timeOK(d.opens_at)||!timeOK(d.closes_at))throw Error('Invalid availability rule.');
 const o=normalizedTime(d.opens_at),c=normalizedTime(d.closes_at);
 if(o>=c)throw Error('Closing time must be after opening time.');
 return {available:d.available,opens_at:o,closes_at:c};
}
function weeklyRows(a){
 if(!Array.isArray(a)||a.length!==7)throw Error('A complete seven-day schedule is required.');
 const days=new Set();
 return a.map(r=>{
  if(!r||!Number.isInteger(r.weekday)||r.weekday<0||r.weekday>6||days.has(r.weekday))throw Error('Each weekday must appear exactly once.');
  days.add(r.weekday);return {weekday:r.weekday,...hours(r)};
 }).sort((a,b)=>a.weekday-b.weekday);
}
function dateRule(r){
 if(!r||!dateOK(r.appointment_date))throw Error('Invalid date override.');
 return {appointment_date:r.appointment_date,...hours(r)};
}
function documentRows(d){
 const weekly=weeklyRows(d?.weekly),seen=new Set();
 if(!Array.isArray(d?.overrides))throw Error('Incomplete date overrides.');
 const overrides=d.overrides.map(r=>{
  const v=dateRule(r);
  if(seen.has(v.appointment_date))throw Error('Duplicate date override.');
  seen.add(v.appointment_date);return v;
 }).sort((a,b)=>a.appointment_date.localeCompare(b.appointment_date));
 return {weekly,overrides};
}
async function readBody(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const reader=r.body?.getReader();if(!reader)return null;
 let length=0;const chunks=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>20000){await reader.cancel();return null;}chunks.push(value);}
  return JSON.parse(await new Blob(chunks).text());
 }catch{return null;}finally{reader.releaseLock();}
}
export function createAvailabilityHandler(authorize=ownerSession){
 return async function availability({request:r,env:e}){
  try{
   const url=new URL(r.url),write=r.method==='POST',owner=write||url.searchParams.get('owner')==='1';
   if(url.origin!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site'||(r.headers.has('Origin')&&r.headers.get('Origin')!==ORIGIN)||(write&&r.headers.get('Origin')!==ORIGIN))return error('Invalid request origin.',403);
   if(!['GET','POST'].includes(r.method))return error('Method not allowed.',405);
   if(owner&&!await authorize(e,r))return error('Sign in to Studio first.',401);
   if(!e.STUDIO_PRIVATE_DB?.prepare)return error('Studio availability is temporarily unavailable.',503);
   const q=(sql,...args)=>e.STUDIO_PRIVATE_DB.prepare(sql).bind(...args);
   const row=await q('SELECT document,revision,verified_at FROM mm_studio_availability WHERE id=1').first();
   if(!row?.revision||!row.verified_at||!Number.isFinite(Date.parse(row.verified_at)))return error('Studio availability is not migrated yet.',503);
   let saved;try{saved=documentRows(JSON.parse(row.document));}catch{return error('Studio availability requires review.',503);}
   if(!write){
    if(owner)return reply({weekly:saved.weekly,overrides:saved.overrides.filter(o=>o.appointment_date>=today()),revision:row.revision});
    const date=url.searchParams.get('date');
    if(!dateOK(date))return error('Choose a valid date.',400);
    return reply({weekly:saved.weekly,overrides:saved.overrides.filter(o=>o.appointment_date>=shift(date,-2)&&o.appointment_date<=shift(date,2))});
   }
   const d=await readBody(r);
   if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.revision!=='string')return error('Invalid schedule update.',400);
   if(d.revision!==row.revision)return error('Availability changed in another session. Reload before saving.',409);
   try{
    if(d.action==='weekly')saved.weekly=weeklyRows(d.weekly);
    else if(d.action==='override'){
     const item=dateRule(d.override);if(item.appointment_date<today())throw Error('Choose today or a future date.');
     saved.overrides=saved.overrides.filter(o=>o.appointment_date!==item.appointment_date);saved.overrides.push(item);
    }else if(d.action==='remove'){
     if(!dateOK(d.date)||!saved.overrides.some(o=>o.appointment_date===d.date))throw Error('Date override is unavailable.');
     saved.overrides=saved.overrides.filter(o=>o.appointment_date!==d.date);
    }else return error('Unknown schedule update.',400);
    saved=documentRows(saved);
   }catch(ex){return error(ex.message,400);}
   const value=JSON.stringify(saved);
   if(new TextEncoder().encode(value).byteLength>850000)return error('Schedule storage limit reached. No changes saved.',413);
   const revision=crypto.randomUUID();
   const result=await q('UPDATE mm_studio_availability SET document=?,revision=? WHERE id=1 AND revision=?',value,revision,row.revision).run();
   if(result.meta?.changes!==1)return error('Availability changed in another session. Reload before saving.',409);
   return reply({ok:true,revision});
  }catch{return error('Studio availability is temporarily unavailable.',503);}
 };
}
export const studioAvailability=createAvailabilityHandler();
