import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {claimBookingReminder,bookingReminderStillEligible,finalizeBookingReminder} from '../../cloudflare/booking-reminder-claims.js';
const row={appointment_id:'00000000-0000-4000-8000-000000000001',appointment_revision:'r2',kind:'day'};
function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 for(const f of ['005-client-records.sql','009-booking-reminder-plan.sql','010-booking-reminder-claims.sql']){
  sqlite.exec(readFileSync(new URL('../../cloudflare/d1/'+f,import.meta.url),'utf8'));
 }
 const db={prepare(sql){return {bind(...args){return {async first(){return sqlite.prepare(sql).get(...args)??null;}};}};}};
 const env={CLIENT_RECORDS_DB:db,STUDIO_D1_BOOKING_REMINDER_DISPATCH:'true'};
 sqlite.exec("INSERT INTO mm_accounts(id,email,verified_at) VALUES('client','test@example.test','2026-12-31')");
 const put=(kind,id,owner,obj)=>sqlite.prepare('INSERT OR REPLACE INTO mm_records VALUES(?,?,?,?)').run(kind,id,owner,JSON.stringify(obj));
 const appt=(patch={})=>put('appointments',row.appointment_id,'client',{project_id:'project',status:'confirmed',revision:'r2',...patch});
 appt(); put('projects','project','client',{status:'signed'});
 const consent=(value)=>put('email_preferences','client','client',{day_before:value});
 consent(true);
 sqlite.prepare("INSERT INTO mm_booking_reminder_plan VALUES(?,?,?,200,400,'planned')").run(row.appointment_id,row.appointment_revision,row.kind);
 const gate=(boundary=199)=>sqlite.prepare('INSERT OR REPLACE INTO mm_booking_reminder_cutover VALUES(1,100,?,?)').run(boundary,'a'.repeat(64));
 return {sqlite,env,gate,appt,consent,claim:(time=250)=>claimBookingReminder(env,row,time)};
}
test('off by default and requires reconciled gate; refuses overlapping and outdated windows',async()=>{
 const f=fixture();
 assert.equal(await f.claim(),null);
 f.gate(200);assert.equal(await f.claim(),null);
 f.gate();
 assert.equal(await f.claim(199),null);
 assert.equal(await f.claim(400),null);
 delete f.env.STUDIO_D1_BOOKING_REMINDER_DISPATCH;assert.equal(await f.claim(),null);
 assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM mm_booking_reminder_claims').get().n,0);
});
test('only one fresh claim wins, including concurrent callers and simulated restart',async()=>{
 const f=fixture();f.gate();
 const attempts=await Promise.all(Array.from({length:16},()=>f.claim()));
 const claims=attempts.filter(Boolean);
 assert.equal(claims.length,1);
 assert.equal(await claimBookingReminder({...f.env},row,251),null);
 assert.equal(await bookingReminderStillEligible(f.env,row,crypto.randomUUID(),251),false);
 assert.equal(await bookingReminderStillEligible(f.env,row,claims[0].claim_id,252),true);
});
test('checks literal opt-in, verified ownership and active booking before claim',async()=>{
 const f=fixture();f.gate();
 for(const value of [false,1,'true',null]){f.consent(value);assert.equal(await f.claim(),null);}
 f.consent(true);
 f.sqlite.exec("UPDATE mm_accounts SET disabled=1");assert.equal(await f.claim(),null);
 f.sqlite.exec("UPDATE mm_accounts SET disabled=0, verified_at=NULL");assert.equal(await f.claim(),null);
 f.sqlite.exec("UPDATE mm_accounts SET verified_at='2026-12-31'; UPDATE mm_records SET owner_id='other' WHERE kind='projects'");
 assert.equal(await f.claim(),null);
});
test('rechecks consent, rescheduling, expiry and runtime switch after winning claim',async()=>{
 const f=fixture();f.gate();
 const {claim_id}=await f.claim();
 const check=(at=251)=>bookingReminderStillEligible(f.env,row,claim_id,at);
 f.consent(false);assert.equal(await check(),false);
 f.consent(true);f.appt({revision:'r3'});assert.equal(await check(),false);
 f.appt({status:'cancelled'});assert.equal(await check(),false);
 f.appt();assert.equal(await check(400),false);
 f.env.STUDIO_D1_BOOKING_REMINDER_DISPATCH='false';assert.equal(await check(),false);
});
for(const state of ['sent','unknown','skipped']){
 test(state+' remains terminal and never retries',async()=>{
  const f=fixture();f.gate();
  const {claim_id}=await f.claim();
  assert.equal(await finalizeBookingReminder(f.env.CLIENT_RECORDS_DB,claim_id,state),true);
  assert.equal(await finalizeBookingReminder(f.env.CLIENT_RECORDS_DB,claim_id,'sent'),false);
  assert.equal(await f.claim(300),null);
  assert.equal(await bookingReminderStillEligible(f.env,row,claim_id,300),false);
 });
}
