import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../../functions/api/delivery-storage.js',import.meta.url),'utf8');
const mockAdmin="const admin=async request=>{if(request.headers.get('Authorization')!=='Bearer owner.test')throw Object.assign(new Error('Access denied'),{status:403});return '00000000-0000-4000-8000-000000000001';};";
const {onRequest}=await import('data:text/javascript;base64,'+Buffer.from(source.replace("import {admin} from './ace.js';",mockAdmin).replace("import {createB2,b2Configured,MAX_PART} from '../../cloudflare/b2-storage.js';","const createB2=e=>e.TEST_BUCKET,b2Configured=e=>Boolean(e.TEST_BUCKET),MAX_PART=8388608;")).toString('base64'));
const owner='00000000-0000-4000-8000-000000000001',account='00000000-0000-4000-8000-000000000002',gallery='00000000-0000-4000-8000-000000000003',file='00000000-0000-4000-8000-000000000004',client='00000000-0000-4000-8000-000000000005',key=gallery+'/b2-'+file,token='a'.repeat(64),secret='synthetic-test-secret-not-a-real-key'.repeat(2),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
const origin='https://monsemedia.pages.dev';
function request(body,auth='',method='POST',query=''){
 const headers={};if(auth)headers.Authorization='Bearer '+auth;if(body!==undefined)headers['Content-Type']='application/json';
 return new Request(origin+'/api/delivery-storage'+query,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
}
function fixtures(){
 const data={g:{id:gallery,client_id:client,title:'Synthetic',payment_project_id:null,published:true,token_hash:hash,invite_expires_at:new Date(Date.now()+360000).toISOString(),cover_file_id:file},f:{id:file,gallery_id:gallery,path:key,filename:'demo.jpg',mime:'image/jpeg',part_count:1,bytes:3},owner,account,paid:true};
 const map=new Map([[key,new Uint8Array([1,2,3])],[key+'.preview.jpg',new Uint8Array([4,5,6])]]);
 const bucket={async list({prefix}){return{objects:[...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key,size:map.get(key).length})),truncated:false};},async get(k){const b=map.get(k);return b?{body:b,size:b.length,httpMetadata:{contentType:'image/jpeg'}}:null;},async put(k,b,o){assert.equal(Buffer.from(o.sha256).length,32);map.set(k,new Uint8Array(b));},async delete(keys){for(const k of keys)map.delete(k);}};
 const env={TEST_BUCKET:bucket,DELIVERY_B2_ROUTING:'true',DELIVERY_B2_WRITES:'true',DELIVERY_SIGNING_SECRET:secret,SUPABASE_SERVICE_ROLE_KEY:'mock-server-key'};
 const old=global.fetch;const calls=[];
 global.fetch=async (url,opt={})=>{
  const u=new URL(url);calls.push({url:u.pathname,method:opt.method});
  const json=x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
  if(u.pathname==='/auth/v1/user')return json({id:data.account,email:'synthetic@example.invalid',email_confirmed_at:'2026-01-01'});
  if(u.pathname==='/rest/v1/delivery_galleries')return json(u.searchParams.get('id')==='eq.'+gallery?[data.g]:[]);
  if(u.pathname==='/rest/v1/delivery_clients')return json(u.searchParams.get('account_id')==='eq.'+account?[{id:client}]:[]);
  if(u.pathname==='/rest/v1/studio_admins')return json(u.searchParams.get('user_id')==='eq.'+owner?[{user_id:owner}]:[]);
  if(u.pathname==='/rest/v1/delivery_files')return json((u.searchParams.get('id')==='eq.'+file||u.searchParams.get('gallery_id')==='eq.'+gallery)?[data.f]:[]);
  if(u.pathname==='/rest/v1/rpc/delivery_release_allowed')return json(data.paid);
  if(u.pathname==='/rest/v1/rpc/delivery_record_activity')return json(null);
  if(u.pathname==='/functions/v1/private-gallery'){
   const b=JSON.parse(opt.body);
   if(b.action==='list')return json({galleries:[{id:gallery,cover_file_id:file,cover:null,locked:false}]});
   if(b.action==='view')return json({gallery:{id:gallery},files:[{id:file,preview:null}]});
   return json({url:'https://example.invalid/legacy'});
  }
  throw Error(u.href);
 };
 return {data,env,map,calls,restore:()=>global.fetch=old,run:(req,over={})=>onRequest({request:req,env:{...env,...over}})};
}
test('configuration is fail-closed, no B2 writes without binding and secrets',async()=>{
 const r=await onRequest({request:request(undefined,'','GET','?status=1'),env:{}});assert.deepEqual(await r.json(),{ready:false,writable:false,provider:'b2'});
 assert.equal((await onRequest({request:request({action:'owner-list',gallery}),env:{}})).status,503);
});
test('guest B2 download is signed, private, expiring and respects revoked payment',async()=>{
 const f=fixtures();try{
  f.data.g.payment_project_id=file;
  const r=await f.run(request({action:'download',token,file}));assert.equal(r.status,200);const {url}=await r.json();assert.equal(new URL(url).origin,origin);assert(!url.includes(token));assert(!url.includes(secret));
  let media=await f.run(new Request(url));assert.equal(media.status,200);assert.deepEqual([...new Uint8Array(await media.arrayBuffer())],[1,2,3]);
  assert.match(media.headers.get('Cache-Control'),/no-store/);assert.match(media.headers.get('Content-Disposition'),/attachment/);
  f.data.paid=false;media=await f.run(new Request(url));assert.equal(media.status,403);
  f.data.paid=true;f.data.g.token_hash='b'.repeat(64);assert.equal((await f.run(new Request(url))).status,404);
  const ticket=new URL(url);ticket.searchParams.set('ticket',ticket.searchParams.get('ticket')+'x');assert.equal((await f.run(new Request(ticket))).status,403);
 }finally{f.restore();}
});
test('account media uses client ownership; expired B2 galleries disappear from account list',async()=>{
 const f=fixtures();try{
  const r=await f.run(request({action:'download',file,gallery},'client.test'));assert.equal(r.status,200);const {url}=await r.json();
  f.data.account='00000000-0000-4000-8000-000000000098';
  assert.equal((await f.run(request({action:'download',file,gallery},'other.test'))).status,404);
  f.data.account=account;
  f.data.g.invite_expires_at=new Date(Date.now()-1000).toISOString();
  assert.equal((await f.run(new Request(url))).status,404);
  assert.deepEqual(await (await f.run(request({action:'list'},'client.test'))).json(),{galleries:[]});
 }finally{f.restore();}
});
test('legacy download still delegates to original edge service; B2 preview signed only on authorized view',async()=>{
 const f=fixtures();try{
  f.data.f.path=gallery+'/'+file;
  const legacy=await f.run(request({action:'download',file,token}));assert.equal((await legacy.json()).url,'https://example.invalid/legacy');
  f.data.f.path=key;
  const view=await f.run(request({action:'view',token}));assert.equal(view.status,200);const b=await view.json();assert.match(b.files[0].preview,/\/api\/delivery-storage\?ticket=/);
  const image=await f.run(new Request(b.files[0].preview));assert.equal(image.status,200);assert.equal(image.headers.get('Content-Disposition'),null);
 }finally{f.restore();}
});
test('owner-only upload, immutable published originals, disabled writes, and draft removal',async()=>{
 const f=fixtures();try{
  const put=()=>new Request(origin+'/api/delivery-storage?key='+encodeURIComponent(key),{method:'PUT',headers:{Authorization:'Bearer owner.test','Content-Type':'image/jpeg','Content-Length':'3'},body:new Uint8Array([7,8,9])});
  assert.equal((await f.run(put())).status,409);
  f.data.g.published=false;
  assert.equal((await f.run(put(),{DELIVERY_B2_WRITES:'false'})).status,503);
  assert.equal((await f.run(put())).status,200);assert.deepEqual([...f.map.get(key)],[7,8,9]);
  assert.equal((await f.run(request({action:'owner-remove',keys:[key]}))).status,403);
  assert.equal((await f.run(request({action:'owner-remove',keys:[key]},'owner.test'))).status,200);assert(!f.map.has(key));
 }finally{f.restore();}
});
test('browser adapter leaves current Supabase paths alone when Backblaze not configured',async()=>{
 const browser=fs.readFileSync(new URL('../../delivery-storage.js',import.meta.url),'utf8');
 const bucket={upload:async()=>({data:'legacy',error:null}),list:async()=>({data:[],error:null})};
 const ctx={window:{},fetch:async()=>new Response(JSON.stringify({ready:false,writable:false,provider:'b2'})),Response};
 vm.runInNewContext(browser,ctx);
 const api=ctx.window.MonseDeliveryStorage,s={storage:{from:()=>bucket}};
 assert.equal(await api.clientEndpoint('legacy-endpoint'),'legacy-endpoint');
 assert.equal((await api.privateBucket(s).upload(gallery+'/'+file,{})).data,'legacy');
 assert.equal(api.isB2(key),true);
 assert.equal(api.isB2(gallery+'/../../foo'),false);
});
test('all direct gallery and portfolio owner entry points load adapter before main script',()=>{
 for(const p of ['admin-deliveries.html','private-gallery.html','dashboard.html','portfolio-admin.html']){
  const html=fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
  assert(html.indexOf('delivery-storage.js?v=')>=0,p);
  assert(html.indexOf('delivery-storage.js?v=')<html.indexOf(p==='portfolio-admin.html'?'portfolio-admin.js?v=':'delivery.js?v='),p);
 }
});
