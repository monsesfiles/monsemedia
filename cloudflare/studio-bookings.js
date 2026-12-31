import {reminderPlanStatements} from './booking-reminder-plan.js';
import {ownerSession} from './studio-auth.js';
import {paymentCutoverVerified} from './payment-cutover.js';
import {guestReaderEnabled} from './studio-service-invite.js';

// Owner booking authority is independent of the legacy browser session.
const origin='https://monsemedia.pages.dev';
const idOK=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(status,message)=>reply({error:message},status);
async function json(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const stream=r.body?.getReader();if(!stream)return null;
 try{
  let bytes=0;const parts=[];
  while(true){const {done,value}=await stream.read();if(done)break;bytes+=value.length;if(bytes>20000){await stream.cancel();return null;}parts.push(value);}
  return JSON.parse(await new Blob(parts).text());
 }catch{return null;}finally{stream.releaseLock();}
}

function validSlot(d){
 if(typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||
    typeof d.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)||
    typeof d.starts_at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\.000Z$/.test(d.starts_at)||
    typeof d.timezone!=='string'||d.timezone.length>80||
    typeof d.location!=='string'||!d.location.trim()||d.location.trim().length>500||/[\x00-\x1f\x7f]/.test(d.location))return false;
 const date=new Date(d.starts_at);
 if(!Number.isFinite(date.valueOf())||date.toISOString()!==d.starts_at||date.valueOf()<=Date.now())return false;
 try{
  const f=new Intl.DateTimeFormat('en-US',{timeZone:d.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const p=Object.fromEntries(f.formatToParts(date).map(x=>[x.type,x.value]));
  // Reject nonexistent local times and an instant that doesn't match the owner's selected time zone.
  return d.date===p.year+'-'+p.month+'-'+p.day && d.time===p.hour+':'+p.minute;
 }catch{return false;}
}

const SERVICES=['Photography','Videography','Graphic Design','Website'];
const METHODS=['cash','check','cash_app','paypal','zelle','chime','onepay','other'];
const cents=n=>Number.isInteger(n)&&n>=0&&n<=100000000;
const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max;
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const INVITE_TTL=7*86400000;

// Mirrors public.studio_start_service. Records money already received; never charges.
async function createService(db,d){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date());
 const realDay=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().startsWith(v);
 if(!text(d.name,1,120)||!/^\+[1-9]\d{7,14}$/.test(d.phone)||
   typeof d.email!=='string'||d.email.length>254||(d.email!==''&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))||
   !SERVICES.includes(d.service)||!text(d.category,1,100)||!text(d.scope,0,5000)||!text(d.note??'',0,1000)||
   !(d.event_date===null||realDay(d.event_date))||
   !cents(d.total_cents)||!cents(d.deposit_cents)||!cents(d.paid_cents)||d.deposit_cents>d.total_cents||d.paid_cents>d.total_cents)
  return error(400,'Check service details and payment amounts.');
 if(d.paid_cents>0&&(d.payment_confirmed!==true||!METHODS.includes(d.method)||!realDay(d.received_on)||d.received_on>today))
  return error(400,'Confirm the payment method and received date.');
 const q=(sql,...a)=>db.prepare(sql).bind(...a);
 const at=new Date().toISOString(),revision=crypto.randomUUID();
 // A retry counts as the same save only if every detail matches, money included.
 const paid=d.paid_cents>0;
 const fingerprint=await sha(JSON.stringify([d.name.trim(),d.phone,d.email.trim().toLowerCase(),d.service,d.category.trim(),d.scope,(d.note??'').trim(),
  d.event_date,d.total_cents,d.deposit_cents,d.paid_cents,paid?d.method:null,paid?d.received_on:null]));
 const project={create_fingerprint:fingerprint,id:d.project,account_id:null,name:d.name.trim(),email:d.email.trim().toLowerCase(),service:d.service,event_type:d.category.trim(),
  event_date:d.event_date,message:d.scope,status:'pending',published:false,portfolio_permission:'pending',inquiry_origin:'studio',native_contract_origin:'cloudflare-agreement-v1',created_at:at,create_revision:revision};
 // Every later row is inserted only if this request created the project, so a retry adds nothing.
 const child=(kind,id,value)=>q(`INSERT INTO mm_records(kind,id,owner_id,record_json) SELECT ?,?,NULL,?
  WHERE EXISTS(SELECT 1 FROM mm_records WHERE kind='projects' AND id=? AND json_extract(record_json,'$.create_revision')=?)`,
  kind,id,JSON.stringify(value),d.project,revision);
 const writes=[
  q("INSERT INTO mm_records(kind,id,owner_id,record_json) VALUES('projects',?,NULL,?) ON CONFLICT(kind,id) DO NOTHING",d.project,JSON.stringify(project)),
  child('project_production',d.project,{project_id:d.project,stage:'quoted',total_cents:d.total_cents,deposit_cents:d.deposit_cents,client_visible:false,ledger_revision:revision,updated_at:at}),
  child('studio_service_contacts',d.project,{project_id:d.project,phone:d.phone,private_note:(d.note??'').trim()||null,token_hash:null,expires_at:null})];
 if(d.paid_cents>0){const id=crypto.randomUUID();writes.push(child('project_payment_records',id,
  {id,project_id:d.project,kind:'payment',amount_cents:d.paid_cents,method:d.method,received_on:d.received_on,voided_at:null,created_at:at}));}
 const [created]=await db.batch(writes);
 if(created.meta?.changes===1)return reply({ok:true,id:d.project},201);
 const old=await q("SELECT json_extract(record_json,'$.create_fingerprint') AS fingerprint FROM mm_records WHERE kind='projects' AND id=?",d.project).first();
 return old?.fingerprint===fingerprint?reply({ok:true,id:d.project,already_saved:true})
  :error(409,'This service was already saved with different details. Reload and check it before changing payments.');
}

// Mirrors public.studio_cancel_booking in 'inquiry' mode. Payment history is kept.
async function cancelInquiry(db,d){
 const q=(sql,...a)=>db.prepare(sql).bind(...a);
 const at=new Date().toISOString(),revision=crypto.randomUUID();
 const project=q(`UPDATE mm_records SET record_json=json_set(record_json,'$.status','cancelled','$.cancel_revision',?,'$.updated_at',?)
  WHERE kind='projects' AND id=? AND json_extract(record_json,'$.status') IN ('pending','more_info','approved')
  AND json_extract(record_json,'$.signed_at') IS NULL AND json_extract(record_json,'$.signature_contract_text') IS NULL
  AND COALESCE(json_extract(record_json,'$.published'),0)=0
  AND NOT EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments' AND json_extract(a.record_json,'$.project_id')=?
   AND json_extract(a.record_json,'$.status')<>'cancelled')`,revision,at,d.project,d.project);
 const mine=`EXISTS(SELECT 1 FROM mm_records p WHERE p.kind='projects' AND p.id=? AND json_extract(p.record_json,'$.cancel_revision')=?)`;
 const plan=q(`UPDATE mm_records SET record_json=json_set(record_json,'$.stage','cancelled','$.updated_at',?,'$.ledger_revision',?)
  WHERE kind='project_production' AND id=? AND ${mine}`,at,revision,d.project,d.project,revision);
 const invite=q(`UPDATE mm_records SET record_json=json_set(record_json,'$.token_hash',json('null'),'$.expires_at',json('null'))
  WHERE kind='studio_service_contacts' AND id=? AND ${mine}`,d.project,d.project,revision);
 const [result]=await db.batch([project,plan,invite]);
 if(result.meta?.changes===1)return reply({ok:true,status:'inquiry_cancelled'});
 const now=await q("SELECT json_extract(record_json,'$.status') AS status FROM mm_records WHERE kind='projects' AND id=?",d.project).first();
 return now?.status==='cancelled'?reply({ok:true,status:'inquiry_cancelled'}):error(409,'Only open unsigned inquiries without a confirmed session can be cancelled here.');
}

// Creates or revokes a 7-day guest link. Returns the token once; sends nothing.
async function invitation(db,d,revoke){
 const token=revoke?null:hex(crypto.getRandomValues(new Uint8Array(32)));
 const expires=revoke?null:new Date(Date.now()+INVITE_TTL).toISOString();
 const result=await db.prepare(`UPDATE mm_records SET record_json=json_set(record_json,'$.token_hash',?,'$.expires_at',?)
  WHERE kind='studio_service_contacts' AND id=? AND (?=1 OR EXISTS(SELECT 1 FROM mm_records p WHERE p.kind='projects' AND p.id=?
   AND json_extract(p.record_json,'$.status')<>'cancelled'))`)
  .bind(token&&await sha(token),expires,d.project,revoke?1:0,d.project).run();
 if(result.meta?.changes!==1)return error(409,'That service cannot be invited. Reload and check it.');
 return reply(revoke?{ok:true}:{ok:true,token,expires_at:expires});
}

async function cancelSession(db,d,reminderPlanning){
 if(typeof d.expected_revision!=='string'||!d.expected_revision||d.expected_revision.length>80)
  return error(400,'Reload and explicitly confirm the session to cancel.');
 const q=(sql,...args)=>db.prepare(sql).bind(...args);
 const at=new Date().toISOString(), revision=crypto.randomUUID();
 const session=q(`
  UPDATE mm_records SET record_json=json_set(record_json,'$.status','cancelled','$.revision',?,'$.updated_at',?)
  WHERE kind='appointments' AND json_extract(record_json,'$.project_id')=?
    AND COALESCE(CAST(json_extract(record_json,'$.revision') AS TEXT),'legacy')=?
    AND json_extract(record_json,'$.status')='confirmed'
    AND EXISTS(SELECT 1 FROM mm_records p WHERE p.kind='projects' AND p.id=? AND p.owner_id IS mm_records.owner_id)
  `,revision,at,d.project,d.expected_revision,d.project);
 const plan=q(`
  UPDATE mm_records SET record_json=json_set(record_json,'$.stage','quoted','$.updated_at',?,'$.ledger_revision',?)
  WHERE kind='project_production' AND id=? AND json_extract(record_json,'$.stage')='booked'
    AND EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
     AND json_extract(a.record_json,'$.project_id')=? AND json_extract(a.record_json,'$.revision')=?)
  `,at,revision,d.project,d.project,revision);
 const reminders=q(`
  UPDATE mm_records SET record_json=json_set(record_json,'$.status','cancelled','$.updated_at',?)
  WHERE kind='email_reminders' AND json_extract(record_json,'$.status')='pending'
    AND EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
     AND a.id=json_extract(mm_records.record_json,'$.appointment_id')
     AND json_extract(a.record_json,'$.project_id')=? AND json_extract(a.record_json,'$.revision')=?)
  `,at,d.project,revision);
 const nativePlan=reminderPlanning?reminderPlanStatements(db,d.project,revision,'cancelled',null,at):[];
 const [result]=await db.batch([session,plan,reminders,...nativePlan]);
 if(result.meta?.changes!==1)return error(409,'That confirmed session changed or is no longer available. Reload before trying again.');
 return reply({ok:true,status:'session_cancelled',revision});
}

export async function bookingAuthority(e){
 const db=e.CLIENT_RECORDS_DB, configured=e.STUDIO_D1_BOOKING_AUTHORITY;
 if(configured!==undefined&&!['legacy','native','paused'].includes(configured))return 'paused';
 if(!db?.prepare)return 'paused';
 try{
  const marker=await db.prepare("SELECT batch FROM mm_client_migration WHERE batch='booking-authority-v1' AND state='verified'").bind().first();
  const requested=Boolean(marker)||configured==='native'||configured==='paused'||e.STUDIO_D1_BOOKING_WRITES==='true';
  if(!requested)return 'legacy';
  if(!marker||configured==='legacy'||configured==='paused'||e.STUDIO_D1_BOOKING_WRITES!=='true'||e.STUDIO_D1_LEDGER_WRITES!=='true'||!db.batch||
    !await paymentCutoverVerified(db)||
    !await db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='mm_one_appointment_per_project'").bind().first())return 'paused';
  return 'native';
 }catch{return 'paused';}
}
function publicProject(p){
 return {id:p.id,name:p.name||'',email:p.email||'',service:p.service||'',event_type:p.event_type||'',event_date:p.event_date||null,status:p.status||'',created_at:p.created_at||'',inquiry_origin:p.inquiry_origin||''};
}
async function ownerList(db){
 const rows=(await db.prepare(`SELECT p.id,p.record_json,c.record_json AS contact,a.record_json AS appointment
 FROM mm_records p
 LEFT JOIN mm_records c ON c.kind='studio_service_contacts' AND c.id=p.id
 LEFT JOIN mm_records a ON a.kind='appointments' AND json_extract(a.record_json,'$.project_id')=p.id
 WHERE p.kind='projects' ORDER BY json_extract(p.record_json,'$.created_at') DESC,p.id LIMIT 251`).bind().all()).results;
 if(rows.length>250)return error(409,'More than 250 projects need an owner migration review.');
 const projects=[],contacts=[];
 for(const row of rows){
  const p=publicProject({...JSON.parse(row.record_json),id:row.id});
  if(row.appointment){
   const a=JSON.parse(row.appointment);
   p.appointment={date:a.date,time:a.time,timezone:a.timezone,location:a.location,status:a.status,revision:String(a.revision??'legacy')};
  }
  projects.push(p);
  if(row.contact){
   const c=JSON.parse(row.contact);
   contacts.push({project_id:row.id,phone:c.phone,expires_at:c.expires_at??null});
  }
 }
 return reply({ok:true,projects,contacts});
}

async function isolatedPreview(e,u){
 if(u.protocol!=='https:'||u.origin!==e.STUDIO_D1_BOOKING_PREVIEW_ORIGIN||!e.CLIENT_RECORDS_DB?.prepare)return false;
 try{return !!await e.CLIENT_RECORDS_DB.prepare("SELECT batch FROM mm_client_migration WHERE batch='booking-rehearsal-isolated-v1' AND state='verified'").bind().first();}
 catch{return false;}
}
export async function studioBookings({request:r,env:e}){
 const u=new URL(r.url);
 if(r.headers.get('Sec-Fetch-Site')==='cross-site'||(u.origin!==origin&&!await isolatedPreview(e,u)))return error(403,'Invalid request origin.');
 if(r.method==='GET')return reply({ok:true,mode:await bookingAuthority(e)});
 if(r.method!=='POST')return error(405,'Method not allowed.');
 if(r.headers.get('Origin')!==u.origin)return error(403,'Invalid request origin.');
 try{
  if(!await ownerSession(e,r))return error(401,'Sign in to Studio first.');
  const db=e.CLIENT_RECORDS_DB;
  if(await bookingAuthority(e)!=='native')return error(503,'Cloudflare booking writes are off or paused pending verification.');
  const prepare=(s,...a)=>db.prepare(s).bind(...a);
  const d=await json(r);
  if(d?.action==='owner-list')return ownerList(db);
  if(!d||!idOK(d.project)||d.confirm!==true)return error(400,'Confirm the intended project and action.');
  if(d.action==='create-service')return await createService(db,d);
  if(d.action==='cancel-inquiry')return await cancelInquiry(db,d);
  if(d.action==='invite')return e.STUDIO_D1_GUEST_INVITES==='true'&&guestReaderEnabled(e,u)&&u.origin===e.STUDIO_D1_GUEST_SERVICE_ORIGIN?await invitation(db,d,false):error(503,'Native service invitations are paused until the guest reader is available on this site.');
  if(d.action==='revoke-invite')return await invitation(db,d,true);
  const reminderPlanning=e.STUDIO_D1_BOOKING_REMINDER_PLAN==='true';
  if(d.action==='cancel-session')return await cancelSession(db,d,reminderPlanning);
  if(d.action!=='schedule'||
     !(d.expected_revision===null||typeof d.expected_revision==='string'&&d.expected_revision.length>0&&d.expected_revision.length<=80)||
     !validSlot(d))return error(400,'Confirm a valid project, date, time zone and location.');
  const revision=crypto.randomUUID(), id=crypto.randomUUID(), updated_at=new Date().toISOString();
  const value={id,project_id:d.project,date:d.date,time:d.time,timezone:d.timezone,location:d.location.trim(),starts_at:d.starts_at,status:'confirmed',revision,updated_at};
  // The deposit, record revision, and status are read inside the write statement.
  // D1 batch rolls back both statements on failure; the stage advances only for this revision.
  const write=prepare(`
   INSERT INTO mm_records(kind,id,owner_id,record_json)
   SELECT 'appointments',COALESCE(a.id,?),p.owner_id,
          json_set(?, '$.id',COALESCE(a.id,?))
   FROM mm_records p
   JOIN mm_records plan ON plan.kind='project_production' AND plan.id=p.id
   LEFT JOIN mm_records a ON a.kind='appointments' AND json_extract(a.record_json,'$.project_id')=p.id
   WHERE p.kind='projects' AND p.id=?
     AND json_extract(p.record_json,'$.status') IN ('pending','more_info','approved','signed')
     AND ((a.id IS NULL AND ? IS NULL) OR
          (a.id IS NOT NULL AND COALESCE(CAST(json_extract(a.record_json,'$.revision') AS TEXT),'legacy')=?
           AND json_extract(a.record_json,'$.status') IN ('confirmed','cancelled')))
     AND NOT EXISTS (SELECT 1 FROM mm_records other
      WHERE other.kind='appointments' AND json_extract(other.record_json,'$.project_id')<>p.id AND json_extract(other.record_json,'$.status')='confirmed'
        AND julianday(json_extract(other.record_json,'$.starts_at'))=julianday(json_extract(?, '$.starts_at')))
     AND json_extract(plan.record_json,'$.stage') IN ('inquiry','quoted','deposit_pending','booked')
     AND json_type(plan.record_json,'$.deposit_cents')='integer'
     AND json_extract(plan.record_json,'$.deposit_cents') BETWEEN 0 AND 100000000
     AND NOT EXISTS (SELECT 1 FROM mm_records r
       WHERE r.kind='project_payment_records' AND json_extract(r.record_json,'$.project_id')=p.id
         AND json_extract(r.record_json,'$.voided_at') IS NULL
         AND (COALESCE(json_type(r.record_json,'$.amount_cents'),'')<>'integer'
              OR json_extract(r.record_json,'$.amount_cents') NOT BETWEEN 1 AND 100000000
              OR COALESCE(json_extract(r.record_json,'$.kind'),'') NOT IN ('payment','refund')))
     AND COALESCE((SELECT SUM(CASE json_extract(r.record_json,'$.kind') WHEN 'payment' THEN json_extract(r.record_json,'$.amount_cents') ELSE -json_extract(r.record_json,'$.amount_cents') END)
       FROM mm_records r WHERE r.kind='project_payment_records' AND json_extract(r.record_json,'$.project_id')=p.id
         AND json_extract(r.record_json,'$.voided_at') IS NULL),0)>=json_extract(plan.record_json,'$.deposit_cents')
   ON CONFLICT(kind,id) DO UPDATE SET record_json=excluded.record_json
   WHERE mm_records.owner_id IS excluded.owner_id
   `,id,JSON.stringify(value),id,d.project,d.expected_revision,d.expected_revision,JSON.stringify(value));
  const plan=prepare(`
   UPDATE mm_records SET record_json=json_set(record_json,'$.stage','booked','$.updated_at',?,'$.ledger_revision',?)
   WHERE kind='project_production' AND id=?
     AND json_extract(record_json,'$.stage') IN ('inquiry','quoted','deposit_pending')
     AND EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
       AND json_extract(a.record_json,'$.project_id')=? AND json_extract(a.record_json,'$.revision')=?)
   `,updated_at,revision,d.project,d.project,revision);
  const oldReminders=prepare(`
   UPDATE mm_records SET record_json=json_set(record_json,'$.status','cancelled','$.updated_at',?)
   WHERE kind='email_reminders' AND json_extract(record_json,'$.status')='pending'
    AND COALESCE(CAST(json_extract(record_json,'$.appointment_revision') AS TEXT),'')<>?
    AND EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
     AND a.id=json_extract(mm_records.record_json,'$.appointment_id')
     AND json_extract(a.record_json,'$.project_id')=? AND json_extract(a.record_json,'$.revision')=?)
  `,updated_at,revision,d.project,revision);
  const nativePlan=reminderPlanning?reminderPlanStatements(db,d.project,revision,'confirmed',value,updated_at):[];
  const [result]=await db.batch([write,plan,oldReminders,...nativePlan]);
  if(result.meta?.changes!==1)return error(409,'The project changed, cannot be scheduled, or does not have a verified deposit. Reload before retrying.');
  const row=await prepare("SELECT id FROM mm_records WHERE kind='appointments' AND json_extract(record_json,'$.project_id')=?",d.project).first();
  return reply({ok:true,id:row?.id??id,revision});
 }catch{return error(503,'Studio booking could not be reached. Reload before retrying.');}
}
