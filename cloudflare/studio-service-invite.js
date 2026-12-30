// Staging read-only capability. Separate from owner write, verified-client and gallery routes.
const tokenOK=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const production='https://monsemedia.pages.dev';
const validDate=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const text=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
const unavailable=()=>reply({error:'Invitation unavailable.'},404);
const paused=()=>reply({error:'Native invitations are not available.'},503);
async function readToken(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return null;
 const reader=request.body?.getReader();if(!reader)return null;
 try{
  let size=0;const parts=[];
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>256){await reader.cancel();return null;}
   parts.push(value);
  }
  const input=JSON.parse(await new Blob(parts).text());
  return input&&Object.keys(input).length===1&&tokenOK(input.token)?input.token:null;
 }catch{return null;}finally{reader.releaseLock();}
}
export const guestReaderEnabled=(env,u)=>env.STUDIO_D1_GUEST_SERVICE_READ==='true'&&
 !!env.CLIENT_RECORDS_DB?.prepare&&!!env.STUDIO_D1_GUEST_SERVICE_ORIGIN&&u.origin!==production;
export async function readStudioServiceInvite({request,env}){
 const u=new URL(request.url), configured=env.STUDIO_D1_GUEST_SERVICE_ORIGIN, db=env.CLIENT_RECORDS_DB;
 if(!guestReaderEnabled(env,u))return paused();
 if(u.protocol!=='https:'||u.origin!==configured||request.headers.get('Origin')!==u.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'||u.search)return reply({error:'Invalid request origin or route.'},403);
 if(request.method!=='POST')return reply({error:'Method not allowed.'},405);
 const token=await readToken(request);
 if(!token)return unavailable();
 try{
  if(!await db.prepare("SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1").first())return paused();
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),n=>n.toString(16).padStart(2,'0')).join('');
  const now=new Date().toISOString();
  const row=await db.prepare(`
    SELECT json_extract(p.record_json,'$.service') AS service,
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
  if(!service)return unavailable();
  return reply({service,category:text(v.category,100),requested_date:validDate(v.requested_date)?v.requested_date:null,status:v.status});
 }catch{return paused();}
}
