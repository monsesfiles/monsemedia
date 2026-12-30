import {ownerSession} from './studio-auth.js';

const ORIGIN='https://monsemedia.pages.dev';
const caps=new Map([['planner',65000],['finance',850000],['workspace',440000]]);
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const enc=new TextEncoder();
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function planner(d){
 if(!Array.isArray(d.tasks)||d.tasks.length>100||typeof d.notes!=='string'||d.notes.length>12000)return false;
 const ids=new Set();
 for(const t of d.tasks){
   if(!object(t)||typeof t.id!=='string'||t.id.length<1||t.id.length>80||ids.has(t.id)||typeof t.text!=='string'||t.text.length>240||!t.text.trim()||typeof t.done!=='boolean')return false;
   ids.add(t.id);
 }
 return true;
}
async function readBody(r,limit){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return {status:415};
 const input=r.body?.getReader();if(!input)return {status:400};
 const chunks=[];let n=0;
 try{
  while(true){const {done,value}=await input.read();if(done)break;n+=value.length;if(n>limit){try{await input.cancel();}catch{}return {status:413};}chunks.push(value);}
 }finally{input.releaseLock();}
 const b=new Uint8Array(n);let offset=0;
 for(const c of chunks){b.set(c,offset);offset+=c.length;}
 try{return {value:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))};}catch{return {status:400};}
}
export async function studioPrivate({request:r,env:e}){
 try{
  const url=new URL(r.url),kind=url.searchParams.get('kind'),cap=caps.get(kind);
  if(url.origin!==ORIGIN||r.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Invalid request origin.'},403);
  if(!cap)return json({error:'Unknown Studio section.'},404);
  if(!['GET','POST'].includes(r.method))return json({error:'Method not allowed.'},405);
  if(r.method==='POST'&&r.headers.get('Origin')!==ORIGIN)return json({error:'Invalid request origin.'},403);
  if(!await ownerSession(e,r))return json({error:'Sign in to Studio first.'},401);
  if(!e.STUDIO_PRIVATE_DB?.prepare)return json({ready:false},503);
  const q=(sql,...args)=>e.STUDIO_PRIVATE_DB.prepare(sql).bind(...args);
  const marker=await q('SELECT verified_at FROM mm_studio_private_migration WHERE kind=?',kind).first();
  if(!marker?.verified_at||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(marker.verified_at)||!Number.isFinite(Date.parse(marker.verified_at)))return json({ready:false},503);
  if(r.method==='GET'){
   const saved=await q('SELECT document,revision FROM mm_studio_private_state WHERE kind=?',kind).first();
   return json({ready:true,document:saved?JSON.parse(saved.document):null,revision:saved?.revision??null});
  }
  const b=await readBody(r,cap+1024);
  if(b.status)return json({error:'Invalid or oversized Studio record.'},b.status);
  const d=b.value;
  if(!object(d)||!object(d.document)||!(d.revision===null||(typeof d.revision==='string'&&/^[a-f0-9-]{36}$/i.test(d.revision))))return json({error:'Invalid Studio record.'},400);
  if(kind==='planner'&&!planner(d.document))return json({error:'Check your planner tasks and notes.'},400);
  const value=JSON.stringify(d.document);if(enc.encode(value).byteLength>cap)return json({error:'Studio storage limit reached. No saved data changed.'},413);
  const revision=crypto.randomUUID();
  const result=d.revision===null?
   await q('INSERT INTO mm_studio_private_state (kind,document,revision) VALUES(?,?,?) ON CONFLICT(kind) DO NOTHING',kind,value,revision).run():
   await q('UPDATE mm_studio_private_state SET document=?,revision=? WHERE kind=? AND revision=?',value,revision,kind,d.revision).run();
  if(result.meta?.changes!==1)return json({error:'Changed in another session. Reload before saving again.'},409);
  return json({ready:true,revision});
 }catch{return json({error:'Private Studio storage is temporarily unavailable.'},503);}
}
