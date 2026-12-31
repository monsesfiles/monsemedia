import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
// Cloudflare bundles these .js files as ESM. Node otherwise reads the
// repository's CommonJS package setting, so scope the test loader to Pages code.
const workerRoots=['../../functions/api/','../../cloudflare/'].map(p=>new URL(p,import.meta.url).href);
const workerHook=registerHooks({load(url,context,nextLoad){
 if(url.endsWith('.js')&&workerRoots.some(root=>url.startsWith(root))){
  return {format:'module',source:readFileSync(new URL(url)),shortCircuit:true};
 }
 return nextLoad(url,context);
}});
const {reminderWindows,dueReminderPlan}=await import('../../cloudflare/booking-reminder-plan.js');
const {studioBookings}=await import('../../cloudflare/studio-bookings.js');
const {studioAuth}=await import('../../cloudflare/studio-auth.js');
const {readStudioServiceInvite}=await import('../../cloudflare/studio-service-invite.js');
const {onRequest:bookingRoute}=await import('../../functions/api/studio-bookings.js');
const {onRequest:accountRoute}=await import('../../functions/api/client-records.js');
const {onRequest:inviteRoute}=await import('../../functions/api/studio-service-invite.js');
workerHook.deregister();

const origin='https://monsemedia.pages.dev';
const project='33333333-3333-4333-8333-333333333333';
const path=(name)=>new URL('../../cloudflare/d1/'+name,import.meta.url);
const files=['005-client-records.sql','007-payment-cutover.sql','008-appointment-invariant.sql','009-booking-reminder-plan.sql'];
class D1 {
 constructor(schema){this.sql=new DatabaseSync(':memory:');this.sql.exec(schema);}
 prepare(s){return {first:async()=>this.sql.prepare(s).get()??null,bind:(...args)=>({first:async()=>this.sql.prepare(s).get(...args)??null,all:async()=>({results:this.sql.prepare(s).all(...args)}),run:async()=>({meta:{changes:Number(this.sql.prepare(s).run(...args).changes)}})})};}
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

test('isolated preview creates paid service, issues a working guest link, then revokes it without losing the ledger',async()=>{
 const {env,db,call,rec}=await fixture();
 const preview='https://booking-rehearsal.example.test';
 const p='44444444-4444-4444-8444-444444444444';
 env.STUDIO_D1_BOOKING_PREVIEW_ORIGIN=preview;
 env.STUDIO_D1_GUEST_SERVICE_ORIGIN=preview;
 const ownerRequest=(path,payload,cookie='')=>new Request(preview+path,{method:'POST',headers:{Origin:preview,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.12'},body:JSON.stringify(payload)});
 const login=await studioAuth({request:ownerRequest('/api/studio-auth',{action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD}),env});
 assert.equal(login.status,200);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 const owner=(d)=>studioBookings({request:ownerRequest('/api/studio-bookings',{project:p,confirm:true,...d},cookie),env});
 const service={action:'create-service',name:'Sample',phone:'+15005550111',email:'',service:'Photography',category:'Portraits',scope:'Synthetic test',event_date:null,
  total_cents:10000,deposit_cents:2500,paid_cents:2500,payment_confirmed:true,method:'cash',received_on:'2026-01-05'};
 assert.equal((await owner(service)).status,403,'an origin flag alone cannot open a preview write route');
 db.sql.exec("INSERT INTO mm_client_migration VALUES('booking-rehearsal-isolated-v1','verified','2020-01-02','{}')");
 assert.equal((await owner(service)).status,201);
 assert.equal((await owner(service)).status,200);
 assert.equal((await owner({...service,paid_cents:2600})).status,409);
 assert.equal((await call({action:'invite',project:p})).status,503,'do not issue an unusable native invite from production even if the invite flags are on');
 const invite=await owner({action:'invite'});assert.equal(invite.status,200);
 const {token}=await invite.json();
 const guest=()=>readStudioServiceInvite({request:ownerRequest('/api/studio-service-invite',{token}),env});
 const view=await guest();assert.equal(view.status,200);assert.deepEqual(await view.json(),{service:'Photography',category:'Portraits',requested_date:null,status:'pending'});
 assert.equal((await owner({action:'cancel-inquiry'})).status,200);
 assert.equal((await guest()).status,404);
 assert.equal(rec('project_payment_records').length,1);
 assert.equal(rec('project_payment_records')[0].amount_cents,2500);
});

test('native reminder dates use elapsed week/day and a DST-correct local morning; no historical replay',()=>{
 const appt={starts_at:'2027-03-14T19:00:00Z',timezone:'America/Chicago'};
 const all=reminderWindows(appt,'2027-03-01T00:00:00Z');
 assert.deepEqual(all.map(w=>[w.kind,new Date(w.due_at).toISOString()]),[
  ['week','2027-03-07T19:00:00.000Z'],['day','2027-03-13T19:00:00.000Z'],['morning','2027-03-14T13:00:00.000Z']
 ]);
 assert.deepEqual(reminderWindows(appt,'2027-03-13T20:00:00Z').map(w=>w.kind),['morning']);
 assert.equal(reminderWindows({...appt,starts_at:'2027-03-14T12:00:00Z'},'2027-03-01T00:00:00Z').length,2);
});
test('native booking reminder plan is off by default; moving and cancelling invalidate previous revisions',async()=>{
 const {env,db,call,pay,put,rec}=await fixture();pay('funds','payment',5000);
 const rows=()=>db.sql.prepare("SELECT * FROM mm_booking_reminder_plan ORDER BY due_at,appointment_revision").all();
 const first=await (await call()).json();assert.equal(first.ok,true);assert.equal(rows().length,0);
 put('email_reminders','pending-old',{appointment_id:first.id,appointment_revision:first.revision,status:'pending'});
 put('email_reminders','sent-old',{appointment_id:first.id,appointment_revision:first.revision,status:'sent'});
 env.STUDIO_D1_BOOKING_REMINDER_PLAN='true';
 const moved=await (await call({expected_revision:first.revision})).json();assert.equal(moved.ok,true);
 assert.deepEqual(rows().map(x=>x.kind),['week','day','morning']);
 assert.ok(rows().every(x=>x.appointment_revision===moved.revision&&x.state==='planned'));
 assert.deepEqual(rec('email_reminders').map(x=>x.status).sort(),['cancelled','sent']);
 const later=await (await call({expected_revision:moved.revision,location:'Updated fixture location'})).json();assert.equal(later.ok,true);
 assert.ok(rows().filter(x=>x.appointment_revision===moved.revision).every(x=>x.state==='cancelled'));
 assert.ok(rows().filter(x=>x.appointment_revision===later.revision).every(x=>x.state==='planned'));
 const stop=await call({action:'cancel-session',expected_revision:later.revision});assert.equal(stop.status,200);
 assert.ok(rows().every(x=>x.state==='cancelled'));
});
test('reminder rehearsal rechecks consent and verified linkage and returns no address; planner failure is atomic',async()=>{
 const {env,db,call,pay,put,rec}=await fixture();pay('funds','payment',5000);
 env.STUDIO_D1_BOOKING_REMINDER_PLAN='true';
 const aid='44444444-4444-4444-8444-444444444444';
 db.sql.prepare("INSERT INTO mm_accounts(id,email,verified_at) VALUES(?,?,?)").run(aid,'fixture@example.test','2026-01-01');
 db.sql.prepare("UPDATE mm_records SET owner_id=? WHERE kind='projects' AND id=?").run(aid,project);
 const insertPrefs=v=>db.sql.prepare("INSERT OR REPLACE INTO mm_records VALUES('email_preferences',?,?,?)").run(aid,aid,JSON.stringify(v));
 insertPrefs({week_before:false,day_before:false,morning_of:false});
 db.sql.exec("CREATE TRIGGER plan_failure BEFORE INSERT ON mm_booking_reminder_plan BEGIN SELECT RAISE(ABORT,'planner rollback fixture'); END");
 assert.equal((await call()).status,503);assert.equal(rec('appointments').length,0);assert.equal(rec('project_production')[0].stage,'deposit_pending');
 db.sql.exec('DROP TRIGGER plan_failure');
 const ok=await call();assert.equal(ok.status,200);const live=await ok.json();
 const week=db.sql.prepare("SELECT due_at,expires_at FROM mm_booking_reminder_plan WHERE kind='week'").get();
 assert.deepEqual(await dueReminderPlan(db,week.due_at),[]);
 insertPrefs({week_before:true,day_before:false,morning_of:false});
 const plan=await dueReminderPlan(db,week.due_at);assert.equal(plan.length,1);
 assert.deepEqual({...plan[0]},{appointment_id:live.id,appointment_revision:live.revision,kind:'week',due_at:week.due_at,expires_at:week.expires_at});
 assert.deepEqual(await dueReminderPlan(db,week.expires_at),[]);
 db.sql.prepare("UPDATE mm_accounts SET disabled=1 WHERE id=?").run(aid);
 assert.deepEqual(await dueReminderPlan(db,week.due_at),[]);
 db.sql.prepare("UPDATE mm_accounts SET disabled=0 WHERE id=?").run(aid);
 db.sql.prepare("UPDATE mm_records SET owner_id=NULL WHERE kind='projects' AND id=?").run(project);
 assert.deepEqual(await dueReminderPlan(db,week.due_at),[]);
});

test('changed appointment is authoritative in Client Space; only the cancelled inquiry loses its invite',async()=>{
 const {env,db,data,rec}=await fixture();
 const site='https://booking-rehearsal.example.test';
 env.STUDIO_D1_BOOKING_PREVIEW_ORIGIN=site;env.STUDIO_D1_GUEST_SERVICE_ORIGIN=site;
 db.sql.exec("INSERT INTO mm_client_migration VALUES('booking-rehearsal-isolated-v1','verified','2020-01-02','{}')");
 const p='44444444-4444-4444-8444-444444444444',other='55555555-5555-4555-8555-555555555555';
 const user='66666666-6666-4666-8666-666666666666',email='rehearsal-client@example.test';
 const make=(site,path,payload,cookie='')=>new Request(site+path,{method:'POST',headers:{Origin:site,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.12'},body:JSON.stringify(payload)});
 const takeCookie=r=>r.headers.get('Set-Cookie').split(';')[0];
 const login=await studioAuth({env,request:make(site,'/api/studio-auth',{action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});
 assert.equal(login.status,200);const ownerCookie=takeCookie(login);
 const booking=(id,d)=>bookingRoute({env,request:make(site,'/api/studio-bookings',{project:id,confirm:true,...d},ownerCookie)});
 const account=(payload,cookie=ownerCookie)=>accountRoute({env,request:make(origin,'/api/client-records',payload,cookie)});
 const guest=token=>inviteRoute({env,request:make(site,'/api/studio-service-invite',{token})});
 const service={action:'create-service',name:'Synthetic client',phone:'+15005550111',email,service:'Photography',category:'Portraits',scope:'Synthetic test',
  event_date:data.date,total_cents:10000,deposit_cents:2500,paid_cents:2500,payment_confirmed:true,method:'cash',received_on:'2020-01-01'};
 assert.equal((await booking(p,service)).status,201);
 assert.equal((await booking(other,{...service,name:'Unrelated synthetic project',paid_cents:0,deposit_cents:0})).status,201);
 db.sql.prepare('INSERT INTO mm_accounts(id,email,first_name,last_name) VALUES(?,?,?,?)').run(user,email,'Test','Client');
 const invitation=await (await account({action:'owner-invite',id:user})).json();
 const activated=await (await account({action:'activate',email,code:invitation.code},'')).json();
 const client=await account({action:'account',path:'/login',method:'POST',data:{email,password:activated.accessKey}},'');
 assert.equal(client.status,200);const clientCookie=takeCookie(client);
 assert.equal((await account({action:'owner-link',id:user,project:p,confirm:true})).status,200);
 const invites=await Promise.all([p,other].map(async id=>{
  const r=await booking(id,{action:'invite'});assert.equal(r.status,200);return (await r.json()).token;
 }));
 assert.equal((await guest(invites[0])).status,200);assert.equal((await guest(invites[1])).status,200);
 const original=await booking(p,{...data,project:p});assert.equal(original.status,200);const first=await original.json();
 const newDate=data.date.slice(0,4)+'-07-14',newStart=newDate+'T16:30:00.000Z';
 const update=await booking(p,{action:'schedule',expected_revision:first.revision,date:newDate,time:'11:30',timezone:'America/Chicago',location:'New fixture venue',starts_at:newStart});
 assert.equal(update.status,200);const moved=await update.json();assert.equal(moved.id,first.id);assert.notEqual(moved.revision,first.revision);
 assert.equal((await booking(p,{...data,project:p,expected_revision:first.revision})).status,409);
 const dashboard=async()=>(await (await account({action:'account',path:'/dashboard',method:'GET'},clientCookie)).json());
 const fresh=await dashboard();
 const confirmed=fresh.upcoming.find(r=>r.id===p);assert.equal(confirmed.appointment.date,newDate);assert.equal(confirmed.appointment.starts_at,newStart);assert.equal(confirmed.appointment.revision,moved.revision);
 assert.equal(confirmed.event_date,data.date,'request history is preserved');
 assert.equal((await (await guest(invites[0])).json()).requested_date,data.date,'bare invite labels requested date, not confirmed session');
 assert.equal((await booking(p,{action:'cancel-inquiry'})).status,409,'cancel the confirmed session first');
 assert.equal((await guest(invites[0])).status,200);
 assert.equal((await booking(p,{action:'cancel-session',expected_revision:first.revision})).status,409,'stale revision cannot cancel the new time');
 assert.equal((await booking(p,{action:'cancel-session',expected_revision:moved.revision})).status,200);
 assert.equal((await dashboard()).upcoming.some(r=>r.id===p),false);
 assert.equal((await guest(invites[0])).status,200,'session-only cancellation retains service invite');
 const unrelatedBefore=rec('studio_service_contacts').find(r=>r.project_id===other);
 assert.equal((await booking(p,{action:'cancel-inquiry'})).status,200);
 assert.equal((await guest(invites[0])).status,404);
 assert.equal((await guest(invites[1])).status,200);
 assert.deepEqual(rec('studio_service_contacts').find(r=>r.project_id===other),unrelatedBefore);
 const cancelled=rec('studio_service_contacts').find(r=>r.project_id===p);
 assert.equal(cancelled.token_hash,null);assert.equal(cancelled.expires_at,null);
 assert.equal(rec('project_payment_records').filter(r=>r.project_id===p).length,1);
});

test('verified project linking reconciles only its single unowned appointment and rolls back on conflict',async()=>{
 const {env,db,put}=await fixture();
 const accountId='77777777-7777-4777-8777-777777777777',otherAccount='77777777-7777-4777-8777-888888888888';
 const p='88888888-8888-4888-8888-888888888888',otherProject='88888888-8888-4888-8888-999999999999';
 const x='99999999-9999-4999-8999-999999999999',otherAppointment='99999999-9999-4999-8999-888888888888';
 const login=await studioAuth({env,request:request({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});
 assert.equal(login.status,200);const owner=login.headers.get('Set-Cookie').split(';')[0];
 const link=(project,token=owner,confirm=true)=>accountRoute({env,request:new Request(origin+'/api/client-records',{method:'POST',
  headers:{Origin:origin,'Content-Type':'application/json',Cookie:token},body:JSON.stringify({action:'owner-link',id:accountId,project,confirm})})});
 for(const [id,email] of [[accountId,'target@example.test'],[otherAccount,'other@example.test']])db.sql.prepare('INSERT INTO mm_accounts(id,email) VALUES(?,?)').run(id,email);
 for(const id of [p,otherProject])put('projects',id,{id,account_id:null,status:'approved'});
 for(const [id,pid] of [[x,p],[otherAppointment,otherProject]])put('appointments',id,{id,project_id:pid,revision:4,status:'confirmed',starts_at:'2028-01-02T18:00:00Z'});
 const row=(kind,id)=>db.sql.prepare('SELECT owner_id,record_json FROM mm_records WHERE kind=? AND id=?').get(kind,id);
 const original=row('appointments',x),unrelated=row('appointments',otherAppointment);
 assert.equal((await link(p,'')).status,401);
 assert.equal((await link(p,owner,false)).status,400);
 db.sql.prepare("UPDATE mm_records SET owner_id=? WHERE kind='appointments' AND id=?").run(otherAccount,x);
 assert.equal((await link(p)).status,409);
 assert.equal(row('projects',p).owner_id,null);assert.equal(row('appointments',x).owner_id,otherAccount);
 db.sql.prepare("UPDATE mm_records SET owner_id=NULL WHERE kind='appointments' AND id=?").run(x);
 db.sql.exec("CREATE TRIGGER fail_linked_appointment BEFORE UPDATE ON mm_records WHEN OLD.kind='appointments' BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END");
 assert.equal((await link(p)).status,503);
 assert.equal(row('projects',p).owner_id,null);assert.deepEqual(row('appointments',x),original);
 db.sql.exec('DROP TRIGGER fail_linked_appointment');
 assert.equal((await link(p)).status,200);
 assert.equal(JSON.parse(row('projects',p).record_json).account_id,accountId);
 assert.deepEqual({...row('appointments',x)},{...original,owner_id:accountId});
 assert.deepEqual(row('appointments',otherAppointment),unrelated);
 assert.equal(row('projects',otherProject).owner_id,null);
 assert.equal((await link(p)).status,409);
});
