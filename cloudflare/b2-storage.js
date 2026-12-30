// Private B2 Native API + atomic D1 upload reservations. No browser receives
// B2 credentials, upload URLs, or authorization tokens.
export const CAP=8000000000,MAX_PART=8388608;
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY=new RegExp('^'+UUID+'/b2-'+UUID+'(?:[.]part-[1-9][0-9]*|[.]preview[.]jpg)?$','i');
const PREFIX=new RegExp('^'+UUID+'/b2-$','i');
const hex=buffer=>Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('');
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const safeKey=s=>typeof s==='string'&&KEY.test(s);
function trusted(value){
 let url;try{url=new URL(value);}catch{fail(502,'Backblaze returned an invalid endpoint.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.endsWith('.backblazeb2.com'))fail(502,'Untrusted Backblaze endpoint.');
 return url;
}
// Native upload URLs use a distinct Backblaze storage-pod hostname. Allow
// that documented host family only for the upload operation, never for
// account authorization or downloads. Keep redirects disabled.
function trustedUpload(value){
 let url;try{url=new URL(value);}catch{fail(502,'Backblaze returned an invalid upload endpoint.');}
 const pod=/^pod-[0-9]+(?:-[0-9]+)*[.]backblaze[.]com$/.test(url.hostname);
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||(!pod&&!url.hostname.endsWith('.backblazeb2.com'))||!/^\/b2api\/v[234]\/b2_upload_file(?:\/|$)/.test(url.pathname))fail(502,'Untrusted Backblaze upload endpoint.');
 return url;
}
const keyId=e=>e.B2_APPLICATION_KEY_ID||e.B2_KEY_ID;
const credentialsConfigured=e=>Boolean(keyId(e)&&e.B2_APPLICATION_KEY&&e.B2_BUCKET_NAME);
function configured(e){
 return Boolean(credentialsConfigured(e)&&e.B2_QUOTA?.prepare);
}
export const b2Configured=configured;
function makeError(r){return Object.assign(new Error(r.status===429?'Backblaze request limit reached. Please try again later.':'Backblaze storage request failed.'),{status:r.status===429?429:502,upstreamStatus:r.status});}
let cachedAuth;
export function createB2(e,fetcher=fetch,{diagnostic=false}={}){
 if(!credentialsConfigured(e)||(!diagnostic&&!configured(e)))fail(503,'Backblaze storage is not configured.');
 let bucketId=e.B2_BUCKET_ID;
 const q=e.B2_QUOTA;
 const first=(sql,...args)=>q.prepare(sql).bind(...args).first();
 const run=(sql,...args)=>q.prepare(sql).bind(...args).run();
 const getRecord=key=>first('SELECT * FROM monse_b2_objects WHERE object_key=?',key);
 async function request(url,options={}){let r;try{r=await fetcher(url,{...options,redirect:'manual'});}catch{fail(502,'Backblaze could not be reached.');}if(r.status>=300&&r.status<400)fail(502,'Unexpected Backblaze redirect.');return r;}
 async function auth(){
  const now=Date.now();
  if(fetcher===fetch&&cachedAuth?.id===keyId(e)&&cachedAuth?.key===e.B2_APPLICATION_KEY&&cachedAuth?.bucket===e.B2_BUCKET_ID&&cachedAuth.name===e.B2_BUCKET_NAME&&cachedAuth.endpoint===e.B2_ENDPOINT&&cachedAuth.expires>now){bucketId=cachedAuth.data.bucketId;return cachedAuth.data;}
  const r=await request('https://api.backblazeb2.com/b2api/v4/b2_authorize_account',{headers:{Authorization:'Basic '+btoa(keyId(e)+':'+e.B2_APPLICATION_KEY)}});
  if(!r.ok)throw Object.assign(makeError(r),{operation:'authorize'});
  const b=await r.json(),s=b.apiInfo?.storageApi,a=s?.allowed;
  if(!s||!b.authorizationToken||!Array.isArray(a?.buckets)||a.buckets.length!==1||!a.buckets[0].id||(e.B2_BUCKET_ID&&a.buckets[0].id!==e.B2_BUCKET_ID)||a.buckets[0].name!==e.B2_BUCKET_NAME||a.namePrefix||!['listBuckets','listFiles','readFiles','writeFiles','deleteFiles'].every(c=>a.capabilities?.includes(c)))fail(503,'Use a standard key restricted to this one dedicated Backblaze bucket.');
  // Never accept a master key or key-management capability.
  if(a.capabilities.some(c=>['writeKeys','deleteKeys','writeBuckets','deleteBuckets'].includes(c)))fail(503,'Backblaze key permissions are too broad.');
  bucketId=a.buckets[0].id;
  if(e.B2_ENDPOINT){const endpoint=String(e.B2_ENDPOINT).trim();const expected=trusted(endpoint.includes('://')?endpoint:'https://'+endpoint);if(expected.origin!==trusted(s.s3ApiUrl).origin||expected.pathname!=='/'||expected.search||expected.hash)fail(503,'Configured S3 endpoint does not match the Backblaze account.');}
  const data={token:b.authorizationToken,api:trusted(s.apiUrl).origin,download:trusted(s.downloadUrl).origin,accountId:b.accountId,bucketId};
  if(fetcher===fetch)cachedAuth={id:keyId(e),key:e.B2_APPLICATION_KEY,bucket:e.B2_BUCKET_ID,name:e.B2_BUCKET_NAME,endpoint:e.B2_ENDPOINT,expires:now+3600000,data};
  return data;
 }
 async function api(name,body,retry=true){
  const a=await auth(),r=await request(a.api+'/b2api/v4/'+name,{method:'POST',headers:{Authorization:a.token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(r.status===401&&retry){cachedAuth=undefined;return api(name,body,false);}
  if(!r.ok)throw Object.assign(makeError(r),{operation:name});return r.json();
 }
 async function verifyBucket(){
  const a=await auth(),data=await api('b2_list_buckets',{accountId:a.accountId,bucketId});
  if(!Array.isArray(data.buckets)||data.buckets.length!==1||data.buckets[0].bucketId!==bucketId||data.buckets[0].bucketName!==e.B2_BUCKET_NAME||data.buckets[0].bucketType!=='allPrivate')fail(503,'Backblaze requires a dedicated private bucket.');
  return data.buckets[0];
 }
 async function ensureScope(){
  if(!q?.prepare)fail(503,'Bind the dedicated B2_QUOTA D1 database before uploading.');
  if(!bucketId)await auth();
  let row=await first('SELECT bucket_id,bucket_name,reserved_bytes FROM monse_b2_scope WHERE id=1');if(row){if(row.bucket_id!==bucketId||row.bucket_name!==e.B2_BUCKET_NAME)fail(503,'Quota ledger is bound to another bucket.');return row;}
  await verifyBucket();
  const existing=await api('b2_list_file_versions',{bucketId,maxFileCount:1});
  if(existing.files?.length||existing.nextFileName)fail(503,'The B2 pilot requires a new empty dedicated bucket. No existing files will be adopted.');
  await run('INSERT OR IGNORE INTO monse_b2_scope(id,bucket_id,bucket_name,reserved_bytes) VALUES(1,?,?,0)',bucketId,e.B2_BUCKET_NAME);
  row=await first('SELECT bucket_id,bucket_name,reserved_bytes FROM monse_b2_scope WHERE id=1');
  if(!row||row.bucket_id!==bucketId||row.bucket_name!==e.B2_BUCKET_NAME)fail(503,'Backblaze quota setup failed.');return row;
 }
 async function versions(key,{native=false}={}){
  if(!safeKey(key))fail(400,'Invalid private object key.');
  await auth();
  let startFileName=key,startFileId,rows=[],pages=0;
  do{
   if(native&&++pages>3)fail(409,'Unexpected Backblaze versions; manual review required.');
   const r=await api('b2_list_file_versions',{bucketId,prefix:key,startFileName,...(startFileId?{startFileId}:{}),maxFileCount:1000});
   if(native&&(!Array.isArray(r.files)||r.files.some(x=>!x||typeof x.fileName!=='string')||(r.nextFileName!=null&&(typeof r.nextFileName!=='string'||typeof r.nextFileId!=='string'))))fail(502,'Backblaze version listing could not be verified.');
   rows.push(...(r.files||[]).filter(x=>x.fileName===key));
   if(rows.length>(native?1:1000))fail(409,'Too many object versions; manual review required.');
   startFileName=r.nextFileName;startFileId=r.nextFileId;
   if(startFileName&&!startFileName.startsWith(key))break;
  }while(startFileName);
  return rows;
 }
 async function recover(row){
  const v=await versions(row.object_key);
  // If a request's outcome is unknown, do not re-upload the same key. Recover
  // only from a single confirmed matching provider version.
  if(v.length===1&&v[0].action==='upload'&&v[0].contentLength===row.bytes&&v[0].contentSha1===row.sha1&&v[0].fileInfo?.monse_sha256===row.sha256){
   await run("UPDATE monse_b2_objects SET state='stored',version_id=?,updated_at=? WHERE object_key=? AND state='reserved'",v[0].fileId,new Date().toISOString(),row.object_key);
   return true;
  }
  return false;
 }
 async function put(key,payload,options){
  if(!safeKey(key)||!payload?.byteLength||payload.byteLength>MAX_PART)fail(413,'Backblaze upload part exceeds 8 MiB.');
  await ensureScope();
  await verifyBucket();
  const bytes=payload.byteLength,sha1=hex(await crypto.subtle.digest('SHA-1',payload)),sha256=hex(options.sha256||await crypto.subtle.digest('SHA-256',payload));
  async function existing(row){
   if(row.bytes!==bytes||row.sha1!==sha1||row.sha256!==sha256)fail(409,'A different file is reserved at this path. Create a new file identifier.');
   if(row.state==='stored')return{key,size:bytes};
   if(row.state==='reserved'&&await recover(row))return{key,size:bytes};
   fail(409,'Earlier upload outcome not yet verified. The bytes remain reserved to prevent duplicate charges. Contact the Studio administrator if it persists.');
  }
  const old=await getRecord(key);if(old)return existing(old);
  // Request the upload endpoint BEFORE reserving. No file is uploaded by this call.
  const u=await api('b2_get_upload_url',{bucketId});
  if(!u.authorizationToken||!u.uploadUrl)fail(502,'Backblaze upload endpoint is unavailable.');
  const target=trustedUpload(u.uploadUrl).href,stamp=new Date().toISOString();
  let reserved;
  // D1 meta.changes may include the scope update made by the quota
  // trigger. RETURNING identifies this request's atomic insert instead.
  try{reserved=await first("INSERT INTO monse_b2_objects(object_key,bytes,sha1,sha256,state,created_at,updated_at) VALUES(?,?,?,?,'reserved',?,?) ON CONFLICT(object_key) DO NOTHING RETURNING object_key",key,bytes,sha1,sha256,stamp,stamp);}
  catch(error){if(String(error?.message).includes('B2_STORAGE_CAP'))fail(413,'8 GB free-tier upload budget reached. Download and remove expired, backed-up media before adding files.');throw error;}
  if(reserved?.object_key!==key){const row=await getRecord(key);if(row)return existing(row);fail(503,'Could not reserve storage capacity. Nothing was uploaded.');}
  // Do not retry provider writes automatically: an ambiguous outcome can create a second billed version.
  const r=await request(target,{method:'POST',headers:{Authorization:u.authorizationToken,'X-Bz-File-Name':encodeURIComponent(key),'X-Bz-Content-Sha1':sha1,'X-Bz-Info-monse_sha256':sha256,'Content-Type':options.httpMetadata?.contentType||'application/octet-stream','Content-Length':String(bytes)},body:payload});
  if(!r.ok){
   const error=makeError(r);error.operation='upload';
   // Report only bounded, predefined failure categories (never provider
   // response text, object names, identifiers, or authorization headers).
   try{const detail=await r.json(),message=String(detail.message||'').toLowerCase();
    if(/content.length|chunked|content length/.test(message))error.providerHint='content-length';
    else if(/sha.?1|checksum|digest/.test(message))error.providerHint='checksum';
    else if(/file.name|filename|file name/.test(message))error.providerHint='file-name';
    else if(/encryption|server.side encryption/.test(message))error.providerHint='encryption';
    else if(['bad_request','unauthorized','bad_auth_token','expired_auth_token','cap_exceeded','storage_cap_exceeded','service_unavailable'].includes(detail.code))error.providerHint=detail.code;
   }catch{}
   throw error;
  }
  const file=await r.json();if(file.fileName!==key||file.contentLength!==bytes||file.contentSha1!==sha1||file.fileInfo?.monse_sha256!==sha256||!file.fileId)fail(502,'Backblaze upload could not be verified. The bytes remain reserved.');
  await run("UPDATE monse_b2_objects SET state='stored',version_id=?,updated_at=? WHERE object_key=? AND state='reserved'",file.fileId,new Date().toISOString(),key);
  return {key,size:bytes};
 }
 async function get(key){
  if(!safeKey(key))fail(400,'Invalid private object key.');
  // The bucket is never made public. All media is streamed via Cloudflare
  // after the outer gallery authorization and payment gates pass.
  let a=await auth(),url=a.download+'/file/'+encodeURIComponent(e.B2_BUCKET_NAME)+'/'+key.split('/').map(encodeURIComponent).join('/');
  let r=await request(url,{headers:{Authorization:a.token},cache:'no-store'});
  if(r.status===401){cachedAuth=undefined;a=await auth();url=a.download+'/file/'+encodeURIComponent(e.B2_BUCKET_NAME)+'/'+key.split('/').map(encodeURIComponent).join('/');r=await request(url,{headers:{Authorization:a.token},cache:'no-store'});}
  if(r.status===404)return null;if(!r.ok)throw makeError(r);
  const size=Number(r.headers.get('Content-Length'));if(!Number.isSafeInteger(size)||size<1||size>MAX_PART)fail(502,'Backblaze returned an invalid object size.');
  return {body:r.body,size,httpMetadata:{contentType:r.headers.get('Content-Type')||'application/octet-stream'}};
 }
 async function list({prefix,limit=1000,cursor}){
  if(!PREFIX.test(prefix)||cursor&&!cursor.startsWith(prefix))fail(400,'Invalid private listing prefix.');
  await auth();
  const r=await api('b2_list_file_names',{bucketId,prefix,maxFileCount:Math.min(1000,limit),...(cursor?{startFileName:cursor}:{})});
  return{objects:(r.files||[]).filter(f=>f.action==='upload'&&safeKey(f.fileName)&&f.fileName.startsWith(prefix)).map(f=>({key:f.fileName,size:f.contentLength})),truncated:Boolean(r.nextFileName),cursor:r.nextFileName||undefined};
 }
 async function remove(keys){
  await ensureScope();
  for(const key of keys){
   if(!safeKey(key))fail(400,'Invalid private object key.');
   let row=await getRecord(key);
   // Refuse deletion of an ambiguous, in-flight upload before it is recovered.
   if(row?.state==='reserved'){if(!await recover(row))fail(409,'An upload is still unresolved; storage remains reserved.');row=await getRecord(key);}
   if(!row){if((await versions(key)).length)fail(409,'Untracked B2 object. Manual storage audit required.');continue;}
   await run("UPDATE monse_b2_objects SET state='deleting',updated_at=? WHERE object_key=? AND state IN ('stored','deleting')",new Date().toISOString(),key);
   for(const v of await versions(key))await api('b2_delete_file_version',{fileName:key,fileId:v.fileId});
   if((await versions(key)).length)fail(502,'Object deletion could not be verified; quota is retained.');
   await run("DELETE FROM monse_b2_objects WHERE object_key=? AND state='deleting'",key);
  }
 }
 // Native retention is stricter than manual removal. It deletes only a single
 // matching and tracked immutable upload, never an unexpected extra version.
 async function purgeNativePart(key,lease){
  if(typeof lease!=='function'||!safeKey(key)||key.endsWith('.preview.jpg'))fail(400,'Invalid native object key.');
  const leased=()=>{if(!lease())fail(503,'Native cleanup lease expired.');};
  leased();
  await ensureScope();
  let row=await getRecord(key),observed=await versions(key,{native:true});
  if(!row){
   if(observed.length)fail(409,'Untracked Backblaze object; manual review required.');
   return;
  }
  const matching=v=>v?.action==='upload'&&v.contentLength===row.bytes&&v.contentSha1===row.sha1&&v.fileInfo?.monse_sha256===row.sha256;
  if(row.state==='reserved'){
   if(observed.length!==1||!matching(observed[0])||!observed[0].fileId)fail(409,'Unresolved upload reservation; manual review required.');
   leased();
   await run("UPDATE monse_b2_objects SET state='stored',version_id=?,updated_at=? WHERE object_key=? AND state='reserved'",observed[0].fileId,new Date().toISOString(),key);
   row=await getRecord(key);
   if(!row)fail(503,'Object ledger changed. Try again.');
  }
  if(!['stored','deleting'].includes(row.state)||!row.version_id||observed.length&&(!matching(observed[0])||observed[0].fileId!==row.version_id))fail(409,'Unexpected Backblaze version; manual review required.');
  leased();
  await run("UPDATE monse_b2_objects SET state='deleting',updated_at=? WHERE object_key=? AND state IN ('stored','deleting') AND version_id=?",new Date().toISOString(),key,row.version_id);
  if(observed.length){
   leased();
   await api('b2_delete_file_version',{fileName:key,fileId:row.version_id});
   observed=await versions(key,{native:true});
  }
  if(observed.length)fail(502,'Object deletion could not be verified; quota is retained.');
  leased();
  await run("DELETE FROM monse_b2_objects WHERE object_key=? AND state='deleting' AND version_id=?",key,row.version_id);
 }
 async function budget(){
  const row=await ensureScope(),reserved=Number(row.reserved_bytes);return{used:reserved,limit:CAP,remaining:Math.max(0,CAP-reserved)};
 }
 return{put,get,list,delete:remove,purgeNativePart,budget,verifyBucket};
}

// An owner-triggered synthetic test; never touches customer objects or enables routing.
export async function testB2Connection(e,fetcher=fetch){
 const result={connected:false,privateBucket:false,encrypted:null,quotaReady:false,uploaded:false,downloaded:false,deleted:false,routing:e.DELIVERY_B2_ROUTING==='true',writesEnabled:e.DELIVERY_B2_WRITES==='true',galleryConfigured:Boolean(configured(e)&&e.SUPABASE_SERVICE_ROLE_KEY&&typeof e.DELIVERY_SIGNING_SECRET==='string'&&e.DELIVERY_SIGNING_SECRET.length>=32)};
 if(!credentialsConfigured(e))return {...result,message:'Missing Backblaze key ID, application key or bucket name in production settings.'};
 let store;
 try{
  store=createB2(e,fetcher,{diagnostic:true});const bucket=await store.verifyBucket();
  result.connected=true;result.privateBucket=true;
  const encryption=bucket.defaultServerSideEncryption;const mode=encryption?.value?.mode??encryption?.mode;result.encrypted=mode?mode==='SSE-B2':null;
 }catch(error){return {...result,message:[401,403].includes(error.upstreamStatus)?(error.operation==='authorize'?'Backblaze authorization rejected the key ID or application key. Check the encrypted Cloudflare values.':'Backblaze accepted authorization but denied the restricted bucket operation. Check the key’s listBuckets permission; keep the key restricted to this bucket.'):error.status===503?error.message:'Could not verify the private bucket. Check the key permissions, endpoint and Backblaze service.'};}
 if(!e.B2_QUOTA?.prepare)return {...result,message:'Private bucket verified. Bind and initialize the dedicated B2_QUOTA D1 database to test uploads safely.'};
 try{
  const schema=await e.B2_QUOTA.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('monse_b2_reserve_guard','monse_b2_reserve','monse_b2_release','monse_b2_immutable_reservation')").all();
  if(schema.results?.length!==4)return {...result,message:'Private bucket verified. The quota database is missing its four required safety triggers.'};
  const budget=await store.budget();result.quotaReady=true;result.budget=budget;
 }catch{return {...result,message:'Private bucket verified, but the quota ledger could not be initialized or matched. No test file was uploaded.'};}
 const key=crypto.randomUUID()+'/b2-'+crypto.randomUUID(),payload=new TextEncoder().encode('Monse Media private storage connection test').buffer;
 if(result.budget.remaining<payload.byteLength)return {...result,message:'Private bucket verified, but the 8 GB reservation budget is full. No test file was uploaded.'};
 try{
  await store.put(key,payload,{});result.uploaded=true;
  const object=await store.get(key);
  if(!object||object.size!==payload.byteLength)throw Error('Read mismatch');
  const bytes=new Uint8Array(await new Response(object.body).arrayBuffer());
  result.downloaded=bytes.length===payload.byteLength&&bytes.every((b,i)=>b===new Uint8Array(payload)[i]);
 }catch(error){/* Fixed diagnostic categories only, never provider text or tokens. */result.failedStage=result.uploaded?'download':'upload';if(Number.isInteger(error.upstreamStatus)&&error.upstreamStatus>=400&&error.upstreamStatus<=599)result.providerStatus=error.upstreamStatus;if(error.providerHint)result.providerHint=error.providerHint;else if(error.message==='Backblaze could not be reached.')result.providerHint='network';else if(error.message==='Backblaze upload could not be verified. The bytes remain reserved.')result.providerHint='verification';}
 finally{
  try{await store.delete([key]);result.deleted=true;result.budget=await store.budget();}catch{/* An ambiguous write remains reserved; never reclaim bytes by guessing. */}
 }
 return {...result,message:result.uploaded&&result.downloaded&&result.deleted?'Private Backblaze upload, byte-for-byte download and cleanup verified. Gallery routing flags are unchanged.':result.deleted?('Private bucket verified, but the '+(result.failedStage||'download verification')+' test failed'+(result.providerStatus?' (provider HTTP '+result.providerStatus+')':'')+'. No test object remains.'):('Test incomplete; '+(result.failedStage||'download verification')+' failed'+(result.providerStatus?' (provider HTTP '+result.providerStatus+')':'')+(result.providerHint?' ['+result.providerHint+']':'')+'. Cleanup could not be confirmed. The reservation is retained for safety. Review the quota ledger before retrying.')};
}
