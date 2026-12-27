import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { runInNewContext } from 'node:vm';
import { webcrypto } from 'node:crypto';
const gallery='11111111-1111-4111-8111-111111111111', other='22222222-2222-4222-8222-222222222222', file='33333333-3333-4333-8333-333333333333', otherFile='44444444-4444-4444-8444-444444444444', clientId='client-1', userId='verified-1', token='a'.repeat(64);
const tokenHash=Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
const source=stripTypeScriptTypes(readFileSync(new URL('../../supabase/functions/photo-edit-requests/index.ts',import.meta.url),'utf8').replace(/^import .*\n/,''));
function setup() {
 let handler;
 const tables={
  delivery_galleries:[{id:gallery,client_id:clientId,title:'Test',published:true,token_hash:tokenHash,invite_expires_at:'2099-01-01'},{id:other,client_id:'client-2',title:'Other',published:true,token_hash:'b'.repeat(64),invite_expires_at:'2099-01-01'}],
  delivery_clients:[{id:clientId,email:'client@example.test',account_id:userId},{id:'client-2',email:'other@example.test',account_id:'other-user'}],
  delivery_files:[{id:file,gallery_id:gallery,filename:'one.jpg',mime:'image/jpeg'},{id:otherFile,gallery_id:other,filename:'other.jpg',mime:'image/jpeg'}],
  photo_edit_requests:[{id:'other-request',gallery_id:other,file_id:otherFile,note:'Private other client',status:'submitted',created_at:'2026-12-25',category:'other'}]
 };
 class Query{
  constructor(name){this.name=name;this.filters=[];this.kind='select';}
  select(){return this;}eq(k,v){this.filters.push(r=>r[k]===v);return this;}gt(k,v){this.filters.push(r=>r[k]>v);return this;}is(k,v){return this.eq(k,v);}in(k,v){this.filters.push(r=>v.includes(r[k]));return this;}order(){return this;}range(from,to){this.interval=[from,to];return this;}update(values){this.kind='update';this.values=values;return this;}insert(values){this.kind='insert';this.values=values;return this;}single(){this.singleRow=true;return this;}maybeSingle(){this.singleRow=true;return this;}
  then(resolve,reject){try{let rows=tables[this.name].filter(row=>this.filters.every(f=>f(row)));if(this.kind==='update'){for(const r of rows)Object.assign(r,this.values);}if(this.kind==='insert'){if(tables[this.name].some(r=>r.file_id===this.values.file_id&&['submitted','in_progress'].includes(r.status)))return resolve({error:{code:'23505'}});const r={...this.values,id:'new-request',status:'submitted',studio_reply:'',created_at:'2026-12-26',updated_at:'2026-12-26'};tables[this.name].push(r);rows=[r];}if(this.interval)rows=rows.slice(this.interval[0],this.interval[1]+1);resolve({data:this.singleRow?(rows[0]||null):rows,error:null});}catch(e){reject(e);}}
 }
 const db={from:(name)=>new Query(name),auth:{getUser:async jwt=>jwt==='valid'?{data:{user:{id:userId,email:'client@example.test',email_confirmed_at:'2026-12-01'}},error:null}:{error:{message:'invalid'}}}};
 runInNewContext(source,{createClient:()=>db,Deno:{env:{get:()=>''},serve:fn=>{handler=fn}},Request,Response,TextEncoder,Uint8Array,crypto:webcrypto,Date,Set,Error,JSON});
 async function call(body,auth,origin='https://monsemedia.pages.dev'){return handler(new Request('https://example.test',{method:'POST',headers:{origin,...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify(body)}));}
 return {call,tables};
}
test('guest submits exact photo and can retrieve only its own gallery; open duplicate is rejected',async()=>{const {call}=setup();let r=await call({action:'submit',token,gallery,file,category:'background',note:'Remove object on left'});assert.equal(r.status,201);let j=await r.json();assert.equal(j.request.file_id,file);assert.equal(j.request.status,'submitted');r=await call({action:'list',token,gallery});j=await r.json();assert.equal(j.requests.length,1);assert.equal(j.requests[0].file_id,file);r=await call({action:'submit',token,gallery,file,category:'background',note:'Again'});assert.equal(r.status,409);});
test('unauthorized client, mismatched gallery/file, expired links and malformed input are denied',async()=>{const {call,tables}=setup();assert.equal((await call({action:'list'})).status,401);assert.equal((await call({action:'list',gallery:other},'valid')).status,404);assert.equal((await call({action:'list',gallery:other,token})).status,404);assert.equal((await call({action:'submit',token,gallery,file:otherFile,category:'crop',note:'Wrong gallery'})).status,404);assert.equal((await call({action:'submit',token,gallery,file,category:'bad',note:'Invalid'})).status,400);assert.equal((await call({action:'submit',token,gallery,file,category:'crop',note:'   '})).status,400);assert.equal((await call({action:'list',token,gallery},null,'https://evil.test')).status,403);tables.delivery_galleries[0].published=false;assert.equal((await call({action:'list',token,gallery})).status,404);});
test('verified client receives only their own request history across published galleries',async()=>{const {call}=setup();const r=await call({action:'submit',gallery,file,category:'color',note:'Brighten image'},'valid');assert.equal(r.status,201);const list=await (await call({action:'list'},'valid')).json();assert.equal(list.requests.length,1);assert.equal(list.requests[0].note,'Brighten image');assert.equal(list.galleries.length,1);});
