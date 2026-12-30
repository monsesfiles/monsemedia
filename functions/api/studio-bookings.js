import {ownerSession} from '../../cloudflare/studio-auth.js';
import {paymentCutoverVerified} from '../../cloudflare/payment-cutover.js';

const origin='https://monsemedia.pages.dev';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const reply=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(status,error)=>reply({error},status);
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,'0')).join('');
const query=(db,s,...a)=>db.prepare(s).bind(...a);
async function configReady(db){
 try{
  const r=await query(db,"SELECT legacy_fenced_at,verified_at,source_digest FROM mm_booking_cutover WHERE id=1").first();
  const a=Date.parse(r?.legacy_fenced_at),b=Date.parse(r?.verified_at);
  return Number.isFinite(a)&&Number.isFinite(b)&&a<=b&&b<=Date.now()&&/^[a-f0-9]{64}$/.test(r?.source_digest||'')&&await paymentCutoverVerified(db);
 }catch{return false;}
}
async function body(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const q=r.body?.getReader();if(!q)return null;
 const parts=[];let n=0;
 try{
  while(true){const {done,value}=await q.read();if(done)break;n+=value.length;if(n>4096){await q.cancel();return null;}parts.push(value);}
  return JSON.parse(await new Blob(parts).text());
 }catch{return null;}finally{q.releaseLock();}
}
// Match local date + time to exactly one actual instant. Never guess the DST fold/gap.
export function sessionStart(date,time,zone){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof time!=='string'||!/^\d{2}:\d{2}$/.test(time)||typeof zone!=='string'||zone.length>100||!/^([A-Za-z_]+\/)+[A-Za-z0-9_+\-]+$/.test(zone))return null;
 const w=Date.parse(date+'T'+time+':00Z');if(!Number.isFinite(w)||new Date(w).toISOString().slice(0,16)!==date+'T'+time)return null;
 try{
  const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const local=x=>{
   const p=Object.fromEntries(fmt.formatToParts(x).map(o=>[o.type,o.value]));
   return Date.parse(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':00Z');
  };
  const offsets=new Set(),matches=[];
  for(const h of [-36,-24,-12,0,12,24,36]){const t=w+h*3600000;offsets.add(local(t)-t);}
  for(const o of offsets){const t=w-o;if(local(t)===w)matches.push(t);}
  return matches.length===1?new Date(matches[0]).toISOString():null;
 }catch{return null;}
}
const publicAppt=a=>a?Object.fromEntries(['date','time','timezone','location','starts_at','status'].map(k=>[k,a[k]??null])):null;
const text=v=>typeof v==='string'?v.trim():'';
export async function onRequest({request:r,env:e}){
 try{
  if(new URL(r.url).origin!==origin||r.headers.get('Origin')!==origin||r.headers.get('Sec-Fetch-Site')==='cross-site')return error(403,'Invalid request origin.');
  if(r.method!=='POST')return error(405,'Method not allowed.');
  if(!await ownerSession(e,r))return error(401,'Sign in to Studio first.');
  const db=e.CLIENT_RECORDS_DB;
  if(!db?.prepare||!await query(db,"SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1").first())return error(503,'Client records have not been verified.');
  const d=await body(r);
  if(!plain(d))return error(400,'Invalid request.');
  const writable=e.STUDIO_D1_BOOKING_WRITES==='true'&&e.STUDIO_D1_LEDGER_WRITES==='true'&&await configReady(db);
  if(d.action==='list'){
   const rows=(await query(db,"SELECT id,json_extract(record_json,'$.service') AS service,json_extract(record_json,'$.name') AS client FROM mm_records WHERE kind='projects' ORDER BY json_extract(record_json,'$.created_at') DESC,id LIMIT 250").all()).results;
   return reply({ok:true,projects:rows,writable});
  }
  if(!uuid(d.project))return error(404,'Project unavailable.');
  const p=await query(db,"SELECT record_json FROM mm_records WHERE kind='projects' AND id=?",d.project).first();
  if(!p)return error(404,'Project unavailable.');
  const plan=await query(db,"SELECT record_json FROM mm_records WHERE kind='project_production' AND id=?",d.project).first();
  const prior=(await query(db,"SELECT id,record_json FROM mm_records WHERE kind='appointments' AND json_extract(record_json,'$.project_id')=? LIMIT 2",d.project).all()).results;
  if(prior.length>1)return error(409,'More than one appointment is attached to this project. Review the imported records first.');
  const old=prior[0], appt=old?JSON.parse(old.record_json):null;
  const revision=await digest(JSON.stringify([p.record_json,plan?.record_json??null,old?.record_json??null]));
  if(d.action==='read')return reply({ok:true,writable,appointment:publicAppt(appt),revision,needsPlan:!plan});
  if(!['schedule','cancel'].includes(d.action))return error(404,'Unknown booking action.');
  if(!writable)return error(503,'Bookings are read-only until the old appointments and payments have been verified.');
  if(d.confirm!==true||d.revision!==revision||!plan)return error(409,'Reload the session and verify that its project plan is set.');
  const now=new Date().toISOString();
  const id=old?.id||crypto.randomUUID();
  let updated;
  if(d.action==='schedule'){
   const start=sessionStart(d.date,d.time,d.timezone),location=text(d.location);
   if(!start||start<=now||!location||location.length>500||location.includes('\u0000'))return error(400,'Choose a valid future local time and a location. Avoid times repeated or skipped during a clock change.');
   const n=appt?.revision;
   updated={...appt,id,project_id:d.project,date:d.date,time:d.time,timezone:d.timezone,starts_at:start,location,status:'confirmed',revision:Number.isSafeInteger(n)&&n>0&&n<Number.MAX_SAFE_INTEGER?n+1:1,updated_at:now};
   if(!appt)updated.created_at=now;
  }else{
   if(appt?.status!=='confirmed')return error(409,'Only a confirmed session can be cancelled here.');
   updated={...appt,status:'cancelled',updated_at:now};
  }
  await query(db,"INSERT INTO mm_booking_change(action,project_id,project_record,plan_record,prior_id,prior_record,appointment_id,appointment_json,starts_at,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",d.action,d.project,p.record_json,plan.record_json,old?.id??null,old?.record_json??null,id,JSON.stringify(updated),updated.starts_at??null,crypto.randomUUID(),now).run();
  return reply({ok:true,appointment:publicAppt(updated),notificationsSent:false});
 }catch(err){
  const m=String(err?.message||'');
  if(m.includes('MM_BOOKING_DEPOSIT'))return error(409,'The deposit has not been verified. Leave the session tentative or explicitly record a waived deposit in the project plan.');
  if(m.includes('MM_BOOKING_SLOT'))return error(409,'A different confirmed session already starts at that time.');
  if(m.includes('MM_BOOKING_CHANGED'))return error(409,'The session or project changed. Reload it before retrying.');
  if(m.includes('MM_BOOKING_PAUSED'))return error(503,'Booking changes are paused.');
  return error(503,'The Studio booking service could not be reached.');
 }
}
