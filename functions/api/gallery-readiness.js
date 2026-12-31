// Owner-only, read-only readiness diagnostics for the native gallery route.
// Do not return credentials, identifiers, customer records, or raw SQL errors.
import {ownerSession} from '../../cloudflare/studio-auth.js';
import {paymentCutoverVerified} from '../../cloudflare/payment-cutover.js';
import {b2Configured} from '../../cloudflare/b2-storage.js';

const ORIGIN='https://monsemedia.pages.dev';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{
 status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox"}
});
const bound=db=>typeof db?.prepare==='function';
async function allPresent(db,type,names){
 if(!bound(db))return null;
 try{
  const r=await db.prepare("SELECT name FROM sqlite_master WHERE type=? AND name IN ("+names.map(()=>'?').join(',')+")").bind(type,...names).all();
  const existing=new Set((r.results||[]).map(r=>r.name));
  return names.every(n=>existing.has(n));
 }catch{return null;}
}
async function onePresent(db,sql,...args){
 if(!bound(db))return null;
 try{return Boolean(await db.prepare(sql).bind(...args).first());}catch{return null;}
}
async function quotaBucketMatched(db,bucket){
 if(!bound(db)||typeof bucket!=='string'||!bucket)return null;
 try{
  const row=await db.prepare('SELECT bucket_name FROM monse_b2_scope WHERE id=1').bind().first();
  return typeof row?.bucket_name==='string'?row.bucket_name===bucket:null;
 }catch{return null;}
}
const together=(...checks)=>checks.includes(false)?false:checks.every(x=>x===true)?true:null;
export async function inspectDeliverySetup(e){
 const client=e.CLIENT_RECORDS_DB,quota=e.B2_QUOTA,now=Date.now();
 const core=await allPresent(client,'table',['mm_records','mm_accounts','mm_client_migration']);
 const gallery=await allPresent(client,'table',['mm_b2_galleries','mm_b2_files']);
 const quotaTables=await allPresent(quota,'table',['monse_b2_scope','monse_b2_objects']);
 const quotaTriggers=await allPresent(quota,'trigger',['monse_b2_reserve_guard','monse_b2_reserve','monse_b2_release','monse_b2_immutable_reservation']);
 const retentionTables=await allPresent(client,'table',['mm_b2_retention','mm_b2_retention_worker_status']);
 const retentionTriggers=await allPresent(client,'trigger',['mm_b2_queue_retention_on_publish','mm_b2_keep_retention_deadline','mm_b2_no_late_file_insert','mm_b2_keep_published_file_id','mm_b2_keep_published_file_record']);
 return {
  deliveryEnabled:e.DELIVERY_B2_D1==='true',
  clientDatabase:bound(client),
  clientSchema:core,
  clientMigration:core===true?await onePresent(client,"SELECT 1 AS ok FROM mm_client_migration WHERE state='verified' LIMIT 1"):null,
  gallerySchema:gallery,
  storageConfigured:b2Configured(e),
  quotaSafeguards:together(quotaTables,quotaTriggers),
  quotaBucketMatched:quotaTables===true?await quotaBucketMatched(quota,e.B2_BUCKET_NAME):null,
  signingConfigured:typeof e.DELIVERY_SIGNING_SECRET==='string'&&e.DELIVERY_SIGNING_SECRET.length>=32,
  paymentsVerified:core===true?await paymentCutoverVerified(client):null,
  ledgerAuthoritative:e.DELIVERY_B2_D1_LEDGER_AUTHORITATIVE==='true',
  writesEnabled:e.DELIVERY_B2_D1_WRITES==='true',
  retentionSchema:together(retentionTables,retentionTriggers),
  retentionActive:retentionTables===true?await onePresent(client,"SELECT 1 AS ok FROM mm_b2_retention_worker_status WHERE id=1 AND checked_at BETWEEN ? AND ?",now-20*60000,now):null
 };
}
export async function checkGallerySetup({request:r,env:e},authorize=ownerSession){
 try{
  if(new URL(r.url).origin!==ORIGIN||r.headers.get('Origin')!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Invalid origin.'},403);
  if(r.method!=='POST')return reply({error:'Method not allowed.'},405);
  if(!await authorize(e,r))return reply({error:'Sign in to Studio.'},401);
  return reply({checks:await inspectDeliverySetup(e)});
 }catch{return reply({error:'Could not inspect gallery setup.'},503);}
}
export function onRequest(context){return checkGallerySetup(context);}
