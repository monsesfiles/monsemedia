/* Client-only WebAuthn. Never accepts a Studio cookie or grants access by email. */
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {clientSession,validPassword,rate,body,reply,issue,token,sha,random,db,one,all,run,fail} from './client-records.js';
const RP='monsemedia.pages.dev',ORIGIN='https://'+RP,TTL=300000,MAX_KEYS=8,ALGS=[-7,-257];
const enc=new TextEncoder(),b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const validId=s=>typeof s==='string'&&s.length>=1&&s.length<=2048&&/^[A-Za-z0-9_-]+$/.test(s);
const validToken=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const schema=[
 'CREATE TABLE IF NOT EXISTS mm_client_passkeys (id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES mm_accounts(id),auth_version INTEGER NOT NULL,public_key TEXT NOT NULL,counter INTEGER NOT NULL CHECK(counter>=0),label TEXT NOT NULL,created_at INTEGER NOT NULL,last_used_at INTEGER,backed_up INTEGER NOT NULL CHECK(backed_up IN(0,1)))',
 'CREATE INDEX IF NOT EXISTS mm_client_passkeys_account ON mm_client_passkeys(account_id,auth_version)',
 "CREATE TABLE IF NOT EXISTS mm_client_passkey_challenges (id_hash TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('register','login')),challenge TEXT NOT NULL,account_id TEXT,auth_version INTEGER,session_hash TEXT,label TEXT,expires_at INTEGER NOT NULL)",
 'CREATE INDEX IF NOT EXISTS mm_client_passkey_expiry ON mm_client_passkey_challenges(expires_at)'
];
const init=e=>e.CLIENT_RECORDS_DB.batch(schema.map(sql=>e.CLIENT_RECORDS_DB.prepare(sql).bind()));
async function ready(e){
 try{await one(e,'SELECT id FROM mm_client_passkeys LIMIT 1');await one(e,'SELECT id_hash FROM mm_client_passkey_challenges LIMIT 1');return true;}
 catch(err){if(/no such table/i.test(String(err?.message)))return false;throw err;}
}
const rows=(e,a)=>all(e,'SELECT id,label,created_at,last_used_at,backed_up FROM mm_client_passkeys WHERE account_id=? AND auth_version=? ORDER BY created_at DESC LIMIT 8',a.id,a.auth_version);
async function challenge(e,kind,options,a=null,sessionHash=null,label=null){
 const raw=random(),now=Date.now();
 await run(e,'DELETE FROM mm_client_passkey_challenges WHERE id_hash IN(SELECT id_hash FROM mm_client_passkey_challenges WHERE expires_at<=? LIMIT 100)',now);
 await run(e,'INSERT INTO mm_client_passkey_challenges(id_hash,kind,challenge,account_id,auth_version,session_hash,label,expires_at) VALUES(?,?,?,?,?,?,?,?)',await sha(raw),kind,options.challenge,a?.id??null,a?.auth_version??null,sessionHash,label,now+TTL);
 return reply({options,token:raw});
}
async function consume(e,kind,raw,a=null,sessionHash=null){
 if(!validToken(raw))fail(400,'Passkey request expired. Try again.');
 const row=await one(e,'DELETE FROM mm_client_passkey_challenges WHERE id_hash=? AND kind=? AND expires_at>? AND account_id IS ? AND auth_version IS ? AND session_hash IS ? RETURNING challenge,label',await sha(raw),kind,Date.now(),a?.id??null,a?.auth_version??null,sessionHash);
 if(!row)fail(400,'Passkey request expired or was already used. Try again.');
 return row;
}
async function reauth(e,r,a,password){
 await rate(e,r,'passkey-password',a.email);
 if(!await validPassword(e,password,a))fail(401,'Incorrect password.');
}
export async function clientPasskeys({request:r,env:e}){
 try{
  if(new URL(r.url).origin!==ORIGIN)fail(403,'Use the production Monse Media address.');
  if(!e.CLIENT_RECORDS_DB?.prepare||!await one(e,"SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1"))fail(503,'Client accounts are not ready.');
  const a=await clientSession(e,r);
  if(r.method==='GET')return reply({available:true,authenticated:!!a});
  if(r.method!=='POST')fail(405,'Method not allowed.');
  if(r.headers.get('Origin')!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'Invalid request origin.');
  const d=await body(r);
  if(!d||typeof d!=='object')fail(400,'Invalid request.');
  if(['register-start','register-finish','list','revoke'].includes(d.action)&&!a)fail(401,'Sign in to a verified client account first.');
  switch(d.action){
   case 'list':return reply({keys:await ready(e)?await rows(e,a):[]});
   case 'register-start':{
    await reauth(e,r,a,d.password);
    await init(e);
    const keys=await rows(e,a);
    if(keys.length>=MAX_KEYS)fail(409,'Remove an old passkey before adding another.');
    const options=await generateRegistrationOptions({rpName:'Monse Media Client Space',rpID:RP,userName:a.email,userDisplayName:[a.first_name,a.last_name].filter(Boolean).join(' ')||a.email,userID:enc.encode(a.id),timeout:120000,attestationType:'none',supportedAlgorithmIDs:ALGS,authenticatorSelection:{residentKey:'required',requireResidentKey:true,userVerification:'required'},excludeCredentials:keys.map(k=>({id:k.id}))});
    return await challenge(e,'register',options,a,await sha(token(r)),typeof d.label==='string'?d.label.trim().slice(0,60)||'My passkey':'My passkey');
   }
   case 'register-finish':{
    await rate(e,r,'passkey-register',a.email);
    if(!await ready(e))fail(409,'Start passkey setup again.');
    const sid=await sha(token(r)),ch=await consume(e,'register',d.token,a,sid);
    let v;try{v=await verifyRegistrationResponse({response:d.response,expectedChallenge:ch.challenge,expectedOrigin:ORIGIN,expectedRPID:RP,requireUserPresence:true,requireUserVerification:true,supportedAlgorithmIDs:ALGS});}catch{fail(400,'Passkey verification failed. Start setup again.');}
    if(!v.verified||!v.registrationInfo?.userVerified||v.registrationInfo.fmt!=='none')fail(400,'Passkey verification failed.');
    const k=v.registrationInfo.credential;
    if(!validId(k.id)||!k.publicKey?.length||k.publicKey.length>4096||!Number.isSafeInteger(k.counter)||k.counter<0)fail(400,'Invalid passkey.');
    const saved=await one(e,'INSERT INTO mm_client_passkeys(id,account_id,auth_version,public_key,counter,label,created_at,backed_up) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM mm_client_passkeys WHERE account_id=? AND auth_version=?)<? AND EXISTS(SELECT 1 FROM mm_client_sessions s JOIN mm_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND s.account_id=? AND s.auth_version=? AND a.auth_version=s.auth_version AND a.disabled=0 AND a.verified_at IS NOT NULL) ON CONFLICT(id) DO NOTHING RETURNING id',k.id,a.id,a.auth_version,b64(k.publicKey),k.counter,ch.label,Date.now(),v.registrationInfo.credentialBackedUp?1:0,a.id,a.auth_version,MAX_KEYS,sid,Date.now(),a.id,a.auth_version);
    if(!saved)fail(409,'Passkey already registered, session changed, or device limit reached.');
    return reply({ok:true,keys:await rows(e,a)});
   }
   case 'login-start':{
    await rate(e,r,'passkey-start');
    if(!await ready(e))fail(409,'Sign in with your password and set up a passkey first.');
    return await challenge(e,'login',await generateAuthenticationOptions({rpID:RP,timeout:120000,userVerification:'required',allowCredentials:[]}));
   }
   case 'login-finish':{
    await rate(e,r,'passkey-login');
    if(!await ready(e))fail(409,'Set up a passkey first.');
    const ch=await consume(e,'login',d.token);
    if(!validId(d.response?.id))fail(401,'Passkey was not recognized.');
    const k=await one(e,'SELECT k.id,k.account_id,k.auth_version,k.public_key,k.counter FROM mm_client_passkeys k JOIN mm_accounts a ON a.id=k.account_id AND a.auth_version=k.auth_version WHERE k.id=? AND a.disabled=0 AND a.verified_at IS NOT NULL AND a.password_hash IS NOT NULL',d.response.id);
    if(!k||d.response?.response?.userHandle!==b64(enc.encode(k.account_id)))fail(401,'Passkey was not recognized.');
    let v;try{v=await verifyAuthenticationResponse({response:d.response,expectedChallenge:ch.challenge,expectedOrigin:ORIGIN,expectedRPID:RP,requireUserVerification:true,credential:{id:k.id,publicKey:unb64(k.public_key),counter:Number(k.counter)}});}catch{fail(401,'Passkey verification failed. Use your password or try again.');}
    if(!v.verified||!v.authenticationInfo?.userVerified)fail(401,'Passkey verification failed.');
    const updated=await one(e,'UPDATE mm_client_passkeys SET counter=?,last_used_at=?,backed_up=? WHERE id=? AND account_id=? AND auth_version=? AND counter=? RETURNING id',v.authenticationInfo.newCounter,Date.now(),v.authenticationInfo.credentialBackedUp?1:0,k.id,k.account_id,k.auth_version,k.counter);
    if(!updated)fail(401,'Passkey changed. Try signing in again.');
    return await issue(e,r,{id:k.account_id,auth_version:k.auth_version},k.id);
   }
   case 'revoke':{
    await reauth(e,r,a,d.password);
    if(!await ready(e)||!validId(d.id))fail(404,'Passkey not found.');
    const existing=await one(e,'SELECT id FROM mm_client_passkeys WHERE id=? AND account_id=? AND auth_version=?',d.id,a.id,a.auth_version);
    if(!existing)fail(404,'Passkey not found.');
    await e.CLIENT_RECORDS_DB.batch([db(e,'DELETE FROM mm_client_passkeys WHERE id=? AND account_id=? AND auth_version=?',d.id,a.id,a.auth_version),db(e,'DELETE FROM mm_client_passkey_challenges WHERE account_id=? AND auth_version=?',a.id,a.auth_version),db(e,'DELETE FROM mm_client_sessions WHERE account_id=? AND auth_version=?',a.id,a.auth_version)]);
    return reply({ok:true,signInAgain:true});
   }
   default:fail(400,'Unknown passkey action.');
  }
 }catch(err){return reply({error:err.status?err.message:'Passkey service unavailable. Your password sign-in is still available.'},err.status||503,err.status===429?{'Retry-After':'600'}:{});}
}
