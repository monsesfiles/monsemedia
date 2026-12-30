import {ownerSession} from './studio-auth.js';
import {paymentCutoverVerified} from './payment-cutover.js';

// Staging core. Do not wire the legacy Studio controls to this handler until
// appointments and notification/reminder ownership have been reconciled.
const origin='https://monsemedia.pages.dev';
const idOK=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(status,message)=>reply({error:message},status);
async function json(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const stream=r.body?.getReader();if(!stream)return null;
 try{
  let bytes=0;const parts=[];
  while(true){const {done,value}=await stream.read();if(done)break;bytes+=value.length;if(bytes>5000){await stream.cancel();return null;}parts.push(value);}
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

async function cancelSession(db,d){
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
 const [result]=await db.batch([session,plan,reminders]);
 if(result.meta?.changes!==1)return error(409,'That confirmed session changed or is no longer available. Reload before trying again.');
 return reply({ok:true,status:'session_cancelled',revision});
}

export async function studioBookings({request:r,env:e}){
 const u=new URL(r.url);
 if(u.origin!==origin||r.headers.get('Origin')!==origin||r.headers.get('Sec-Fetch-Site')==='cross-site')return error(403,'Invalid request origin.');
 if(r.method!=='POST')return error(405,'Method not allowed.');
 try{
  if(!await ownerSession(e,r))return error(401,'Sign in to Studio first.');
  const db=e.CLIENT_RECORDS_DB;
  if(e.STUDIO_D1_BOOKING_WRITES!=='true'||e.STUDIO_D1_LEDGER_WRITES!=='true'||!db?.batch)
   return error(503,'Cloudflare booking writes are off.');
  const prepare=(s,...a)=>db.prepare(s).bind(...a);
  if(!await prepare("SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1").first()||
     !await paymentCutoverVerified(db))return error(503,'Client records and the payment ledger are not verified.');
  if(!await prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='mm_one_appointment_per_project'").first())
   return error(503,'Appointment records have not been reconciled.');
  const d=await json(r);
  if(!d||!idOK(d.project)||d.confirm!==true)return error(400,'Confirm the intended project and action.');
  if(d.action==='cancel-session')return await cancelSession(db,d);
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
   `,id,JSON.stringify(value),id,d.project,d.expected_revision,d.expected_revision);
  const plan=prepare(`
   UPDATE mm_records SET record_json=json_set(record_json,'$.stage','booked','$.updated_at',?,'$.ledger_revision',?)
   WHERE kind='project_production' AND id=?
     AND json_extract(record_json,'$.stage') IN ('inquiry','quoted','deposit_pending')
     AND EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
       AND json_extract(a.record_json,'$.project_id')=? AND json_extract(a.record_json,'$.revision')=?)
   `,updated_at,revision,d.project,d.project,revision);
  const [result]=await db.batch([write,plan]);
  if(result.meta?.changes!==1)return error(409,'The project changed, cannot be scheduled, or does not have a verified deposit. Reload before retrying.');
  const row=await prepare("SELECT id FROM mm_records WHERE kind='appointments' AND json_extract(record_json,'$.project_id')=?",d.project).first();
  return reply({ok:true,id:row?.id??id,revision});
 }catch{return error(503,'Studio booking could not be reached. Reload before retrying.');}
}
