const HOUR=3600000,DAY=24*HOUR;
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);

function localMorning(start,zone){
 try{
  const f=new Intl.DateTimeFormat('en-US',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const local=t=>{
   const p=Object.fromEntries(f.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
   return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute;
  };
  const nominal=Date.parse(local(start).slice(0,10)+'T08:00:00Z');
  if(!Number.isFinite(nominal))return null;
  const offsets=new Set([-36,-24,-12,0,12,24,36].map(h=>{
   const t=nominal+h*HOUR;return Date.parse(local(t)+':00Z')-t;
  }));
  const candidates=[...offsets].map(offset=>nominal-offset).filter(t=>Date.parse(local(t)+':00Z')===nominal);
  return candidates.length===1?candidates[0]:null;
 }catch{return null;}
}

export function reminderWindows(appointment,bookedAt){
 const start=Date.parse(appointment?.starts_at),now=Date.parse(bookedAt);
 if(!Number.isFinite(start)||!Number.isFinite(now)||start<=now||typeof appointment.timezone!=='string')return [];
 const morning=localMorning(start,appointment.timezone);
 const week=start-7*DAY,day=start-DAY;
 // The installed legacy scheduler uses elapsed 7/1-day offsets and local 8 a.m.
 // Stage only future windows to avoid replaying an in-flight legacy reminder.
 return [
  {kind:'week',due_at:week,expires_at:Math.min(week+DAY,day)},
  {kind:'day',due_at:day,expires_at:Math.min(day+12*HOUR,start)},
  ...(morning!==null&&morning<start?[{kind:'morning',due_at:morning,expires_at:start}]:[])
 ].filter(x=>x.due_at>=now);
}

// Return statements for the SAME booking transaction. The current revision check
// means a stale booking attempt cannot modify the remainder of the plan.
export function reminderPlanStatements(db,project,revision,status,appointment,now){
 const condition=`EXISTS(SELECT 1 FROM mm_records a WHERE a.kind='appointments'
 AND a.id=mm_booking_reminder_plan.appointment_id AND json_extract(a.record_json,'$.project_id')=?
 AND json_extract(a.record_json,'$.revision')=? AND json_extract(a.record_json,'$.status')=?)`;
 const cancel=q(db,`UPDATE mm_booking_reminder_plan SET state='cancelled'
 WHERE state='planned' AND appointment_revision<>? AND ${condition}`,revision,project,revision,status);
 if(status!=='confirmed')return [cancel];
 const windows=reminderWindows(appointment,now);
 return [cancel,...windows.map(w=>q(db,`INSERT INTO mm_booking_reminder_plan(appointment_id,appointment_revision,kind,due_at,expires_at)
  SELECT id,?,?,?,? FROM mm_records a WHERE a.kind='appointments' AND json_extract(a.record_json,'$.project_id')=?
  AND json_extract(a.record_json,'$.revision')=? AND json_extract(a.record_json,'$.status')='confirmed'
  ON CONFLICT(appointment_id,appointment_revision,kind) DO NOTHING`,
  revision,w.kind,w.due_at,w.expires_at,project,revision))];
}

// Planner-only verification aid. No addresses, appointment details, or provider
// calls. A future dispatcher must re-check these conditions immediately before
// claiming/sending, in addition to checking durable delivery history.
export async function dueReminderPlan(db,at=Date.now(),limit=50){
 if(!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid reminder plan range.');
 const result=await q(db,`SELECT r.appointment_id,r.appointment_revision,r.kind,r.due_at,r.expires_at
 FROM mm_booking_reminder_plan r
 JOIN mm_records a ON a.kind='appointments' AND a.id=r.appointment_id
 JOIN mm_records p ON p.kind='projects' AND p.id=json_extract(a.record_json,'$.project_id') AND p.owner_id=a.owner_id
 JOIN mm_accounts c ON c.id=p.owner_id AND c.verified_at IS NOT NULL AND length(c.verified_at)>0 AND c.disabled=0
 JOIN mm_records e ON e.kind='email_preferences' AND e.id=c.id AND e.owner_id=c.id
 WHERE r.state='planned' AND r.due_at<=? AND r.expires_at>?
 AND json_extract(a.record_json,'$.status')='confirmed'
 AND CAST(json_extract(a.record_json,'$.revision') AS TEXT)=r.appointment_revision
 AND json_extract(p.record_json,'$.status') IN ('pending','more_info','approved','signed')
 AND json_type(e.record_json,CASE r.kind WHEN 'week' THEN '$.week_before' WHEN 'day' THEN '$.day_before' ELSE '$.morning_of' END)='true'
 ORDER BY r.due_at,r.appointment_id,r.kind LIMIT ?`,at,at,limit).all();
 return result.results;
}
