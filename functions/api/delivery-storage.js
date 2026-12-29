// Cloudflare Pages: private direct-delivery Backblaze B2 bridge. Supabase remains the
// authoritative identity, gallery, payment and permission store during phase 1.
import {admin} from './ace.js';
import {createB2,b2Configured,MAX_PART} from '../../cloudflare/b2-storage.js';
const SUPA='https://shbecujbizdpikbdgqgb.supabase.co';
const PUBLIC='sb_publishable_DJkpEFKlgkv30y6YHZep2A_5xSxiTmc';
const U='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID=new RegExp('^'+U+'$','i'), KEY=new RegExp('^('+U+')/b2-('+U+')(?:[.]part-[1-9][0-9]*|[.]preview[.]jpg)?$','i');
const RASTER=/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd.microsoft.icon)$/i;
const MAX=MAX_PART, encoder=new TextEncoder();
const galleryFields='id,client_id,title,session_date,cover_file_id,payment_project_id,published,token_hash,invite_expires_at';
const hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const validId=s=>typeof s==='string'&&UUID.test(s);
const keyParts=s=>typeof s==='string'?s.match(KEY):null;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const noStore={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...noStore,'Content-Type':'application/json; charset=utf-8'}});
const ready=e=>Boolean(e.DELIVERY_B2_ROUTING==='true'&&b2Configured(e)&&e.SUPABASE_SERVICE_ROLE_KEY&&typeof e.DELIVERY_SIGNING_SECRET==='string'&&e.DELIVERY_SIGNING_SECRET.length>=32);
const writable=e=>ready(e)&&e.DELIVERY_B2_WRITES==='true';
async function upstream(url,options={}) {
 const r=await fetch(url,{...options,redirect:'manual'});
 if(r.status>=300&&r.status<400)fail(502,'Storage upstream redirected unexpectedly.');
 return r;
}
async function db(env,table,params,options={}) {
 const key=env.SUPABASE_SERVICE_ROLE_KEY;
 const url=SUPA+'/rest/v1/'+table+(params?'?'+new URLSearchParams(params):'');
 const r=await upstream(url,{method:options.method||'GET',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation',...(options.headers||{})},...(options.body===undefined?{}:{body:JSON.stringify(options.body)})});
 if(!r.ok)fail(502,'Gallery database unavailable.');
 return r.status===204?null:await r.json();
}
async function one(e,table,params){const rows=await db(e,table,{...params,limit:'1'});return Array.isArray(rows)?rows[0]||null:null;}
async function gallery(e,id){if(!validId(id))return null;return one(e,'delivery_galleries',{select:galleryFields,id:'eq.'+id});}
async function fileRow(e,id){if(!validId(id))return null;return one(e,'delivery_files',{select:'id,gallery_id,path,filename,mime,bytes,part_count',id:'eq.'+id});}
async function allFiles(e,id,limit=Infinity){
 const rows=[];
 for(let offset=0;offset<limit;offset+=500){const size=Math.min(500,limit-offset);const page=await db(e,'delivery_files',{select:'id,gallery_id,path,filename,mime,bytes,part_count',gallery_id:'eq.'+id,order:'created_at.asc,id.asc',limit:String(size),offset:String(offset)});rows.push(...page);if(page.length<size)break;}
 return rows;
}
async function userIdentity(request,body) {
 if(typeof body.token==='string'&&/^[a-f0-9]{64}$/.test(body.token))return {kind:'guest',hash:await digest(body.token)};
 const auth=request.headers.get('Authorization');if(!auth||!/^Bearer [\w.-]+$/.test(auth)||auth.length>12000)fail(401,'Sign in to your verified account.');
 const r=await upstream(SUPA+'/auth/v1/user',{headers:{apikey:PUBLIC,Authorization:auth}});
 if(!r.ok)fail(r.status>=500?502:401,'Sign in to your verified account.');
 const u=await r.json();if(!validId(u.id)||!u.email_confirmed_at||!u.email||u.is_anonymous)fail(401,'Sign in to your verified account.');
 return {kind:'account',id:u.id};
}
async function canRelease(e,g) {
 if(!g.payment_project_id)return true;
 return await db(e,'rpc/delivery_release_allowed',null,{method:'POST',body:{p_gallery:g.id}})===true;
}
async function authorize(e,g,who) {
 if(!g?.published)fail(404,'Gallery unavailable.');
 // Only B2 pilot media reaches this guard. Legacy account galleries keep their original policy.
 if(!Number.isFinite(Date.parse(g.invite_expires_at))||Date.parse(g.invite_expires_at)<=Date.now())fail(404,'The 72-hour gallery delivery window has ended.');
 if(who.kind==='guest'){
  if(!g.token_hash||g.token_hash!==who.hash||!Number.isFinite(Date.parse(g.invite_expires_at))||Date.parse(g.invite_expires_at)<=Date.now())fail(404,'Gallery unavailable.');
 }else if(who.kind==='account'){
  if(!validId(who.id)||!await one(e,'delivery_clients',{select:'id',id:'eq.'+g.client_id,account_id:'eq.'+who.id}))fail(404,'Gallery unavailable.');
 }else fail(403,'Gallery unavailable.');
 if(!await canRelease(e,g))fail(403,'Gallery pending full confirmed payment.');
 return g;
}
async function ownerGallery(e,key,write=false) {
 const p=keyParts(key);if(!p)fail(400,'Invalid private object key.');
 const g=await gallery(e,p[1]);if(!g)fail(404,'Gallery unavailable.');
 if(write&&g.published){
  // Existing published originals may never be replaced. Only a registered
  // photo's lightweight preview can be regenerated by its Studio owner.
  const f=key.endsWith('.preview.jpg')?await fileRow(e,p[2]):null;
  if(!f||f.gallery_id!==g.id||f.path+'.preview.jpg'!==key)fail(409,'Unpublish the gallery before changing originals.');
 }
 return g;
}
async function bucketList(e,id){
 if(!validId(id))fail(400,'Invalid gallery.');
 const objects=[];let cursor;
 do {const r=await e.deliveryBucket.list({prefix:id+'/b2-',limit:1000,...(cursor?{cursor}:{})});objects.push(...r.objects.filter(o=>keyParts(o.key)));if(r.truncated&&!r.cursor)fail(502,'Incomplete storage listing.');cursor=r.truncated?r.cursor:undefined;if(objects.length>100000)fail(413,'Gallery exceeds the listing limit.');}while(cursor);
 return objects;
}
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const un64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
async function hmac(e){return crypto.subtle.importKey('raw',encoder.encode(e.DELIVERY_SIGNING_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
async function sign(e,request,key,who,seconds,filename='',g=null){
 const expiry=Math.min(Date.now()+Math.min(900,seconds)*1000,who.kind==='owner'?Infinity:Date.parse(g?.invite_expires_at));
 if(!Number.isFinite(expiry)||expiry<=Date.now())fail(404,'Gallery unavailable.');
 const payload=b64(encoder.encode(JSON.stringify({key,who,expiry,filename})));
 const signature=b64(new Uint8Array(await crypto.subtle.sign('HMAC',await hmac(e),encoder.encode(payload))));
 const url=new URL('/api/delivery-storage',request.url);url.searchParams.set('ticket',payload+'.'+signature);return url.href;
}
async function readTicket(e,value){
 if(typeof value!=='string'||value.length>5000||!/^[-_A-Za-z0-9]+[.][-_A-Za-z0-9]+$/.test(value))fail(403,'Invalid media link.');
 try{const [p,s]=value.split('.');if(!await crypto.subtle.verify('HMAC',await hmac(e),un64(s),encoder.encode(p)))fail(403,'Invalid media link.');
 const ticket=JSON.parse(new TextDecoder().decode(un64(p)));if(!keyParts(ticket.key)||!Number.isFinite(ticket.expiry)||ticket.expiry<=Date.now())fail(403,'Media link expired.');return ticket;
 }catch{fail(403,'Invalid or expired media link.');}
}
function fileKeys(f){const n=Number(f.part_count||1);if(!Number.isSafeInteger(n)||n<1||n>100000)fail(502,'Invalid file parts.');return n>1?Array.from({length:n},(_,i)=>f.path+'.part-'+(i+1)):[f.path];}
function matchesFile(f,key){return f&&keyParts(f.path)&& (key===f.path+'.preview.jpg'||fileKeys(f).includes(key));}
function mediaResponse(o,name=''){
 if(!o)fail(404,'Media unavailable.');
 const type=o.httpMetadata?.contentType||'application/octet-stream';
 const headers={...noStore,'Content-Type':RASTER.test(type)?type:'application/octet-stream','Content-Length':String(o.size)};
 if(name||!RASTER.test(type))headers['Content-Disposition']="attachment; filename*=UTF-8''"+encodeURIComponent((name||'download').replace(/[\u0000-\u001f\u007f]/g,'_')).replace(/'/g,'%27');
 return new Response(o.body,{headers});
}
async function ticketResponse(e,request,ticket) {
 const p=keyParts(ticket.key),g=await gallery(e,p[1]);if(!g)fail(404,'Media unavailable.');
 if(ticket.who.kind==='owner'){
  if(!validId(ticket.who.id)||!await one(e,'studio_admins',{select:'user_id',user_id:'eq.'+ticket.who.id}))fail(403,'Owner access denied.');
 }else{
  await authorize(e,g,ticket.who);
  const f=await fileRow(e,p[2]);if(!f||f.gallery_id!==g.id||!matchesFile(f,ticket.key))fail(404,'Media unavailable.');
 }
 return mediaResponse(await e.deliveryBucket.get(ticket.key),ticket.filename);
}
async function legacy(request,body) {
 const headers={'Content-Type':'application/json',apikey:PUBLIC};const auth=request.headers.get('Authorization');if(auth)headers.Authorization=auth;
 return upstream(SUPA+'/functions/v1/private-gallery',{method:'POST',headers,body:JSON.stringify(body)});
}
async function b2Preview(e,request,f,who,g,keys) {
 if(!keyParts(f.path)||!RASTER.test(f.mime))return null;
 const preview=f.path+'.preview.jpg',path=keys.has(preview)?preview:Number(f.part_count||1)===1&&keys.has(f.path)?f.path:null;
 return path?sign(e,request,path,who,900,'',g):null;
}
async function client(e,request,body){
 if(!['list','view','download','favorite'].includes(body.action))fail(400,'Unknown gallery action.');
 if(body.action==='favorite'){
  const f=await fileRow(e,body.file);if(f&&keyParts(f.path)){const g=await gallery(e,f.gallery_id),who=await userIdentity(request,body);if(who.kind==='account'&&body.gallery!==f.gallery_id)fail(404,'Gallery unavailable.');await authorize(e,g,who);}
 }
 if(body.action==='download'){
  const f=await fileRow(e,body.file);
  if(f&&keyParts(f.path)){
   const g=await gallery(e,f.gallery_id),who=await userIdentity(request,body);
   if(who.kind==='account'&&body.gallery!==f.gallery_id)fail(404,'Gallery unavailable.');
   await authorize(e,g,who);
   const keys=fileKeys(f);
   // No fallback to an unverified origin or another client's storage object.
   if(keys.length===1){const url=await sign(e,request,keys[0],who,120,f.filename,g);await db(e,'rpc/delivery_record_activity',null,{method:'POST',body:{p_gallery:g.id,p_kind:'download'}});return reply({url});}
   const urls=await Promise.all(keys.map(k=>sign(e,request,k,who,900,'',g)));
   await db(e,'rpc/delivery_record_activity',null,{method:'POST',body:{p_gallery:g.id,p_kind:'download'}});
   return reply({urls});
  }
 }
 // Keep the original edge function as the single authority for existing gallery
 // access, account claiming, favorites, legacy downloads and view statistics.
 const response=await legacy(request,body);
 if(!response.ok||!['list','view'].includes(body.action))return new Response(response.body,{status:response.status,headers:{...noStore,'Content-Type':'application/json'}});
 const data=await response.json(),who=await userIdentity(request,body.action==='list'?{}:body);
 if(body.action==='view'&&data.gallery?.id&&Array.isArray(data.files)){
  const g=await gallery(e,data.gallery.id),records=await allFiles(e,data.gallery.id);
  if(records.some(f=>keyParts(f.path))){
   await authorize(e,g,who);const keys=new Set((await bucketList(e,g.id)).map(o=>o.key)),byId=new Map(records.map(f=>[f.id,f]));
   for(const f of data.files){const row=byId.get(f.id);if(row&&keyParts(row.path))f.preview=await b2Preview(e,request,row,who,g,keys);}
  }
 }else if(body.action==='list'&&Array.isArray(data.galleries)){
  // Legacy covers remain untouched unless their selected cover is an B2 photo,
  // or no legacy cover exists. The original edge function filtered these rows.
  const expired=new Set();
  for(const row of data.galleries){
   if(!validId(row.id))continue;
   const chosen=row.cover_file_id?await fileRow(e,row.cover_file_id):null;
   if(row.cover&&chosen&&chosen.gallery_id===row.id&&!keyParts(chosen.path))continue;
   const candidates=await allFiles(e,row.id,30),found=[...(chosen?.gallery_id===row.id?[chosen]:[]),...candidates.filter(f=>f.id!==chosen?.id)].filter(f=>keyParts(f.path));
   if(!found.length)continue;
   const g=await gallery(e,row.id);if(!Number.isFinite(Date.parse(g?.invite_expires_at))||Date.parse(g.invite_expires_at)<=Date.now()){expired.add(row.id);continue;}if(row.locked)continue;await authorize(e,g,who);const keys=new Set((await bucketList(e,row.id)).map(o=>o.key));
   for(const f of found){const url=await b2Preview(e,request,f,who,g,keys);if(url){row.cover=url;break;}}
  }
  data.galleries=data.galleries.filter(row=>!expired.has(row.id));
 }
 return reply(data);
}
async function owner(e,request,body){
 const id=await admin(request);
 switch(body.action){
  case 'owner-budget':{
   return reply(await e.deliveryBucket.budget());
  }
  case 'owner-release-check':{
   const g=await gallery(e,body.gallery);if(!g)fail(404,'Gallery unavailable.');return reply({allowed:await canRelease(e,g)});
  }
  case 'owner-list':{
   if(!await gallery(e,body.gallery))fail(404,'Gallery unavailable.');
   const objects=await bucketList(e,body.gallery);return reply({objects:objects.map(o=>({id:o.key,name:o.key.slice(body.gallery.length+1),metadata:{size:o.size}}))});
  }
  case 'owner-sign':{
   if(!Array.isArray(body.keys)||body.keys.length>100||body.keys.some(k=>!keyParts(k)))fail(400,'Invalid object list.');
   const galleryIds=new Set(body.keys.map(k=>keyParts(k)[1]));
   for(const g of galleryIds)if(!await gallery(e,g))fail(404,'Gallery unavailable.');
   return reply({urls:await Promise.all(body.keys.map(async key=>({path:key,signedUrl:await sign(e,request,key,{kind:'owner',id},900)})))});
  }
  case 'owner-remove':{
   if(!Array.isArray(body.keys)||body.keys.length>100||body.keys.some(k=>!keyParts(k)))fail(400,'Invalid object list.');
   if(!writable(e))fail(503,'Backblaze writes are disabled.');
   for(const g of new Set(body.keys.map(k=>keyParts(k)[1])))if((await gallery(e,g))?.published!==false)fail(409,'Unpublish before removing gallery files.');
   await e.deliveryBucket.delete(body.keys);return reply({removed:body.keys.length});
  }
  default:fail(400,'Unknown storage action.');
 }
}
export async function onRequest({request,env}){
 try {
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(origin&&origin!==url.origin)fail(403,'Cross-origin request denied.');
  if(request.method==='GET'&&url.searchParams.has('status'))return reply({ready:ready(env),writable:writable(env),provider:'b2'});
  if(!ready(env))fail(503,'Backblaze private gallery storage is not configured.');
  env={...env,deliveryBucket:createB2(env)};
  if(request.method==='GET'&&url.searchParams.has('ticket'))return await ticketResponse(env,request,await readTicket(env,url.searchParams.get('ticket')));
  if(request.method==='GET'&&url.searchParams.has('key')){
   await admin(request);const key=url.searchParams.get('key');await ownerGallery(env,key);return mediaResponse(await env.deliveryBucket.get(key));
  }
  if(request.method==='PUT'){
   if(!writable(env))fail(503,'Backblaze writes are disabled.');
   await admin(request);const key=url.searchParams.get('key');await ownerGallery(env,key,true);
   const length=Number(request.headers.get('Content-Length'));if(!Number.isSafeInteger(length)||length<1||length>MAX)fail(413,'File part must be between 1 byte and 8 MiB.');
   const payload=await request.arrayBuffer();if(payload.byteLength!==length||payload.byteLength>MAX)fail(413,'Invalid file part length.');
   const type=request.headers.get('Content-Type')||'application/octet-stream',sha256=await crypto.subtle.digest('SHA-256',payload);
   await env.deliveryBucket.put(key,payload,{sha256,httpMetadata:{contentType:RASTER.test(type)?type:'application/octet-stream'}});
   return reply({path:key,bytes:length});
  }
  if(request.method!=='POST')fail(405,'Request method not allowed.');
  const chunks=[];let size=0;const reader=request.body?.getReader();if(!reader)fail(400,'Missing request body.');while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>64000){await reader.cancel();fail(413,'Request too large.');}chunks.push(value);}const raw=await new Blob(chunks).text();
  let body;try{body=JSON.parse(raw);}catch{fail(400,'Invalid JSON request.');}
  if(!body||typeof body.action!=='string')fail(400,'Invalid action.');
  return body.action.startsWith('owner-')?await owner(env,request,body):await client(env,request,body);
 }catch(error){return reply({error:error.status?error.message:'Private storage is temporarily unavailable.'},error.status||502);}
}
