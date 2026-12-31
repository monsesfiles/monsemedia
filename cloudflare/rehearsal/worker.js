// Disposable real-provider retention rehearsal. NEVER deploy with real client data.
import retention from '../b2-retention-worker.js';
import {createB2} from '../b2-storage.js';
const PRE_EXPIRY_WINDOW_MS=15*60*1000;
const PURPOSE='monse-retention-test-20261230',BUCKET='monse-media-retention-test-20261230';
const id=n=>'aeeeeeee-0000-4000-8000-'+String(n).padStart(12,'0');
const account=id(1),project=id(2),gallery=id(3),file=id(4),controlGallery=id(5),controlFile=id(6);
const object=(g,f)=>g+'/b2-'+f;
const target=object(gallery,file),control=object(controlGallery,controlFile);
const payload=new TextEncoder().encode('Monse Media synthetic retention rehearsal only');
const db=(env,sql,...args)=>env.CLIENT_RECORDS_DB.prepare(sql).bind(...args);
const first=(e,s,...a)=>db(e,s,...a).first(),run=(e,s,...a)=>db(e,s,...a).run();
const must=(b,msg)=>{if(!b)throw Error(msg)};
async function guard(e){
 if(e.REHEARSAL_ENABLED!=='true'||e.B2_BUCKET_NAME!==BUCKET)return false;
 const r=await first(e,'SELECT purpose FROM mm_rehearsal_guard WHERE id=1');
 const q=await e.B2_QUOTA.prepare('SELECT purpose FROM mm_rehearsal_guard WHERE id=1').bind().first();
 return r?.purpose===PURPOSE&&q?.purpose===PURPOSE;
}
async function status(e,state,detail){await run(e,'INSERT INTO mm_rehearsal_result VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,checked_at=excluded.checked_at,detail=excluded.detail',state,Date.now(),detail);}
async function exact(store,key){const o=await store.get(key);if(!o)return false;const b=new Uint8Array(await new Response(o.body).arrayBuffer());return b.length===payload.length&&b.every((v,i)=>v===payload[i]);}
async function tick(controller,e){
 if(!await guard(e))return;
 const readProof=()=>first(e,'SELECT status,checked_at,detail FROM mm_rehearsal_result WHERE id=1');
 const saved=await readProof();
 if(['verified','fresh-fixture-required'].includes(saved?.status))return;
 const store=createB2(e);await store.verifyBucket();
 const job=await first(e,'SELECT * FROM mm_b2_retention WHERE gallery_id=?',gallery);
 if(!job){
  await run(e,"INSERT OR IGNORE INTO mm_client_migration VALUES('isolated-rehearsal','verified',?,'{}')",new Date().toISOString());
  await run(e,"INSERT OR IGNORE INTO mm_accounts(id,email,first_name,last_name,verified_at) VALUES(?,?,?,?,?)",account,'synthetic-retention@invalid.test','Synthetic','Fixture',new Date().toISOString());
  for(const [kind,i,record] of [['projects',project,{id:project,account_id:account,contract_text:'Synthetic agreement',signed_at:'synthetic',signature_contract_text:'Synthetic agreement'}],['project_production',project,{project_id:project,total_cents:100,stage:'ready'}],['project_payment_records',id(7),{project_id:project,kind:'payment',amount_cents:100}]])await run(e,'INSERT OR IGNORE INTO mm_records(kind,id,owner_id,record_json) VALUES(?,?,?,?)',kind,i,account,JSON.stringify(record));
  for(const [g,f,seq] of [[gallery,file,2],[controlGallery,controlFile,3]]){
   await run(e,"INSERT OR IGNORE INTO mm_b2_galleries(id,sequence,account_id,project_id,title) VALUES(?,?,?,?,?)",g,seq,account,project,'Synthetic test only');
   const state=await first(e,'SELECT state FROM mm_b2_galleries WHERE id=?',g);
   if(state.state==='draft')await run(e,"INSERT OR IGNORE INTO mm_b2_files(id,gallery_id,filename,mime,bytes,parts) VALUES(?,?,?,'application/octet-stream',?,1)",f,g,'test.bin',payload.length);
   await store.put(object(g,f),payload.buffer,{httpMetadata:{contentType:'application/octet-stream'}});
   must(await exact(store,object(g,f)),'byte-verification');
  }
  // Test-only fixture: a synthetic publication whose 72-hour window ends
  // 15 minutes from now, allowing multiple scheduled observations before cleanup.
  await run(e,"UPDATE mm_b2_galleries SET state='checking' WHERE id=? AND state='draft'",gallery);
  await run(e,"UPDATE mm_b2_galleries SET state='published',guest_hash=?,expires_at=? WHERE id=? AND state='checking'",'a'.repeat(64),Date.now()+PRE_EXPIRY_WINDOW_MS,gallery);
  await status(e,'waiting-for-expiry','Synthetic upload and byte-for-byte read verified; awaiting scheduled expiration.');
 }
 const armed=await first(e,'SELECT * FROM mm_b2_retention WHERE gallery_id=?',gallery);
 must(armed,'fixture-not-armed');
 // Capture B2 evidence before invoking retention, and never infer it from an
 // observation that finishes at or after the immutable deadline.
 if(!armed.completed_at&&Date.now()<armed.due_at&&saved?.status!=='pre-expiry-verified'){
  const intact=await exact(store,target)&&await exact(store,control);
  const observedAt=Date.now();
  if(observedAt<armed.due_at){
   must(intact,'pre-expiry-original-mismatch');
   await status(e,'pre-expiry-verified',JSON.stringify({preExpiryObservedAt:observedAt,dueAt:armed.due_at}));
  }
 }
 let work;
 await retention.scheduled(controller,{...e,DELIVERY_B2_D1_RETENTION:'true'},{waitUntil:p=>work=p});
 await work;
 const current=await first(e,'SELECT * FROM mm_b2_retention WHERE gallery_id=?',gallery);
 if(!current?.completed_at)return;
 // Replays are safe even if the invocation died after the control deletion.
 must(!await store.get(target),'expired-object-present');
 const deletedObservedAt=Date.now();
 const record=await readProof();
 const proof=record?.status;
 let times={};
 try{times=JSON.parse(record?.detail)||{};}catch{}
 if(!['pre-expiry-verified','control-verified'].includes(proof)||
    !Number.isSafeInteger(times.preExpiryObservedAt)||times.preExpiryObservedAt>=current.due_at||
    times.dueAt!==current.due_at||times.preExpiryObservedAt<=0){
  await status(e,'fresh-fixture-required',JSON.stringify({dueAt:current.due_at,deletedObservedAt,reason:'No valid pre-expiry observation. Reseed the isolated fixture; this run cannot pass.'}));
  return;
 }
 let controlObservedAt;
 const controlObject=await store.get(control);
 if(controlObject){
  must(await exact(store,control),'control-mismatch');
  controlObservedAt=Date.now();
  await status(e,'control-verified',JSON.stringify({...times,deletedObservedAt,controlObservedAt}));
  await store.delete([control]);
 }else must(proof==='control-verified','control-object-missing-without-proof');
 must(!await store.get(control),'control-cleanup');
 must((await store.budget()).used===0,'quota-not-released');
 must((await first(e,'SELECT count(*) n FROM mm_records')).n===3,'records-not-preserved');
 must((await first(e,"SELECT json_extract(record_json,'$.signature_contract_text') AS text FROM mm_records WHERE kind='projects' AND id=?",project)).text==='Synthetic agreement','contract-not-preserved');
 must((await first(e,'SELECT count(*) n FROM mm_b2_files')).n===2,'file-metadata-not-preserved');
 must((await first(e,'SELECT checked_at FROM mm_b2_retention_worker_status WHERE id=1'))?.checked_at>0,'no-real-tick');
 await status(e,'verified',JSON.stringify({...times,deletedObservedAt:times.deletedObservedAt??deletedObservedAt,controlObservedAt:times.controlObservedAt??controlObservedAt,verifiedAt:Date.now(),recordsPreserved:true,quotaReleased:true}));
}
// Only predefined categories and numeric status codes; never provider bodies,
// tokens, secrets, database values, endpoint URLs or arbitrary error messages.
function diagnostic(error){
 const categories={
  'Backblaze storage is not configured.':'configuration-missing',
  'Use a standard key restricted to this one dedicated Backblaze bucket.':'key-scope-or-capabilities',
  'Backblaze key permissions are too broad.':'key-too-broad',
  'Configured S3 endpoint does not match the Backblaze account.':'endpoint-mismatch',
  'Backblaze requires a dedicated private bucket.':'bucket-not-private-or-not-matching',
  'Backblaze could not be reached.':'provider-network',
  'Quota ledger is bound to another bucket.':'quota-scope-mismatch',
  'The B2 pilot requires a new empty dedicated bucket. No existing files will be adopted.':'quota-not-empty',
  'Backblaze quota setup failed.':'quota-initialization',
  'Unexpected Backblaze redirect.':'provider-redirect',
  'Backblaze returned an invalid endpoint.':'provider-endpoint',
  'Untrusted Backblaze endpoint.':'provider-endpoint',
  'Untrusted Backblaze upload endpoint.':'upload-endpoint',
  'Backblaze storage request failed.':'provider-request',
  'Backblaze request limit reached. Please try again later.':'provider-rate-limit',
  'Backblaze upload could not be verified. The bytes remain reserved.':'upload-verification',
  'An upload is still unresolved; storage remains reserved.':'upload-unresolved',
  'byte-verification':'byte-verification',
  'fixture-not-armed':'fixture-not-armed',
  'pre-expiry-original-mismatch':'pre-expiry-original-mismatch',
  'expired-object-present':'expired-object-present',
  'control-mismatch':'control-mismatch',
  'control-object-missing-without-proof':'control-object-missing-without-proof',
  'control-cleanup':'control-cleanup',
  'quota-not-released':'quota-not-released',
  'records-not-preserved':'records-not-preserved',
  'contract-not-preserved':'contract-not-preserved',
  'file-metadata-not-preserved':'file-metadata-not-preserved',
  'no-real-tick':'no-real-tick'
 };
 const category=Object.hasOwn(categories,error?.message)?categories[error.message]:
  typeof error?.message==='string'&&error.message.startsWith('D1_ERROR')?'database-error':'unexpected-error';
 const operation=['authorize','b2_list_buckets','b2_list_file_versions','b2_get_upload_url','upload','b2_delete_file_version'].includes(error?.operation)?error.operation:'unknown';
 const status=Number.isInteger(error?.upstreamStatus)&&error.upstreamStatus>=400&&error.upstreamStatus<=599?error.upstreamStatus:null;
 return {category,operation,providerStatus:status};
}
export default {scheduled(controller,e,ctx){ctx.waitUntil(tick(controller,e).catch(async(error)=>{try{if(await guard(e)&&!['pre-expiry-verified','control-verified','verified','fresh-fixture-required'].includes((await first(e,'SELECT status FROM mm_rehearsal_result WHERE id=1'))?.status))await status(e,'retry-required',JSON.stringify(diagnostic(error)));}catch{}console.error('isolated retention rehearsal incomplete',diagnostic(error));}));}};
