import {clientSession} from './client-records.js';
import {paymentCutoverVerified} from './payment-cutover.js';

// Staging only. The bare invitation never grants agreement access.
const tokenOK=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const production='https://monsemedia.pages.dev';
const validDate=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const text=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
const unavailable=()=>reply({error:'Invitation unavailable.'},404);
const paused=()=>reply({error:'Native invitations are not available.'},503);
const sha=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
const validInstant=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const conflict=()=>reply({error:'This agreement changed or has already been signed. Reload and review before trying again.'},409);
async function readInput(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return null;
 const reader=request.body?.getReader();if(!reader)return null;
 try{
  let size=0;const parts=[];
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>768){await reader.cancel();return null;}
   parts.push(value);
  }
  const input=JSON.parse(await new Blob(parts).text());
  if(!input||!tokenOK(input.token))return null;
  const keys=Object.keys(input);
  if(keys.length===1)return input;
  if(['agreement','payment-summary'].includes(input.action)&&keys.length===2)return input;
  if(input.action==='sign'&&keys.length===5&&input.consent===true&&tokenOK(input.revision)&&
     typeof input.signed_name==='string'&&input.signed_name.length<=120&&input.signed_name.trim().length>=3&&
     !/[\x00-\x1f\x7f]/.test(input.signed_name))return input;
  return null;
 }catch{return null;}finally{reader.releaseLock();}
}
export const guestReaderEnabled=(env,u)=>env.STUDIO_D1_GUEST_SERVICE_READ==='true'&&
 !!env.CLIENT_RECORDS_DB?.prepare&&!!env.STUDIO_D1_GUEST_SERVICE_ORIGIN&&u.origin!==production;
export async function readStudioServiceInvite({request,env}){
 const u=new URL(request.url), configured=env.STUDIO_D1_GUEST_SERVICE_ORIGIN, db=env.CLIENT_RECORDS_DB;
 if(!guestReaderEnabled(env,u))return paused();
 if(u.protocol!=='https:'||u.origin!==configured||request.headers.get('Origin')!==u.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'||u.search)return reply({error:'Invalid request origin or route.'},403);
 if(request.method!=='POST')return reply({error:'Method not allowed.'},405);
 const input=await readInput(request);
 if(!input)return unavailable();
 try{
  if(!await db.prepare("SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1").first())return paused();
  const hash=await sha(input.token);
  const now=new Date().toISOString();
  const row=await db.prepare(`
    SELECT p.id AS project_id,json_extract(p.record_json,'$.service') AS service,
     json_extract(p.record_json,'$.event_type') AS category,
     json_extract(p.record_json,'$.event_date') AS requested_date,
     json_extract(p.record_json,'$.status') AS status
    FROM mm_records c JOIN mm_records p ON p.kind='projects' AND p.id=c.id
    WHERE c.kind='studio_service_contacts'
      AND json_extract(c.record_json,'$.project_id')=p.id
      AND json_extract(p.record_json,'$.inquiry_origin')='studio'
      AND json_extract(p.record_json,'$.status') IN ('pending','more_info','approved','signed')
      AND json_extract(c.record_json,'$.token_hash')=?
      AND json_extract(c.record_json,'$.expires_at')>?
      AND julianday(json_extract(c.record_json,'$.expires_at'))>julianday(?)
    LIMIT 2
  `).bind(hash,now,now).all();
  if(row.results.length!==1)return unavailable();
  const v=row.results[0],service=text(v.service,100);
  if(input.action==='payment-summary')return await paymentSummary(request,env,db,v.project_id,hash);
  if(input.action)return await agreement(request,env,db,input,v.project_id,hash);
  if(!service)return unavailable();
  return reply({service,category:text(v.category,100),requested_date:validDate(v.requested_date)?v.requested_date:null,status:v.status});
 }catch{return paused();}
}

async function agreement(request,env,db,input,id,inviteHash){
 if(env.STUDIO_D1_GUEST_AGREEMENTS!=='true')return paused();
 const account=await clientSession(env,request);
 const denied=()=>input.action==='agreement'?reply({state:'account-required'}):reply({error:'Sign in to the verified account linked to this agreement.'},401);
 if(!account)return denied();
 const cookies=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-monse_client='));
 const sessionToken=cookies.length===1?cookies[0].slice('__Host-monse_client='.length):null;
 if(!tokenOK(sessionToken))return denied();
 const sessionHash=await sha(sessionToken),readAt=new Date().toISOString();
 const row=await db.prepare(`
   SELECT p.record_json FROM mm_records p JOIN mm_records c ON c.kind='studio_service_contacts' AND c.id=p.id
   JOIN mm_client_sessions s ON s.account_id=p.owner_id
   JOIN mm_accounts a ON a.id=s.account_id
   WHERE p.kind='projects' AND p.id=? AND p.owner_id=?
    AND json_extract(c.record_json,'$.project_id')=p.id
    AND json_extract(c.record_json,'$.token_hash')=?
    AND json_extract(c.record_json,'$.expires_at')>?
    AND julianday(json_extract(c.record_json,'$.expires_at'))>julianday(?)
    AND s.token_hash=? AND s.expires_at>? AND s.auth_version=a.auth_version
    AND a.disabled=0 AND a.verified_at IS NOT NULL AND a.password_hash IS NOT NULL
 `).bind(id,account.id,inviteHash,readAt,readAt,sessionHash,Date.parse(readAt)).first();
 if(!row)return denied();
 const p=JSON.parse(row.record_json);
 const ready=p.native_contract_origin==='cloudflare-agreement-v1'&&p.account_id===account.id&&
  p.owner_signature_consent===true&&validInstant(p.owner_signed_at)&&typeof p.contract_text==='string'&&
  !!p.contract_text.trim()&&p.contract_text.length<=30000&&p.contract_sha256===await sha(p.contract_text);
 if(!ready)return input.action==='agreement'?reply({state:'not-ready'}):conflict();
 if(p.signed_at||p.signature_contract_text||p.status==='signed'){
  if(input.action==='sign')return conflict();
  const valid=p.status==='signed'&&validInstant(p.signed_at)&&p.signature_account_id===account.id&&
   p.signature_consent===true&&p.signature_contract_text===p.contract_text&&p.signature_sha256===p.contract_sha256;
  return valid?reply({state:'signed',text:p.signature_contract_text,signed_at:p.signed_at}):reply({state:'not-ready'});
 }
 if(p.status!=='approved')return input.action==='agreement'?reply({state:'not-ready'}):conflict();
 const revision=await sha(row.record_json);
 if(input.action==='agreement')return reply({state:'review',text:p.contract_text,revision});
 if(input.revision!==revision)return conflict();
 const at=new Date().toISOString();
 const signed=await db.prepare(`
 UPDATE mm_records SET record_json=json_set(record_json,'$.signed_name',?,'$.signed_at',?,
   '$.signature_contract_text',?,'$.signature_sha256',?,'$.signature_account_id',?,
   '$.signature_consent',json('true'),'$.status','signed')
 WHERE kind='projects' AND id=? AND owner_id=? AND record_json=?
   AND EXISTS(SELECT 1 FROM mm_records c WHERE c.kind='studio_service_contacts' AND c.id=mm_records.id
     AND json_extract(c.record_json,'$.project_id')=mm_records.id
     AND json_extract(c.record_json,'$.token_hash')=?
     AND json_extract(c.record_json,'$.expires_at')>?
     AND julianday(json_extract(c.record_json,'$.expires_at'))>julianday(?))
   AND EXISTS(SELECT 1 FROM mm_client_sessions s JOIN mm_accounts a ON a.id=s.account_id
     WHERE s.token_hash=? AND s.account_id=? AND s.expires_at>?
       AND s.auth_version=a.auth_version AND a.disabled=0 AND a.verified_at IS NOT NULL
       AND a.password_hash IS NOT NULL)
 RETURNING id
 `).bind(input.signed_name.trim(),at,p.contract_text,p.contract_sha256,account.id,id,account.id,row.record_json,inviteHash,at,at,sessionHash,account.id,Date.parse(at)).first();
 return signed?reply({state:'signed',text:p.contract_text,signed_at:at}):conflict();
}


// Read only the owner-shared authoritative balance. The link itself grants no
// access to payment details; the linked, revocable verified session is required.
async function paymentSummary(request,env,db,id,inviteHash){
 if(env.STUDIO_D1_GUEST_PAYMENT_READ!=='true'||!await paymentCutoverVerified(db))return paused();
 const account=await clientSession(env,request);
 const denied=()=>reply({state:'account-required'});
 if(!account)return denied();
 const cookies=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('__Host-monse_client='));
 const token=cookies.length===1?cookies[0].slice('__Host-monse_client='.length):null;
 if(!tokenOK(token))return denied();
 const now=new Date().toISOString(),sessionHash=await sha(token);
 // One snapshot for authorization, plan and payment rows. Never return raw
 // payment records, private notes, method references or client identifiers.
 const row=await db.prepare(`
 SELECT w.record_json AS plan,
   (SELECT json_group_array(record_json) FROM (
    SELECT r.record_json FROM mm_records r
    WHERE r.kind='project_payment_records' AND json_extract(r.record_json,'$.project_id')=p.id
    ORDER BY r.id LIMIT 1001
   )) AS payments
 FROM mm_records p
 JOIN mm_records c ON c.kind='studio_service_contacts' AND c.id=p.id
 LEFT JOIN mm_records w ON w.kind='project_production' AND w.id=p.id
 JOIN mm_client_sessions s ON s.account_id=p.owner_id
 JOIN mm_accounts a ON a.id=s.account_id
 WHERE p.kind='projects' AND p.id=? AND p.owner_id=?
  AND json_extract(p.record_json,'$.account_id')=a.id
  AND json_extract(p.record_json,'$.inquiry_origin')='studio'
  AND json_extract(p.record_json,'$.status') IN ('pending','more_info','approved','signed')
  AND json_extract(c.record_json,'$.project_id')=p.id
  AND json_extract(c.record_json,'$.token_hash')=?
  AND json_extract(c.record_json,'$.expires_at')>?
  AND julianday(json_extract(c.record_json,'$.expires_at'))>julianday(?)
  AND s.token_hash=? AND s.expires_at>? AND s.auth_version=a.auth_version
  AND a.disabled=0 AND a.verified_at IS NOT NULL AND a.password_hash IS NOT NULL
 `).bind(id,account.id,inviteHash,now,now,sessionHash,Date.parse(now)).first();
 if(!row)return denied();
 const notReady=()=>reply({state:'not-ready'});
 if(!row.plan)return notReady();
 const plan=JSON.parse(row.plan);
 const cents=n=>Number.isSafeInteger(n)&&n>=0;
 if(plan.project_id!==id||plan.client_visible!==true||!cents(plan.total_cents)||
    !(plan.deposit_cents===null||(cents(plan.deposit_cents)&&plan.deposit_cents<=plan.total_cents)))return notReady();
 const payments=JSON.parse(row.payments);
 if(!Array.isArray(payments)||payments.length>1000)return notReady();
 let net=0;
 for(const raw of payments){
  const payment=JSON.parse(raw);
  if(payment.project_id!==id||!['payment','refund'].includes(payment.kind)||!cents(payment.amount_cents)||payment.amount_cents===0||
     !(payment.voided_at==null||validInstant(payment.voided_at)))return notReady();
  if(payment.voided_at)continue;
  net+=payment.kind==='payment'?payment.amount_cents:-payment.amount_cents;
  if(!Number.isSafeInteger(net))return notReady();
 }
 if(net<0)return notReady();
 return reply({state:'available',total_cents:plan.total_cents,deposit_cents:plan.deposit_cents,paid_cents:net,
  balance_cents:Math.max(0,plan.total_cents-net)});
}
