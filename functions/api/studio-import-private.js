/* Temporary owner-only cutover endpoint. Remove after verified import. */
import {ownerSession} from '../../cloudflare/studio-auth.js';
const origin='https://monsemedia.pages.dev', caps={planner:65000,finance:850000,workspace:440000};
const enc=new TextEncoder();
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const dataObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export async function onRequest({request:r,env:e}){
 try{
  if(new URL(r.url).origin!==origin||r.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Invalid origin.'},403);
  if(r.method!=='POST'||r.headers.get('Origin')!==origin)return json({error:'Invalid request.'},405);
  if(!await ownerSession(e,r))return json({error:'Sign in to Studio first.'},401);
  const db=e.STUDIO_PRIVATE_DB;
  if(typeof db?.batch!=='function')return json({error:'Private Studio database not configured.'},503);
  if(!r.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Expected a verified JSON backup.'},400);
  const input=r.body?.getReader();if(!input)return json({error:'Missing data.'},400);
  const chunks=[];let size=0;
  try{for(;;){const {done,value}=await input.read();if(done)break;size+=value.length;if(size>1400000){await input.cancel();return json({error:'Data too large.'},413);}chunks.push(value);}}finally{input.releaseLock();}
  const data=JSON.parse(await new Blob(chunks).text());
  if(!dataObject(data)||data.version!==1||!Array.isArray(data.documents)||data.documents.length!==3)return json({error:'Invalid migration file.'},400);
  const manifest=[],seen=new Set(),work=[];
  const add=(sql,...a)=>work.push(db.prepare(sql).bind(...a));
  const timestamp=new Date().toISOString();
  for(const row of data.documents){
   if(!dataObject(row)||!Object.hasOwn(caps,row.kind)||seen.has(row.kind)||!(row.document===null||dataObject(row.document)))return json({error:'Invalid migration section.'},400);
   const serialized=JSON.stringify(row.document);
   if(enc.encode(serialized).byteLength>caps[row.kind]||await hash(serialized)!==row.sha256)return json({error:'Import checksum or size mismatch.'},400);
   if(row.kind==='planner'&&row.document&&(!Array.isArray(row.document.tasks)||typeof row.document.notes!=='string'))return json({error:'Invalid planner backup.'},400);
   seen.add(row.kind);
   add('INSERT INTO mm_studio_private_migration(kind,verified_at) VALUES(?,?)',row.kind,'staged');
   if(row.document!==null)add('INSERT INTO mm_studio_private_state(kind,document,revision) VALUES(?,?,?)',row.kind,serialized,crypto.randomUUID());
   manifest.push({kind:row.kind,sha256:row.sha256,count:row.document===null?0:1});
  }
  // Plain INSERT deliberately aborts the entire transactional batch if any
  // section was already verified, or contains an earlier destination record.
  if(await db.prepare('SELECT count(*) AS total FROM mm_studio_private_migration').bind().first().then(x=>x.total))return json({error:'This database has already been imported.'},409);
  await db.batch(work);
  for(const item of manifest){
   const stored=await db.prepare('SELECT document FROM mm_studio_private_state WHERE kind=?').bind(item.kind).first();
   if(await hash(stored?.document??'null')!==item.sha256)return json({error:'Read-back verification failed. Do not use the restored records until reviewed.'},503);
  }
  await db.batch(manifest.map(({kind})=>db.prepare("UPDATE mm_studio_private_migration SET verified_at=? WHERE kind=? AND verified_at='staged'").bind(timestamp,kind)));
  return json({ok:true,manifest});
 }catch{return json({error:'The import could not be completed.'},503);}
}
