import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const source=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const auth=moduleURL(source('cloudflare/studio-auth.js'));
const {studioAuth}=await import(auth);
const {onRequest}=await import(moduleURL(source('functions/api/studio-ledger.js').replace('../../cloudflare/studio-auth.js',auth).replace('../../cloudflare/payment-cutover.js',moduleURL(source('cloudflare/payment-cutover.js')))));
const base='https://monsemedia.pages.dev', email='owner@example.test',password='synthetic-studio-owner-secret';
const adapter=db=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)||null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}};}});
function fixture(){
 const authDB=new DatabaseSync(':memory:'),db=new DatabaseSync(':memory:');
 authDB.exec(source('cloudflare/d1/003-studio-auth.sql'));db.exec(source('cloudflare/d1/005-client-records.sql'));db.exec(source('cloudflare/d1/007-payment-cutover.sql'));
 db.prepare('INSERT INTO mm_payment_cutover VALUES(1,?,?,?)').run('2026-01-01T00:00:00Z','2026-01-02T00:00:00Z','a'.repeat(64));
 db.exec("INSERT INTO mm_client_migration VALUES ('test','verified','2026-01-01','{}')");
 const owner=crypto.randomUUID(),project=crypto.randomUUID(),project2=crypto.randomUUID();
 for(const id of [project,project2])db.prepare("INSERT INTO mm_records VALUES ('projects',?,?,?)").run(id,owner,JSON.stringify({id,name:'Synthetic Client',email:'tests@example.test'}));
 const env={STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:password,STUDIO_AUTH_DB:adapter(authDB),CLIENT_RECORDS_DB:adapter(db),STUDIO_D1_LEDGER_WRITES:'true'};
 const req=(path,payload,cookie,extra)=>new Request(base+path,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...extra},body:JSON.stringify(payload)});
 const call=(payload,cookie,extra)=>onRequest({request:req('/api/studio-ledger',{project,...payload},cookie,extra),env});
 const login=async()=>{const r=await studioAuth({request:req('/api/studio-auth',{action:'login',email,password}),env});assert.equal(r.status,200);return r.headers.get('Set-Cookie').split(';')[0];};
 return {call,login,env,db,project,project2};
}
const plan={stage:'ready',total_cents:10000,deposit_cents:1000,delivery_due:null,client_visible:true};
test('Production ledger stays off until explicit activation and denies client or cross-site calls',async()=>{
 const f=fixture(),cookie=await f.login();
 assert.equal((await f.call({action:'list'})).status,401);
 assert.equal((await f.call({action:'list'},cookie,{Origin:'https://outside.test'})).status,403);
 f.env.STUDIO_D1_LEDGER_WRITES='false';assert.equal((await f.call({action:'list'},cookie)).status,503);
 f.env.STUDIO_D1_LEDGER_WRITES='true';
 assert.equal((await (await f.call({action:'list'},cookie)).json()).projects.length,2);
});
test('Quote updates preserve imported fields and compare expected revision; other projects cannot be voided by mismatched ID',async()=>{
 const f=fixture(),cookie=await f.login();
 const old={...plan,stage:'quoted',project_id:f.project,updated_at:'2026-01-01T00:00:00Z',note:'Preserved historical data'};
 f.db.prepare("INSERT INTO mm_records VALUES ('project_production',?, NULL,?)").run(f.project,JSON.stringify(old));
 assert.equal((await f.call({action:'plan',revision:null,plan},cookie)).status,409);
 const saved=await f.call({action:'plan',revision:old.updated_at,plan},cookie);
 assert.equal(saved.status,200);
 const r=await(await f.call({action:'read'},cookie)).json();assert.equal(r.plan.stage,'ready');assert.equal(r.plan.note,old.note);
 assert.equal((await f.call({action:'plan',revision:old.updated_at,plan},cookie)).status,409);
 const payment={id:crypto.randomUUID(),kind:'payment',amount_cents:10000,method:'cash',received_on:'2025-01-01'};
 assert.equal((await f.call({action:'payment',payment,confirm:true},cookie)).status,200);
 assert.equal((await f.call({action:'void',project:f.project2,id:payment.id,confirm:true},cookie)).status,409);
 assert.equal((await f.call({action:'void',id:payment.id,confirm:true},cookie)).status,200);
 assert.equal((await f.call({action:'void',id:payment.id,confirm:true},cookie)).status,409);
 assert.ok((await(await f.call({action:'read'},cookie)).json()).payments[0].voided_at);
});
test('Retries are idempotent and invalid/future payments never create an entry',async()=>{
 const f=fixture(),cookie=await f.login(),payment={id:crypto.randomUUID(),kind:'payment',amount_cents:10000,method:'cash',received_on:'2025-01-01'};
 assert.equal((await f.call({action:'payment',payment,confirm:true},cookie)).status,409);
 assert.equal((await f.call({action:'plan',plan,revision:null},cookie)).status,200);
 for(const bad of [{...payment,received_on:'2025-02-30'},{...payment,received_on:'2099-01-01'},{...payment,amount_cents:-1}]){
  assert.equal((await f.call({action:'payment',payment:bad,confirm:true},cookie)).status,400);
 }
 assert.equal((await(await f.call({action:'payment',payment,confirm:true},cookie)).json()).replayed,false);
 assert.equal((await(await f.call({action:'payment',payment,confirm:true},cookie)).json()).replayed,true);
 assert.equal((await f.call({action:'payment',payment:{...payment,amount_cents:1},confirm:true},cookie)).status,409);
 assert.equal((await(await f.call({action:'read'},cookie)).json()).payments.length,1);
});

test('environment flag and verified import alone do not enable any D1 payment writer',async()=>{
 const f=fixture(),cookie=await f.login();
 f.db.exec('DELETE FROM mm_payment_cutover');
 assert.equal((await (await f.call({action:'list'},cookie)).json()).writable,false);
 assert.equal((await (await f.call({action:'read'},cookie)).json()).writable,false);
 for(const action of ['plan','payment','void'])assert.equal((await f.call({action,revision:null,plan,confirm:true},cookie)).status,503);
 f.db.prepare('INSERT INTO mm_payment_cutover VALUES(1,?,?,?)').run('2026-01-02T00:00:00Z','2026-01-01T00:00:00Z','a'.repeat(64));
 assert.equal((await f.call({action:'plan',plan,revision:null},cookie)).status,503);
 f.db.exec("UPDATE mm_payment_cutover SET verified_at='2026-01-02T01:00:00Z'");
 assert.equal((await f.call({action:'plan',plan,revision:null},cookie)).status,200);
 f.db.exec('DROP TABLE mm_payment_cutover');
 assert.equal((await f.call({action:'void',id:crypto.randomUUID(),confirm:true},cookie)).status,503);
});
