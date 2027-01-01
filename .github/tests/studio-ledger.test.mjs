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
 f.env.STUDIO_D1_LEDGER_WRITES='false';const snapshot=await (await f.call({action:'list'},cookie)).json();assert.equal(snapshot.writable,false);assert.equal(snapshot.projects.length,2);assert.equal((await f.call({action:'plan',revision:null,plan},cookie)).status,503);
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

test('owner edits payment setup with allowed recipients, deadline ordering, and compare-and-swap',async()=>{
 const f=fixture(),cookie=await f.login();
 const initial={...plan,project_id:f.project,updated_at:'2026-01-01T00:00:00Z',guest_payments_visible:true,payment_method:'cash',payment_note:'Existing note',payment_options:[],deposit_due:'2026-01-02',balance_due:'2026-01-10'};
 f.db.prepare("INSERT INTO mm_records VALUES ('project_production',?, NULL,?)").run(f.project,JSON.stringify(initial));
 const patch=(config,opts={})=>f.call({action:'payment-config',revision:initial.updated_at,confirm_recipient:true,config,...opts},cookie);
 const recipient={method:'cash_app',url:'https://cash.app/$ExampleStudio',note:'Include invoice reference',alternates:[{method:'zelle',url:'https://enroll.zellepay.com/qr-codes/?data=abc123'},{method:'check',note:'Pay to Monse Media'}]};
 for(const bad of [
  {balance_due:'2026-01-01'}, {deposit_due:'2026-02-30'},
  {guest_payments_visible:false},
  {recipient:{...recipient,url:'https://cash.app.evil.test/$ExampleStudio'}},
  {recipient:{...recipient,url:'https://cash.app/$ExampleStudio\n'}},
  {recipient:{...recipient,method:'card'}},
  {recipient:{...recipient,note:'a'.repeat(501)}},
  {recipient:{...recipient,alternates:[{method:'cash_app',note:'Repeated'}]}},
  {recipient:{...recipient,alternates:[{method:'onepay',url:'https://example.test'}]}},
  {recipient:{...recipient,alternates:[{method:'check',note:'   '}]}},
 ])assert.equal((await patch(bad)).status,400,JSON.stringify(bad));
 assert.equal((await patch({recipient},{confirm_recipient:false})).status,400);
 assert.equal((await patch({deposit_due:'2026-01-04'},{revision:'stale'})).status,409);
 assert.equal((await patch({deposit_due:'2026-01-04'})).status,200);
 let saved=await (await f.call({action:'read'},cookie)).json();
 assert.equal(saved.plan.payment_note,'Existing note');
 assert.equal(saved.plan.balance_due,initial.balance_due);
 assert.equal(saved.plan.guest_payments_visible,true);
 assert.equal((await patch({recipient},{revision:saved.revision})).status,200);
 saved=await (await f.call({action:'read'},cookie)).json();
 assert.equal(saved.plan.payment_url,recipient.url);
 assert.equal(saved.plan.payment_options[1].note,'Pay to Monse Media');
 assert.equal(saved.plan.guest_payments_visible,true);
 assert.equal(saved.plan.deposit_due,'2026-01-04');
 assert.deepEqual(saved.payments,[]);
});

test('new Cloudflare-only projects may use native ledger independently; imported projects remain read-only and flags pause writes',async()=>{
 const f=fixture(),cookie=await f.login();
 f.db.exec('DELETE FROM mm_payment_cutover');
 const current=JSON.parse(f.db.prepare("SELECT record_json FROM mm_records WHERE kind='projects' AND id=?").get(f.project2).record_json);
 f.db.prepare("UPDATE mm_records SET record_json=? WHERE kind='projects' AND id=?").run(JSON.stringify({...current,native_contract_origin:'cloudflare-agreement-v1',native_payment_origin:'cloudflare-new-project-ledger-v1'}),f.project2);
 f.env.STUDIO_D1_LEDGER_WRITES='false';f.env.STUDIO_D1_NATIVE_LEDGER_WRITES='true';
 const listing=await(await f.call({action:'list'},cookie)).json();assert.equal(listing.projects.find(p=>p.id===f.project).writable,false);assert.equal(listing.projects.find(p=>p.id===f.project2).writable,true);
 assert.equal((await f.call({action:'plan',plan,revision:null},cookie)).status,503);
 assert.equal((await f.call({action:'plan',project:f.project2,plan,revision:null},cookie)).status,200);
 const payment={id:crypto.randomUUID(),kind:'payment',method:'cash',amount_cents:10000,received_on:'2025-01-01'};
 assert.equal((await f.call({action:'payment',project:f.project2,confirm:true,payment},cookie)).status,200);
 assert.equal((await f.call({action:'payment',confirm:true,payment},cookie)).status,503);
 const read=await (await f.call({action:'read',project:f.project2},cookie)).json();assert.equal(read.native,true);assert.equal(read.payments.length,1);
 f.env.STUDIO_D1_NATIVE_LEDGER_WRITES='false';assert.equal((await f.call({action:'void',project:f.project2,id:payment.id,confirm:true},cookie)).status,503);
 assert.equal((await f.call({action:'read',project:f.project2},cookie)).status,200);
});

test('cancelled native inquiries cannot receive a new payment plan',async()=>{
 const f=fixture(),cookie=await f.login();
 f.env.STUDIO_D1_NATIVE_LEDGER_WRITES='true';
 f.db.prepare("UPDATE mm_records SET record_json=json_set(record_json,'$.native_payment_origin','cloudflare-new-project-ledger-v1','$.native_contract_origin','cloudflare-agreement-v1','$.status','cancelled') WHERE id=?").run(f.project);
 const r=await (await f.call({action:'read'},cookie)).json();assert.equal(r.writable,false);
 assert.equal((await f.call({action:'plan',revision:null,plan},cookie)).status,503);
 assert.equal(f.db.prepare("SELECT count(*) AS n FROM mm_records WHERE kind='project_production'").get().n,0);
});
