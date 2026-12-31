/* Read-only owner spending feed. OFF unless a new private binding and secrets are provisioned. */
import {ownerSession} from '../../cloudflare/studio-auth.js';
import {spendingSummary,validateWindow} from '../../cloudflare/studio-bank-summary.js';
const enc=new TextEncoder(),dec=new TextDecoder(),uuid=()=>crypto.randomUUID();
const ownersOrigin='https://monsemedia.pages.dev';
const pathSet=new Set(['/link/token/create','/link/token/get','/item/public_token/exchange','/transactions/get','/item/remove']);
const tidy=(value,max=90)=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,max);
const TTL=15*60000;
const uncertain='That connection needs review before retrying. Check the authorization in Plaid first; no second connection was started.';
const safeFail=(status,message)=>{throw Object.assign(new Error(),{status,safe:message});};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'}});
const raw64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const validBankToken=(s,type,stage)=>typeof s==='string'&&new RegExp('^'+type+'-'+stage+'-[0-9a-f-]{36}$','i').test(s);
const safeConfig=e=>e.STUDIO_BANK_ENABLED==='true'&&e.STUDIO_BANK_DB?.prepare&&e.STUDIO_PLAID_CLIENT_ID&&e.STUDIO_PLAID_SECRET&&/^[A-Za-z0-9_-]{43}$/.test(e.STUDIO_BANK_TOKEN_KEY||'')&&(e.STUDIO_PLAID_ENV==='sandbox'||(e.STUDIO_PLAID_ENV==='production'&&e.STUDIO_BANK_ALLOW_LIVE==='true'));
const dateAt=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const sql=(e,s,...a)=>e.STUDIO_BANK_DB.prepare(s).bind(...a);
const list=(e,o)=>sql(e,'SELECT id,label,last_read_at FROM studio_bank_connections WHERE owner=? ORDER BY added_at,id LIMIT 10',o).all().then(r=>r.results);
const consentUrl=value=>{
 try{const u=new URL(value);if(u.origin==='https://secure.plaid.com'&&/^\/hl\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)&&!u.username&&!u.password)return u.href;}catch{}
 safeFail(502,'Plaid did not provide a valid connection link.');
};
async function key(e){return crypto.subtle.importKey('raw',raw64(e.STUDIO_BANK_TOKEN_KEY),'AES-GCM',false,['encrypt','decrypt']);}
async function seal(e,value,context){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},await key(e),enc.encode(value))));
}
async function unseal(e,value,context){
 const [iv,cipher]=value.split('.');
 return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw64(iv),additionalData:enc.encode(context)},await key(e),raw64(cipher)));
}
async function requestBody(r){
 if(!/^application\/json(?:;|$)/i.test(r.headers.get('Content-Type')||''))return null;
 const read=r.body?.getReader();if(!read)return null;
 const chunks=[];let bytes=0;
 try{while(true){const {value,done}=await read.read();if(done)break;bytes+=value.length;if(bytes>2048){await read.cancel();return null;}chunks.push(value);}return JSON.parse(await new Blob(chunks).text());}
 catch{return null;}finally{read.releaseLock();}
}
async function plaid(e,path,args){
 if(!pathSet.has(path))safeFail(500,'Bank action unavailable.');
 let res;
 try{res=await fetch('https://'+e.STUDIO_PLAID_ENV+'.plaid.com'+path,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(11500),
  headers:{'Content-Type':'application/json','PLAID-CLIENT-ID':e.STUDIO_PLAID_CLIENT_ID,'PLAID-SECRET':e.STUDIO_PLAID_SECRET},
  body:JSON.stringify(args)
 });}catch{safeFail(502,'Could not reach Plaid. Check the connection and try again.');}
 let data;try{data=await res.json();}catch{safeFail(502,'Plaid returned an unreadable response.');}
 if(!res.ok||data?.error_code){
  if(data?.error_code==='ITEM_LOGIN_REQUIRED')safeFail(409,'Your bank needs you to reconnect.');
  if(data?.error_code==='PRODUCT_NOT_READY')safeFail(425,'The bank is still preparing transaction history.');
  safeFail(502,'Plaid did not complete the request.');
 }
 return data;
}
async function begin(e,owner){
 const now=Date.now(),id=uuid();
 if((await list(e,owner)).length>=10)safeFail(409,'This Studio limit is ten connections.');
 // Serialize starts across tabs; don't leave an undisclosed new consent flow if another is open.
 const existing=await sql(e,'SELECT claim FROM studio_bank_flows WHERE owner=?',owner).first();
 if(existing?.claim)safeFail(409,uncertain);
 const lock=await sql(e,"INSERT INTO studio_bank_flows(owner,id,expires_at) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET id=excluded.id,expires_at=excluded.expires_at,sealed_link=NULL,claim=NULL WHERE studio_bank_flows.expires_at<=? AND studio_bank_flows.claim IS NULL RETURNING id",owner,id,now+TTL,now).first();
 if(!lock)safeFail(409,'A connection is already in progress. Finish it first or wait 15 minutes.');
 try{
  const redirect=ownersOrigin+'/admin?section=finances&bank=return';
  const data=await plaid(e,'/link/token/create',{client_name:'Monse Media Studio',language:'en',country_codes:['US'],user:{client_user_id:owner},products:['transactions'],transactions:{days_requested:90},hosted_link:{completion_redirect_uri:redirect,url_lifetime_seconds:900,is_mobile_app:false}});
  const url=consentUrl(data.hosted_link_url);
  if(!validBankToken(data.link_token,'link',e.STUDIO_PLAID_ENV))safeFail(502,'Plaid did not return a connection session.');
  const saved=await sql(e,'UPDATE studio_bank_flows SET sealed_link=? WHERE owner=? AND id=? RETURNING id',await seal(e,data.link_token,'link:'+owner+':'+id),owner,id).first();
  if(!saved)safeFail(409,'Start a fresh connection in Studio.');
  return {url};
 }catch(error){
  await sql(e,'DELETE FROM studio_bank_flows WHERE owner=? AND id=?',owner,id).run();
  throw error;
 }
}
async function complete(e,owner){
 const flow=await sql(e,'SELECT id,sealed_link,claim,expires_at FROM studio_bank_flows WHERE owner=?',owner).first();
 if(flow?.claim)safeFail(409,uncertain);
 if(!flow?.sealed_link||flow.expires_at<=Date.now())return {connected:false,pending:false};
 const link_token=await unseal(e,flow.sealed_link,'link:'+owner+':'+flow.id);
 if(!validBankToken(link_token,'link',e.STUDIO_PLAID_ENV))safeFail(409,'This connection belongs to a different Plaid environment.');
 const data=await plaid(e,'/link/token/get',{link_token});
 const found=(Array.isArray(data.link_sessions)?data.link_sessions:[]).filter(s=>s?.finished_at).flatMap(s=>Array.isArray(s.results?.item_add_results)?s.results.item_add_results:[]);
 if(!found.length)return {connected:false,pending:true};
 if(found.length!==1||!validBankToken(found[0].public_token,'public',e.STUDIO_PLAID_ENV))safeFail(502,'Plaid did not return one completed bank connection.');
 const institutionId=found[0].institution?.institution_id;
 if(typeof institutionId!=='string'||!/^ins_[A-Za-z0-9_-]{1,64}$/.test(institutionId))safeFail(502,'Plaid did not identify this institution.');
 if(await sql(e,'SELECT id FROM studio_bank_connections WHERE owner=? AND institution_id=?',owner,institutionId).first()){
  await sql(e,'DELETE FROM studio_bank_flows WHERE owner=? AND id=? AND claim IS NULL',owner,flow.id).run();
  return {connected:true,alreadyConnected:true};
 }
 const claim=uuid(),id=uuid();
 if(!await sql(e,'UPDATE studio_bank_flows SET claim=? WHERE owner=? AND id=? AND claim IS NULL AND expires_at>? RETURNING id',claim,owner,flow.id,Date.now()).first())safeFail(409,'This connection was already handled.');
 try{
 const auth=await plaid(e,'/item/public_token/exchange',{public_token:found[0].public_token});
 if(!validBankToken(auth.access_token,'access',e.STUDIO_PLAID_ENV)||typeof auth.item_id!=='string'||!/^[A-Za-z0-9_-]{12,150}$/.test(auth.item_id))safeFail(502,'Plaid did not issue a valid bank authorization.');
 const saved=await sql(e,'INSERT INTO studio_bank_connections(owner,id,sealed_token,item_id,institution_id,label,added_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM studio_bank_flows WHERE owner=? AND id=? AND claim=?) ON CONFLICT DO NOTHING RETURNING id',
   owner,id,await seal(e,auth.access_token,'item:'+owner+':'+id),auth.item_id,institutionId,tidy(found[0].institution?.name)||'Connected bank',Date.now(),owner,flow.id,claim).first();
 if(!saved)safeFail(409,uncertain);
 // Clear a claimed flow only after confirmed persistence. An ambiguous exchange
 // or write must stay locked beyond link expiry until operator reconciliation.
 await sql(e,'DELETE FROM studio_bank_flows WHERE owner=? AND id=? AND claim=?',owner,flow.id,claim).run();
 return {connected:true,alreadyConnected:false};
 }catch{safeFail(409,uncertain);}
}
async function collect(e,owner,connection,start,end){
 const access_token=await unseal(e,connection.sealed_token,'item:'+owner+':'+connection.id),rows=[],seen=new Set();
 if(!validBankToken(access_token,'access',e.STUDIO_PLAID_ENV))safeFail(409,'This bank belongs to a different Plaid environment.');
 let total=null,offset=0;
 while(offset===0||offset<total){
  const data=await plaid(e,'/transactions/get',{access_token,start_date:start,end_date:end,options:{count:250,offset,personal_finance_category_version:'v2'}});
  if(!Array.isArray(data.transactions)||!Number.isSafeInteger(data.total_transactions)||data.total_transactions<0||data.total_transactions>1000||(total!==null&&total!==data.total_transactions))safeFail(409,'Transaction history changed or exceeded this view. Try again or choose a shorter date range.');
  total=data.total_transactions;
  if((!data.transactions.length&&offset<total)||offset+data.transactions.length>total)safeFail(409,'The transaction list changed. Try again.');
  for(const t of data.transactions){
   if(!t?.transaction_id||seen.has(t.transaction_id))safeFail(409,'The transaction list changed. Try again.');
   seen.add(t.transaction_id);rows.push({connection:connection.id,transaction:t});
  }
  offset+=data.transactions.length;
  if(total===0)break;
 }
 return rows;
}
async function summarize(e,owner,d){
 const today=dateAt();
 if(!validateWindow(d.start,d.end,today))safeFail(400,'Choose up to 31 days within the last 90 days.');
 const {results}=await sql(e,'SELECT id,label,sealed_token FROM studio_bank_connections WHERE owner=? ORDER BY added_at,id LIMIT 10',owner).all();
 if(!results.length)return {summary:null,accounts:[],failures:[]};
 const totals=[],failures=[],accounts=[];
 // Keep provider limits predictable: two institutions in flight and max 4 pages per institution.
 for(let i=0;i<results.length;i+=2)await Promise.all(results.slice(i,i+2).map(async c=>{
  try{
   const rows=await collect(e,owner,c,d.start,d.end);
   const now=Date.now();
   if(!await sql(e,'UPDATE studio_bank_connections SET last_read_at=? WHERE owner=? AND id=? RETURNING id',now,owner,c.id).first())safeFail(409,'This connection changed.');
   totals.push(...rows);accounts.push({id:c.id,label:c.label,lastReadAt:now});
  }catch(error){failures.push({id:c.id,label:c.label,message:error.safe||'This bank could not be read.'});}
 }));
 // Never label an incomplete refresh as complete; no raw rows leave this call.
 return {summary:accounts.length?spendingSummary(totals,d.start,d.end):null,accounts,failures,partial:failures.length>0,start:d.start,end:d.end};
}
async function disconnect(e,owner,d){
 if(typeof d.id!=='string'||!/^[a-f0-9-]{36}$/.test(d.id)||d.confirm!==true)safeFail(400,'Confirm that you want to disconnect this bank.');
 const row=await sql(e,'SELECT sealed_token FROM studio_bank_connections WHERE owner=? AND id=?',owner,d.id).first();
 if(!row)safeFail(404,'This bank connection was not found.');
 const access_token=await unseal(e,row.sealed_token,'item:'+owner+':'+d.id);
 if(!validBankToken(access_token,'access',e.STUDIO_PLAID_ENV))safeFail(409,'This bank belongs to a different Plaid environment.');
 await plaid(e,'/item/remove',{access_token});
 await sql(e,'DELETE FROM studio_bank_connections WHERE owner=? AND id=?',owner,d.id).run();
 return {disconnected:true};
}
export async function onRequest({request:r,env:e}){
 try{
  if(r.method!=='POST')return reply({error:'Method not allowed.'},405);
  if(new URL(r.url).origin!==ownersOrigin||r.headers.get('Origin')!==ownersOrigin||r.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Invalid request origin.'},403);
  const session=await ownerSession(e,r);if(!session)return reply({error:'Sign in to Studio first.'},401);
  if(!safeConfig(e))return reply({configured:false,error:'Bank connections are not set up yet.'},503);
  const d=await requestBody(r);
  if(!d||typeof d!=='object'||Array.isArray(d))return reply({error:'Invalid request.'},400);
  if(d.action==='status')return reply({configured:true,mode:e.STUDIO_PLAID_ENV,accounts:await list(e,session.id)});
  if(d.action==='begin'&&d.confirm===true)return reply(await begin(e,session.id));
  if(d.action==='complete')return reply(await complete(e,session.id));
  if(d.action==='summary')return reply(await summarize(e,session.id,d));
  if(d.action==='disconnect')return reply(await disconnect(e,session.id,d));
  return reply({error:'Unknown bank action.'},400);
 }catch(error){return reply({error:error.safe||'Bank connections are currently unavailable.'},error.status||503);}
}
