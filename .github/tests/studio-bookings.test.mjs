import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {studioBookings} from '../../cloudflare/studio-bookings.js';
import {studioAuth} from '../../cloudflare/studio-auth.js';

const origin='https://monsemedia.pages.dev';
const project='33333333-3333-4333-8333-333333333333';
const path=(name)=>new URL('../../cloudflare/d1/'+name,import.meta.url);
const files=['005-client-records.sql','007-payment-cutover.sql','008-appointment-invariant.sql'];
class D1 {
 constructor(schema){this.sql=new DatabaseSync(':memory:');this.sql.exec(schema);}
 prepare(s){return {bind:(...args)=>({first:async()=>this.sql.prepare(s).get(...args)??null,all:async()=>({results:this.sql.prepare(s).all(...args)}),run:async()=>({meta:{changes:Number(this.sql.prepare(s).run(...args).changes)}})})};}
 async batch(stmts){this.sql.exec('BEGIN IMMEDIATE');try{const out=[];for(const s of stmts)out.push(await s.run());this.sql.exec('COMMIT');return out;}catch(e){this.sql.exec('ROLLBACK');throw e;}}
}
function request(data,cookie='',site=origin){
 return new Request(origin+'/api/studio-bookings',{method:'POST',headers:{Origin:site,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.12'},body:JSON.stringify(data)});
}
async function fixture(){
 const db=new D1(files.map(f=>readFileSync(path(f),'utf8')).join('\n'));
 const env={CLIENT_RECORDS_DB:db,STUDIO_AUTH_DB:new D1(readFileSync(path('003-studio-auth.sql'),'utf8')),STUDIO_OWNER_EMAIL:'owner@example.test',STUDIO_OWNER_PASSWORD:'long-fixture-password',STUDIO_AUTH_REQUIRED:'true',STUDIO_D1_BOOKING_WRITES:'true',STUDIO_D1_LEDGER_WRITES:'true',STUDIO_D1_GUEST_INVITES:'true',STUDIO_D1_GUEST_SERVICE_READ:'true'};
 db.sql.exec("INSERT INTO mm_client_migration VALUES('test','verified','2020-01-02','{}'),('booking-authority-v1','verified','2020-01-02','{}')");
 db.sql.prepare("INSERT INTO mm_payment_cutover VALUES(1,'2020-01-01','2020-01-02',?)").run('a'.repeat(64));
 const put=(kind,id,value)=>db.sql.prepare('INSERT OR REPLACE INTO mm_records VALUES(?,?,NULL,?)').run(kind,id,JSON.stringify(value));
 put('projects',project,{id:project,status:'signed',signed_name:'Fixture',paid_cents:99999999});
 const initialPlan={project_id:project,stage:'deposit_pending',deposit_cents:5000,total_cents:12000,ledger_revision:'old',client_visible:true};
 put('project_production',project,initialPlan);
 const pay=(id,kind,amount_cents,voided_at=null)=>put('project_payment_records',id,{project_id:project,kind,amount_cents,voided_at});
 const auth=await studioAuth({env,request:request({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});assert.equal(auth.status,200);
 const cookie=auth.headers.get('Set-Cookie').split(';')[0];
 const year=new Date().getUTCFullYear()+2;
 const data={action:'schedule',project,confirm:true,expected_revision:null,date:year+'-02-04',time:'13:00',timezone:'America/Chicago',location:'Fixture studio',starts_at:year+'-02-04T19:00:00.000Z'};
 const call=(patch={},token=cookie,site=origin)=>studioBookings({env,request:request({...data,...patch},token,site)});
 const rec=(kind)=>db.sql.prepare('SELECT record_json FROM mm_records WHERE kind=?').all(kind).map(r=>JSON.parse(r.record_json));
 return {env,db,put,pay,call,rec,initialPlan,data};
}
test('requires a same-origin owner and both booking and payment cutover gates',async()=>{
 const {env,db,call,rec}=await fixture();
 assert.equal((await call({},'')).status,401);
 assert.equal((await call({},undefined,'https://elsewhere.example')).status,403);
 for(const flag of ['STUDIO_D1_BOOKING_WRITES','STUDIO_D1_LEDGER_WRITES']){
  env[flag]='false';assert.equal((await call()).status,503);env[flag]='true';
 }
 db.sql.exec('DELETE FROM mm_payment_cutover');assert.equal((await call()).status,503);
 assert.deepEqual(rec('appointments'),[]);
});
test('requires verified non-voided net deposit; makes one appointment and updates the plan together',async()=>{
 const {pay,call,rec,initialPlan}=await fixture();
 assert.equal((await call()).status,409,'a claimed paid value on the project is not evidence');
 pay('paid','payment',7000);pay('refund','refund',3000);pay('void','payment',10000,'2020-01-01');
 assert.equal((await call()).status,409);assert.deepEqual(rec('appointments'),[]);assert.deepEqual(rec('project_production'),[initialPlan]);
 pay('new','payment',1000);
 const res=await call();assert.equal(res.status,200,await res.clone().text());const booked=await res.json();
 const [appointment]=rec('appointments'),[plan]=rec('project_production');
 assert.equal(appointment.revision,booked.revision);assert.equal(appointment.id,booked.id);assert.equal(appointment.status,'confirmed');
 assert.equal(plan.stage,'booked');assert.equal(plan.deposit_cents,5000);assert.equal(plan.ledger_revision,booked.revision);
 assert.equal(rec('project_payment_records').length,4);
 assert.equal((await call()).status,409,'stale null revision must not overwrite');
 const updated=await call({expected_revision:booked.revision,location:'New fixture venue'});
 assert.equal(updated.status,200);assert.equal((await updated.json()).id,booked.id);assert.equal(rec('appointments').length,1);
 assert.equal(rec('appointments')[0].location,'New fixture venue');
});
test('rejects invalid wall time, cancelled and delivered projects, and malformed payment records',async()=>{
 const {call,put,pay,rec,initialPlan,data}=await fixture();
 for(const changes of [{time:'14:00'},{timezone:'Invalid/Zone'},{date:'2030-02-30'},{location:' '},{confirm:false}]){
  assert.equal((await call(changes)).status,400);
 }
 const march=new Date(Date.UTC(Number(data.date.slice(0,4)),2,1));
 const day=String(1+((7-march.getUTCDay())%7)+7).padStart(2,'0');
 const date=data.date.slice(0,4)+'-03-'+day;
 assert.equal((await call({date,time:'02:30',starts_at:date+'T08:30:00.000Z'})).status,400);
 for(const status of ['cancelled','delivered','declined']){
  put('projects',project,{id:project,status});
  pay('funds','payment',5000);
  assert.equal((await call()).status,409);
 }
 put('projects',project,{id:project,status:'approved'});
 pay('unknown','pending',4000);
 assert.equal((await call()).status,409);
 pay('unknown','pending',4000,'2020-01-01');
 put('project_production',project,{...initialPlan,deposit_cents:null});
 assert.equal((await call()).status,409);
 assert.deepEqual(rec('appointments'),[]);
});
test('zero must be explicitly configured; transaction rollback leaves neither booking nor advanced stage',async()=>{
 const {db,call,put,rec,initialPlan}=await fixture();
 put('project_production',project,{...initialPlan,deposit_cents:0});
 db.sql.exec("CREATE TRIGGER simulate_write_failure BEFORE UPDATE ON mm_records WHEN OLD.kind='project_production' BEGIN SELECT RAISE(ABORT,'test rollback'); END;");
 assert.equal((await call()).status,503);assert.deepEqual(rec('appointments'),[]);assert.equal(rec('project_production')[0].stage,'deposit_pending');
 db.sql.exec('DROP TRIGGER simulate_write_failure');
 assert.equal((await call()).status,200);
});

test('session cancellation is revision-bound, cancels only its pending reminders and keeps signed records and funds',async()=>{
 const {call,pay,put,rec,db}=await fixture();
 pay('payment-verified','payment',5000);
 const booked=await (await call()).json();
 put('email_reminders','pending',{appointment_id:booked.id,status:'pending'});
 put('email_reminders','sent',{appointment_id:booked.id,status:'sent'});
 put('email_reminders','other',{appointment_id:'other',status:'pending'});
 const cancel={action:'cancel-session',expected_revision:booked.revision};
 assert.equal((await call({...cancel,expected_revision:'stale'})).status,409);
 assert.equal((await call({...cancel,confirm:false})).status,400);
 db.sql.exec("CREATE TRIGGER invalid_email_write BEFORE UPDATE ON mm_records WHEN OLD.kind='email_reminders' BEGIN SELECT RAISE(ABORT,'test reminder rollback'); END;");
 assert.equal((await call(cancel)).status,503);
 assert.equal(rec('appointments')[0].status,'confirmed');assert.equal(rec('project_production')[0].stage,'booked');
 db.sql.exec('DROP TRIGGER invalid_email_write');
 const outcome=await call(cancel);assert.equal(outcome.status,200);
 assert.equal(rec('appointments')[0].status,'cancelled');
 assert.equal(rec('project_production')[0].stage,'quoted');
 const reminders=rec('email_reminders');
 assert.equal(reminders.filter(r=>r.status==='cancelled').length,1);
 assert.equal(reminders.find(r=>r.appointment_id==='other').status,'pending');
 assert.equal(reminders.filter(r=>r.status==='sent').length,1);
 assert.equal(rec('projects')[0].status,'signed');
 assert.equal(rec('project_payment_records')[0].amount_cents,5000);
 assert.equal((await call(cancel)).status,409);
});

test('legacy mode is explicit before authority; pausing after authority never restores the legacy route',async()=>{
 const {env,db,call}=await fixture();
 const mode=async()=>(await (await studioBookings({env,request:new Request(origin+'/api/studio-bookings')})).json()).mode;
 assert.equal(await mode(),'native');
 env.STUDIO_D1_BOOKING_WRITES='false';assert.equal(await mode(),'paused');
 assert.equal((await call()).status,503);
 delete env.STUDIO_D1_BOOKING_WRITES;
 db.sql.exec("DELETE FROM mm_client_migration WHERE batch='booking-authority-v1'");
 assert.equal(await mode(),'legacy');
 env.STUDIO_D1_BOOKING_AUTHORITY='native';assert.equal(await mode(),'paused');
 assert.equal((await call()).status,503);
});
test('owner list strips contract and private contact fields and native guest link requires both flags',async()=>{
 const {env,call,put}=await fixture();
 put('studio_service_contacts',project,{project_id:project,phone:'+15005550111',private_note:'not returned',token_hash:'not returned'});
 const r=await call({action:'owner-list'});assert.equal(r.status,200);
 const d=await r.json();
 assert.equal(d.projects[0].id,project);assert.equal(d.projects[0].signed_name,undefined);
 assert.equal(d.contacts[0].phone,'+15005550111');assert.equal(d.contacts[0].token_hash,undefined);assert.equal(d.contacts[0].private_note,undefined);
 env.STUDIO_D1_GUEST_SERVICE_READ='false';assert.equal((await call({action:'invite'})).status,503);
});
