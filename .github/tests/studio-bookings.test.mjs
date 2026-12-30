import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const mod=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {onRequest,sessionStart}=await import(mod(source('functions/api/studio-bookings.js')
 .replace('../../cloudflare/studio-auth.js',mod("export const ownerSession=async(e,r)=>r.headers.get('X-Test-Owner')==='1'?{}:null;"))
 .replace('../../cloudflare/payment-cutover.js',mod(source('cloudflare/payment-cutover.js')))));
const p='abcd1234-0000-0000-0000-111111111111',p2='abcd1234-0000-0000-0000-222222222222',origin='https://monsemedia.pages.dev';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const file of ['005-client-records.sql','007-payment-cutover.sql','008-booking-cutover.sql'])sql.exec(source('cloudflare/d1/'+file));
 sql.exec("INSERT INTO mm_client_migration VALUES('fixture','verified','now','{}')");
 for(const t of ['mm_booking_cutover','mm_payment_cutover'])sql.prepare('INSERT INTO '+t+' VALUES(1,?,?,?)').run('2025-01-01T00:00:00Z','2025-01-01T01:00:00Z','a'.repeat(64));
 const add=(kind,id,record)=>sql.prepare('INSERT INTO mm_records VALUES(?,?,?,?)').run(kind,id,null,JSON.stringify(record));
 const replace=(kind,id,record)=>sql.prepare('UPDATE mm_records SET record_json=? WHERE kind=? AND id=?').run(JSON.stringify(record),kind,id);
 for(const id of [p,p2]){
  add('projects',id,{id,status:'approved'});
  add('project_production',id,{project_id:id,stage:'quoted',total_cents:10000,deposit_cents:1000,client_visible:true});
 }
 let beforeWrite;
 const db={prepare(s){return {bind(...args){return {first:async()=>sql.prepare(s).get(...args)||null,all:async()=>({results:sql.prepare(s).all(...args)}),run:async()=>{if(s.startsWith('INSERT INTO mm_booking_change')&&beforeWrite)beforeWrite();return sql.prepare(s).run(...args);}};}};}};
 const env={CLIENT_RECORDS_DB:db,STUDIO_D1_BOOKING_WRITES:'true',STUDIO_D1_LEDGER_WRITES:'true'};
 const call=(v,{owner=true,site=origin}={})=>onRequest({env,request:new Request(origin+'/api/studio-bookings',{method:'POST',headers:{Origin:site,'Content-Type':'application/json',...(owner?{'X-Test-Owner':'1'}:{})},body:JSON.stringify({project:p,...v})})});
 const tomorrow=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const schedule={action:'schedule',date:tomorrow,time:'11:00',timezone:'America/Chicago',location:'Synthetic Studio',confirm:true};
 const read=async(id=p)=>(await call({action:'read',project:id})).json();
 const pay=(kind='payment',amount_cents=1000,voided_at=null)=>add('project_payment_records',crypto.randomUUID(),{project_id:p,kind,amount_cents,voided_at});
 const records=kind=>sql.prepare("SELECT record_json FROM mm_records WHERE kind=?").all(kind).map(r=>JSON.parse(r.record_json));
 return {sql,add,replace,env,call,schedule,read,pay,records,interleave:fn=>{beforeWrite=fn;}};
}
test('Central Time accepts ordinary local time and rejects ambiguous, skipped or malformed times',()=>{
 assert.equal(sessionStart('2027-02-01','09:30','America/Chicago'),'2027-02-01T15:30:00.000Z');
 assert.equal(sessionStart('2027-07-01','09:30','America/Chicago'),'2027-07-01T14:30:00.000Z');
 assert.equal(sessionStart('2027-03-14','02:30','America/Chicago'),null);
 assert.equal(sessionStart('2027-11-07','01:30','America/Chicago'),null);
 assert.equal(sessionStart('2027-02-31','09:30','America/Chicago'),null);
});
test('owner-only and disabled by default; both verified migration markers required',async()=>{
 const f=fixture();
 assert.equal((await f.call({action:'list'},{owner:false})).status,401);
 assert.equal((await f.call({action:'list'},{site:'https://example.test'})).status,403);
 delete f.env.STUDIO_D1_BOOKING_WRITES;
 const old=await f.read();assert.equal(old.writable,false);
 assert.equal((await f.call({...f.schedule,revision:old.revision})).status,503);
 f.env.STUDIO_D1_BOOKING_WRITES='true';
 f.sql.exec('DELETE FROM mm_payment_cutover');
 assert.equal((await f.read()).writable,false);
 assert.equal(f.records('appointments').length,0);
});
test('confirm after deposit, block stale/concurrent attempts, and cancel only the session with no money or notices',async()=>{
 const f=fixture(), revision=(await f.read()).revision;
 assert.equal((await f.call({...f.schedule,revision})).status,409);
 f.pay('payment',1000,'2026-01-01T00:00:00Z');
 assert.equal((await f.call({...f.schedule,revision})).status,409);
 f.pay();
 f.interleave(()=>f.pay('refund',100));
 assert.equal((await f.call({...f.schedule,revision})).status,409);
 f.interleave(null);f.pay('payment',100);
 const created=await f.call({...f.schedule,revision});assert.equal(created.status,200);
 assert.equal((await created.json()).notificationsSent,false);
 assert.equal(f.records('appointments')[0].status,'confirmed');
 assert.equal(f.records('project_production').find(x=>x.project_id===p).stage,'booked');
 assert.equal((await f.call({...f.schedule,revision})).status,409);
 f.replace('project_production',p2,{project_id:p2,stage:'quoted',total_cents:0,deposit_cents:0});
 const collide=await f.call({...f.schedule,project:p2,revision:(await f.read(p2)).revision});
 assert.equal(collide.status,409);assert.match((await collide.json()).error,/different confirmed session/);
 const moved=await f.call({...f.schedule,time:'12:00',revision:(await f.read()).revision});
 assert.equal(moved.status,200);assert.equal(f.records('appointments').length,1);
 const stopped=await f.call({action:'cancel',confirm:true,revision:(await f.read()).revision});
 assert.equal(stopped.status,200);assert.equal((await stopped.json()).notificationsSent,false);
 assert.equal(f.records('appointments')[0].status,'cancelled');
 assert.equal(f.records('project_production').find(x=>x.project_id===p).stage,'quoted');
 assert.equal(f.records('projects').find(x=>x.id===p).status,'approved');
 assert.equal(f.records('project_payment_records').length,4);
 assert.equal((await f.call({...f.schedule,project:p2,revision:(await f.read(p2)).revision})).status,200);
});
