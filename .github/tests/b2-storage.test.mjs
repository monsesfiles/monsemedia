import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const source=fs.readFileSync(new URL('../../cloudflare/b2-storage.js',import.meta.url),'utf8');
const schema=fs.readFileSync(new URL('../../cloudflare/d1/002-b2-quota.sql',import.meta.url),'utf8');
const {createB2,CAP,testB2Connection}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const g='00000000-0000-4000-8000-000000000001',id='00000000-0000-4000-8000-000000000002',key=g+'/b2-'+id,buffer=new Uint8Array([1,2,3]).buffer;
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(schema);
 const d1={prepare(sql){const stmt=db.prepare(sql);return{all:async()=>({results:stmt.all()}),bind(...args){return{first:async()=>stmt.get(...args)||null,run:async()=>{const before=Number(db.prepare('SELECT total_changes() n').get().n);stmt.run(...args);return{meta:{changes:Number(db.prepare('SELECT total_changes() n').get().n)-before}};}};}};}};
 const bucket='synthetic-private-bucket',bucketId='sample123',data={files:[],uploads:0,deleted:0,dropResponse:false,public:false,broad:false,injectVersion:false};
 const env={B2_APPLICATION_KEY_ID:'synthetic-id',B2_APPLICATION_KEY:'synthetic-key',B2_BUCKET_ID:bucketId,B2_BUCKET_NAME:bucket,B2_QUOTA:d1};
 const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json'}});
 const fetcher=async(url,opt={})=>{
  const u=new URL(url);assert.equal(opt.redirect,'manual');
  if(u.pathname.endsWith('/b2_authorize_account'))return json({authorizationToken:'internal-token',accountId:'account',apiInfo:{storageApi:{apiUrl:'https://api001.backblazeb2.com',downloadUrl:'https://f001.backblazeb2.com',allowed:{buckets:[{id:bucketId,name:bucket}],capabilities:['listBuckets','listFiles','readFiles','writeFiles','deleteFiles',...(data.broad?['writeKeys']:[])],namePrefix:null}}}});
  if(u.pathname.endsWith('/b2_list_buckets'))return json({buckets:[{bucketId,bucketName:bucket,bucketType:data.public?'allPublic':'allPrivate'}]});
  if(u.pathname.endsWith('/b2_get_upload_url'))return json({authorizationToken:'internal-upload',uploadUrl:'https://pod-000-1007-13.backblaze.com/b2api/v4/b2_upload_file/sample123/c001'});
  if(u.pathname.endsWith('/b2_list_file_versions')||u.pathname.endsWith('/b2_list_file_names')){
   const b=JSON.parse(opt.body);return json({files:data.files.filter(f=>!b.prefix||f.fileName.startsWith(b.prefix)).map(({payload,...f})=>f),nextFileName:null});
  }
  if(u.pathname.startsWith('/b2api/v4/b2_upload_file/')){
   const h=new Headers(opt.headers),bytes=new Uint8Array(opt.body),file={fileName:decodeURIComponent(h.get('X-Bz-File-Name')),fileId:'version-'+(++data.uploads),action:'upload',contentLength:bytes.byteLength,contentSha1:h.get('X-Bz-Content-Sha1'),fileInfo:{monse_sha256:h.get('X-Bz-Info-monse_sha256')},payload:bytes};
   data.files.push(file);
   if(data.dropResponse){data.dropResponse=false;throw Error('lost provider response');}
   const {payload,...out}=file;return json(out);
  }
  if(u.pathname.endsWith('/b2_delete_file_version')){
   const b=JSON.parse(opt.body);data.files=data.files.filter(f=>f.fileId!==b.fileId);data.deleted++;return json(b);
  }
  if(u.pathname.startsWith('/file/')){
   assert.equal(opt.headers.Authorization,'internal-token');const file=data.files.find(f=>f.fileName===decodeURIComponent(u.pathname.slice(('/file/'+bucket+'/').length)));
   return file?new Response(file.payload,{headers:{'Content-Length':String(file.contentLength),'Content-Type':'image/jpeg'}}):new Response(null,{status:404});
  }
  throw Error('Unexpected synthetic URL');
 };
 return{db,data,store:createB2(env,fetcher),env,fetcher};
}
test('private bucket initialization, atomic reservations, duplicate retries and verified deletion',async()=>{
 const f=fixture();assert.deepEqual(await f.store.budget(),{used:0,limit:CAP,remaining:CAP});
 await f.store.put(key,buffer,{httpMetadata:{contentType:'image/jpeg'}});await f.store.put(key,buffer,{});
 assert.equal(f.data.uploads,1);assert.equal((await f.store.budget()).used,3);
 const object=await f.store.get(key);assert.equal(object.size,3);assert.deepEqual([...new Uint8Array(await new Response(object.body).arrayBuffer())],[1,2,3]);
 const list=await f.store.list({prefix:g+'/b2-',limit:100});assert.equal(list.objects[0].key,key);
 await assert.rejects(()=>f.store.put(key,new Uint8Array([1,2,4]).buffer,{}),/different file/);
 await f.store.delete([key]);assert.equal(f.data.deleted,1);assert.equal((await f.store.budget()).used,0);
});
test('8 GB cap stops the provider upload and scope changes fail closed',async()=>{
 const f=fixture();await f.store.budget();f.db.exec('UPDATE monse_b2_scope SET reserved_bytes=7999999999');
 await assert.rejects(()=>f.store.put(key,buffer,{}),/8 GB/);assert.equal(f.data.uploads,0);
 const other=createB2({...f.env,B2_BUCKET_ID:'other'},f.fetcher);await assert.rejects(()=>other.budget(),/another bucket/);
});
test('lost response is reconciled without a second stored version; bytes stay reserved',async()=>{
 const f=fixture();f.data.dropResponse=true;await assert.rejects(()=>f.store.put(key,buffer,{}));
 assert.equal((await f.store.budget()).used,3);assert.equal(f.data.uploads,1);
 await f.store.put(key,buffer,{});assert.equal(f.data.uploads,1);
 assert.equal(f.db.prepare('SELECT state FROM monse_b2_objects').get().state,'stored');
});
test('scope initialization refuses public bucket, broad master permissions and nonempty bucket',async()=>{
 for(const variant of ['public','broad','nonempty']){
  const f=fixture();if(variant==='nonempty')f.data.files.push({fileName:'manual-file',fileId:'unknown',action:'upload',contentLength:5});else f.data[variant]=true;
  await assert.rejects(()=>f.store.budget());assert.equal(f.db.prepare('SELECT COUNT(*) AS count FROM monse_b2_scope').get().count,0);
 }
});
test('concurrent same-key attempts never create a second billed upload',async()=>{
 const f=fixture();await f.store.budget();await Promise.allSettled([f.store.put(key,buffer,{}),f.store.put(key,buffer,{})]);assert.equal(f.data.uploads,1);assert.equal((await f.store.budget()).used,3);
});

test('dashboard key alias and implicit restricted bucket ID work',async()=>{const f=fixture();const env={...f.env,B2_KEY_ID:f.env.B2_APPLICATION_KEY_ID};delete env.B2_APPLICATION_KEY_ID;delete env.B2_BUCKET_ID;const store=createB2(env,f.fetcher);assert.equal((await store.budget()).used,0);await store.put(key,buffer,{});assert.equal((await store.get(key)).size,3);await store.delete([key]);assert.equal((await store.budget()).used,0);});

test('owner diagnostic verifies a private bucket without quota and never uploads',async()=>{const f=fixture();const env={...f.env,B2_QUOTA:undefined};const r=await testB2Connection(env,f.fetcher);assert.equal(r.connected,true);assert.equal(r.quotaReady,false);assert.equal(f.data.uploads,0);});
test('owner diagnostic roundtrip cleans up only its synthetic object and preserves flags',async()=>{const f=fixture();const r=await testB2Connection(f.env,f.fetcher);assert.equal(r.connected,true);assert.equal(r.quotaReady,true);assert.equal(r.uploaded,true);assert.equal(r.downloaded,true);assert.equal(r.deleted,true);assert.equal(r.budget.used,0);assert.equal(r.writesEnabled,false);assert.equal(f.data.files.length,0);});
test('owner diagnostic fails closed without quota triggers',async()=>{const f=fixture();f.db.exec('DROP TRIGGER monse_b2_reserve_guard');const r=await testB2Connection(f.env,f.fetcher);assert.equal(r.quotaReady,false);assert.equal(f.data.uploads,0);});

test('diagnostic distinguishes authentication and bucket operation failures',async()=>{for(const step of ['b2_authorize_account','b2_list_buckets']){const f=fixture(),fetcher=async(url,opt)=>String(url).endsWith('/'+step)?new Response(null,{status:401}):f.fetcher(url,opt);const r=await testB2Connection(f.env,fetcher);assert.equal(r.connected,false);assert.equal(f.data.uploads,0);assert.match(r.message,step==='b2_authorize_account'?/authorization rejected/:/accepted authorization but denied/);}});


test('owner diagnostic rejects lookalike storage pods before sending upload authorization',async()=>{
 const f=fixture();let leaked=false;
 const fetcher=async(url,opt)=>{const u=new URL(url);if(u.pathname.endsWith('/b2_get_upload_url'))return new Response(JSON.stringify({authorizationToken:'internal-upload',uploadUrl:'https://pod-000-1007-13.backblaze.com.evil.example/b2api/v4/b2_upload_file/sample123/c001'}));if(u.hostname.endsWith('.evil.example'))leaked=true;return f.fetcher(url,opt);};
 const r=await testB2Connection(f.env,fetcher);assert.equal(r.connected,true);assert.equal(r.uploaded,false);assert.equal(r.deleted,true);assert.equal(r.failedStage,'upload');assert.equal(leaked,false);assert.equal(f.data.uploads,0);
});

test('native purge refuses extra or mismatched versions; exact tracked version releases quota only if verified absent',async()=>{
 const f=fixture();await f.store.put(key,buffer,{});
 const matching={...f.data.files[0]};
 f.data.files.push({...matching,fileId:'unrecognized-duplicate'});
 await assert.rejects(()=>f.store.purgeNativePart(key,()=>true),/Too many object versions/);
 assert.equal(f.data.deleted,0);assert.equal((await f.store.budget()).used,3);
 f.data.files=[{...matching,contentSha1:'different'}];
 await assert.rejects(()=>f.store.purgeNativePart(key,()=>true),/Unexpected Backblaze version/);
 assert.equal(f.data.deleted,0);assert.equal((await f.store.budget()).used,3);
 f.data.files=[matching];
 await assert.rejects(()=>f.store.purgeNativePart(key,()=>false),/lease expired/);
 assert.equal(f.data.deleted,0);
 await f.store.purgeNativePart(key,()=>true);
 await f.store.purgeNativePart(key,()=>true);
 assert.equal(f.data.deleted,1);assert.equal((await f.store.budget()).used,0);
});
test('native purge cannot adopt an exact-name untracked object or delete a preview',async()=>{
 const f=fixture();await f.store.budget();f.data.files.push({fileName:key,fileId:'untracked',action:'upload',contentLength:3});
 await assert.rejects(()=>f.store.purgeNativePart(key,()=>true),/Untracked/);
 await assert.rejects(()=>f.store.purgeNativePart(key+'.preview.jpg',()=>true),/Invalid native object key/);
 assert.equal(f.data.deleted,0);
});
test('native purge reconciles ambiguous delete without releasing unverified quota',async()=>{
 const f=fixture();const proxy=async(url,opt)=>{
  const res=await f.fetcher(url,opt);
  if(new URL(url).pathname.endsWith('/b2_delete_file_version'))throw Error('lost deletion response');
  return res;
 };
 const store=createB2(f.env,proxy);await store.put(key,buffer,{});
 await assert.rejects(()=>store.purgeNativePart(key,()=>true));
 assert.equal(f.data.deleted,1);assert.equal((await store.budget()).used,3);
 await store.purgeNativePart(key,()=>true);
 assert.equal(f.data.deleted,1);assert.equal((await store.budget()).used,0);
});
test('native publication queues end-to-end physical cleanup through the real B2 adapter',async()=>{
 const f=fixture(),d1=f.env.B2_QUOTA;
 // Separate logical tables are ephemeral; this harness has no credentials,
 // filesystem database or provider network. All outbound Backblaze is mocked.
 for(const schema of ['005-client-records','006-b2-delivery','007-b2-retention'])
  f.db.exec(fs.readFileSync(new URL('../../cloudflare/d1/'+schema+'.sql',import.meta.url),'utf8'));
 const sched=fs.readFileSync(new URL('../../cloudflare/b2-retention-worker.js',import.meta.url),'utf8').replace("'./b2-storage.js'",JSON.stringify('data:text/javascript;base64,'+Buffer.from(source).toString('base64')));
 const {processDueDeliveryMedia}=await import('data:text/javascript;base64,'+Buffer.from(sched).toString('base64'));
 const sql=(s,...a)=>f.db.prepare(s).run(...a),read=(s,...a)=>f.db.prepare(s).get(...a);
 const account='00000000-0000-4000-8000-000000000010',project='00000000-0000-4000-8000-000000000011',deadline=1800000000000;
 const otherKey='00000000-0000-4000-8000-000000000099/b2-'+id;
 sql("INSERT INTO mm_client_migration VALUES('synthetic','verified','now','{}')");
 sql("INSERT INTO mm_accounts(id,email,verified_at) VALUES(?,?,'now')",account,'fixture@invalid.test');
 for(const kind of ['projects','project_payment_records','project_contracts'])sql('INSERT INTO mm_records VALUES(?,?,?,?)',kind,project,account,JSON.stringify({project_id:project,title:'synthetic'}));
 sql("INSERT INTO mm_b2_galleries(id,sequence,account_id,project_id,title) VALUES(?,2,?,?,'synthetic')",g,account,project);
 sql("INSERT INTO mm_b2_files(id,gallery_id,filename,mime,bytes,parts) VALUES(?,?,'fixture.jpg','image/jpeg',3,1)",id,g);
 await f.store.put(key,buffer,{httpMetadata:{contentType:'image/jpeg'}});
 await f.store.put(otherKey,buffer,{});
 sql("UPDATE mm_b2_galleries SET state='checking' WHERE id=?",g);
 sql("UPDATE mm_b2_galleries SET state='published',guest_hash='test-only',expires_at=? WHERE id=?",deadline,g);
 const env={...f.env,CLIENT_RECORDS_DB:d1,DELIVERY_B2_D1_RETENTION:'true'};
 const tick=now=>processDueDeliveryMedia(env,{clock:()=>now,bucket:()=>f.store});
 assert.equal((await tick(deadline-1)).removed,0);assert.equal(f.data.deleted,0);
 const done=await tick(deadline);assert.equal(done.removed,1);assert.equal(done.completed,1);
 assert.equal(f.data.deleted,1);assert.deepEqual(f.data.files.map(f=>f.fileName),[otherKey]);
 assert.equal((await f.store.budget()).used,3);
 assert.equal(read('SELECT completed_at FROM mm_b2_retention WHERE gallery_id=?',g).completed_at,deadline);
 assert.equal(read('SELECT count(*) n FROM mm_records').n,3);
 assert.equal(read('SELECT count(*) n FROM mm_b2_files').n,1);
 assert.equal((await tick(deadline+300000)).removed,0);assert.equal(f.data.deleted,1);
});