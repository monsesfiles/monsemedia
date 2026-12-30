import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const authURL=moduleURL(read('cloudflare/studio-auth.js'));
const {studioAuth}=await import(authURL);
const clientsURL=moduleURL(read('cloudflare/client-records.js').replace('./studio-auth.js',authURL));
const {clientRecords}=await import(clientsURL);
function source(path){
 let s=read(path).replace('../../cloudflare/studio-auth.js',authURL).replace('../../cloudflare/client-records.js',clientsURL);
 if(s.includes('../../cloudflare/payment-cutover.js'))s=s.replace('../../cloudflare/payment-cutover.js',moduleURL(read('cloudflare/payment-cutover.js')));
 return s;
}
const {onRequest:ledger}=await import(moduleURL(source('functions/api/studio-ledger.js')));
const b2URL=moduleURL(read('cloudflare/b2-storage.js'));
const {createB2}=await import(b2URL);
const {processDueDeliveryMedia}=await import(moduleURL(read('cloudflare/b2-retention-worker.js').replace('./b2-storage.js',b2URL)));
const {deliver}=await import(moduleURL(source('functions/api/delivery-records.js').replace('../../cloudflare/b2-storage.js',b2URL)));
const origin='https://monsemedia.pages.dev';
const ownerEmail='owner@studio.invalid', password='synthetic rehearsal password only',clientEmail='client@studio.invalid';
const dbAdapter=db=>({prepare(sql){return {bind(...args){return {
 first:async()=>db.prepare(sql).get(...args)||null,
 all:async()=>({results:db.prepare(sql).all(...args)}),
 run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})
 };}};},async batch(stmts){db.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}});
function rehearsal(){
 const studio=new DatabaseSync(':memory:'),records=new DatabaseSync(':memory:'),quota=new DatabaseSync(':memory:');
 quota.exec(read('cloudflare/d1/002-b2-quota.sql'));
 studio.exec(read('cloudflare/d1/003-studio-auth.sql'));
 for(const p of ['005-client-records','006-b2-delivery','007-payment-cutover','007-b2-retention'])records.exec(read('cloudflare/d1/'+p+'.sql'));
 records.prepare('INSERT INTO mm_b2_retention_worker_status VALUES (1,?)').run(Date.now());
 records.exec("INSERT INTO mm_client_migration VALUES ('synthetic','verified','2026-01-01','{}')");
 const fixtureOwner=dbAdapter(studio),fixtureClient=dbAdapter(records);
 const env={STUDIO_AUTH_DB:fixtureOwner,STUDIO_OWNER_EMAIL:ownerEmail,STUDIO_OWNER_PASSWORD:password,CLIENT_RECORDS_DB:fixtureClient,
  STUDIO_D1_LEDGER_WRITES:'true',DELIVERY_B2_D1_RETENTION:'true',DELIVERY_B2_D1:'true',DELIVERY_B2_D1_WRITES:'true',DELIVERY_B2_D1_LEDGER_AUTHORITATIVE:'true',
  DELIVERY_SIGNING_SECRET:'synthetic-test-only-signing-secret-2026',
  B2_APPLICATION_KEY_ID:'fixture-key-id',B2_APPLICATION_KEY:'fixture-key',B2_BUCKET_NAME:'synthetic-private-gallery',B2_BUCKET_ID:'fixture-private-bucket',B2_QUOTA:dbAdapter(quota)};
 const objects=new Map();
 const fetchFixture=async(value,o={})=>{
  assert.equal(o.redirect,'manual');
  const url=new URL(value),p=url.pathname;
  const json=v=>Response.json(v);
  const bucketId=env.B2_BUCKET_ID,bucketName=env.B2_BUCKET_NAME;
  if(p.endsWith('/b2_authorize_account'))return json({authorizationToken:'fixture-account-token',accountId:'fixture-provider-account',apiInfo:{storageApi:{
   apiUrl:'https://api001.backblazeb2.com',downloadUrl:'https://f001.backblazeb2.com',
   allowed:{buckets:[{id:bucketId,name:bucketName}],capabilities:['listBuckets','listFiles','readFiles','writeFiles','deleteFiles'],namePrefix:null}
  }}});
  if(p.endsWith('/b2_list_buckets'))return json({buckets:[{bucketId,bucketName,bucketType:'allPrivate'}]});
  if(p.endsWith('/b2_get_upload_url'))return json({authorizationToken:'fixture-upload-token',uploadUrl:'https://pod-000-1007-13.backblaze.com/b2api/v4/b2_upload_file/fixture'});
  if(p.includes('/b2_upload_file/')){
   const h=new Headers(o.headers),key=decodeURIComponent(h.get('X-Bz-File-Name')),payload=Buffer.from(o.body);
   assert.equal(h.get('Authorization'),'fixture-upload-token');
   const meta={fileName:key,fileId:'fixture-version-'+(objects.size+1),action:'upload',contentLength:payload.length,contentSha1:h.get('X-Bz-Content-Sha1'),fileInfo:{monse_sha256:h.get('X-Bz-Info-monse_sha256')}};
   objects.set(key,{meta,payload});return json(meta);
  }
  if(p.endsWith('/b2_list_file_versions')||p.endsWith('/b2_list_file_names')){
   const {prefix=''}=JSON.parse(o.body);return json({files:[...objects.values()].filter(x=>x.meta.fileName.startsWith(prefix)).map(x=>x.meta),nextFileName:null});
  }
  if(p.endsWith('/b2_delete_file_version')){
   const payload=JSON.parse(o.body);assert.equal(objects.get(payload.fileName)?.meta.fileId,payload.fileId);objects.delete(payload.fileName);return json(payload);
  }
  if(p.startsWith('/file/')){
   assert.equal(o.headers.Authorization,'fixture-account-token');
   const x=objects.get(decodeURIComponent(p.slice(('/file/'+bucketName+'/').length)));
   return x?new Response(x.payload,{headers:{'Content-Length':String(x.payload.length),'Content-Type':'image/png'}}):new Response(null,{status:404});
  }
  throw Error('Unexpected storage call in synthetic test');
 };
 const provider=createB2(env,fetchFixture);
 const cookie=r=>r.headers.get('Set-Cookie')?.split(';')[0];
 const post=(action,path,body,session)=>action({request:new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(session?{Cookie:session}:{})},body:JSON.stringify(body)}),env});
 const owner=(b,s)=>post(studioAuth,'/api/studio-auth',b,s);
 const client=(b,s)=>post(clientRecords,'/api/client-records',b,s);
 const pay=(b,s)=>post(ledger,'/api/studio-ledger',b,s);
 const invokeGallery=context=>deliver(context,()=>provider);
 const gallery=(b,s)=>post(invokeGallery,'/api/delivery-records',b,s);
 const raw=(path,init)=>invokeGallery({request:new Request(path,init),env});
 return {records,cookie,owner,client,pay,gallery,raw,objects,provider,env};
}
const check=async(res,status)=>{assert.equal(res.status,status);return await res.json();};
const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2fkAAAAASUVORK5CYII=','base64');
test('One synthetic gallery: actual account, payment and delivery routes agree before payment, after refund, and at expiry',async(t)=>{
 const f=rehearsal();
 const o=await f.owner({action:'login',email:ownerEmail,password});assert.equal(o.status,200);const os=f.cookie(o);
 const create={action:'owner-add',email:clientEmail,first_name:'Sample',last_name:'Client'};
 await check(await f.client(create,os),200);
 const account=(await check(await f.client({action:'owner-list'},os),200)).accounts[0].id;
 const invite=await check(await f.client({action:'owner-invite',id:account},os),200);
 const activated=await check(await f.client({action:'activate',email:clientEmail,code:invite.code}),200);
 const clientLogin=await f.client({action:'account',path:'/login',method:'POST',data:{email:clientEmail,password:activated.accessKey}});assert.equal(clientLogin.status,200);const cs=f.cookie(clientLogin);
 const project=crypto.randomUUID();
 const record={id:project,account_id:account,email:clientEmail,service:'Synthetic gallery only',event_location:'Synthetic location',contract_text:'Synthetic approved agreement to retain.'};
 f.records.prepare("INSERT INTO mm_records VALUES ('projects',?,?,?)").run(project,account,JSON.stringify(record));
 const data={stage:'ready',total_cents:15000,deposit_cents:3000,delivery_due:null,client_visible:true};
 {
  const before=await f.pay({action:'plan',project,revision:null,plan:data},os);
  assert.ok([409,503].includes(before.status));
  f.records.prepare('INSERT INTO mm_payment_cutover(id,legacy_fenced_at,verified_at,source_digest) VALUES (1,?,?,?)')
    .run('2026-12-29T00:00:00.000Z','2026-12-29T00:00:01.000Z','a'.repeat(64));
 }
 await check(await f.pay({action:'plan',project,revision:null,plan:data},os),200);
 assert.equal((await f.pay({action:'read',project},cs)).status,401);
 const payment=(cents,kind='payment',id=crypto.randomUUID())=>f.pay({action:'payment',project,confirm:true,payment:{id,amount_cents:cents,kind,method:'cash',received_on:'2025-01-01'}},os);
 await check(await payment(3000),200);
 const g=await check(await f.gallery({action:'owner-create',title:'Synthetic rehearsal, no client',account,project},os),201);
 assert.equal(g.number,'MM-0002');
 const image=await check(await f.gallery({action:'owner-add-file',gallery:g.id,filename:'synthetic.png',mime:'image/png',bytes:fixture.length},os),201);
 const uploaded=await f.raw(origin+'/api/delivery-records?gallery='+g.id+'&file='+image.id+'&part=1',{method:'PUT',headers:{Origin:origin,Cookie:os},body:fixture});
 assert.equal(uploaded.status,200);
 await check(await f.gallery({action:'owner-publish',gallery:g.id,confirm:true,backupConfirmed:true},os),403);
 await check(await payment(12000),200);
 const sent=await check(await f.gallery({action:'owner-publish',gallery:g.id,confirm:true,backupConfirmed:true},os),200);
 const ends=Date.parse(sent.gallery.delivery_expires_at);
 assert.ok(ends>Date.now()+72*3600000-5000&&ends<=Date.now()+72*3600000);
 const token=new URLSearchParams(new URL(sent.url).hash.slice(1)).get('token');
 const guest=body=>f.gallery({...body,token});
 await check(await guest({action:'view'}),200);
 await check(await f.gallery({action:'view',gallery:g.id},cs),200);
 const {url:ticket}=await check(await guest({action:'download',file:image.id}),200);
 const download=await f.raw(ticket);assert.equal(download.status,200);
 assert.deepEqual(Buffer.from(await download.arrayBuffer()),fixture);
 assert.equal(f.objects.size,1);assert.equal((await f.provider.budget()).used,fixture.length);
 await check(await f.client({action:'owner-add',email:'other@studio.invalid',first_name:'Other',last_name:'Sample'},os),200);
 const other=(await check(await f.client({action:'owner-list'},os),200)).accounts.find(a=>a.id!==account).id;
 const otherInvite=await check(await f.client({action:'owner-invite',id:other},os),200);
 const otherKey=await check(await f.client({action:'activate',email:'other@studio.invalid',code:otherInvite.code}),200);
 const otherLogin=await f.client({action:'account',path:'/login',method:'POST',data:{email:'other@studio.invalid',password:otherKey.accessKey}});
 const xs=f.cookie(otherLogin);assert.ok(xs);
 assert.ok([403,404].includes((await f.gallery({action:'view',gallery:g.id},xs)).status),'another account cannot open it');
 assert.ok([403,404].includes((await f.gallery({action:'download',gallery:g.id,file:image.id},xs)).status));
 const voided=crypto.randomUUID();await check(await payment(100,'payment',voided),200);
 const balance=crypto.randomUUID();await check(await payment(100,'refund',balance),200);
 await check(await f.pay({action:'void',project,id:voided,confirm:true},os),200);
 assert.equal((await f.raw(ticket)).status,403,'voided payment revokes access');
 await check(await f.pay({action:'void',project,id:balance,confirm:true},os),200);
 const refund=crypto.randomUUID();await check(await payment(100,'refund',refund),200);
 assert.equal((await f.raw(ticket)).status,403);
 await check(await f.pay({action:'void',project,id:refund,confirm:true},os),200);
 assert.equal((await f.raw(ticket)).status,200);
 const prior=await processDueDeliveryMedia(f.env,{clock:()=>ends-1,bucket:()=>f.provider});assert.equal(prior.removed,0);
 assert.equal(f.objects.size,1);
 t.mock.method(Date,'now',()=>ends+1);
 assert.equal((await guest({action:'view'})).status,410);
 assert.equal((await f.raw(ticket)).status,403);
 const after=await processDueDeliveryMedia(f.env,{clock:()=>ends+1,bucket:()=>f.provider});
 assert.equal(after.removed,1);assert.equal(after.completed,1);assert.equal(f.objects.size,0);
 assert.equal((await f.provider.budget()).used,0);
 assert.equal(f.records.prepare("SELECT count(*) AS total FROM mm_b2_galleries").get().total,1);
 assert.equal(f.records.prepare("SELECT count(*) AS total FROM mm_b2_files").get().total,1);
 const retained=JSON.parse(f.records.prepare("SELECT record_json FROM mm_records WHERE kind='projects' AND id=?").get(project).record_json);
 assert.equal(retained.event_location,record.event_location);assert.equal(retained.contract_text,record.contract_text);
});
