/* Scheduled worker only. No web endpoint accepts object paths or deletion times. */
import {createB2,b2Configured} from './b2-storage.js';
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const WINDOW=72*3600000, LEASE=2*60000, MAX_PER_RUN=4, MAX_DELAY=24*3600000;
const db=(e,s,...args)=>e.CLIENT_RECORDS_DB.prepare(s).bind(...args);
const first=(e,s,...args)=>db(e,s,...args).first();
const run=(e,s,...args)=>db(e,s,...args).run();
const error=(code)=>Object.assign(new Error(code),{retention:code});
const active=e=>e.DELIVERY_B2_D1_RETENTION==='true'&&e.CLIENT_RECORDS_DB?.prepare&&b2Configured(e);
export async function processDueDeliveryMedia(e,{clock=Date.now,bucket=createB2}={}){
 if(!active(e))return {active:false,completed:0,removed:0,retrying:0};
 const verified=await first(e,"SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1");
 if(!verified)return {active:false,completed:0,removed:0,retrying:0};
 // A heartbeat must prove a working restricted provider connection even when
 // there are no due jobs. Mere presence of encrypted settings is insufficient.
 const storage=bucket(e);
 await storage.verifyBucket();
 const stats={active:true,completed:0,removed:0,retrying:0};
 const started=clock(),lease=crypto.randomUUID();
 let job=await first(e,`UPDATE mm_b2_retention SET lease_token=?,lease_until=?
  WHERE gallery_id=(SELECT j.gallery_id FROM mm_b2_retention j JOIN mm_b2_galleries g ON g.id=j.gallery_id
  WHERE j.completed_at IS NULL AND j.due_at<=? AND j.next_attempt_at<=?
  AND (j.lease_until IS NULL OR j.lease_until<=?)
  AND (g.state='revoked' OR (g.state='published' AND g.expires_at=j.due_at))
  ORDER BY j.next_attempt_at,j.due_at,j.gallery_id LIMIT 1)
  RETURNING *`,lease,started+LEASE,started,started,started);
 if(!job)return stats;
 try{
  if(!ID.test(job.gallery_id)||job.due_at-job.published_at!==WINDOW||job.due_at>started)throw error('media-verify');
  for(let i=0;i<MAX_PER_RUN;i++){
   const now=clock();
   // Keep the cursor check and provenance check local to every exact deletion.
   // A late invocation may replay a previously successful B2 deletion, which
   // is verified as absent and costs no additional state changes.
   if(!await first(e,`SELECT j.gallery_id FROM mm_b2_retention j JOIN mm_b2_galleries g ON g.id=j.gallery_id
   WHERE j.gallery_id=? AND j.lease_token=? AND j.lease_until>? AND j.completed_at IS NULL
   AND j.due_at<=? AND (g.state='revoked' OR (g.state='published' AND g.expires_at=j.due_at))`,job.gallery_id,lease,now,now))return stats;
   const row=await first(e,'SELECT id,gallery_id,parts FROM mm_b2_files WHERE gallery_id=? AND id>? ORDER BY id LIMIT 1',job.gallery_id,job.after_file_id);
   if(!row){
    const done=await run(e,`UPDATE mm_b2_retention SET completed_at=?,lease_token=NULL,lease_until=NULL,last_error=NULL
      WHERE gallery_id=? AND lease_token=? AND lease_until>? AND completed_at IS NULL`,now,job.gallery_id,lease,now);
    if(done.meta.changes===1)stats.completed++;
    return stats;
   }
   if(row.gallery_id!==job.gallery_id||!ID.test(row.id)||!Number.isInteger(row.parts)||row.parts<1||row.parts>1024||job.next_part<1||job.next_part>row.parts)throw error('media-verify');
   // Source is the immutable native registry only, never a user-supplied path,
   // provider prefix, old bucket listing, imported object name or photo count.
   const key=row.gallery_id+'/b2-'+row.id+(row.parts===1?'':'.part-'+job.next_part);
   await storage.purgeNativePart(key,()=>clock()<job.lease_until);
   const after=job.next_part===row.parts?row.id:job.after_file_id;
   const part=job.next_part===row.parts?1:job.next_part+1;
   const saved=await run(e,`UPDATE mm_b2_retention SET after_file_id=?,next_part=?,attempts=0,last_error=NULL
     WHERE gallery_id=? AND lease_token=? AND lease_until>? AND completed_at IS NULL`,after,part,job.gallery_id,lease,clock());
   if(saved.meta.changes!==1)return stats;
   job={...job,after_file_id:after,next_part:part,attempts:0};stats.removed++;
  }
  await run(e,`UPDATE mm_b2_retention SET next_attempt_at=?,lease_token=NULL,lease_until=NULL
   WHERE gallery_id=? AND lease_token=? AND lease_until>? AND completed_at IS NULL`,clock(),job.gallery_id,lease,clock());
 }catch(err){
  const now=clock(),delay=Math.min(MAX_DELAY,5*60000*2**Math.min(8,job.attempts));
  const retry=await run(e,`UPDATE mm_b2_retention SET attempts=attempts+1,next_attempt_at=?,lease_token=NULL,lease_until=NULL,last_error=?
   WHERE gallery_id=? AND lease_token=? AND lease_until>? AND completed_at IS NULL`,now+delay,err.retention==='media-verify'||err.status===409?'media-verify':'provider-retry',job.gallery_id,lease,now);
  if(retry.meta.changes===1)stats.retrying++;
 }
 return stats;
}
export default {
 async scheduled(_controller,e,ctx){
  ctx.waitUntil(processDueDeliveryMedia(e).then(async result=>{
   if(result.active)await run(e,'INSERT INTO mm_b2_retention_worker_status(id,checked_at) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET checked_at=MAX(checked_at,excluded.checked_at)',Date.now());
   if(result.active&&(result.removed||result.completed||result.retrying))console.info('native-gallery-retention',result);
  }).catch(()=>console.error('native-gallery-retention unavailable')));
 }
};
