/* WebAuthn on the canonical Studio origin only; no Supabase or biometric
   data. Crypto verification is delegated to pinned SimpleWebAuthn. */
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {passkeyOwner,passkeyPassword,passkeyRate,passkeyBody,passkeyVerifiedSession} from './studio-auth.js';
const RP='monsemedia.pages.dev',ORIGIN='https://'+RP;
const MAX_KEYS=8,CHALLENGE_TTL=5*60*1000;
const enc=new TextEncoder();
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const hash=async s=>b64(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
// Opaque stable handle for the single owner (not an email or a password).
const USER_HANDLE='2TedVaQMVAYXYkQWdD1qVLC1TL16ubvUXXTCvqvcVnQ';
const ALGS=[-7,-257];
const err=(status,message)=>Object.assign(Error(message),{status});
const q=(e,sql,...args)=>e.STUDIO_AUTH_DB.prepare(sql).bind(...args);
const reply=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff',...(status===429?{'Retry-After':'600'}:{})}});
const schema=[
  'CREATE TABLE IF NOT EXISTS studio_passkeys (id TEXT PRIMARY KEY,scope TEXT NOT NULL,public_key TEXT NOT NULL,counter INTEGER NOT NULL CHECK(counter>=0),label TEXT NOT NULL,created_at INTEGER NOT NULL,last_used_at INTEGER,backed_up INTEGER NOT NULL CHECK(backed_up IN (0,1)))',
  'CREATE INDEX IF NOT EXISTS studio_passkeys_scope ON studio_passkeys(scope)',
  "CREATE TABLE IF NOT EXISTS studio_passkey_challenges (id_hash TEXT PRIMARY KEY,scope TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('register','login')),challenge TEXT NOT NULL,session_hash TEXT,label TEXT,expires_at INTEGER NOT NULL)",
  'CREATE INDEX IF NOT EXISTS studio_passkey_expiry ON studio_passkey_challenges(expires_at)'
];
const init=e=>e.STUDIO_AUTH_DB.batch(schema.map(sql=>e.STUDIO_AUTH_DB.prepare(sql)));
const validId=s=>typeof s==='string'&&s.length>=1&&s.length<=2048&&/^[A-Za-z0-9_-]+$/.test(s);
const validToken=s=>typeof s==='string'&&s.length===43&&/^[A-Za-z0-9_-]+$/.test(s);
const label=v=>typeof v==='string'?v.trim().slice(0,60)||'My passkey':'My passkey';
async function ready(e){
  try{await q(e,'SELECT id FROM studio_passkeys LIMIT 1').first();await q(e,'SELECT id_hash FROM studio_passkey_challenges LIMIT 1').first();return true;}
  catch(e){if(/no such table/i.test(String(e?.message)))return false;throw e;}
}
async function keys(e,scope){
  return (await q(e,'SELECT id,label,created_at,last_used_at,backed_up FROM studio_passkeys WHERE scope=? ORDER BY created_at DESC LIMIT 8',scope).all()).results||[];
}
async function newChallenge(e,scope,kind,options,sessionHash=null,name=null){
  const token=random(),now=Date.now();
  await q(e,'DELETE FROM studio_passkey_challenges WHERE id_hash IN (SELECT id_hash FROM studio_passkey_challenges WHERE expires_at<=? LIMIT 200)',now).run();
  await q(e,'INSERT INTO studio_passkey_challenges(id_hash,scope,kind,challenge,session_hash,label,expires_at) VALUES(?,?,?,?,?,?,?)',await hash(token),scope,kind,options.challenge,sessionHash,name,now+CHALLENGE_TTL).run();
  return reply({options,token});
}
async function consume(e,scope,kind,token,sessionHash=null){
  if(!validToken(token))throw err(400,'Passkey request expired. Try again.');
  // Delete atomically before verification: retries and concurrent replay fail.
  const row=await q(e,'DELETE FROM studio_passkey_challenges WHERE id_hash=? AND scope=? AND kind=? AND expires_at>? AND session_hash IS ? RETURNING challenge,label',await hash(token),scope,kind,Date.now(),sessionHash).first();
  if(!row)throw err(400,'Passkey request expired or was already used. Try again.');
  return row;
}
function requireOwner(owner){
  if(!owner.sessionHash)throw err(401,'Sign in to Studio first.');
}
export async function studioPasskeys({request:r,env:e}){
  try{
    // Explicit pin prevents enrollment/authentication on preview deployments.
    if(new URL(r.url).origin!==ORIGIN)return reply({available:false,error:'Use the production Monse Media Studio address.'},403);
    const owner=await passkeyOwner(e,r);
    const scope=await hash('monse-studio-passkey-scope\n'+owner.email+'\n'+(e.STUDIO_PASSKEY_EPOCH||'1'));
    if(r.method==='GET')return reply({available:true,authenticated:!!owner.sessionHash});
    if(r.method!=='POST')return reply({error:'Use GET or POST.'},405);
    if(r.headers.get('Origin')!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site')throw err(403,'Invalid request origin.');
    if(!r.headers.get('Content-Type')?.startsWith('application/json'))throw err(415,'Expected JSON.');
    const d=await passkeyBody(r);
    switch(d?.action){
      case 'list': {
        requireOwner(owner);
        return reply({keys:await ready(e)?await keys(e,scope):[]});
      }
      case 'register-start': {
        requireOwner(owner);
        await passkeyPassword(e,r,d.password);
        // DDL only after a valid owner session and fresh password.
        await init(e);
        const registered=await keys(e,scope);
        if(registered.length>=MAX_KEYS)throw err(409,'Remove an old passkey before adding another.');
        const options=await generateRegistrationOptions({rpName:'Monse Media Studio',rpID:RP,userName:owner.email,userDisplayName:'Studio owner',userID:unb64(USER_HANDLE),timeout:120000,attestationType:'none',supportedAlgorithmIDs:ALGS,authenticatorSelection:{residentKey:'required',requireResidentKey:true,userVerification:'required'},excludeCredentials:registered.map(k=>({id:k.id}))});
        return await newChallenge(e,scope,'register',options,owner.sessionHash,label(d.label));
      }
      case 'register-finish': {
        requireOwner(owner);
        await passkeyRate(e,r,'register');
        if(!await ready(e))throw err(409,'Start passkey setup again.');
        const challenge=await consume(e,scope,'register',d.token,owner.sessionHash);
        let v;try{v=await verifyRegistrationResponse({response:d.response,expectedChallenge:challenge.challenge,expectedOrigin:ORIGIN,expectedRPID:RP,requireUserPresence:true,requireUserVerification:true,supportedAlgorithmIDs:ALGS});}catch{throw err(400,'Passkey verification failed. Start setup again.');}
        if(!v.verified||!v.registrationInfo?.userVerified||v.registrationInfo.fmt!=='none')throw err(400,'Passkey verification failed.');
        const k=v.registrationInfo.credential;
        if(!validId(k.id)||!k.publicKey?.length||k.publicKey.length>4096||!Number.isSafeInteger(k.counter)||k.counter<0)throw err(400,'Invalid passkey.');
        const row=await q(e,'INSERT INTO studio_passkeys(id,scope,public_key,counter,label,created_at,backed_up) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM studio_passkeys WHERE scope=?)<? AND EXISTS (SELECT 1 FROM studio_auth_sessions WHERE token_hash=? AND expires_at>?) ON CONFLICT(id) DO NOTHING RETURNING id',k.id,scope,b64(k.publicKey),k.counter,challenge.label,Date.now(),v.registrationInfo.credentialBackedUp?1:0,scope,MAX_KEYS,owner.sessionHash,Date.now()).first();
        if(!row)throw err(409,'Passkey already registered, session expired, or device limit reached.');
        return reply({ok:true,keys:await keys(e,scope)});
      }
      case 'login-start': {
        await passkeyRate(e,r,'start');
        if(!await ready(e))throw err(409,'Sign in with your password and set up a passkey first.');
        // No credential IDs are disclosed to an unauthenticated caller.
        const options=await generateAuthenticationOptions({rpID:RP,timeout:120000,userVerification:'required',allowCredentials:[]});
        return await newChallenge(e,scope,'login',options);
      }
      case 'login-finish': {
        await passkeyRate(e,r,'verify');
        if(!await ready(e))throw err(409,'Set up a passkey first.');
        const challenge=await consume(e,scope,'login',d.token);
        if(!validId(d.response?.id)||d.response?.response?.userHandle!==USER_HANDLE)throw err(401,'Passkey was not recognized.');
        const k=await q(e,'SELECT id,public_key,counter FROM studio_passkeys WHERE id=? AND scope=?',d.response.id,scope).first();
        if(!k)throw err(401,'Passkey was not recognized.');
        let v;try{v=await verifyAuthenticationResponse({response:d.response,expectedChallenge:challenge.challenge,expectedOrigin:ORIGIN,expectedRPID:RP,requireUserVerification:true,credential:{id:k.id,publicKey:unb64(k.public_key),counter:Number(k.counter)}});}catch{throw err(401,'Passkey verification failed. Use your password or try again.');}
        if(!v.verified||!v.authenticationInfo?.userVerified)throw err(401,'Passkey verification failed.');
        const updated=await q(e,'UPDATE studio_passkeys SET counter=?,last_used_at=?,backed_up=? WHERE id=? AND scope=? AND counter=? RETURNING id',v.authenticationInfo.newCounter,Date.now(),v.authenticationInfo.credentialBackedUp?1:0,k.id,scope,k.counter).first();
        if(!updated)throw err(401,'Passkey changed. Try signing in again.');
        return await passkeyVerifiedSession(e,r,k.id,scope);
      }
      case 'revoke': {
        requireOwner(owner);
        await passkeyPassword(e,r,d.password);
        if(!await ready(e))throw err(404,'No passkey was found.');
        if(!validId(d.id))throw err(400,'Select a passkey to remove.');
        const found=await q(e,'SELECT id FROM studio_passkeys WHERE id=? AND scope=?',d.id,scope).first();
        if(!found)throw err(404,'Passkey was not found.');
        // Atomic revocation and session invalidation (including other devices).
        await e.STUDIO_AUTH_DB.batch([
          q(e,'DELETE FROM studio_passkeys WHERE id=? AND scope=?',d.id,scope),
          q(e,'DELETE FROM studio_passkey_challenges WHERE scope=?',scope),
          q(e,'DELETE FROM studio_auth_sessions')
        ]);
        return reply({ok:true,signInAgain:true});
      }
      default: throw err(400,'Unknown passkey action.');
    }
  }catch(error){
    const status=Number.isInteger(error.status)?error.status:503;
    return reply({error:status===503?'Passkey service unavailable. Your password sign-in is still available.':error.message},status);
  }
}
