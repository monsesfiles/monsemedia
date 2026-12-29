// Owner-only read-only storage diagnostics. Never return credentials, file keys,
// client records, or guessed account usage. D1 meta.size_after is measured bytes.
const D1_LIMIT=500_000_000, B2_LIMIT=8_000_000_000;
export function capacity(used,limit) {
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(limit)||limit<=0)return {state:'unknown',used:null,limit,percent:null};
 const percent=100*used/limit;
 const state=percent>=100?'full':percent>=95?'critical':percent>=85?'high':percent>=70?'warning':'healthy';
 return {state,used,limit,percent:Math.round(percent*10)/10};
}
const unknown=(label,limit,state='unavailable')=>({label,state,used:null,limit,percent:null});
async function d1(binding,label,sql='SELECT 1 AS probe'){
 if(!binding?.prepare)return unknown(label,D1_LIMIT,'not-bound');
 try{
  const result=await binding.prepare(sql).run();
  if(result.success!==true)throw Error('D1 not ready');
  return {label,...capacity(result.meta?.size_after,D1_LIMIT)};
 }catch{return unknown(label,D1_LIMIT);}
}
async function b2(env){
 const label='Backblaze delivery reservations';
 if(!env.B2_QUOTA?.prepare)return unknown(label,B2_LIMIT,'not-bound');
 try{
  const row=await env.B2_QUOTA.prepare('SELECT reserved_bytes FROM monse_b2_scope WHERE id=1').first();
  if(!row)return unknown(label,B2_LIMIT,'not-initialized');
  return {label,...capacity(row.reserved_bytes,B2_LIMIT),routing:env.DELIVERY_B2_ROUTING==='true',writesEnabled:env.DELIVERY_B2_WRITES==='true'};
 }catch{return unknown(label,B2_LIMIT);}
}
export async function snapshot(env){
 const [auth,gmail,quota,records,delivery]=await Promise.all([
  d1(env.STUDIO_AUTH_DB,'Studio sign-in database','SELECT expires_at FROM studio_auth_sessions LIMIT 1'),
  d1(env.STUDIO_GMAIL_DB,'Gmail database'),
  d1(env.B2_QUOTA,'Delivery quota database'),
  d1(env.STUDIO_RECORDS_DB,'Business records database'),
  b2(env),
 ]);
 return {measuredAt:new Date().toISOString(),databases:[auth,gmail,quota,records],delivery,
   dailyQuotas:{workers:100000,reads:5000000,writes:100000,measured:false},
   accountD1Bytes:{limit:5000000000,measured:false},pages:{files:20000,fileBytes:26214400,deploymentsMonthly:500},
   note:'Bound database sizes and B2 reservation ledger only. Account-wide usage, deployments and daily requests must be checked in Cloudflare and Backblaze dashboards.'};
}
