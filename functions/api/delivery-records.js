import {paymentCutoverVerified} from '../../cloudflare/payment-cutover.js';
import {ownerSession} from '../../cloudflare/studio-auth.js';
import {clientSession} from '../../cloudflare/client-records.js';
import {createB2,b2Configured,MAX_PART} from '../../cloudflare/b2-storage.js';
const ORIGIN='https://monsemedia.pages.dev', ROUTE='/api/delivery-records';
const DAY=86400000, enc=new TextEncoder(), tokenOK=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t),
 idOK=t=>typeof t==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(t),
 raster=t=>/^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(t||'');
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; sandbox"};
const reply=(json,status=200)=>new Response(JSON.stringify(json),{status,headers:{...noStore,'Content-Type':'application/json; charset=utf-8'}});
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const required=(v,msg='Invalid request.')=>{if(!v)fail(400,msg);return v;};
const db=(e,s,...args)=>e.CLIENT_RECORDS_DB.prepare(s).bind(...args);
const one=(e,s,...args)=>db(e,s,...args).first();
const all=async(e,s,...args)=>(await db(e,s,...args).all()).results;
const run=(e,s,...args)=>db(e,s,...args).run();
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const hash=async v=>hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const nonce=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const base64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const ready=e=>e.DELIVERY_B2_D1==='true'&&e.CLIENT_RECORDS_DB?.prepare&&b2Configured(e)&&typeof e.DELIVERY_SIGNING_SECRET==='string'&&e.DELIVERY_SIGNING_SECRET.length>=32;
const writable=e=>e.DELIVERY_B2_D1_WRITES==='true';
const gallery=(e,id)=>one(e,'SELECT * FROM mm_b2_galleries WHERE id=?',id);
const files=(e,id)=>all(e,'SELECT * FROM mm_b2_files WHERE gallery_id=? ORDER BY rowid ASC',id);
const file=(e,g,id)=>one(e,'SELECT * FROM mm_b2_files WHERE gallery_id=? AND id=?',g,id);
const key=(f,part=1)=>f.gallery_id+'/b2-'+f.id+(f.parts===1?'':'.part-'+part);
const partBytes=(f,p)=>Math.min(MAX_PART,f.bytes-(p-1)*MAX_PART);
const clean=(x,n)=>typeof x==='string'?x.trim().replace(/[\u0000-\u001f\u007f]/g,'_').slice(0,n):'';
const safeGallery=g=>({id:g.id,title:g.title,session_date:g.session_date,number:'MM-'+String(g.sequence).padStart(4,'0'),delivery_expires_at:new Date(g.expires_at).toISOString()});
async function bounded(r,max){
 const reader=r.body?.getReader();if(!reader)fail(400,'Missing body.');
 const chunks=[];let length=0;try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>max){await reader.cancel();fail(413,'Body exceeds limit.');}chunks.push(value);}}finally{reader.releaseLock();}
 return new Blob(chunks);
}
async function getJSON(r){const payload=await bounded(r,8192);try{return JSON.parse(await payload.text());}catch{fail(400,'Expected JSON.');}}
async function trackedProject(e,id,account){
 return one(e,`SELECT w.record_json AS production FROM mm_records p JOIN mm_records w ON w.kind='project_production' AND w.id=p.id
   JOIN mm_accounts a ON a.id=p.owner_id AND a.disabled=0 AND a.verified_at IS NOT NULL
   WHERE p.kind='projects' AND p.id=? AND p.owner_id=? AND lower(trim(json_extract(p.record_json,'$.email')))=a.email COLLATE NOCASE`,id,account);
}
// A native gallery always requires its assigned, verified account's project, a
// confirmed total and enough settled ledger payments, net of refunds. No
// browser flag, unpublished fallback or unchecked null project grants release.
async function release(e,g){
 if(e.DELIVERY_B2_D1_LEDGER_AUTHORITATIVE!=='true')return false;
 const linked=await trackedProject(e,g.project_id,g.account_id);
 if(!linked)return false;
 const p=JSON.parse(linked.production);
 if(p.project_id!==g.project_id||!Number.isSafeInteger(p.total_cents)||p.total_cents<0||!['inquiry','quoted','deposit_pending','booked','captured','editing','review','ready','delivered'].includes(p.stage))return false;
 const rows=await all(e,"SELECT record_json FROM mm_records WHERE kind='project_payment_records' AND json_extract(record_json,'$.project_id')=? LIMIT 1001",g.project_id);
 if(rows.length>1000)return false;
 let net=0;for(const row of rows){const r=JSON.parse(row.record_json);if(r.voided_at)continue;if(!['payment','refund'].includes(r.kind)||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<1)return false;net+=(r.kind==='refund'?-r.amount_cents:r.amount_cents);if(!Number.isSafeInteger(net))return false;}
 return net>=p.total_cents;
}
async function permit(e,g,who){
 if(g?.state!=='published'||(who.kind==='account'?g.account_id!==who.id:g.guest_hash!==who.hash))fail(404,'Gallery unavailable.');
 if(g.expires_at<=Date.now())fail(410,'The 72-hour gallery delivery window has ended.');
 if(!await release(e,g))fail(403,'Gallery pending full confirmed payment.');
}
async function identity(e,r,d){
 if(d.token!==undefined){if(!tokenOK(d.token))fail(404,'Gallery unavailable.');return {kind:'guest',hash:await hash(d.token)};}
 const a=await clientSession(e,r);
 if(!a)fail(401,'Sign in to your verified client account.');
 return {kind:'account',id:a.id};
}
const signer=e=>crypto.subtle.importKey('raw',enc.encode(e.DELIVERY_SIGNING_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
async function signed(e,r,g,who,f,part,preview=false){
 const expiry=Math.min(g.expires_at,Date.now()+15*60000);
 const payload=base64(enc.encode(JSON.stringify({g:g.id,w:who,f:f.id,p:part,x:expiry,v:preview})));
 const sig=base64(new Uint8Array(await crypto.subtle.sign('HMAC',await signer(e),enc.encode('mm-b2-d1:'+payload))));
 const u=new URL(ROUTE,r.url);u.searchParams.set('ticket',payload+'.'+sig);return u.href;
}
function permitOwnerGallery(g){
 if(g?.state!=='published')fail(404,'Published gallery unavailable.');
 if(g.expires_at<=Date.now())fail(410,'The gallery photo window has ended. Use your independent backup.');
}
async function media(e,r,b,ticket){
 let t;try{
  if(!/^[\w-]{1,1500}\.[\w-]{43}$/.test(ticket))throw Error();
  const [p,s]=ticket.split('.');
  if(!await crypto.subtle.verify('HMAC',await signer(e),decode(s),enc.encode('mm-b2-d1:'+p)))throw Error();
  t=JSON.parse(new TextDecoder().decode(decode(p)));
  if(t.x<=Date.now())throw Error();
 }catch{fail(403,'Invalid or expired media link.');}
 // Account tickets remain bound to the live same-origin browser session.
 if(t.w.kind==='account'&&(await clientSession(e,r))?.id!==t.w.id)fail(401,'Sign in to view this photo.');
 const g=await gallery(e,t.g);
 if(t.w.kind==='owner'){
  if(!await ownerSession(e,r))fail(401,'Sign in to Studio to view your copy.');
  permitOwnerGallery(g);
 }else await permit(e,g,t.w);
 const f=await file(e,g.id,t.f);
 if(!f||!Number.isInteger(t.p)||t.p<1||t.p>f.parts)fail(404,'Media unavailable.');
 const o=await b.get(key(f,t.p));if(!o||o.size!==partBytes(f,t.p))fail(404,'Media unavailable.');
 const inline=t.v===true&&f.parts===1&&raster(f.mime);
 const headers={...noStore,'Content-Type':inline?f.mime:'application/octet-stream','Content-Length':String(o.size)};
 if(!inline)headers['Content-Disposition']="attachment; filename*=UTF-8''"+encodeURIComponent(f.filename).replace(/'/g,'%27');
 return new Response(o.body,{headers});
}
async function client(e,r,d){
 const who=await identity(e,r,d);
 if(d.action==='list'){
  if(who.kind!=='account')fail(404,'Gallery unavailable.');
  const rows=await all(e,"SELECT * FROM mm_b2_galleries WHERE account_id=? AND state='published' AND expires_at>? ORDER BY sequence DESC LIMIT 50",who.id,Date.now());
  const galleries=[];for(const g of rows){const locked=!await release(e,g);galleries.push({...safeGallery(g),locked,cover:null});}return reply({galleries});
 }
 const g=who.kind==='guest'?await one(e,'SELECT * FROM mm_b2_galleries WHERE guest_hash=?',who.hash):await gallery(e,required(idOK(d.gallery)&&d.gallery));
 await permit(e,g,who);
 if(d.action==='view'){
  const rows=await files(e,g.id);
  const data=await Promise.all(rows.map(async f=>({id:f.id,filename:f.filename,mime:f.mime,bytes:f.bytes,part_count:f.parts,favorite:!!f.favorite,preview:f.parts===1&&raster(f.mime)?await signed(e,r,g,who,f,1,true):null})));
  return reply({gallery:{...safeGallery(g),cover_file_id:data.find(f=>f.preview)?.id||null},files:data});
 }
 const f=await file(e,g.id,required(idOK(d.file)&&d.file));if(!f)fail(404,'Media unavailable.');
 if(d.action==='favorite'){required(typeof d.favorite==='boolean');await run(e,'UPDATE mm_b2_files SET favorite=? WHERE gallery_id=? AND id=?',d.favorite?1:0,g.id,f.id);return reply({favorite:d.favorite});}
 if(d.action!=='download')fail(400,'Unknown gallery action.');
 if(f.parts===1)return reply({url:await signed(e,r,g,who,f,1)});
 return reply({urls:await Promise.all(Array.from({length:f.parts},(_,i)=>signed(e,r,g,who,f,i+1)))});
}
const shareUrl=(r,token)=>new URL('/private-gallery.html?delivery=b2#token='+token,r.url).href;
async function owner(e,r,b,d){
 if(!await ownerSession(e,r))fail(401,'Sign in to Studio.');
 if(d.action==='owner-list'){
  const projects=await all(e,`SELECT p.id,p.owner_id AS account_id,
    json_extract(p.record_json,'$.service') AS service,
    json_extract(p.record_json,'$.event_date') AS event_date,
    a.first_name,a.last_name,a.email
    FROM mm_records p JOIN mm_records w ON w.kind='project_production' AND w.id=p.id
    JOIN mm_accounts a ON a.id=p.owner_id AND a.disabled=0 AND a.verified_at IS NOT NULL
    WHERE p.kind='projects' AND lower(trim(json_extract(p.record_json,'$.email')))=a.email COLLATE NOCASE
    ORDER BY p.rowid DESC LIMIT 250`);
  const galleries=await all(e,'SELECT id,sequence,account_id,project_id,title,session_date,state,expires_at FROM mm_b2_galleries ORDER BY sequence DESC LIMIT 250');
  return reply({projects,galleries,writable:writable(e),ledgerAuthoritative:e.DELIVERY_B2_D1_LEDGER_AUTHORITATIVE==='true'});
 }
 if(d.action==='owner-files'){
  const g=await gallery(e,required(idOK(d.gallery)&&d.gallery));if(!g)fail(404,'Gallery unavailable.');
  const rows=await files(e,g.id);
  return reply({files:rows.map(({id,filename,mime,bytes,parts})=>({id,filename,mime,bytes,parts})),partBytes:MAX_PART,releaseReady:await release(e,g)});
 }
 if(d.action==='owner-copy'){
  const g=await gallery(e,required(idOK(d.gallery)&&d.gallery));
  permitOwnerGallery(g);
  const f=await file(e,g.id,required(idOK(d.file)&&d.file));
  if(!f)fail(404,'File unavailable.');
  const who={kind:'owner'};
  if(d.preview===true){
   if(f.parts!==1||!raster(f.mime))fail(409,'Preview unavailable for this original. Download your copy instead.');
   return reply({url:await signed(e,r,g,who,f,1,true)});
  }
  return reply(f.parts===1?{url:await signed(e,r,g,who,f,1)}:{urls:await Promise.all(Array.from({length:f.parts},(_,i)=>signed(e,r,g,who,f,i+1)))});
 }
 if(!writable(e))fail(503,'Private gallery writes are paused.');
 if(d.action==='owner-create'){
  const title=required(clean(d.title,160)),account=required(idOK(d.account)&&d.account),id=required(idOK(d.project)&&d.project);
  if(!await trackedProject(e,id,account))fail(404,'Select the verified client and linked tracked project.');
  const date=d.session_date===undefined||d.session_date===''?null:required(typeof d.session_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.session_date)&&d.session_date);
  const next=await one(e,"INSERT INTO mm_b2_galleries(id,sequence,account_id,project_id,title,session_date) SELECT ?,COALESCE(MAX(sequence),1)+1,?,?,?,? FROM mm_b2_galleries RETURNING id,sequence",crypto.randomUUID(),account,id,title,date);
  return reply({id:next.id,number:'MM-'+String(next.sequence).padStart(4,'0')},201);
 }
 const g=await gallery(e,required(idOK(d.gallery)&&d.gallery));if(!g)fail(404,'Gallery unavailable.');
 if(d.action==='owner-rotate-link'){
  if(g.state!=='published'||g.expires_at<=Date.now())fail(409,'The gallery no longer has an active download window.');
  if(!await release(e,g))fail(403,'Full confirmed payment is required.');
  const token=nonce();
  const result=await run(e,"UPDATE mm_b2_galleries SET guest_hash=? WHERE id=? AND state='published' AND guest_hash=? AND expires_at>?",await hash(token),g.id,g.guest_hash,Date.now());
  if(result.meta.changes!==1)fail(409,'Gallery changed. Refresh and try again.');
  return reply({url:shareUrl(r,token),gallery:safeGallery(g)});
 }
 if(d.action==='owner-revoke'){
  const out=await run(e,"UPDATE mm_b2_galleries SET state='revoked',guest_hash=NULL,expires_at=NULL WHERE id=? AND state='published'",g.id);
  if(out.meta.changes!==1)fail(409,'Gallery is not published.');
  return reply({ok:true});
 }
 if(g.state!=='draft')fail(409,'Gallery is not an editable draft.');
 if(d.action==='owner-add-file'){
  const filename=required(clean(d.filename,160)),bytes=required(Number.isSafeInteger(d.bytes)&&d.bytes>0&&d.bytes<=8000000000&&d.bytes),id=crypto.randomUUID();
  const mime=raster(d.mime)?d.mime:'application/octet-stream',parts=Math.ceil(bytes/MAX_PART);
  const out=await run(e,"INSERT INTO mm_b2_files(id,gallery_id,filename,mime,bytes,parts) SELECT ?,id,?,?,?,? FROM mm_b2_galleries WHERE id=? AND state='draft' AND (SELECT count(*) FROM mm_b2_files WHERE gallery_id=?)<250 ON CONFLICT(gallery_id,filename) DO NOTHING",id,filename,mime,bytes,parts,g.id,g.id);
  if(out.meta.changes!==1)fail(409,'The draft changed, already contains this photo name, or exceeds 250 files.');
  return reply({id,parts,partBytes:MAX_PART},201);
 }
 if(d.action!=='owner-publish')fail(400,'Unknown Studio gallery action.');
 if(d.confirm!==true||d.backupConfirmed!==true)fail(400,'Confirm you have independently backed up the originals before publishing for 72 hours.');
 const recent=Date.now();
 if(!await one(e,"SELECT name FROM sqlite_master WHERE type='trigger' AND name='mm_b2_queue_retention_on_publish'")||
  !await one(e,"SELECT id FROM mm_b2_retention_worker_status WHERE id=1 AND checked_at BETWEEN ? AND ?",recent-20*60000,recent))fail(503,'Automatic gallery media retention is not set up or has stopped checking in.');
 if(!await release(e,g))fail(403,'Full confirmed payment is required.');
 const locked=await run(e,"UPDATE mm_b2_galleries SET state='checking' WHERE id=? AND state='draft'",g.id);if(locked.meta.changes!==1)fail(409,'Gallery is no longer editable.');
 try{
  const rows=await files(e,g.id);
  if(!rows.length)fail(409,'Upload gallery files first.');
  let cursor;const available=new Map();
  do{
   const page=await b.list({prefix:g.id+'/b2-',limit:1000,...(cursor?{cursor}:{})});
   for(const o of page.objects)available.set(o.key,o.size);
   if(available.size>3000||page.truncated&&(!page.cursor||page.cursor===cursor))fail(502,'Incomplete storage listing.');
   cursor=page.truncated?page.cursor:undefined;
  }while(cursor);
  for(const f of rows)for(let p=1;p<=f.parts;p++)if(available.get(key(f,p))!==partBytes(f,p))fail(409,'One or more original files are not fully uploaded.');
  const token=nonce(),expires=Date.now()+3*DAY;
  // The same atomic transition also queues retention via a trigger. D1 can
  // include the trigger's insert in metadata, so use the changed row itself.
  const published=await one(e,"UPDATE mm_b2_galleries SET state='published',guest_hash=?,expires_at=? WHERE id=? AND state='checking' RETURNING id",await hash(token),expires,g.id);
  if(!published)fail(409,'Gallery state changed.');
  return reply({gallery:{...safeGallery({...g,expires_at:expires})},url:shareUrl(r,token)});
 }catch(error){await run(e,"UPDATE mm_b2_galleries SET state='draft' WHERE id=? AND state='checking'",g.id);throw error;}
}
export async function deliver({request:r,env:e},makeBucket=createB2){
 try{
  const u=new URL(r.url),origin=r.headers.get('Origin');
  if(u.origin!==ORIGIN||(origin&&origin!==ORIGIN)||r.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'Invalid origin.');
  if(!ready(e))fail(503,'Cloudflare gallery delivery is off.');
  const verified=await one(e,"SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1");if(!verified)fail(503,'Client records are being verified.');
  if(!await paymentCutoverVerified(e.CLIENT_RECORDS_DB))fail(503,'Gallery delivery is paused until payments are verified.');
  const b=makeBucket(e);
  if(r.method==='GET'&&u.searchParams.has('ticket'))return await media(e,r,b,u.searchParams.get('ticket'));
  if(origin!==ORIGIN)fail(403,'Invalid request origin.');
  if(r.method==='PUT'){
   if(!await ownerSession(e,r))fail(401,'Sign in to Studio.');
   if(!writable(e))fail(503,'Private gallery writes are paused.');
   const id=required(u.searchParams.get('gallery')),f=await file(e,id,required(u.searchParams.get('file'))),part=Number(u.searchParams.get('part'));
   if(!f||!Number.isInteger(part)||part<1||part>f.parts)fail(404,'File part unavailable.');
   if((await gallery(e,id))?.state!=='draft')fail(409,'Gallery is no longer editable.');
   const expected=partBytes(f,part);
   const blob=await bounded(r,expected);if(blob.size!==expected)fail(400,'File part length does not match.');
   const data=await blob.arrayBuffer();
   await b.put(key(f,part),data,{sha256:await crypto.subtle.digest('SHA-256',data),httpMetadata:{contentType:f.mime}});
   return reply({bytes:data.byteLength});
  }
  if(r.method!=='POST')fail(405,'Method not allowed.');
  const d=await getJSON(r);required(typeof d?.action==='string');
  return d.action.startsWith('owner-')?await owner(e,r,b,d):await client(e,r,d);
 }catch(err){return reply({error:err.status?err.message:'Private gallery delivery temporarily unavailable.',...(err.status===403&&err.message==='Gallery pending full confirmed payment.'?{locked:true}:{})},err.status||503);}
}
export function onRequest(context){return deliver(context);}
