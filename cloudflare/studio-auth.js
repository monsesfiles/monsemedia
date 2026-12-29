/* Owner-only Studio identity, independent of Supabase. Credentials are
   Cloudflare encrypted secrets; no password or plaintext session in D1. */
const COOKIE='__Host-monse_studio',TTL=8*60*60*1000,WINDOW=10*60*1000,MIN_PASSWORD=15;
const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async v=>hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const safeEq=(a,b)=>{if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const err=(status,message,code)=>Object.assign(new Error(message),{status,code});
const hasSplitCredential=e=>e.STUDIO_OWNER_EMAIL!==undefined||e.STUDIO_OWNER_PASSWORD!==undefined;
const creds=e=>{
  let c;
  if(hasSplitCredential(e)){
    // An incomplete split configuration must never silently fall back to older credentials.
    if(!e.STUDIO_OWNER_EMAIL||!e.STUDIO_OWNER_PASSWORD)throw err(503,'Studio sign-in needs configuration.','credential_missing');
    c={email:e.STUDIO_OWNER_EMAIL,password:e.STUDIO_OWNER_PASSWORD};
  }else{
    if(!e.STUDIO_OWNER_CREDENTIAL){if(e.STUDIO_AUTH_REQUIRED==='true')throw err(503,'Studio sign-in needs configuration.','credential_missing');return null;}
    try{c=JSON.parse(e.STUDIO_OWNER_CREDENTIAL);}catch{throw err(503,'Studio sign-in needs configuration.','credential_format');}
  }
  if(!c||typeof c!=='object')throw err(503,'Studio sign-in needs configuration.','credential_format');
  if(typeof c.email!=='string'||!/^\S+@\S+\.\S+$/.test(c.email.trim())||c.email.length>254)throw Object.assign(err(503,'Studio sign-in needs configuration.','credential_format'),{setup:'email_invalid'});
  if(typeof c.password!=='string'||c.password.length<MIN_PASSWORD||c.password.length>256)throw Object.assign(err(503,'Studio sign-in needs configuration.','credential_format'),{setup:'password_invalid'});
  if(!e.STUDIO_AUTH_DB?.prepare)throw err(503,'Studio sign-in needs configuration.','database_binding_missing');
  return{email:c.email.trim().toLowerCase(),password:c.password};
};
const query=(e,sql,...args)=>e.STUDIO_AUTH_DB.prepare(sql).bind(...args);
async function tag(c,token){
  const key=await crypto.subtle.importKey('raw',enc.encode(c.password),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,enc.encode(c.email+'\n'+token)));
}
function cookieToken(r){
  const matches=(r.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  if(matches.length!==1)return null;
  const v=matches[0].slice(COOKIE.length+1);return /^[a-f0-9]{64}$/.test(v)?v:null;
}
function sessionCookie(token='',age=0){return COOKIE+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;}
export function independentConfigured(e){return hasSplitCredential(e)||Boolean(e.STUDIO_OWNER_CREDENTIAL||e.STUDIO_AUTH_REQUIRED==='true');}
export async function ownerSession(e,r){
  const c=creds(e);if(!c)return null;
  const token=cookieToken(r);if(!token)return null;
  const row=await query(e,'SELECT credential_tag,expires_at FROM studio_auth_sessions WHERE token_hash=?',await hash(token)).first();
  if(!row||Number(row.expires_at)<=Date.now()||!safeEq(row.credential_tag,await tag(c,token)))return null;
  return {id:'monse-studio-owner',expiresAt:Number(row.expires_at)};
}
const originOK=r=>r.headers.get('Origin')===new URL(r.url).origin&&r.headers.get('Sec-Fetch-Site')!=='cross-site';
const reply=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',...headers}});
async function rate(e,r,now,namespace=""){
  const bucket=Math.floor(now/WINDOW),ip=r.headers.get('CF-Connecting-IP')||'unknown';
  // One global budget and one per-network budget, atomically incremented.
  for(const [scope,limit] of [[namespace+'ip:'+await hash(ip),8],[namespace+'all',60]]){
    const row=await query(e,'INSERT INTO studio_auth_attempts(scope,bucket,attempts) VALUES(?,?,1) ON CONFLICT(scope,bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<? RETURNING attempts',scope,bucket,limit).first();
    if(!row)throw err(429,'Too many sign-in attempts. Wait ten minutes and try again.');
  }
}
async function body(r,limit=4096){
  const reader=r.body?.getReader();if(!reader)throw err(400,'Expected sign-in details.');
  const parts=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw err(413,'Request too large.');}parts.push(value);}}finally{reader.releaseLock();}
  const b=new Uint8Array(size);let offset=0;for(const part of parts){b.set(part,offset);offset+=part.length;}
  try{return JSON.parse(new TextDecoder().decode(b));}catch{throw err(400,'Invalid request.');}
}

/* Shared server-only owner helpers. The passkey route never receives a
   password from storage and cannot issue a session without a verified key. */
export async function passkeyOwner(e,r){
  const c=creds(e);
  if(!c)throw err(503,'Independent Studio sign-in is not configured.');
  const session=await ownerSession(e,r);
  return {email:c.email,sessionHash:session?await hash(cookieToken(r)):null};
}
export async function passkeyPassword(e,r,password){
  const c=creds(e);
  if(!c||!await ownerSession(e,r))throw err(401,'Sign in with your Studio password first.');
  await rate(e,r,Date.now());
  const supplied=typeof password==='string'&&password.length<=256?password:'';
  if(!safeEq(await hash(supplied),await hash(c.password)))throw err(401,'Incorrect Studio password.');
}
export const passkeyRate=(e,r,action)=>rate(e,r,Date.now(),'passkey:'+action+':');
export const passkeyBody=r=>body(r,32768);
export async function passkeyVerifiedSession(e,r,id,scope){
  const c=creds(e);if(!c)throw err(503,'Independent Studio sign-in is not configured.');
  return issueSession(e,r,c,Date.now(),{id,scope});
}
async function issueSession(e,r,c,now,passkey=null){
  const previous=cookieToken(r);
  if(previous)await query(e,'DELETE FROM studio_auth_sessions WHERE token_hash=?',await hash(previous)).run();
  await query(e,'DELETE FROM studio_auth_sessions WHERE token_hash IN (SELECT token_hash FROM studio_auth_sessions WHERE expires_at<=? LIMIT 200)',now).run();
  await query(e,'DELETE FROM studio_auth_attempts WHERE (scope,bucket) IN (SELECT scope,bucket FROM studio_auth_attempts WHERE bucket<? LIMIT 200)',Math.floor(now/WINDOW)-1).run();
  const token=hex(crypto.getRandomValues(new Uint8Array(32))),expiresAt=now+TTL;
  const args=[await hash(token),await tag(c,token),expiresAt];
  if(passkey){
    // This conditional insert closes the race with passkey revocation.
    const result=await query(e,'INSERT INTO studio_auth_sessions(token_hash,credential_tag,expires_at) SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM studio_passkeys WHERE id=? AND scope=?)',...args,passkey.id,passkey.scope).run();
    if(result.meta?.changes!==1)throw err(401,'Passkey is no longer active.');
  }else await query(e,'INSERT INTO studio_auth_sessions(token_hash,credential_tag,expires_at) VALUES(?,?,?)',...args).run();
  return reply({ok:true,mode:'independent',authenticated:true,expiresAt},200,{'Set-Cookie':sessionCookie(token,TTL/1000)});
}
export async function studioAuth({request:r,env:e}){
  try{
    const c=creds(e);
    if(r.method==='GET'){
      if(!c)return reply({mode:'legacy',authenticated:false});
      // A missing schema/binding is not a valid ready state.
      await query(e,'SELECT token_hash,credential_tag,expires_at FROM studio_auth_sessions LIMIT 1').first();
      const s=await ownerSession(e,r);return reply({mode:'independent',authenticated:!!s,expiresAt:s?.expiresAt||null});
    }
    if(r.method!=='POST')return reply({error:'Use GET or POST.'},405);
    if(!originOK(r))return reply({error:'Invalid request origin.'},403);
    if(!r.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Expected JSON.'},415);
    if(!c)return reply({error:'Independent Studio sign-in has not been configured.'},503);
    const data=await body(r);
    if(data?.action==='logout'){
      const token=cookieToken(r);if(token)await query(e,'DELETE FROM studio_auth_sessions WHERE token_hash=?',await hash(token)).run();
      return reply({ok:true},200,{'Set-Cookie':sessionCookie()});
    }
    if(data?.action!=='login')return reply({error:'Unknown action.'},400);
    const now=Date.now();
    await rate(e,r,now);
    const email=typeof data.email==='string'&&data.email.length<=254?data.email.trim().toLowerCase():'',password=typeof data.password==='string'&&data.password.length<=256?data.password:'';
    const [a,b,d,f]=await Promise.all([hash(email),hash(c.email),hash(password),hash(c.password)]);
    if(!(safeEq(a,b)&safeEq(d,f)))return reply({error:'Incorrect Studio email or password.'},401);
    return await issueSession(e,r,c,now);
  }catch(error){const status=Number.isInteger(error.status)?error.status:503;return reply({error:status===503?'Studio sign-in service is unavailable or not configured.':error.message,...(status===503&&r.method==='GET'?{code:['credential_missing','credential_format','database_binding_missing'].includes(error.code)?error.code:'database_unavailable',...(['email_invalid','password_invalid'].includes(error.setup)?{setup:error.setup}:{})}:{})},status,status===429?{'Retry-After':'600'}:{});}
}

