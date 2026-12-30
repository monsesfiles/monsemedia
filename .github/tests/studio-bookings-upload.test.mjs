import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../../cloudflare/'+p,import.meta.url),'utf8');
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const authURL=url(read('studio-auth.js'));
const {studioAuth}=await import(authURL);
const guestURL=url(read('studio-service-invite.js'));
const {studioBookings}=await import(url(read('studio-bookings.js').replace('./studio-auth.js',authURL).replace('./payment-cutover.js',url(read('payment-cutover.js'))).replace('./studio-service-invite.js',guestURL)));

const origin='https://bookings-upload-rehearsal.example.test';
const project='33333333-3333-4333-8333-333333333333';
const path=(name)=>new URL('../../cloudflare/d1/'+name,import.meta.url);
const files=['005-client-records.sql','007-payment-cutover.sql','008-appointment-invariant.sql'];
class D1 {
 constructor(schema){this.sql=new DatabaseSync(':memory:');this.sql.exec(schema);}
 prepare(s){return {bind:(...args)=>({first:async()=>this.sql.prepare(s).get(...args)??null,run:async()=>({meta:{changes:Number(this.sql.prepare(s).run(...args).changes)}})})};}
 async batch(stmts){this.sql.exec('BEGIN IMMEDIATE');try{const out=[];for(const s of stmts)out.push(await s.run());this.sql.exec('COMMIT');return out;}catch(e){this.sql.exec('ROLLBACK');throw e;}}
}
function request(data,cookie='',site=origin){
 return new Request(origin+'/api/studio-bookings',{method:'POST',headers:{Origin:site,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.12'},body:JSON.stringify(data)});
}
async function fixture(){
 const db=new D1(files.map(f=>readFileSync(path(f),'utf8')).join('\n'));
 const env={CLIENT_RECORDS_DB:db,STUDIO_AUTH_DB:new D1(readFileSync(path('003-studio-auth.sql'),'utf8')),STUDIO_OWNER_EMAIL:'owner@example.test',STUDIO_OWNER_PASSWORD:'long-fixture-password',STUDIO_AUTH_REQUIRED:'true',STUDIO_D1_BOOKING_WRITES:'true',STUDIO_D1_LEDGER_WRITES:'true',STUDIO_D1_GUEST_INVITES:'true',STUDIO_D1_GUEST_SERVICE_READ:'true',STUDIO_D1_GUEST_SERVICE_ORIGIN:origin,STUDIO_D1_BOOKING_PREVIEW_ORIGIN:origin};
 db.sql.exec("INSERT INTO mm_client_migration VALUES('test','verified','2020-01-02','{}')");
 db.sql.exec("INSERT INTO mm_client_migration VALUES('booking-authority-v1','verified','2020-01-02','{}'),('booking-rehearsal-isolated-v1','verified','2020-01-02','{}')");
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

test('manual service records received money once, invites a guest, and cancels without losing payment history',async()=>{
 const {db,call,rec}=await fixture();
 const id='44444444-4444-4444-8444-444444444444';
 const service={action:'create-service',project:id,name:'Sample Guest',phone:'+12105550100',email:'',service:'Photography',category:'Portraits',
  scope:'Fixture',note:'',event_date:null,total_cents:20000,deposit_cents:5000,paid_cents:5000,payment_confirmed:true,method:'cash',received_on:'2026-01-05'};
 const mine=kind=>rec(kind).filter(x=>(x.project_id??x.id)===id);
 assert.equal((await call({...service,payment_confirmed:false})).status,400);
 assert.equal((await call({...service,paid_cents:30000})).status,400);
 assert.equal((await call(service)).status,201);
 assert.equal((await call(service)).status,200,'retry');
 for(const change of [{paid_cents:6000},{total_cents:25000},{method:'zelle'},{received_on:'2026-01-06'},{phone:'+12105550101'}])
  assert.equal((await call({...service,...change})).status,409,'changed retry '+Object.keys(change)[0]);
 assert.equal(mine('project_payment_records').length,1);
 assert.equal(mine('project_payment_records')[0].amount_cents,5000);
 const invite=await (await call({action:'invite',project:id})).json();
 assert.match(invite.token,/^[0-9a-f]{64}$/);
 assert.notEqual(mine('studio_service_contacts')[0].token_hash,invite.token);
 assert.equal((await call({action:'cancel-inquiry',project:id})).status,200);
 assert.equal(mine('studio_service_contacts')[0].token_hash,null);
 assert.equal(mine('project_production')[0].stage,'cancelled');
 assert.equal(mine('project_payment_records').length,1);
 assert.equal((await call({action:'invite',project:id})).status,409);
 assert.equal((await call({action:'cancel-inquiry',project})).status,409,'signed project is protected');
 db.sql.close();
});
