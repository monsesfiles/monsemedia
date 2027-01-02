/* Client authentication and recovered private records on Cloudflare D1.
   No browser-supplied role, email match, legacy token or identifier grants access. */
import {ownerSession} from './studio-auth.js';
import {paymentCutoverVerified,projectLedgerWritable,isNativeLedgerProject,NATIVE_LEDGER_ORIGIN} from './payment-cutover.js';
const COOKIE='__Host-monse_client', TTL=8*3600000, WINDOW=10*60000;
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const eq=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const db=(e,sql,...args)=>e.CLIENT_RECORDS_DB.prepare(sql).bind(...args);
const one=(e,sql,...args)=>db(e,sql,...args).first();
const all=async(e,sql,...args)=>(await db(e,sql,...args).all()).results;
const run=(e,sql,...args)=>db(e,sql,...args).run();
const reply=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',...headers}});
const cookie=(t='',age=0)=>COOKIE+'='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
const token=r=>{const v=(r.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));return v.length===1&&/^[a-f0-9]{64}$/.test(v[0].slice(COOKIE.length+1))?v[0].slice(COOKIE.length+1):null;};
const normEmail=v=>typeof v==='string'&&v.length<=254?v.trim().toLowerCase():'';
const emailOK=v=>/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const nowISO=()=>new Date().toISOString();
const nativeOrigin='cloudflare-agreement-v1';
const termsFields=['quote','duration','deliverables','turnaround','cancellation','usage_rights'];
const agreementEditable=p=>p.native_contract_origin===nativeOrigin&&!p.signed_at&&!p.signature_contract_text&&['pending','more_info','approved'].includes(p.status);
function checkedText(v,max,label,required=true){
 if(typeof v!=='string'||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)||required&&!v.trim())fail(400,'Check '+label+'.');
 return v.trim();
}
const contractLink=id=>'/client.html?project='+encodeURIComponent(id)+'#contractSection';
const parse=x=>x?JSON.parse(x.record_json):null;
const profile=a=>({id:a.id,account_id:a.id,email:a.email,first_name:a.first_name,last_name:a.last_name,preferred_language:a.preferred_language,emailVerified:!!a.verified_at,emailChangePending:false});
// Legacy credentials are uniformly random keys. Chosen passwords use a separately versioned, salted and peppered KDF.
const accessKeyOK=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const accessKeyHash=(key,salt)=>sha('monse-client-access-v1:'+salt+':'+key);
const stablePepper=v=>typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v);
async function keyed(pepper, purpose, value) {
 const key=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return crypto.subtle.sign('HMAC',key,enc.encode(purpose+value));
}
const chosenPasswordOK=v=>typeof v==='string'&&v.length<=128&&Array.from(v).length>=12&&enc.encode(v).length<=512&&!/[\x00-\x1f\x7f]/.test(v)&&!!v.trim();
async function chosenPasswordHash(password,salt,pepper){
 const secret=await keyed(pepper,'monse-client-password-v1:',password);
 const key=await crypto.subtle.importKey('raw',secret,'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256);
 return 'pbkdf2-v1:'+hex(bits);
}
async function validPassword(e,value,a){
 if(a?.password_hash?.startsWith('pbkdf2-v1:')||(!a?.password_hash&&stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER))){
  if(!stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER))return false;
  const valid=chosenPasswordOK(value),candidate=await chosenPasswordHash(valid?value:'',a?.password_salt||'0'.repeat(64),e.STUDIO_CLIENT_PASSWORD_PEPPER);
  return valid&&eq(candidate,a?.password_hash);
 }
 const valid=accessKeyOK(value),candidate=await accessKeyHash(valid?value:'',a?.password_salt||'0'.repeat(64));
 return valid&&eq(candidate,a?.password_hash);
}

async function rate(e,r,action,email=''){
 const bucket=Math.floor(Date.now()/WINDOW),ip=r.headers.get('CF-Connecting-IP')||'unknown';
 for(const [scope,limit] of [[action+':ip:'+await sha(ip),8],[action+':email:'+await sha(email),8],[action+':global',50]]){
  const a=await one(e,'INSERT INTO mm_client_attempts(scope,bucket,attempts) VALUES(?,?,1) ON CONFLICT(scope,bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<? RETURNING attempts',scope,bucket,limit);
  if(!a)fail(429,'Too many attempts. Please try again in ten minutes.');
 }
 await run(e,'DELETE FROM mm_client_attempts WHERE (scope,bucket) IN (SELECT scope,bucket FROM mm_client_attempts WHERE bucket<? LIMIT 80)',bucket-2);
}
async function body(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))fail(415,'Expected JSON.');
 const reader=r.body?.getReader();if(!reader)fail(400,'Expected details.');
 let parts=[],length=0;try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>65536){await reader.cancel();fail(413,'Request too large.');}parts.push(value);}}finally{reader.releaseLock();}
 const b=new Uint8Array(length);let n=0;for(const p of parts){b.set(p,n);n+=p.length;}try{return JSON.parse(new TextDecoder().decode(b));}catch{fail(400,'Invalid request.');}
}
async function session(e,r,verified=true){
 const t=token(r);if(!t)return null;
 return one(e,'SELECT a.* FROM mm_client_sessions s JOIN mm_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.auth_version=s.auth_version AND a.disabled=0 AND a.password_hash IS NOT NULL AND (?=0 OR a.verified_at IS NOT NULL)',await sha(t),Date.now(),verified?1:0);
}
export {session as clientSession};
async function issue(e,r,a,passkeyId=null){
 const t=random(),prev=token(r);
 if(prev)await run(e,'DELETE FROM mm_client_sessions WHERE token_hash=?',await sha(prev));
 await run(e,'DELETE FROM mm_client_sessions WHERE token_hash IN(SELECT token_hash FROM mm_client_sessions WHERE expires_at<=? LIMIT 100)',Date.now());
 const saved=await run(e,'INSERT INTO mm_client_sessions(token_hash,account_id,auth_version,expires_at) SELECT ?,id,auth_version,? FROM mm_accounts WHERE id=? AND auth_version=? AND disabled=0'+(passkeyId?' AND verified_at IS NOT NULL AND EXISTS(SELECT 1 FROM mm_client_passkeys k WHERE k.id=? AND k.account_id=mm_accounts.id AND k.auth_version=mm_accounts.auth_version)':''),await sha(t),Date.now()+TTL,a.id,a.auth_version,...(passkeyId?[passkeyId]:[]));
 if(saved.meta.changes!==1)fail(401,'Sign in again.');
 return reply({ok:true,authenticated:true},200,{'Set-Cookie':cookie(t,TTL/1000)});
}
async function rec(e,kind,id){return parse(await one(e,'SELECT record_json FROM mm_records WHERE kind=? AND id=?',kind,id));}
async function related(e,kind,key,id){return (await all(e,'SELECT record_json FROM mm_records WHERE kind=? AND json_extract(record_json,?)=?',kind,'$.'+key,id)).map(parse);}
async function owned(e,id,a){if(!uuid(id))fail(404,'Project unavailable.');const p=parse(await one(e,"SELECT record_json FROM mm_records WHERE kind='projects' AND id=? AND owner_id=?",id,a.id));if(!p)fail(404,'Project unavailable.');return p;}
async function prefs(e,a){return await rec(e,'email_preferences',a.id)||{week_before:false,day_before:false,morning_of:false};}
async function put(e,kind,id,owner,x){return run(e,'INSERT INTO mm_records(kind,id,owner_id,record_json) VALUES(?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET record_json=excluded.record_json WHERE mm_records.owner_id=excluded.owner_id',kind,id,owner,JSON.stringify(x));}
// Existing imported drafts live in mm_records; all writes are scoped by the verified session.
const draftFields={service:80,event_type:100,event_date:10,event_date_end:10,event_time:20,timezone:100,event_location:200,event_address:300,message:5000,pinterest:2048};
const draftWhere="kind='client_booking_drafts' AND id=? AND owner_id=?";
const draftVersion="COALESCE(json_extract(record_json,'$.version'),'legacy:' || COALESCE(json_extract(record_json,'$.revision'),1))";
async function bookingDraft(e,a,method,data){
 if(data.account!==a.id)fail(401,'Sign in again to use your saved draft.');
 if(method==='GET'){
  const row=await one(e,`SELECT record_json,${draftVersion} AS version FROM mm_records WHERE ${draftWhere}`,a.id,a.id);
  if(!row)return {draft:null};
  const record=parse(row),payload={};
  for(const [k,n] of Object.entries(draftFields))payload[k]=typeof record.payload?.[k]==='string'?record.payload[k].slice(0,n):'';
  return {draft:{payload,version:row.version,legacyReferences:Array.isArray(record.references_list)&&record.references_list.length>0}};
 }
 const expected=data.version;
 if(!(expected===null||uuid(expected)||typeof expected==='string'&&/^legacy:[0-9]{1,16}$/.test(expected)))fail(400,'Reload the saved draft.');
 if(method==='DELETE'){
  if(expected===null)fail(400,'Reload the saved draft.');
  // Never discard a legacy draft still linked to media this backend cannot clean up.
  const x=await run(e,`DELETE FROM mm_records WHERE ${draftWhere} AND ${draftVersion}=? AND COALESCE(json_array_length(record_json,'$.references_list'),0)=0`,a.id,a.id,expected);
  if(x.meta.changes!==1)fail(409,'This draft changed elsewhere or has legacy inspiration photos. Reload before discarding.');
  return {ok:true};
 }
 if(method!=='PUT')fail(405,'Method not allowed.');
 if(!data.payload||Array.isArray(data.payload)||typeof data.payload!=='object')fail(400,'Check your draft details.');
 const payload={};
 for(const [k,n] of Object.entries(draftFields)){
  const v=data.payload[k]??'';
  if(typeof v!=='string'||v.length>n)fail(400,'One of your draft fields is too long or invalid.');
  payload[k]=v;
 }
 const version=crypto.randomUUID(),updated=nowISO();
 const x=expected===null
   ?await run(e,"INSERT INTO mm_records(kind,id,owner_id,record_json) VALUES('client_booking_drafts',?,?,?) ON CONFLICT(kind,id) DO NOTHING",a.id,a.id,JSON.stringify({account_id:a.id,payload,references_list:[],version,updated_at:updated}))
   :await run(e,`UPDATE mm_records SET record_json=json_set(record_json,'$.payload',json(?),'$.version',?,'$.updated_at',?) WHERE ${draftWhere} AND ${draftVersion}=?`,JSON.stringify(payload),version,updated,a.id,a.id,expected);
 if(x.meta.changes!==1)fail(409,'This draft was changed on another device. Refresh before editing.');
 return {ok:true,version,updated_at:updated};
}
// Only an uncommitted, new inquiry may be cancelled here. Signed agreements, bookings,
// payment records and recovered projects require owner review rather than destructive edits.
const cancelBlockSQL="NOT EXISTS(SELECT 1 FROM mm_records q WHERE (q.kind='project_production' AND q.id=mm_records.id) OR (q.kind IN ('appointments','project_payment_records','delivery_galleries','service_requests') AND json_extract(q.record_json,'$.project_id')=mm_records.id))";
const cancellable=p=>isNativeLedgerProject(p)&&['pending','more_info'].includes(p.status)&&!p.contract_text&&!p.signed_at&&!p.signature_contract_text&&!p.owner_signed_at;
async function cancellationAvailable(e,p){
 if(!cancellable(p))return false;
 return !!await one(e,"SELECT 1 AS allowed FROM mm_records WHERE kind='projects' AND id=? AND "+cancelBlockSQL,p.id);
}
async function cancelInquiry(e,id,actor,a=null){
 if(!uuid(id))fail(404,'Project unavailable.');
 const row=await one(e,"SELECT owner_id,record_json FROM mm_records WHERE kind='projects' AND id=?"+(a?' AND owner_id=?':''),id,...(a?[a.id]:[]));
 if(!row)fail(404,'Project unavailable.');
 const p=parse(row);
 if(!cancellable(p))fail(409,'Only uncommitted inquiries can be cancelled online. Contact Monse for an agreement, payment or session change.');
 const auth=a?" AND owner_id=? AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND auth_version=? AND disabled=0 AND verified_at IS NOT NULL)":'';
 const result=await run(e,"UPDATE mm_records SET record_json=json_set(record_json,'$.status','cancelled','$.cancelled_at',?,'$.cancelled_by',?) WHERE kind='projects' AND id=? AND record_json=? AND "+cancelBlockSQL+auth,nowISO(),actor,id,row.record_json,...(a?[a.id,a.id,a.auth_version]:[]));
 if(result.meta.changes!==1)fail(409,'This inquiry has changed or has related records. Refresh and contact Monse for help.');
 return {ok:true,result:'inquiry_cancelled'};
}
async function clientRequest(e,r,a,d){
 const path=d.path, method=d.method, data=d.data||{};
 // A newly registered, unverified address never grants access to migrated or owner-assigned records.
 if(!a.verified_at&&!['/session','/dashboard','/settings','/profile','/password','/deletion-request'].includes(path))fail(403,'Your email must be verified by Monse before private projects or bookings can be accessed.');
 if(path==='/dashboard'&&method==='GET'&&!a.verified_at)return {ok:true,authenticated:true,profile:profile(a),upcoming:[],past:[],requests:[],bookingDraft:null,email_preferences:{week_before:false,day_before:false,morning_of:false},capabilities:{emailReminders:false,sessionDetails:false},storageRecovery:true,verificationPending:true};
 if(path==='/password'&&method==='POST'){
  await rate(e,r,'password',a.email);
  if(!stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER))fail(503,'Password changes are temporarily unavailable.');
  if(!chosenPasswordOK(data.new_password)||data.new_password===data.current_password)fail(400,'Choose a different password with 12–128 characters.');
  if(!await validPassword(e,data.current_password,a))fail(400,'Incorrect current password.');
  const salt=random(),hash=await chosenPasswordHash(data.new_password,salt,e.STUDIO_CLIENT_PASSWORD_PEPPER);
  const result=await e.CLIENT_RECORDS_DB.batch([db(e,'UPDATE mm_accounts SET password_salt=?,password_hash=?,auth_version=auth_version+1 WHERE id=? AND auth_version=? AND disabled=0',salt,hash,a.id,a.auth_version),db(e,'DELETE FROM mm_client_invites WHERE account_id=? AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND password_hash=?)',a.id,a.id,hash)]);
  if(result[0].meta.changes!==1)fail(409,'Account changed. Sign in again.');
  return {ok:true};
 }
 if(path==='/booking-draft')return bookingDraft(e,a,method,data);
 if(path==='/session'&&method==='GET')return {ok:true,authenticated:true,profile:profile(a)};
 if(path==='/dashboard'&&method==='GET'){
  const rows=(await all(e,"SELECT record_json FROM mm_records WHERE kind='projects' AND owner_id=? ORDER BY json_extract(record_json,'$.created_at') DESC",a.id)).map(parse);
  const upcoming=[],past=[],requests=[];
  for(const p of rows){const appointment=(await related(e,'appointments','project_id',p.id))[0]||null;const item={...p,published:false,appointment,fileCount:0,coverUrl:null};if(appointment?.status==='confirmed'&&Date.parse(appointment.starts_at)>Date.now())upcoming.push(item);else if(appointment?.status==='completed'||p.status==='delivered')past.push(item);else requests.push(item);}
  return {ok:true,authenticated:true,profile:profile(a),upcoming,past,requests,bookingDraft:await one(e,`SELECT json_extract(record_json,'$.updated_at') AS updated_at FROM mm_records WHERE ${draftWhere}`,a.id,a.id),email_preferences:await prefs(e,a),capabilities:{emailReminders:false,sessionDetails:true},storageRecovery:true};
 }
 if(path==='/settings'&&method==='GET')return {authenticated:true,profile:profile(a),email_preferences:a.verified_at?await prefs(e,a):{week_before:false,day_before:false,morning_of:false},deletionPending:!!await rec(e,'account_deletion_requests',a.id),capabilities:{profile:true,email:false,password:stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER),notifications:false,deletion:true,emailReminders:false}};
 if(path==='/profile'&&method==='POST'){
  const first=clean(data.first_name,80),last=clean(data.last_name,80);if(!first||!last||!['en','es'].includes(data.preferred_language))fail(400,'Check your profile details.');
  await run(e,'UPDATE mm_accounts SET first_name=?,last_name=?,preferred_language=? WHERE id=?',first,last,data.preferred_language,a.id);return {ok:true};
 }
 if(path==='/deletion-request'&&method==='POST'){
  await rate(e,r,'password',a.email);
  if(data.acknowledge!==true||!await validPassword(e,data.current_password,a))fail(400,'Confirm the request and current password.');
  await put(e,'account_deletion_requests',a.id,a.id,{account_id:a.id,requested_at:nowISO()});return {ok:true};
 }
 if(path==='/tracking'&&method==='GET'){
  const projects=await all(e,"SELECT id,record_json FROM mm_records WHERE kind='projects' AND owner_id=?",a.id),tracking=[],pending=[];
  const legacyVerified=await paymentCutoverVerified(e.CLIENT_RECORDS_DB);
  for(const p of projects){const plan=await rec(e,'project_production',p.id);if(plan?.client_visible!==true)continue;if(!projectLedgerWritable(e,parse(p),legacyVerified)){pending.push(p.id);continue;}tracking.push({id:p.id,plan,records:await related(e,'project_payment_records','project_id',p.id)});}return {ok:true,tracking,pending};
 }
 if(path==='/galleries'&&method==='GET')return {authenticated:true,profile:profile(a),collections:[],storageRecovery:true};
 if(path==='/project'&&method==='GET'){
  const p=await owned(e,d.project,a);
  return {project:{...p,published:false,canCancelInquiry:await cancellationAvailable(e,p)},files:[],storageRecovery:true};
 }
 if(path==='/cancel-inquiry'&&method==='POST'){
  if(data.confirm!==true)fail(400,'Confirm the inquiry cancellation.');
  return cancelInquiry(e,d.project,'client',a);
 }
 if(path==='/sign'&&method==='POST'){
  const p=await owned(e,d.project,a),name=clean(data.signedName,120);
  if(p.status!=='approved'||p.signed_at||data.agree!==true||name.length<3||typeof p.contract_text!=='string'||!p.contract_text||p.contract_text!==data.contractText)fail(409,'The contract is not ready or has changed. Reload the project.');
  // Only update signature fields; never overwrite a concurrent owner change to other fields.
  const signed=nowISO(),documentHash=await sha(p.contract_text);
  const result=await run(e,"UPDATE mm_records SET record_json=json_set(record_json,'$.signed_name',?,'$.signed_at',?,'$.signature_contract_text',?,'$.signature_sha256',?,'$.signature_account_id',?,'$.signature_consent',json('true'),'$.status','signed') WHERE kind='projects' AND id=? AND owner_id=? AND json_extract(record_json,'$.signed_at') IS NULL AND json_extract(record_json,'$.signature_contract_text') IS NULL AND json_extract(record_json,'$.status')='approved' AND json_extract(record_json,'$.contract_text')=? AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND auth_version=? AND disabled=0 AND verified_at IS NOT NULL)",name,signed,p.contract_text,documentHash,a.id,p.id,a.id,p.contract_text,a.id,a.auth_version);
  if(result.meta.changes!==1)fail(409,'The contract changed. Reload the project.');return {ok:true};
 }
 if(path==='/inquiries'&&method==='POST'){
  if(data.booking_acknowledgment!==true)fail(400,'Please acknowledge the request.');
  if(data.reference_files?.length)fail(503,'Private inspiration uploads are still being restored. Submit the text request or contact Monse to share images.');
  if(data.pinterest){let u;try{u=new URL(data.pinterest);}catch{fail(400,'Invalid Pinterest link.');}if(u.protocol!=='https:'||u.username||u.password||data.pinterest.length>2048||!['pin.it','pinterest.com','pinterest.co.uk'].some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))fail(400,'Invalid Pinterest link.');}
  const service=clean(data.service,80),message=clean(data.message,5000);if(!service||!message)fail(400,'Complete the service and message.');
  const date=v=>{if(!v)return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)fail(400,'Check your requested date.');return v;};
  const p={id:crypto.randomUUID(),account_id:a.id,email:a.email,name:[a.first_name,a.last_name].filter(Boolean).join(' ')||a.email,service,message,event_type:clean(data.event_type,100)||'Custom project',event_date:date(data.event_date),event_date_end:date(data.event_date_end),event_time:clean(data.event_time,20)||null,timezone:clean(data.timezone,100)||'America/Chicago',event_location:clean(data.event_location,200)||null,event_address:clean(data.event_address,300)||null,pinterest:clean(data.pinterest,2048)||null,status:'pending',published:false,inquiry_origin:'client',native_contract_origin:nativeOrigin,native_payment_origin:NATIVE_LEDGER_ORIGIN,created_at:nowISO()};
  if(p.event_date_end&&(!p.event_date||p.event_date_end<p.event_date))fail(400,'The end date must be on or after the start date.');
  await put(e,'projects',p.id,a.id,p);return {ok:true,id:p.id,emailPreferencesSaved:false,referenceUploads:{uploaded:0,failed:0}};
 }
 fail(501,'This feature is still being restored. Please contact Monse.');
}
async function ownerRequest(e,r,d){
 if(!await ownerSession(e,r))fail(401,'Sign in to your Studio first.');
 if(d.action==='owner-project-summary'){
  const rows=await all(e,"SELECT id,record_json FROM mm_records WHERE kind='projects' ORDER BY json_extract(record_json,'$.created_at') DESC,id");
  return {ok:true,projects:rows.map(row=>{
   const r=parse(row);
   return {id:uuid(row.id)&&(!r.id||r.id===row.id)?row.id:null,name:clean(r.name,160),service:clean(r.service,160),event_type:clean(r.event_type,160),event_date:clean(r.event_date,80),location:clean(r.event_location||r.location,240),status:clean(r.status,40),signed:Boolean(r.signed_at)};
  })};
 }
 if(d.action==='owner-project-contact-sheet'){
  if(!uuid(d.project))fail(400,'Choose an exact project.');
  const row=await one(e,"SELECT id,record_json FROM mm_records WHERE kind='projects' AND id=?",d.project);
  const p=parse(row);
  if(!p||row.id!==d.project||p.id&&p.id!==d.project)fail(404,'Project unavailable.');
  return {ok:true,id:row.id,notes:clean(p.message,5000),signed:Boolean(p.signed_at),hasAgreement:Boolean(p.signature_contract_text||p.contract_text)};
 }
 if(d.action==='owner-cancel-inquiry'){
  if(d.confirm!==true)fail(400,'Confirm the inquiry cancellation.');
  return cancelInquiry(e,d.project,'studio');
 }
 if(d.action==='owner-create-project'){
  // This is a new, Cloudflare-only agreement/project. No legacy rows or payments are changed.
  if(d.confirm!==true||!uuid(d.account)||!uuid(d.project))fail(400,'Confirm the intended client and project.');
  const a=await one(e,'SELECT id,email,first_name,last_name FROM mm_accounts WHERE id=? AND disabled=0 AND (verified_at IS NOT NULL OR password_hash IS NULL)',d.account);
  if(!a)fail(404,'Client account unavailable.');
  const service=checkedText(d.service,80,'service'),eventType=checkedText(d.event_type,100,'service category');
  const scope=checkedText(d.message,5000,'service scope',false);
  const date=d.event_date||null;
  if(date!==null&&(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))fail(400,'Check the event date.');
  const p={id:d.project,account_id:a.id,email:a.email,name:[a.first_name,a.last_name].filter(Boolean).join(' ')||a.email,service,event_type:eventType,event_date:date,message:scope,status:'pending',published:false,inquiry_origin:'studio',native_contract_origin:nativeOrigin,native_payment_origin:NATIVE_LEDGER_ORIGIN,created_at:nowISO()};
  const x=await run(e,"INSERT INTO mm_records(kind,id,owner_id,record_json) SELECT 'projects',?,?,? FROM mm_accounts WHERE id=? AND disabled=0 AND (verified_at IS NOT NULL OR password_hash IS NULL) ON CONFLICT(kind,id) DO NOTHING",p.id,a.id,JSON.stringify(p),a.id);
  if(x.meta.changes!==1)fail(409,'Project already exists or account changed. Refresh your records before trying again.');
  return {ok:true,project:p.id};
 }
 if(d.action==='owner-contract-approve'){
  if(d.confirm!==true||!uuid(d.project)||typeof d.revision!=='string'||!d.terms||Array.isArray(d.terms)||typeof d.terms!=='object')fail(400,'Confirm the reviewed agreement.');
  const row=await one(e,"SELECT p.record_json,p.owner_id FROM mm_records p JOIN mm_accounts a ON a.id=p.owner_id WHERE p.kind='projects' AND p.id=? AND a.disabled=0",d.project);
  const p=parse(row);
  if(!p||!agreementEditable(p))fail(409,'Only new Cloudflare projects with unsigned agreements can be edited here. Recovered contracts are read-only until reconciliation.');
  if(await sha(row.record_json)!==d.revision)fail(409,'This project changed. Refresh before editing.');
  const terms=Object.fromEntries(termsFields.map(k=>[k,checkedText(d.terms[k],2000,k.replaceAll('_',' '))]));
  const ownerName=checkedText(d.ownerName,120,'owner signature');
  if(ownerName.length<3||/[\r\n\t]/.test(ownerName)||d.ownerSign!==true)fail(400,'Type your full name and affirm your owner signature.');
  const approvedAt=nowISO();
  const contractText=['MONSE MEDIA — PROJECT AGREEMENT','CLIENT: '+p.name,'SERVICE: '+p.service+' / '+p.event_type,...termsFields.map(k=>k.replaceAll('_',' ').toUpperCase()+': '+terms[k]),'OWNER ELECTRONIC SIGNATURE: '+ownerName+'\nSigned at: '+approvedAt].join('\n\n');
  const next={...p,...terms,contract_text:contractText,status:'approved',contract_approved_at:approvedAt,owner_signed_name:ownerName,owner_signed_at:approvedAt,owner_signature_consent:true,contract_sha256:await sha(contractText)};
  const x=await run(e,"UPDATE mm_records SET record_json=? WHERE kind='projects' AND id=? AND owner_id=? AND record_json=? AND json_extract(record_json,'$.signed_at') IS NULL AND json_extract(record_json,'$.signature_contract_text') IS NULL AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND disabled=0)",JSON.stringify(next),d.project,row.owner_id,row.record_json,row.owner_id);
  if(x.meta.changes!==1)fail(409,'The agreement changed. Refresh before editing.');
  return {ok:true,link:contractLink(d.project)};
 }
 if(d.action==='owner-list'){
  const accounts=await all(e,'SELECT id,email,first_name,last_name,preferred_language,disabled,password_hash IS NOT NULL AS active,verified_at IS NOT NULL AS verified FROM mm_accounts ORDER BY email');
  const projects=(await all(e,"SELECT id,owner_id,record_json FROM mm_records WHERE kind='projects' ORDER BY json_extract(record_json,'$.created_at') DESC")).map(row=>({id:row.id,owner_id:row.owner_id,record:parse(row),contractRevision:row.owner_id&&agreementEditable(parse(row))?row.record_json:null}));
  const legacyVerified=await paymentCutoverVerified(e.CLIENT_RECORDS_DB);
  for(const p of projects){p.paymentWritable=projectLedgerWritable(e,p.record,legacyVerified);p.canCancelInquiry=await cancellationAvailable(e,p.record);p.contractEditable=!!p.owner_id&&agreementEditable(p.record);p.contractRevision=p.contractEditable?await sha(p.contractRevision):null;p.production=await rec(e,'project_production',p.id);p.payments=await related(e,'project_payment_records','project_id',p.id);
   // Historical owner-only contact information. Never expose old invitation tokens.
   const contact=parse(await one(e,"SELECT record_json FROM mm_records WHERE kind='studio_service_contacts' AND id=? AND owner_id IS NULL",p.id));
   p.serviceContact=contact?{phone:typeof contact.phone==='string'?contact.phone:null,privateNote:typeof contact.private_note==='string'?contact.private_note:null,createdAt:typeof contact.created_at==='string'?contact.created_at:null}:null;
  }
  const galleries=(await all(e,"SELECT record_json FROM mm_records WHERE kind='delivery_galleries'")).map(parse);
  const deliveryClients=(await all(e,"SELECT record_json FROM mm_records WHERE kind='delivery_clients'")).map(parse);
  const counts=await all(e,'SELECT kind,count(*) AS total FROM mm_records GROUP BY kind');
  return {ok:true,accounts,projects,galleries,deliveryClients,counts};
 }
 if(d.action==='owner-add'){
  const email=normEmail(d.email),first=clean(d.first_name,80),last=clean(d.last_name,80);if(!emailOK(email)||!first||!last)fail(400,'Enter the verified client’s email and name.');
  await run(e,'INSERT INTO mm_accounts(id,email,first_name,last_name) VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING',crypto.randomUUID(),email,first,last);
  return {ok:true};
 }
 if(d.action==='owner-set-password'){
  if(!uuid(d.id)||d.confirm!==true||!chosenPasswordOK(d.password))fail(400,'Confirm the verified client and choose a password of 12–128 characters.');
  if(!stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER))fail(503,'Password setup is temporarily unavailable.');
  const a=await one(e,'SELECT id,auth_version FROM mm_accounts WHERE id=? AND disabled=0',d.id);
  if(!a)fail(404,'Account unavailable.');
  const salt=random(),hash=await chosenPasswordHash(d.password,salt,e.STUDIO_CLIENT_PASSWORD_PEPPER);
  const result=await e.CLIENT_RECORDS_DB.batch([db(e,'UPDATE mm_accounts SET password_salt=?,password_hash=?,verified_at=COALESCE(verified_at,?),auth_version=auth_version+1 WHERE id=? AND auth_version=? AND disabled=0',salt,hash,nowISO(),a.id,a.auth_version),db(e,'DELETE FROM mm_client_invites WHERE account_id=? AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND password_hash=?)',a.id,a.id,hash)]);
  if(result[0].meta.changes!==1)fail(409,'Account changed. Refresh before setting its password.');
  return {ok:true};
 }
 if(d.action==='owner-invite'){
  const a=await one(e,'SELECT id,disabled FROM mm_accounts WHERE id=?',d.id);if(!a||a.disabled)fail(404,'Account unavailable.');
  const raw=random(),now=Date.now();
  await run(e,'INSERT INTO mm_client_invites(token_hash,account_id,expires_at,issued_at) VALUES(?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,issued_at=excluded.issued_at',await sha(raw),a.id,now+86400000,now);
  return {ok:true,code:raw,expiresAt:now+86400000};
 }
 if(d.action==='owner-link'){
  // A studio owner must explicitly verify a match; no implicit association by e-mail.
  if(d.confirm!==true||!uuid(d.project)||!uuid(d.id))fail(400,'Confirm the verified client and project.');
  const a=await one(e,'SELECT id FROM mm_accounts WHERE id=? AND disabled=0 AND (verified_at IS NOT NULL OR password_hash IS NULL)',d.id);if(!a)fail(404,'Account unavailable.');
  const p=await rec(e,'projects',d.project);if(!p)fail(404,'Project unavailable.');
  const result=await run(e,"UPDATE mm_records SET owner_id=?,record_json=json_set(record_json,'$.account_id',?) WHERE kind='projects' AND id=? AND owner_id IS NULL AND EXISTS(SELECT 1 FROM mm_accounts WHERE id=? AND disabled=0 AND (verified_at IS NOT NULL OR password_hash IS NULL))",a.id,a.id,d.project,a.id);
  if(result.meta.changes!==1)fail(409,'Project is already linked.');return {ok:true};
 }
 fail(404,'Unknown Studio action.');
}
/* Transactional email only. Never returns or logs the recipient, credential, message, or token. */
const senderOK=x=>typeof x==='string'&&x.length<255&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(x);
const gmailSendScope='https://www.googleapis.com/auth/gmail.send';
const secretShape=x=>typeof x==='string'&&x.length>=16&&x.length<=1024&&/^[A-Za-z0-9._~+/-]+$/.test(x);
function clientEmailConfig(e){
 const from=e.STUDIO_CLIENT_EMAIL_FROM,test=e.STUDIO_CLIENT_EMAIL_TEST_TO;
 if(!senderOK(from))return null;
 // Staging sends only to the explicitly configured test address. Never silently fall through.
 if(test!=null&&test!==''&&!senderOK(test))return null;
 const testTo=senderOK(test)?test.toLowerCase():null;
 if(!testTo&&e.STUDIO_CLIENT_EMAIL_LIVE!=='true')return null;
 const provider=e.STUDIO_CLIENT_EMAIL_PROVIDER;
 if(provider==='gmail'){
  const client=e.STUDIO_CLIENT_GMAIL_CLIENT_ID,secret=e.STUDIO_CLIENT_GMAIL_CLIENT_SECRET,refresh=e.STUDIO_CLIENT_GMAIL_REFRESH_TOKEN;
  if(typeof client!=='string'||!/^[-A-Za-z0-9_.]{10,170}\.apps\.googleusercontent\.com$/.test(client)||
     !secretShape(secret)||!secretShape(refresh))return null;
  return {provider,from,testTo,client,secret,refresh};
 }
 return null;
}
const mailB64=s=>btoa(String.fromCharCode(...enc.encode(s)));
async function gmailSetupSend(c,{from,to,subject,text}){
 const auth=await fetch('https://oauth2.googleapis.com/token',{
  method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({client_id:c.client,client_secret:c.secret,refresh_token:c.refresh,grant_type:'refresh_token'}),
  redirect:'error',signal:AbortSignal.timeout(6500)
 });
 if(!auth.ok)return false;
 const grant=await auth.json().catch(()=>null), scopes=String(grant?.scope||'').trim().split(/\s+/);
 if(scopes.length!==1||scopes[0]!==gmailSendScope||String(grant?.token_type).toLowerCase()!=='bearer'||!secretShape(grant?.access_token))return false;
 const payload=mailB64(text).match(/.{1,76}/g).join('\r\n');
 const mime=['From: Monse Media <'+from+'>','To: <'+to+'>','Subject: =?UTF-8?B?'+mailB64(subject)+'?=',
  'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',payload,''].join('\r\n');
 const raw=mailB64(mime).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const res=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{
  method:'POST',headers:{Authorization:'Bearer '+grant.access_token,'Content-Type':'application/json'},
  body:JSON.stringify({raw}),redirect:'error',signal:AbortSignal.timeout(9000)
 });
 if(!res.ok)return false;
 const result=await res.json().catch(()=>null);
 return typeof result?.id==='string'&&result.id.length>0;
}
const RECOVERY_TTL=600_000, RECOVERY_COOLDOWN=180_000;
const recoveryMessage='This code is invalid, expired, or already used.';
async function recoveryReady(e){
 if(e.STUDIO_CLIENT_PASSWORD_RECOVERY!=='true'||!stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER)||
    !stablePepper(e.STUDIO_CLIENT_RECOVERY_PEPPER)||e.STUDIO_CLIENT_RECOVERY_PEPPER===e.STUDIO_CLIENT_PASSWORD_PEPPER)return null;
 const mail=clientEmailConfig(e);
 if(mail?.provider!=='gmail')return null;
 const schema=await one(e,"SELECT name FROM sqlite_master WHERE type='table' AND name='mm_client_password_recovery'");
 return schema?mail:null;
}
function makeRecoveryCode(){
 const out=new Uint32Array(1),cap=4_200_000_000;
 do{crypto.getRandomValues(out);}while(out[0]>=cap);
 return String(out[0]%100_000_000).padStart(8,'0');
}
const codeHash=async (e,email,code)=>hex(await keyed(e.STUDIO_CLIENT_RECOVERY_PEPPER,'monse-client-recovery-v1:',email+':'+code));
async function requestRecovery(e,c,email,lang){
 try{
  const code=makeRecoveryCode(),hash=await codeHash(e,email,code),now=Date.now();
  if(c.testTo&&email!==c.testTo)return;
  const saved=await one(e,`INSERT INTO mm_client_password_recovery(account_id,code_hash,email_snapshot,auth_version,issued_at,expires_at,attempts)
   SELECT id,?,email,auth_version,?,?,0 FROM mm_accounts WHERE email=? AND disabled=0 AND verified_at IS NOT NULL AND password_hash IS NOT NULL
   ON CONFLICT(account_id) DO UPDATE SET code_hash=excluded.code_hash,email_snapshot=excluded.email_snapshot,auth_version=excluded.auth_version,
   issued_at=excluded.issued_at,expires_at=excluded.expires_at,attempts=0 WHERE mm_client_password_recovery.issued_at<=?
   RETURNING account_id`,hash,now,now+RECOVERY_TTL,email,now-RECOVERY_COOLDOWN);
  if(!saved)return;
  const es=lang==='es';
  const sent=await gmailSetupSend(c,{from:c.from,to:email,subject:es?'Código para restablecer tu contraseña · Monse Media':'Your Monse Media password reset code',
   text:es?'Tu código de verificación es '+code+'.\n\nÚsalo en la página de recuperación de Monse Media. Vence en 10 minutos y solo se puede usar una vez. Si no lo solicitaste, ignora este correo.':
   'Your verification code is '+code+'.\n\nEnter it on the Monse Media password recovery page. It expires in 10 minutes and can only be used once. If you did not request it, ignore this email.'});
  if(!sent)console.warn('Client recovery email unavailable.');
  await run(e,'DELETE FROM mm_client_password_recovery WHERE account_id IN (SELECT account_id FROM mm_client_password_recovery WHERE expires_at<=? LIMIT 40)',now);
 }catch{console.warn('Client recovery email unavailable.');}
}
async function finishRecovery(e,email,code,password){
 const hash=await codeHash(e,email,code),now=Date.now();
 const row=await one(e,`SELECT v.* FROM mm_client_password_recovery v JOIN mm_accounts a ON a.id=v.account_id
  WHERE a.email=? AND v.email_snapshot=a.email AND v.auth_version=a.auth_version AND a.disabled=0
  AND a.verified_at IS NOT NULL AND a.password_hash IS NOT NULL AND v.expires_at>? AND v.attempts<5`,email,now);
 if(!row||!eq(hash,row.code_hash)){
  if(row)await run(e,'UPDATE mm_client_password_recovery SET attempts=attempts+1 WHERE account_id=? AND code_hash=? AND issued_at=? AND expires_at>? AND attempts<5',row.account_id,row.code_hash,row.issued_at,Date.now());
  fail(400,recoveryMessage);
 }
 const salt=random(),hashed=await chosenPasswordHash(password,salt,e.STUDIO_CLIENT_PASSWORD_PEPPER);
 const result=await e.CLIENT_RECORDS_DB.batch([
  db(e,`UPDATE mm_accounts SET password_salt=?,password_hash=?,auth_version=auth_version+1
    WHERE id=? AND email=? AND auth_version=? AND disabled=0 AND verified_at IS NOT NULL AND password_hash IS NOT NULL
    AND EXISTS (SELECT 1 FROM mm_client_password_recovery v WHERE v.account_id=mm_accounts.id AND v.code_hash=? AND v.issued_at=?
    AND v.email_snapshot=mm_accounts.email AND v.auth_version=mm_accounts.auth_version AND v.expires_at>? AND v.attempts<5)`,
    salt,hashed,row.account_id,email,row.auth_version,hash,row.issued_at,Date.now()),
  db(e,'DELETE FROM mm_client_invites WHERE account_id=? AND EXISTS (SELECT 1 FROM mm_accounts WHERE id=? AND password_salt=? AND password_hash=? AND auth_version=?)',row.account_id,row.account_id,salt,hashed,row.auth_version+1),
  db(e,'DELETE FROM mm_client_password_recovery WHERE account_id=? AND issued_at=? AND code_hash=? AND EXISTS (SELECT 1 FROM mm_accounts WHERE id=? AND password_salt=? AND password_hash=?)',row.account_id,row.issued_at,hash,row.account_id,salt,hashed)
 ]);
 if(result[0].meta.changes!==1)fail(400,recoveryMessage);
 return reply({ok:true},200,{'Set-Cookie':cookie()});
}
export async function clientRecords({request:r,env:e,waitUntil}){
 try{
  if(new URL(r.url).origin!=='https://monsemedia.pages.dev')return reply({error:'Client accounts are available at the production site only.'},403);
  if(!e.CLIENT_RECORDS_DB?.prepare)return reply({mode:'legacy',ready:false},503);
  const migrated=await one(e,"SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1");
  if(!migrated)return reply({mode:'cloudflare',ready:false,error:'Client records are being verified.'},503);
  if(r.method==='GET')return reply({mode:'cloudflare',ready:true,connected:true,clientAccounts:true,emailConfigured:false,passwordRecovery:!!await recoveryReady(e),chosenPasswords:stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER),nativeLedgerWrites:e.STUDIO_D1_NATIVE_LEDGER_WRITES==='true'});
  if(r.method!=='POST')return reply({error:'Method not allowed.'},405);
  if(r.headers.get('Origin')!==new URL(r.url).origin||r.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'Invalid request origin.');
  const d=await body(r);if(!d||typeof d!=='object')fail(400,'Invalid request.');
  if(typeof d.action==='string'&&d.action.startsWith('owner-'))return reply(await ownerRequest(e,r,d));
  if(d.action==='request-password-recovery'||d.action==='reset-password-recovery'){
   const config=await recoveryReady(e);
   if(!config||(d.action==='request-password-recovery'&&typeof waitUntil!=='function'))fail(503,'Email recovery is not available right now.');
   const email=normEmail(d.email);if(!senderOK(email))fail(400,'Enter a valid email address.');
   await rate(e,r,d.action,email);
   if(d.action==='request-password-recovery'){
    waitUntil(requestRecovery(e,config,email,d.language));
    return reply({ok:true},202);
   }
   if(config.testTo&&email!==config.testTo)fail(400,recoveryMessage);
   if(typeof d.code!=='string'||!/^\d{8}$/.test(d.code))fail(400,recoveryMessage);
   if(!chosenPasswordOK(d.password)||d.password!==d.confirmPassword)fail(400,'Enter matching passwords with at least 12 characters.');
   return await finishRecovery(e,email,d.code,d.password);
  }
  if(d.action==='activate'){
   const email=normEmail(d.email);await rate(e,r,'activate',email);
   if(!emailOK(email)||typeof d.code!=='string'||!/^[a-f0-9]{64}$/.test(d.code))fail(400,'Check your email and invitation code.');
   const h=await sha(d.code),a=await one(e,'SELECT a.id FROM mm_client_invites i JOIN mm_accounts a ON a.id=i.account_id WHERE i.token_hash=? AND i.expires_at>? AND a.email=? AND a.disabled=0',h,Date.now(),email);
   if(!a)fail(400,'Invalid or expired invitation.');
   const accessKey=random(),salt=random(),hash=await accessKeyHash(accessKey,salt);
   const res=await e.CLIENT_RECORDS_DB.batch([db(e,'UPDATE mm_accounts SET password_salt=?,password_hash=?,verified_at=COALESCE(verified_at,?),auth_version=auth_version+1 WHERE id=? AND disabled=0 AND EXISTS(SELECT 1 FROM mm_client_invites WHERE token_hash=? AND account_id=? AND expires_at>?)',salt,hash,nowISO(),a.id,h,a.id,Date.now()),db(e,'DELETE FROM mm_client_invites WHERE token_hash=? AND account_id=?',h,a.id)]);
   if(res[0].meta.changes!==1)fail(400,'Invalid or expired invitation.');
   return reply({ok:true,accessKey},200,{'Set-Cookie':cookie()});
  }
  if(d.action!=='account')fail(404,'Unknown request.');
  if(d.path==='/register'&&d.method==='POST'){
   const email=normEmail(d.data?.email),p=d.data?.password,first=clean(d.data?.first_name,80),last=clean(d.data?.last_name,80);
   await rate(e,r,'register',email);
   if(!stablePepper(e.STUDIO_CLIENT_PASSWORD_PEPPER))fail(503,'Account registration is temporarily unavailable.');
   if(!emailOK(email)||!chosenPasswordOK(p)||!first||!last)fail(400,'Enter your name, email, and a password of 12–128 characters.');
   const salt=random(),hash=await chosenPasswordHash(p,salt,e.STUDIO_CLIENT_PASSWORD_PEPPER);
   // An existing address, including a migrated inactive account, is never overwritten or claimed by registering.
   await run(e,'INSERT INTO mm_accounts(id,email,first_name,last_name,password_salt,password_hash) VALUES(?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING',crypto.randomUUID(),email,first,last,salt,hash);
   return reply({ok:true});
  }
  if(d.path==='/login'&&d.method==='POST'){
   const email=normEmail(d.data?.email),p=d.data?.password;await rate(e,r,'login',email);
   const a=emailOK(email)?await one(e,'SELECT * FROM mm_accounts WHERE email=? AND disabled=0',email):null;
   if(!await validPassword(e,p,a)||!a)fail(401,'Incorrect email or password. If your previous account has not had a password set up, contact Monse.');
   return await issue(e,r,a);
  }
  if(d.path==='/logout'&&d.method==='POST'){const t=token(r);if(t)await run(e,'DELETE FROM mm_client_sessions WHERE token_hash=?',await sha(t));return reply({ok:true},200,{'Set-Cookie':cookie()});}
  const a=await session(e,r,false);if(!a)fail(401,'Please sign in to your client account.');
  return reply(await clientRequest(e,r,a,d));
 }catch(err){return reply({error:err.status?err.message:'Client account services are temporarily unavailable.'},err.status||503,err.status===429?{'Retry-After':'600'}:{});}
}

export {validPassword,rate,body,reply,issue,token,sha,random,db,one,all,run,fail,stablePepper};
