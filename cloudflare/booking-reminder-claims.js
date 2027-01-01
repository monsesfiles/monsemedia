// Staging only: durable appointment reminder claim with no route, timer or sender.
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const KINDS=new Set(['week','day','morning']);
const TERMINAL=new Set(['sent','unknown','skipped']);
const query=(db,sql,...args)=>db.prepare(sql).bind(...args);
const valid=(r,t)=>Boolean(UUID.test(r?.appointment_id??'') && typeof r.appointment_revision==='string' &&
 r.appointment_revision.length>0 && r.appointment_revision.length<=128 && KINDS.has(r.kind) &&
 Number.isSafeInteger(t) && t>0);

const eligible=`FROM mm_booking_reminder_plan r
 JOIN mm_records a ON a.kind='appointments' AND a.id=r.appointment_id
 JOIN mm_records p ON p.kind='projects' AND p.id=json_extract(a.record_json,'$.project_id') AND p.owner_id=a.owner_id
 JOIN mm_accounts c ON c.id=p.owner_id AND c.verified_at IS NOT NULL AND length(c.verified_at)>0 AND c.disabled=0
 JOIN mm_records e ON e.kind='email_preferences' AND e.id=c.id AND e.owner_id=c.id
 JOIN mm_booking_reminder_cutover g ON g.id=1
 WHERE r.appointment_id=? AND r.appointment_revision=? AND r.kind=?
 AND r.state='planned' AND r.due_at>g.not_before AND r.due_at<=? AND r.expires_at>?
 AND json_extract(a.record_json,'$.status')='confirmed'
 AND CAST(json_extract(a.record_json,'$.revision') AS TEXT)=r.appointment_revision
 AND json_extract(p.record_json,'$.status') IN ('pending','more_info','approved','signed')
 AND json_type(e.record_json,CASE r.kind WHEN 'week' THEN '$.week_before' WHEN 'day' THEN '$.day_before' ELSE '$.morning_of' END)='true'`;

export async function claimBookingReminder(env,row,at=Date.now()){
 if(env?.STUDIO_D1_BOOKING_REMINDER_DISPATCH!=='true' || !env.CLIENT_RECORDS_DB || !valid(row,at))return null;
 const db=env.CLIENT_RECORDS_DB,id=crypto.randomUUID();
 // One SQL write checks eligibility and wins the durable unique key. All states,
 // including unknown or a crash leaving claimed, block another automatic send.
 return await query(db,`INSERT INTO mm_booking_reminder_claims
  (appointment_id,appointment_revision,kind,claim_id,claimed_at,state)
  SELECT r.appointment_id,r.appointment_revision,r.kind,?,?,'claimed' ${eligible}
  ON CONFLICT(appointment_id,appointment_revision,kind) DO NOTHING
  RETURNING claim_id`,id,at,row.appointment_id,row.appointment_revision,row.kind,at,at).first() ?? null;
}

export async function bookingReminderStillEligible(env,row,claimId,at=Date.now()){
 if(env?.STUDIO_D1_BOOKING_REMINDER_DISPATCH!=='true' || !env.CLIENT_RECORDS_DB ||
   !valid(row,at) || !UUID.test(claimId??''))return false;
 const result=await query(env.CLIENT_RECORDS_DB,`SELECT 1 AS eligible ${eligible}
  AND EXISTS(SELECT 1 FROM mm_booking_reminder_claims cl WHERE cl.appointment_id=r.appointment_id
   AND cl.appointment_revision=r.appointment_revision AND cl.kind=r.kind
   AND cl.claim_id=? AND cl.state='claimed' AND cl.claimed_at<=?)`,
  row.appointment_id,row.appointment_revision,row.kind,at,at,claimId,at).first();
 return result?.eligible===1;
}

export async function finalizeBookingReminder(db,claimId,state){
 if(!db || !UUID.test(claimId??'') || !TERMINAL.has(state))return false;
 const result=await query(db,`UPDATE mm_booking_reminder_claims SET state=?
  WHERE claim_id=? AND state='claimed' RETURNING state`,state,claimId).first();
 return result?.state===state;
}
