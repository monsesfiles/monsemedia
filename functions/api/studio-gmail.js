/* Studio-only Gmail metadata; optional confirmed archive removes INBOX only. Never calls the AI stack. */
import {admin as requireStudioAdmin} from './ace.js';

const SCOPE='https://www.googleapis.com/auth/gmail.metadata';
const ARCHIVE_SCOPE='https://www.googleapis.com/auth/gmail.modify';
const scopes={metadata:SCOPE,archive:ARCHIVE_SCOPE};
const GOOGLE='https://oauth2.googleapis.com';
const GMAIL='https://gmail.googleapis.com/gmail/v1/users/me';
const ROUTE='/api/studio-gmail';
const TTL=600_000;
const SLOTS=new Set(['personal','school']);
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const idPattern=/^[a-zA-Z0-9_-]{1,90}$/;
const emailPattern=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const safeHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const enc=new TextEncoder(), dec=new TextDecoder();
const fail=(status,message)=>{throw Object.assign(new Error(message),{status,show:true});};
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...safeHeaders,'Content-Type':'application/json; charset=utf-8'}});
const bytes64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const from64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const random=size=>crypto.getRandomValues(new Uint8Array(size));
const digest=async value=>bytes64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))));
function origin(env){
  const value=env.STUDIO_GMAIL_ORIGIN||'https://monsemedia.pages.dev';
  try{const u=new URL(value);if(u.origin!==value||u.protocol!=='https:')return null;return value;}catch{return null;}
}
function config(env){
  return !!(env.STUDIO_GMAIL_DB?.prepare && env.STUDIO_GOOGLE_CLIENT_ID && env.STUDIO_GOOGLE_CLIENT_SECRET && tokenPattern.test(env.STUDIO_GMAIL_TOKEN_KEY||'') && origin(env));
}
async function key(env){return crypto.subtle.importKey('raw',from64(env.STUDIO_GMAIL_TOKEN_KEY),'AES-GCM',false,['encrypt','decrypt']);}
async function seal(env,value,context){
  const iv=random(12);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(context)},await key(env),enc.encode(value));
  return bytes64(iv)+'.'+bytes64(new Uint8Array(cipher));
}
async function open(env,value,context){
  const [iv,cipher]=value.split('.');
  return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(iv),additionalData:enc.encode(context)},await key(env),from64(cipher)));
}
const stmt=(env,sql,...params)=>env.STUDIO_GMAIL_DB.prepare(sql).bind(...params);
async function upstream(url,options={}){
  let response;
  try{response=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(12_000)});}catch{fail(502,'Google is temporarily unavailable. Try again.');}
  if(response.status>=300&&response.status<400)fail(502,'Google returned an unexpected redirect.');
  return response;
}
async function json(response){
  try{return await response.json();}catch{fail(502,'Google returned an invalid response.');}
}
async function form(path,data){
  return upstream(GOOGLE+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data)});
}
const gmail=(path,token)=>upstream(GMAIL+path,{headers:{Authorization:'Bearer '+token}});
const redirectUri=env=>origin(env)+ROUTE;
const archiveEnabled=env=>env.STUDIO_GMAIL_ARCHIVE_ENABLED==='true';
const selectionContext=(owner,row)=>'gmail-archive:'+owner+':'+row.slot+':'+row.email;
const slotContext=(owner,slot,email)=>'gmail-token:'+owner+':'+slot+':'+email;
function slotOf(input){if(!SLOTS.has(input))fail(400,'Choose Personal or School.');return input;}
async function lookup(env,owner,slot){
  return stmt(env,'SELECT slot,email,encrypted_token,access_mode FROM studio_gmail_accounts WHERE owner = ? AND slot = ?',owner,slot).first();
}
async function begin(env,owner,slot,upgrade=false){
  const current=await lookup(env,owner,slot);
  if(upgrade&&(!archiveEnabled(env)||!current))fail(403,'Connect this mailbox read-only before enabling archive access.');
  const mode=upgrade||current?.access_mode==='archive'&&archiveEnabled(env)?'archive':'metadata';
  const state=bytes64(random(32)),verifier=bytes64(random(32)),hash=await digest(state),now=Date.now();
  await stmt(env,'DELETE FROM studio_gmail_oauth WHERE expires_at <= ? OR (owner = ? AND slot = ?)',now,owner,slot).run();
  await stmt(env,'INSERT INTO studio_gmail_oauth (state_hash,owner,slot,encrypted_verifier,expires_at,grant_mode) VALUES (?,?,?,?,?,?)',hash,owner,slot,await seal(env,verifier,'gmail-state:'+owner+':'+hash),now+TTL,mode).run();
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:env.STUDIO_GOOGLE_CLIENT_ID,redirect_uri:redirectUri(env),response_type:'code',scope:scopes[mode],access_type:'offline',prompt:'select_account consent',state,code_challenge:await digest(verifier),code_challenge_method:'S256'}).toString();
  return {url:url.href,state};
}
async function complete(env,owner,state,code){
  if(typeof state!=='string'||!tokenPattern.test(state)||typeof code!=='string'||code.length<1||code.length>2048)fail(400,'Start Gmail setup again.');
  const hash=await digest(state);
  // A consumed state cannot be replayed; another owner cannot consume it.
  const flow=await stmt(env,'DELETE FROM studio_gmail_oauth WHERE state_hash = ? AND owner = ? AND expires_at > ? RETURNING slot,encrypted_verifier,grant_mode',hash,owner,Date.now()).first();
  if(!flow)fail(400,'Gmail setup expired. Start again in Studio.');
  const slot=slotOf(flow.slot),mode=flow.grant_mode;
  if(!Object.hasOwn(scopes,mode)||mode==='archive'&&!archiveEnabled(env))fail(403,'Optional archive access is unavailable.');
  const res=await form('/token',{client_id:env.STUDIO_GOOGLE_CLIENT_ID,client_secret:env.STUDIO_GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri(env),code,grant_type:'authorization_code',code_verifier:await open(env,flow.encrypted_verifier,'gmail-state:'+owner+':'+hash)});
  if(!res.ok)fail(400,'Google could not authorize this mailbox. Start Gmail setup again.');
  const grant=await json(res);
  const scope=String(grant.scope||'').trim().split(/\s+/).filter(Boolean);
  if(scope.length!==1||scope[0]!==scopes[mode]||typeof grant.access_token!=='string')fail(403,'Google did not grant the expected permission for this mailbox.');
  const prof=await gmail('/profile?fields=emailAddress',grant.access_token);
  if(!prof.ok)fail(502,'Gmail could not verify this account.');
  const email=String((await json(prof)).emailAddress||'').toLowerCase();
  if(email.length>254||!emailPattern.test(email))fail(502,'Gmail returned no valid account address.');
  const existing=await lookup(env,owner,slot);
  if(mode==='archive'&&!existing)fail(409,'The mailbox was disconnected. Connect it read-only again first.');
  if(existing&&existing.email!==email)fail(409,'Disconnect the current mailbox in this slot before connecting a different one.');
  const dupe=await stmt(env,'SELECT slot FROM studio_gmail_accounts WHERE owner = ? AND email = ? AND slot <> ?',owner,email,slot).first();
  if(dupe)fail(409,'This Gmail account is already connected in the other slot.');
  if(typeof grant.refresh_token!=='string'||!grant.refresh_token||grant.refresh_token.length>4096)fail(400,'Google did not issue a refresh token. Review app access in your Google Account and try again.');
  const saved=await stmt(env,'INSERT INTO studio_gmail_accounts (owner,slot,email,encrypted_token,updated_at,access_mode) VALUES (?,?,?,?,?,?) ON CONFLICT(owner,slot) DO UPDATE SET encrypted_token=excluded.encrypted_token,updated_at=excluded.updated_at,access_mode=excluded.access_mode WHERE studio_gmail_accounts.email=excluded.email',owner,slot,email,await seal(env,grant.refresh_token,slotContext(owner,slot,email)),Date.now(),mode).run();
  if(saved.meta?.changes!==1)fail(409,'The mailbox slot changed. Refresh Studio before trying again.');
  return {connected:true,slot,email};
}
async function refresh(env,owner,row){
  const res=await form('/token',{client_id:env.STUDIO_GOOGLE_CLIENT_ID,client_secret:env.STUDIO_GOOGLE_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:await open(env,row.encrypted_token,slotContext(owner,row.slot,row.email))});
  const data=await json(res);
  if(!res.ok){
    if(data.error==='invalid_grant')fail(409,'Google access expired or was revoked. Reconnect this mailbox.');
    fail(502,'Google could not refresh this mailbox right now.');
  }
  if((data.scope&&data.scope!==scopes[row.access_mode])||typeof data.access_token!=='string')fail(403,'Google did not return the expected mailbox access.');
  return data.access_token;
}
export function triage(labels,subject){
  if(labels.includes('STARRED')||labels.includes('IMPORTANT'))return 'attention';
  if(/\b(due|deadline|action required|assignment|exam|registration|financial aid|tuition|invoice|overdue|past due|security alert|password reset|cancellation|schedule change|cancelled|canceled|vencimiento|examen|matr[ií]cula|pago pendiente|acci[oó]n requerida)\b/i.test(subject))return 'attention';
  if(labels.some(x=>['CATEGORY_PROMOTIONS','CATEGORY_SOCIAL','CATEGORY_FORUMS'].includes(x)))return 'review';
  return 'inbox';
}
function metadata(msg){
  if(!idPattern.test(msg.id)||!idPattern.test(msg.threadId))return null;
  const headers=Array.isArray(msg.payload?.headers)?msg.payload.headers:[];
  // Email labels and headers are untrusted strings. Render as text only.
  const header=name=>String(headers.find(h=>h.name?.toLowerCase()===name)?.value||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,240);
  const subject=header('subject'),labels=Array.isArray(msg.labelIds)?msg.labelIds:[];
  const date=Number(msg.internalDate);
  return {thread:msg.threadId,subject,from:header('from'),time:Number.isFinite(date)&&date>0&&date<=8640000000000000?date:null,group:triage(labels,subject)};
}
const metadataQuery=new URLSearchParams([['format','metadata'],['metadataHeaders','From'],['metadataHeaders','Subject'],['fields','id,threadId,labelIds,internalDate,payload(headers)']]);
async function fetchMetadata(id,token){
  const response=await gmail('/messages/'+encodeURIComponent(id)+'?'+metadataQuery,token);
  if(response.status===404)return null;
  if(!response.ok)fail(502,'Gmail could not read some message headers. Try again.');
  return json(response);
}
async function archive(env,owner,slot,selections,confirmed){
  if(!archiveEnabled(env)||confirmed!==true)fail(403,'Review and confirm archive selections in Studio.');
  if(!Array.isArray(selections)||selections.length<1||selections.length>12||selections.some(s=>typeof s!=='string'||s.length>360||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(s)))fail(400,'Invalid archive selections. Refresh Studio.');
  const row=await lookup(env,owner,slot);
  if(row?.access_mode!=='archive')fail(403,'This mailbox has not granted optional archive access.');
  const ids=[];
  for(const selection of selections){
    let value;try{value=JSON.parse(await open(env,selection,selectionContext(owner,row)));}catch{fail(400,'Archive selection is stale or belongs to a different inbox.');}
    if(!idPattern.test(value.id)||!Number.isFinite(value.expires)||value.expires<Date.now()||ids.includes(value.id))fail(400,'Archive selection expired or was duplicated. Refresh first.');
    ids.push(value.id);
  }
  const token=await refresh(env,owner,row);
  for(let i=0;i<ids.length;i+=4){
    const batch=await Promise.all(ids.slice(i,i+4).map(id=>fetchMetadata(id,token)));
    if(batch.some((m,j)=>m?.id!==ids[i+j]||!m.labelIds?.includes('INBOX')||!m.labelIds.includes('UNREAD')||metadata(m)?.group!=='review'))fail(409,'A selection changed or no longer qualifies. Refresh; nothing was archived.');
  }
  const response=await upstream(GMAIL+'/messages/batchModify',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({ids,removeLabelIds:['INBOX']})});
  if(!response.ok)fail(502,'Gmail did not confirm the archive. Refresh before retrying.');
  return {archived:ids.length};
}
async function inbox(env,owner,slot){
  const row=await lookup(env,owner,slot);
  if(!row)fail(404,'That mailbox is not connected.');
  const token=await refresh(env,owner,row);
  const [list,count]=await Promise.all([
    gmail('/messages?maxResults=12&labelIds=INBOX&labelIds=UNREAD&fields=messages(id)',token),
    gmail('/labels/INBOX?fields=messagesUnread',token)
  ]);
  if(!list.ok||!count.ok)fail(502,'Gmail could not read this inbox. Try again.');
  const listBody=await json(list),countBody=await json(count);
  const ids=(Array.isArray(listBody.messages)?listBody.messages:[]).map(m=>m.id).filter(id=>idPattern.test(id)).slice(0,12);
  const items=[];
  for(let i=0;i<ids.length;i+=4){
    const batch=await Promise.all(ids.slice(i,i+4).map(async id=>{
      const message=await fetchMetadata(id,token);
      const item=message?.id===id?metadata(message):null;
      if(item?.group==='review'&&archiveEnabled(env)&&row.access_mode==='archive'){
        item.selection=await seal(env,JSON.stringify({id,expires:Date.now()+TTL}),selectionContext(owner,row));
      }
      return item;
    }));
    items.push(...batch.filter(Boolean));
  }
  return {unread:Number.isSafeInteger(countBody.messagesUnread)&&countBody.messagesUnread>=0?countBody.messagesUnread:null,items:items.sort((a,b)=>(b.time||0)-(a.time||0))};
}
async function disconnect(env,owner,slot){
  const row=await lookup(env,owner,slot);
  if(!row)return {connected:false};
  const response=await form('/revoke',{token:await open(env,row.encrypted_token,slotContext(owner,row.slot,row.email))});
  if(!response.ok){
    // Google returns invalid_token when the grant is already gone.
    if(response.status!==400||(await json(response)).error!=='invalid_token')fail(502,'Google could not revoke access. The connection was not removed.');
  }
  const result=await stmt(env,'DELETE FROM studio_gmail_accounts WHERE owner = ? AND slot = ? AND encrypted_token = ?',owner,slot,row.encrypted_token).run();
  if(result.meta?.changes!==1)fail(409,'The mailbox connection changed. Refresh Studio and check it.');
  return {connected:false};
}
function callback(request,env){
  const u=new URL(request.url),state=u.searchParams.get('state')||'',code=u.searchParams.get('code')||'';
  if(!tokenPattern.test(state))return reply({error:'Start Gmail setup again in Studio.'},400);
  const hash=new URLSearchParams(u.searchParams.has('error')||!code||code.length>2048?{gmail_state:state,gmail_status:'cancelled'}:{gmail_state:state,gmail_code:code});
  return new Response(null,{status:303,headers:{...safeHeaders,Location:origin(env)+'/admin.html#'+hash}});
}
export async function onRequest({request,env}){
  try{
    if(!origin(env)||new URL(request.url).origin!==origin(env))return reply({error:'Gmail is only available from your configured Studio site.'},403);
    if(request.method==='GET')return callback(request,env);
    if(request.method!=='POST')return reply({error:'Method not allowed.'},405);
    if(request.headers.get('Origin')!==origin(env)||!/^application\/json\b/.test(request.headers.get('Content-Type')||''))return reply({error:'Use the Studio page to access Gmail.'},403);
    const owner=await requireStudioAdmin(request);
    const raw=await request.text();
    if(raw.length>4096)fail(413,'Request is too large.');
    let body;try{body=JSON.parse(raw);}catch{fail(400,'Invalid Studio request.');}
    if(body?.action==='status'){
      if(!config(env))return reply({configured:false,accounts:[]});
      const rows=await stmt(env,'SELECT slot,email,access_mode FROM studio_gmail_accounts WHERE owner = ? ORDER BY slot',owner).all();
      return reply({configured:true,archiveEnabled:archiveEnabled(env),accounts:rows.results||[]});
    }
    if(!config(env))fail(503,'Gmail setup is not configured yet.');
    if(body?.action==='begin')return reply(await begin(env,owner,slotOf(body.slot),body.archive===true));
    if(body?.action==='complete')return reply(await complete(env,owner,body.state,body.code));
    if(body?.action==='inbox')return reply(await inbox(env,owner,slotOf(body.slot)));
    if(body?.action==='archive')return reply(await archive(env,owner,slotOf(body.slot),body.selections,body.confirmed));
    if(body?.action==='disconnect')return reply(await disconnect(env,owner,slotOf(body.slot)));
    fail(400,'Unknown Gmail action.');
  }catch(error){
    const status=Number.isInteger(error.status)?error.status:500;
    return reply({error:error.show?error.message:status<500?'Studio administrator sign-in is required.':'Studio Gmail is temporarily unavailable. Try again.'},status);
  }
}
