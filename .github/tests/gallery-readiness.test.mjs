import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const moduleURL=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const readModule=path=>readFileSync(new URL(path,import.meta.url),'utf8');
let readinessSource=readModule('../../functions/api/gallery-readiness.js');
for(const path of ['../../cloudflare/studio-auth.js','../../cloudflare/payment-cutover.js','../../cloudflare/b2-storage.js']){
  readinessSource=readinessSource.replace(path,moduleURL(readModule(path)));
}
const {checkGallerySetup,inspectDeliverySetup}=await import(moduleURL(readinessSource));

const origin='https://monsemedia.pages.dev';
const request=(headers={},method='POST')=>new Request(origin+'/api/gallery-readiness',{method,headers:{Origin:origin,...headers}});
const load=(db,name)=>db.exec(readFileSync(new URL('../../cloudflare/d1/'+name,import.meta.url),'utf8'));
const adapt=db=>({prepare(sql){return {bind(...args){const stmt=db.prepare(sql);return {first:async()=>stmt.get(...args)||null,all:async()=>({results:stmt.all(...args)})};}};}});
test('only an authenticated same-origin POST can inspect readiness',async()=>{
 let attempted=0;
 const deny=async()=>{attempted++;return null;};
 assert.equal((await checkGallerySetup({request:request({Origin:'https://example.test'}),env:{}},deny)).status,403);
 assert.equal((await checkGallerySetup({request:request({'Sec-Fetch-Site':'cross-site'}),env:{}},deny)).status,403);
 assert.equal((await checkGallerySetup({request:request({},'GET'),env:{}},deny)).status,405);
 assert.equal(attempted,0);
 assert.equal((await checkGallerySetup({request:request(),env:{}},deny)).status,401);
 assert.equal(attempted,1);
 const response=await checkGallerySetup({request:request(),env:{}},async()=>({id:'owner'}));
 assert.equal(response.status,200);
 assert.match(response.headers.get('Cache-Control'),/no-store/);
 const data=await response.json();
 assert.equal(data.checks.deliveryEnabled,false);
 assert.equal(data.checks.clientDatabase,false);
 assert.equal(data.checks.clientSchema,null);
 assert.equal(data.checks.storageConfigured,false);
 assert.equal(data.checks.quotaBucketMatched,null);
 assert.equal(data.checks.signingConfigured,false);
 assert.equal(data.checks.retentionActive,null);
});

test('diagnostics check the real schemas, cutover and heartbeat without any writes',async()=>{
 const privateDb=new DatabaseSync(':memory:'),quotaDb=new DatabaseSync(':memory:');
 try{
  for(const s of ['005-client-records.sql','006-b2-delivery.sql','007-b2-retention.sql','007-payment-cutover.sql'])load(privateDb,s);
  load(quotaDb,'002-b2-quota.sql');
  const e={CLIENT_RECORDS_DB:adapt(privateDb),B2_QUOTA:adapt(quotaDb),B2_APPLICATION_KEY_ID:'synthetic-key-id',B2_APPLICATION_KEY:'synthetic-secret',B2_BUCKET_NAME:'synthetic-bucket',DELIVERY_SIGNING_SECRET:'s'.repeat(40),DELIVERY_B2_D1:'true',DELIVERY_B2_D1_WRITES:'false',DELIVERY_B2_D1_LEDGER_AUTHORITATIVE:'false'};
  let checks=await inspectDeliverySetup(e);
  for(const id of ['deliveryEnabled','clientDatabase','clientSchema','gallerySchema','storageConfigured','quotaSafeguards','signingConfigured','retentionSchema'])assert.equal(checks[id],true,id);
  for(const id of ['clientMigration','paymentsVerified','ledgerAuthoritative','writesEnabled','retentionActive'])assert.equal(checks[id],false,id);
  const now=Date.now(),iso=new Date(now-1000).toISOString();
  // Synthetic fixtures only: these are never written to production.
  privateDb.prepare("INSERT INTO mm_client_migration VALUES(?,?,?,?)").run('test','verified',iso,'{}');
  privateDb.prepare("INSERT INTO mm_payment_cutover VALUES(?,?,?,?)").run(1,iso,iso,'a'.repeat(64));
  privateDb.prepare("INSERT INTO mm_b2_retention_worker_status VALUES(1,?)").run(now);
  checks=await inspectDeliverySetup(e);
  assert.equal(checks.clientMigration,true);
  assert.equal(checks.quotaBucketMatched,null,'an unbound quota scope is not verified');
  quotaDb.prepare('INSERT INTO monse_b2_scope(id,bucket_id,bucket_name,reserved_bytes) VALUES(1,?,?,0)').run('synthetic-other-id','fixture-wrong-bucket');
  assert.equal((await inspectDeliverySetup(e)).quotaBucketMatched,false,'an already-bound incorrect bucket cannot look ready');
  quotaDb.prepare('UPDATE monse_b2_scope SET bucket_name=? WHERE id=1').run(e.B2_BUCKET_NAME);
  assert.equal((await inspectDeliverySetup(e)).quotaBucketMatched,true);
  assert.equal(quotaDb.prepare('SELECT count(*) AS n FROM monse_b2_objects').get().n,0);
  assert.equal(checks.paymentsVerified,true);
  assert.equal(checks.retentionActive,true);
  assert.equal(checks.ledgerAuthoritative,false);
  assert.equal(checks.writesEnabled,false);
  assert.equal(privateDb.prepare("SELECT count(*) AS n FROM mm_b2_galleries").get().n,0);
  assert.equal(privateDb.prepare("SELECT count(*) AS n FROM mm_records").get().n,0);
  const response=await checkGallerySetup({request:request(),env:e},async()=>({id:'owner'}));
  const body=await response.text();
  for(const secret of ['synthetic-key-id','synthetic-secret','synthetic-bucket','synthetic-other-id','fixture-wrong-bucket','s'.repeat(40)])assert.equal(body.includes(secret),false);
 }finally{privateDb.close();quotaDb.close();}
});

test('Cloudflare Pages routes the readiness endpoint to the owner-only function',()=>{
 const routes=JSON.parse(readFileSync(new URL('../../_routes.json',import.meta.url),'utf8'));
 assert.equal(routes.include.filter(route=>route==='/api/gallery-readiness').length,1);
 assert(!routes.exclude.includes('/api/gallery-readiness'));
 assert(!routes.include.includes('/api/*'),'routing stays exact rather than catch-all');
});
