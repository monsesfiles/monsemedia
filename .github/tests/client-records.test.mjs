import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const moduleURL=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const studioURL=moduleURL(readFileSync(new URL('../../cloudflare/studio-auth.js',import.meta.url),'utf8'));
const {studioAuth}=await import(studioURL);
const {clientRecords}=await import(moduleURL(readFileSync(new URL('../../cloudflare/client-records.js',import.meta.url),'utf8').replace('./studio-auth.js',studioURL).replace('./payment-cutover.js',moduleURL(readFileSync(new URL('../../cloudflare/payment-cutover.js',import.meta.url),'utf8')))));
const origin='https://monsemedia.pages.dev';
const ID1='11111111-1111-4111-8111-111111111111',ID2='22222222-2222-4222-8222-222222222222',P='33333333-3333-4333-8333-333333333333';
class D1{
 constructor(schema){this.s=new DatabaseSync(':memory:');this.s.exec(schema);}
 prepare(sql){const db=this.s;return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})}}};}
 async batch(stmts){this.s.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());this.s.exec('COMMIT');return out;}catch(e){this.s.exec('ROLLBACK');throw e;}}
}
const init=()=>{const db=new D1(readFileSync(new URL('../../cloudflare/d1/005-client-records.sql',import.meta.url),'utf8'));db.s.exec("INSERT INTO mm_client_migration VALUES('test','verified','2026-12-29','{}')");for(const [i,email] of [[ID1,'one@example.test'],[ID2,'two@example.test']])db.s.prepare('INSERT INTO mm_accounts(id,email,first_name,last_name) VALUES(?,?,?,?)').run(i,email,'Test','Client');db.s.prepare('INSERT INTO mm_records VALUES(?,?,?,?)').run('projects',P,null,JSON.stringify({id:P,service:'Test',status:'approved',contract_text:'Test agreement',signed_at:null}));db.s.prepare('INSERT INTO mm_records VALUES(?,?,?,?)').run('project_production',P,null,JSON.stringify({project_id:P,client_visible:true,total_cents:50000}));const studio=new D1('CREATE TABLE studio_auth_sessions(token_hash TEXT PRIMARY KEY,credential_tag TEXT,expires_at INTEGER);CREATE TABLE studio_auth_attempts(scope TEXT,bucket INTEGER,attempts INTEGER,PRIMARY KEY(scope,bucket));');return {CLIENT_RECORDS_DB:db,STUDIO_AUTH_DB:studio,STUDIO_OWNER_EMAIL:'owner@example.test',STUDIO_OWNER_PASSWORD:'test-only-owner-password-strong',STUDIO_AUTH_REQUIRED:'true'};};
function req(data,cookie='',site=origin){return new Request(origin+'/api/client-records',{method:'POST',headers:{Origin:site,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.10'},body:JSON.stringify(data)});}
const call=(env,data,cookie='',site=origin)=>clientRecords({env,request:req(data,cookie,site)});
const account=(env,path,method='GET',data={},cookie='',project)=>call(env,{action:'account',path,method,data,project},cookie);
const cookieFrom=r=>(r.headers.get('Set-Cookie')||'').split(';')[0];
test('verified gate, owner isolation, one-use invitation, account isolation, logout',async()=>{
 const env=init();
 assert.equal((await clientRecords({env,request:new Request(origin+'/api/client-records')})).status,200);
 assert.equal((await call(env,{action:'owner-list'})).status,401);
 assert.equal((await account(env,'/dashboard')).status,401);
 assert.equal((await account(env,'/login','POST',{email:'one@example.test',password:'client-password-long'})).status,401);
 const sr=await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});assert.equal(sr.status,200);const owner=cookieFrom(sr);
 assert.equal((await call(env,{action:'owner-list'},owner)).status,200);
 const invitation=await (await call(env,{action:'owner-invite',id:ID1},owner)).json();assert.match(invitation.code,/^[a-f0-9]{64}$/);
 assert.equal((await call(env,{action:'activate',email:'two@example.test',code:invitation.code,password:'client-password-long'})).status,400);
 const activated=await call(env,{action:'activate',email:'one@example.test',code:invitation.code});assert.equal(activated.status,200);const {accessKey}=await activated.json();assert.match(accessKey,/^[a-f0-9]{64}$/);
 assert.equal((await call(env,{action:'activate',email:'one@example.test',code:invitation.code,password:'client-password-long'})).status,400);
 const login=await account(env,'/login','POST',{email:'one@example.test',password:accessKey});assert.equal(login.status,200);assert.match(login.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);const c=cookieFrom(login);
 assert.equal((await account(env,'/project','GET',{},c,P)).status,404);
 assert.equal((await call(env,{action:'owner-link',project:P,id:ID2,confirm:true},c)).status,401);
 assert.equal((await call(env,{action:'owner-link',project:P,id:ID1,confirm:true},owner)).status,200);
 assert.equal((await call(env,{action:'owner-link',project:P,id:ID2,confirm:true},owner)).status,409);
 const dash=await (await account(env,'/dashboard','GET',{},c)).json();assert.equal(dash.requests[0].id,P);
 assert.equal((await account(env,'/project','GET',{},c,P)).status,200);
 let tracking=await (await account(env,'/tracking','GET',{},c)).json();assert.deepEqual(tracking.tracking,[]);assert.deepEqual(tracking.pending,[P]);
 env.CLIENT_RECORDS_DB.s.exec(readFileSync(new URL('../../cloudflare/d1/007-payment-cutover.sql',import.meta.url),'utf8'));env.CLIENT_RECORDS_DB.s.prepare('INSERT INTO mm_payment_cutover VALUES(1,?,?,?)').run('2026-01-01T00:00:00Z','2026-01-02T00:00:00Z','a'.repeat(64));env.STUDIO_D1_LEDGER_WRITES='true';
 tracking=await (await account(env,'/tracking','GET',{},c)).json();assert.equal(tracking.tracking[0].plan.total_cents,50000);assert.deepEqual(tracking.pending,[]);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:'Changed'},c,P)).status,409);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:'Test agreement'},c,P)).status,200);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:'Test agreement'},c,P)).status,409);
 const invite2=await (await call(env,{action:'owner-invite',id:ID2},owner)).json();
 const secondActivated=await call(env,{action:'activate',email:'two@example.test',code:invite2.code});assert.equal(secondActivated.status,200);const secondKey=(await secondActivated.json()).accessKey;
 const second=await account(env,'/login','POST',{email:'two@example.test',password:secondKey});assert.equal(second.status,200);
 assert.equal((await account(env,'/project','GET',{},cookieFrom(second),P)).status,404);
 assert.equal((await call(env,{action:'account',path:'/logout',method:'POST'},c,'https://example.test')).status,403);
 assert.equal((await account(env,'/logout','POST',{},c)).status,200);assert.equal((await account(env,'/dashboard','GET',{},c)).status,401);
});
test('no migration marker means service fails closed',async()=>{
 const env=init();env.CLIENT_RECORDS_DB.s.exec('DELETE FROM mm_client_migration');assert.equal((await clientRecords({env,request:new Request(origin+'/api/client-records')})).status,503);
});
test('every migrated page includes its intended client account script',()=>{
 for(const [file,scripts] of Object.entries({'client.html':['supabase.js','auth.js','client.js'],'dashboard.html':['supabase.js','project-production-ui.js'],'client-gallery.html':['supabase.js','client-gallery.js'],'client-settings.html':['supabase.js','client-settings.js'],'booking.html':['supabase.js','auth.js']})){
  const html=readFileSync(new URL('../../'+file,import.meta.url),'utf8');
  assert.ok(!html.includes('\\1?v='),file+' has invalid script attributes');
  for(const script of scripts)assert.ok(html.includes('src="'+script+'?')||html.includes('src="'+script+'"'),file+' is missing '+script);
 }
});

test('Cloudflare booking text drafts preserve isolation and reject stale writes and deletes',async()=>{
 const env=init(), db=env.CLIENT_RECORDS_DB.s;
 const sr=await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});
 async function createClient(id,email){
  const {code}=await (await call(env,{action:'owner-invite',id},cookieFrom(sr))).json();
  const {accessKey}=await (await call(env,{action:'activate',email,code})).json();
  return cookieFrom(await account(env,'/login','POST',{email,password:accessKey}));
 }
 const c=await createClient(ID1,'one@example.test'), other=await createClient(ID2,'two@example.test');
 const draft=(method,patch={},who=c)=>account(env,'/booking-draft',method,{account:ID1,...patch},who);
 assert.equal((await draft('GET',{},'')).status,401);
 assert.equal((await draft('GET',{},other)).status,401);
 assert.equal((await draft('PUT',{version:null,payload:{service:'Photography'}},other)).status,401);
 assert.deepEqual(await (await draft('GET')).json(),{draft:null});
 assert.equal((await draft('PUT',{version:null,payload:{message:'x'.repeat(5001)}})).status,400);
 const first=await (await draft('PUT',{version:null,payload:{service:'Photography',message:'Private request',injected:'no'}})).json();assert.match(first.version,/^[a-f0-9-]{36}$/);
 const {draft:saved}=await (await draft('GET')).json();assert.equal(saved.payload.message,'Private request');assert.equal(saved.payload.injected,undefined);
 const dash=await (await account(env,'/dashboard','GET',{},c)).json();assert.deepEqual(dash.bookingDraft,{updated_at:first.updated_at});
 assert.equal((await draft('PUT',{version:null,payload:{service:'stale'}})).status,409);
 const second=await (await draft('PUT',{version:first.version,payload:{service:'Video'}})).json();
 assert.equal((await draft('DELETE',{version:first.version})).status,409);
 assert.equal((await draft('DELETE',{version:second.version})).status,200);
 const third=await (await draft('PUT',{version:null,payload:{service:'New draft'}})).json();assert.notEqual(third.version,second.version);
 assert.equal((await draft('PUT',{version:second.version,payload:{service:'stale'}})).status,409);
 db.prepare("UPDATE mm_records SET record_json=? WHERE kind='client_booking_drafts' AND id=?").run(JSON.stringify({account_id:ID1,revision:2,payload:{service:'Archival text'},references_list:[{path:'legacy-object'}]}),ID1);
 const {draft:legacy}=await (await draft('GET')).json();assert.equal(legacy.version,'legacy:2');assert.equal(legacy.legacyReferences,true);assert.equal(JSON.stringify(legacy).includes('legacy-object'),false);
 const edited=await (await draft('PUT',{version:legacy.version,payload:{service:'Updated text'}})).json();
 assert.equal((await draft('DELETE',{version:edited.version})).status,409);
 const persisted=db.prepare("SELECT record_json FROM mm_records WHERE kind='client_booking_drafts' AND id=?").get(ID1);
 assert.deepEqual(JSON.parse(persisted.record_json).references_list,[{path:'legacy-object'}]);
});

test('Studio recovered summary is read-only, owner-only and limited to visible fields', async()=>{
 const env=init(), db=env.CLIENT_RECORDS_DB.s;
 const saved=JSON.stringify({id:P,name:'Example client',email:'hidden@example.test',event_location:'Example venue',service:'Portraits',event_type:'Session',event_date:'2026-12-30',status:'approved',signed_at:'2026-12-29',contract_text:'Not in summary'});
 db.prepare("UPDATE mm_records SET record_json=? WHERE kind='projects' AND id=?").run(saved,P);
 const action={action:'owner-project-summary'};
 assert.equal((await call(env,action)).status,401);
 const signIn=await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});
 const owner=cookieFrom(signIn);
 assert.equal((await call(env,action,owner,'https://example.test')).status,403);
 const {code}=await (await call(env,{action:'owner-invite',id:ID1},owner)).json();
 const activation=await call(env,{action:'activate',email:'one@example.test',code});
 const {accessKey}=await activation.json();
 const client=cookieFrom(await account(env,'/login','POST',{email:'one@example.test',password:accessKey}));
 assert.equal((await call(env,action,client)).status,401);
 const response=await call(env,action,owner);
 assert.equal(response.status,200);
 assert.match(response.headers.get('Cache-Control'),/no-store/);
 assert.deepEqual(await response.json(),{ok:true,projects:[{name:'Example client',service:'Portraits',event_type:'Session',event_date:'2026-12-30',location:'Example venue',status:'approved',signed:true}]});
 assert.equal(db.prepare("SELECT record_json FROM mm_records WHERE kind='projects' AND id=?").get(P).record_json,saved);
});

test('native Studio projects support private unsigned approval and permanent signature export data without recording payments',async()=>{
 const env=init(),db=env.CLIENT_RECORDS_DB.s;
 const owner=cookieFrom(await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})}));
 const native='44444444-4444-4444-8444-444444444444';
 const create={action:'owner-create-project',account:ID1,project:native,service:'Photography',event_type:'Portrait',message:'Private session',event_date:'2027-01-10',confirm:true};
 assert.equal((await call(env,create)).status,401);
 assert.equal((await call(env,create,owner,'https://example.test')).status,403);
 assert.equal((await call(env,{...create,confirm:false},owner)).status,400);
 assert.equal((await call(env,{...create,event_date:'2027-02-30'},owner)).status,400);
 assert.equal((await call(env,create,owner)).status,200);
 assert.equal((await call(env,create,owner)).status,409);
 const records=async()=> (await (await call(env,{action:'owner-list'},owner)).json()).projects;
 const get=async()=> (await records()).find(r=>r.id===native);
 const draft=await get();
 assert.equal(draft.owner_id,ID1);assert.equal(draft.record.status,'pending');assert.equal(draft.contractEditable,true);assert.match(draft.contractRevision,/^[a-f0-9]{64}$/);
 assert.equal(draft.production,null);assert.deepEqual(draft.payments,[]);
 const terms={quote:'$150 paid separately',duration:'One hour',deliverables:'Edited photographs',turnaround:'Two weeks',cancellation:'Test terms',usage_rights:'Private project'};
 const approve={action:'owner-contract-approve',project:native,revision:draft.contractRevision,terms,ownerName:"Test Owner",ownerSign:true,confirm:true};
 assert.equal((await call(env,approve)).status,401);
 assert.equal((await call(env,{...approve,terms:{...terms,quote:''}},owner)).status,400);
 assert.equal((await call(env,{...approve,ownerSign:false},owner)).status,400);
 assert.equal((await call(env,{...approve,project:P},owner)).status,409);
 const response=await call(env,approve,owner);
 assert.equal(response.status,200);
 assert.equal((await response.json()).link,'/client.html?project='+native+'#contractSection');
 assert.equal((await call(env,approve,owner)).status,409);
 const approved=await get();assert.equal(approved.record.status,'approved');assert.match(approved.record.contract_text,/CLIENT: Test Client/);assert.match(approved.record.contract_text,/OWNER ELECTRONIC SIGNATURE: Test Owner/);assert.equal(approved.record.owner_signature_consent,true);
 assert.equal(approved.record.contract_sha256,Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(approved.record.contract_text))).toString('hex'));
 assert.equal(approved.production,null);assert.deepEqual(approved.payments,[]);
 async function client(id,email){
  const {code}=await (await call(env,{action:'owner-invite',id},owner)).json();
  const {accessKey}=await (await call(env,{action:'activate',email,code})).json();
  return cookieFrom(await account(env,'/login','POST',{email,password:accessKey}));
 }
 const a=await client(ID1,'one@example.test'),b=await client(ID2,'two@example.test');
 assert.equal((await account(env,'/project','GET',{},'',native)).status,401);
 assert.equal((await account(env,'/project','GET',{},b,native)).status,404);
 assert.equal((await account(env,'/sign','POST',{signedName:'Other Client',agree:true,contractText:approved.record.contract_text},b,native)).status,404);
 assert.equal((await call(env,{...approve,revision:approved.contractRevision},a)).status,401);
 const read=(await (await account(env,'/project','GET',{},a,native)).json()).project;
 assert.equal(read.contract_text,approved.record.contract_text);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:false,contractText:read.contract_text},a,native)).status,409);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:read.contract_text+' altered'},a,native)).status,409);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:read.contract_text},a,native)).status,200);
 const signed=await get();assert.equal(signed.contractEditable,false);assert.equal(signed.record.signature_contract_text,read.contract_text);assert.equal(signed.record.signature_sha256,read.contract_sha256);
 assert.equal(signed.record.signature_consent,true);assert.equal(signed.record.signature_account_id,ID1);assert.ok(signed.record.signed_at);
 assert.equal((await call(env,{...approve,revision:approved.contractRevision,terms:{...terms,quote:'Changed'}},owner)).status,409);
 assert.equal((await account(env,'/sign','POST',{signedName:'Test Client',agree:true,contractText:read.contract_text},a,native)).status,409);
 assert.equal((await get()).record.signature_contract_text,read.contract_text);
 assert.equal(db.prepare("SELECT count(*) n FROM mm_records WHERE kind='project_payment_records'").get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM mm_records WHERE kind='project_production'").get().n,1);
});

test('Recovered historical contact is owner-only and omits legacy authorization material',async()=>{
 const env=init();const db=env.CLIENT_RECORDS_DB.s;
 db.prepare('INSERT INTO mm_records VALUES(?,?,?,?)').run('studio_service_contacts',P,null,JSON.stringify({project_id:P,phone:'555-0100',private_note:'Synthetic private note',created_at:'2026-12-29T12:00:00Z',expires_at:null,token_hash:'never-return-this'}));
 const owner=cookieFrom(await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})}));
 assert.equal((await call(env,{action:'owner-list'})).status,401);
 const records=await (await call(env,{action:'owner-list'},owner)).json();
 assert.deepEqual(records.projects[0].serviceContact,{phone:'555-0100',privateNote:'Synthetic private note',createdAt:'2026-12-29T12:00:00Z'});
 assert.doesNotMatch(JSON.stringify(records),/never-return-this/);
 const {code}=await (await call(env,{action:'owner-invite',id:ID1},owner)).json();
 const {accessKey}=await (await call(env,{action:'activate',email:'one@example.test',code})).json();
 const client=cookieFrom(await account(env,'/login','POST',{email:'one@example.test',password:accessKey}));
 assert.equal((await call(env,{action:'owner-list'},client)).status,401);
 assert.equal((await call(env,{action:'owner-link',project:P,id:ID1,confirm:true},owner)).status,200);
 const project=await (await account(env,'/project','GET',{},client,P)).json();
 assert.doesNotMatch(JSON.stringify(project),/Synthetic private note|555-0100|serviceContact|never-return-this/);
});

test('chosen passwords work without activation codes; migrated identities cannot be claimed by email',async()=>{
 const env=init();env.STUDIO_CLIENT_PASSWORD_PEPPER='01'.repeat(32);
 const db=env.CLIENT_RECORDS_DB.s,pw='Test-only-normal-password-8';
 const newEmail='new@example.test';
 const create=(email,password=pw)=>account(env,'/register','POST',{email,password,first_name:'New',last_name:'Client'});
 assert.equal((await create('one@example.test')).status,200);
 assert.equal(db.prepare('SELECT password_hash FROM mm_accounts WHERE id=?').get(ID1).password_hash,null);
 assert.equal((await account(env,'/login','POST',{email:'one@example.test',password:pw})).status,401);
 assert.equal((await create(newEmail,'short')).status,400);
 assert.equal((await create(newEmail)).status,200);
 const a=db.prepare('SELECT id,password_hash,password_salt,verified_at FROM mm_accounts WHERE email=?').get(newEmail);
 assert.match(a.password_hash,/^pbkdf2-v1:[a-f0-9]{64}$/);
 assert.notEqual(a.password_hash,pw);assert.equal(a.verified_at,null);
 assert.equal((await create(newEmail,'Different-password-012')).status,200);
 assert.equal(db.prepare('SELECT password_hash FROM mm_accounts WHERE email=?').get(newEmail).password_hash,a.password_hash);
 const c=cookieFrom(await account(env,'/login','POST',{email:newEmail,password:pw}));
 assert.match(c,/__Host-monse_client=/);
 const dash=await (await account(env,'/dashboard','GET',{},c)).json();
 assert.equal(dash.profile.emailVerified,false);assert.deepEqual(dash.requests,[]);assert.equal(dash.verificationPending,true);
 assert.equal((await account(env,'/project','GET',{},c,P)).status,403);
 assert.equal((await account(env,'/tracking','GET',{},c)).status,403);
 assert.equal((await account(env,'/galleries','GET',{},c)).status,403);
 assert.equal((await call(env,{action:'owner-set-password',id:a.id,confirm:true,password:pw},c)).status,401);
 const owner=cookieFrom(await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})}));
 assert.equal((await call(env,{action:'owner-link',project:P,id:a.id,confirm:true},owner)).status,404);
 assert.equal((await call(env,{action:'owner-set-password',id:a.id,confirm:false,password:pw},owner)).status,400);
 assert.equal((await call(env,{action:'owner-set-password',id:a.id,confirm:true,password:'New-verified-password-012'},owner)).status,200);
 assert.equal((await account(env,'/session','GET',{},c)).status,401);
 const newCookie=cookieFrom(await account(env,'/login','POST',{email:newEmail,password:'New-verified-password-012'}));
 assert.match(newCookie,/__Host-monse_client=/);
 assert.equal((await (await account(env,'/session','GET',{},newCookie)).json()).profile.emailVerified,true);
 assert.equal((await account(env,'/project','GET',{},newCookie,P)).status,404);
 assert.equal((await call(env,{action:'owner-link',project:P,id:a.id,confirm:true},owner)).status,200);
 assert.equal((await account(env,'/project','GET',{},newCookie,P)).status,200);
 assert.equal((await account(env,'/password','POST',{current_password:'wrong',new_password:'Unique-updated-password-19'},newCookie)).status,400);
 assert.equal((await account(env,'/password','POST',{current_password:'New-verified-password-012',new_password:'Unique-updated-password-19'},newCookie)).status,200);
 assert.equal((await account(env,'/session','GET',{},newCookie)).status,401);
 const changed=await account(env,'/login','POST',{email:newEmail,password:'Unique-updated-password-19'});
 assert.equal(changed.status,200);
 assert.equal((await account(env,'/deletion-request','POST',{acknowledge:true,current_password:'Unique-updated-password-19'},cookieFrom(changed))).status,200);
});

test('native source marker is server-created and new project payment tracking is separate from recovered snapshots',async()=>{
 const env=init(),db=env.CLIENT_RECORDS_DB.s;
 const owner=cookieFrom(await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})}));
 const project=crypto.randomUUID();
 const create={action:'owner-create-project',account:ID1,project,service:'Photography',event_type:'Portrait',message:'Synthetic',confirm:true};
 assert.equal((await call(env,create,owner)).status,200);
 const record=JSON.parse(db.prepare("SELECT record_json FROM mm_records WHERE kind='projects' AND id=?").get(project).record_json);
 assert.equal(record.native_payment_origin,'cloudflare-new-project-ledger-v1');
 db.prepare("INSERT INTO mm_records VALUES('project_production',?,?,?)").run(project,ID1,JSON.stringify({project_id:project,client_visible:true,total_cents:15000}));
 const {code}=await (await call(env,{action:'owner-invite',id:ID1},owner)).json();
 const {accessKey}=await (await call(env,{action:'activate',email:'one@example.test',code})).json();
 const c=cookieFrom(await account(env,'/login','POST',{email:'one@example.test',password:accessKey}));
 assert.equal((await call(env,{action:'owner-link',id:ID1,project:P,confirm:true},owner)).status,200);
 let result=await (await account(env,'/tracking','GET',{},c)).json();assert.equal(result.tracking.length,0);assert.deepEqual(new Set(result.pending),new Set([P,project]));
 env.STUDIO_D1_NATIVE_LEDGER_WRITES='true';
 result=await (await account(env,'/tracking','GET',{},c)).json();assert.deepEqual(result.pending,[P]);assert.equal(result.tracking[0].id,project);assert.equal(result.tracking[0].plan.total_cents,15000);
});

test('Cloudflare inquiry cancellation preserves history, enforces ownership, rejects contracts and financial or appointment records',async()=>{
 const env=init(),db=env.CLIENT_RECORDS_DB.s;
 const owner=cookieFrom(await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})}));
 async function client(id,email){
  const {code}=await (await call(env,{action:'owner-invite',id},owner)).json();
  const {accessKey}=await (await call(env,{action:'activate',email,code})).json();
  return cookieFrom(await account(env,'/login','POST',{email,password:accessKey}));
 }
 const a=await client(ID1,'one@example.test'),b=await client(ID2,'two@example.test');
 const payload={service:'Photography',message:'Synthetic request',booking_acknowledgment:true,event_date:'2027-03-01',event_date_end:'2027-03-02'};
 assert.equal((await account(env,'/inquiries','POST',{...payload,event_date:'2027-02-30'},a)).status,400);
 assert.equal((await account(env,'/inquiries','POST',{...payload,event_date_end:'2027-02-01'},a)).status,400);
 async function create(){const r=await account(env,'/inquiries','POST',payload,a);assert.equal(r.status,200);return (await r.json()).id;}
 const id=await create();
 const get=async id=> (await (await account(env,'/project','GET',{},a,id)).json()).project;
 const cancel=(id,cookie=a,confirm=true)=>account(env,'/cancel-inquiry','POST',{confirm},cookie,id);
 assert.equal((await get(id)).canCancelInquiry,true);
 assert.equal((await cancel(id,b)).status,404);
 assert.equal((await cancel(id,'')).status,401);
 assert.equal((await cancel(id,a,false)).status,400);
 assert.equal((await cancel(id)).status,200);
 assert.equal((await cancel(id)).status,409);
 const saved=await get(id);assert.equal(saved.status,'cancelled');assert.equal(saved.cancelled_by,'client');assert.equal(saved.message,payload.message);assert.equal(saved.canCancelInquiry,false);
 const studio=await create();
 assert.equal((await call(env,{action:'owner-cancel-inquiry',project:studio,confirm:true},a)).status,401);
 assert.equal((await call(env,{action:'owner-cancel-inquiry',project:studio,confirm:true},owner)).status,200);
 assert.equal((await get(studio)).cancelled_by,'studio');
 for(const kind of ['project_production','project_payment_records','appointments','delivery_galleries','service_requests']){
  const p=await create();db.prepare('INSERT INTO mm_records VALUES(?,?,?,?)').run(kind,kind==='project_production'?p:crypto.randomUUID(),ID1,JSON.stringify({project_id:p}));
  assert.equal((await get(p)).canCancelInquiry,false);
  assert.equal((await cancel(p)).status,409);
 }
 const signed=await create();db.prepare("UPDATE mm_records SET record_json=json_set(record_json,'$.contract_text','Agreement','$.status','approved') WHERE kind='projects' AND id=?").run(signed);
 assert.equal((await cancel(signed)).status,409);
 const legacy=await create();db.prepare("UPDATE mm_records SET record_json=json_remove(record_json,'$.native_payment_origin') WHERE kind='projects' AND id=?").run(legacy);
 assert.equal((await cancel(legacy)).status,409);
});

function recoveryInit(){
 const e=init();
 e.CLIENT_RECORDS_DB.s.exec(readFileSync(new URL('../../cloudflare/d1/013-client-password-recovery.sql',import.meta.url),'utf8'));
 Object.assign(e,{STUDIO_CLIENT_PASSWORD_RECOVERY:'true',STUDIO_CLIENT_PASSWORD_PEPPER:'a'.repeat(64),STUDIO_CLIENT_RECOVERY_PEPPER:'b'.repeat(64),
   STUDIO_CLIENT_EMAIL_FROM:'sender@example.test',STUDIO_CLIENT_EMAIL_TEST_TO:'one@example.test',STUDIO_CLIENT_EMAIL_PROVIDER:'gmail',
   STUDIO_CLIENT_GMAIL_CLIENT_ID:'synthetic-project-12345.apps.googleusercontent.com',STUDIO_CLIENT_GMAIL_CLIENT_SECRET:'synthetic-secret-not-real',STUDIO_CLIENT_GMAIL_REFRESH_TOKEN:'synthetic-refresh-not-real'});
 return e;
}
async function recoveryRequest(e,email='one@example.test',language='en'){
 const background=[];
 const res=await clientRecords({env:e,request:req({action:'request-password-recovery',email,language}),waitUntil:p=>background.push(p)});
 await Promise.all(background);
 return res;
}
const resetPassword=(e,code,password='My new safe password 2026',confirmPassword=password,email='one@example.test')=>call(e,{action:'reset-password-recovery',email,code,password,confirmPassword});
async function activateFixture(e,id=ID1,email='one@example.test'){
 const sign=await studioAuth({env:e,request:req({action:'login',email:e.STUDIO_OWNER_EMAIL,password:e.STUDIO_OWNER_PASSWORD})});
 const invite=await (await call(e,{action:'owner-invite',id},cookieFrom(sign))).json();
 return (await (await call(e,{action:'activate',email,code:invite.code})).json()).accessKey;
}
function recoveryFetch(t,scopes='https://www.googleapis.com/auth/gmail.send'){
 const mail=[];
 t.mock.method(globalThis,'fetch',async (url,req)=>{
  if(url==='https://oauth2.googleapis.com/token')return Response.json({scope:scopes,token_type:'Bearer',access_token:'synthetic-token-only'});
  assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  const msg=Buffer.from(JSON.parse(req.body).raw,'base64url').toString('utf8');
  const [head,body]=msg.split('\r\n\r\n');
  const decoded=Buffer.from(body,'base64').toString('utf8');
  mail.push({head,decoded,code:decoded.match(/\b(\d{8})\b/)?.[1]});
  return Response.json({id:'mocked-message'});
 });
 return mail;
}
test('password recovery fails closed without Gmail, migration, or distinct peppers; no foreign origin',async()=>{
 const e=recoveryInit(),cfg=()=>clientRecords({env:e,request:new Request(origin+'/api/client-records')}).then(r=>r.json());
 assert.equal((await cfg()).passwordRecovery,true);
 assert.equal((await call(e,{action:'request-password-recovery',email:'one@example.test'},'','https://attacker.test')).status,403);
 const recoveryPepper=e.STUDIO_CLIENT_RECOVERY_PEPPER;
 e.STUDIO_CLIENT_RECOVERY_PEPPER=e.STUDIO_CLIENT_PASSWORD_PEPPER;
 assert.equal((await cfg()).passwordRecovery,false);
 e.STUDIO_CLIENT_RECOVERY_PEPPER=recoveryPepper;
 e.CLIENT_RECORDS_DB.s.exec('DROP TABLE mm_client_password_recovery');
 assert.equal((await cfg()).passwordRecovery,false);
 assert.equal((await recoveryRequest(e)).status,503);
});
test('Gmail recovery is bilingual, private, ten minutes, one use, and revokes old credentials and sessions',async t=>{
 const e=recoveryInit(),mail=recoveryFetch(t),key=await activateFixture(e);
 const old=await account(e,'/login','POST',{email:'one@example.test',password:key});
 assert.equal(old.status,200);
 const missing=await recoveryRequest(e,'unknown@example.test','es'),issued=await recoveryRequest(e,'one@example.test','es');
 assert.deepEqual([missing.status,issued.status],[202,202]);assert.equal(await missing.text(),await issued.text());
 assert.equal((await recoveryRequest(e,'one@example.test','es')).status,202);assert.equal(mail.length,1);
 assert.match(mail[0].head,/To: <one@example.test>/);assert.match(mail[0].decoded,/Vence en 10 minutos/);
 assert.doesNotMatch(mail[0].decoded,/project|password 2026/);
 const db=e.CLIENT_RECORDS_DB.s,row=db.prepare('SELECT * FROM mm_client_password_recovery').get();
 assert.equal(row.expires_at-row.issued_at,600_000);assert.notEqual(row.code_hash,mail[0].code);
 assert.equal((await resetPassword(e,mail[0].code,'Different password', 'Not the same password')).status,400);
 assert.equal((await resetPassword(e,mail[0].code,'My new safe password 2026',undefined,'two@example.test')).status,400);
 assert.equal((await resetPassword(e,mail[0].code)).status,200);
 assert.equal((await resetPassword(e,mail[0].code)).status,400);
 assert.equal((await account(e,'/dashboard','GET',{},cookieFrom(old))).status,401);
 assert.equal((await account(e,'/login','POST',{email:'one@example.test',password:key})).status,401);
 assert.equal((await account(e,'/login','POST',{email:'one@example.test',password:'My new safe password 2026'})).status,200);
 assert.match(db.prepare('SELECT password_hash FROM mm_accounts WHERE id=?').get(ID1).password_hash,/^pbkdf2-v1:[0-9a-f]{64}$/);
 assert.equal(db.prepare('SELECT COUNT(*) AS c FROM mm_client_password_recovery').get().c,0);
 delete e.STUDIO_CLIENT_PASSWORD_RECOVERY;
 assert.equal((await account(e,'/login','POST',{email:'one@example.test',password:'My new safe password 2026'})).status,200);
});
test('password recovery rejects expiry and locks individual codes after five wrong guesses',async t=>{
 const e=recoveryInit(),mail=recoveryFetch(t);await activateFixture(e);
 await recoveryRequest(e);const db=e.CLIENT_RECORDS_DB.s;
 db.exec('UPDATE mm_client_password_recovery SET issued_at=issued_at-601000,expires_at=expires_at-601000');
 assert.equal((await resetPassword(e,mail[0].code)).status,400);
 await recoveryRequest(e);assert.equal(mail.length,2);
 const wrong=mail[1].code==='11111111'?'22222222':'11111111';
 for(let i=0;i<5;i++)assert.equal((await resetPassword(e,wrong)).status,400);
 assert.equal((await resetPassword(e,mail[1].code)).status,400);
 assert.equal(db.prepare('SELECT attempts FROM mm_client_password_recovery').get().attempts,5);
 for(let i=0;i<6;i++)assert.equal((await recoveryRequest(e)).status,202);
 assert.equal((await recoveryRequest(e)).status,429);
});
test('test-recipient and Gmail scope prevent email outside the isolated sender grant',async t=>{
 const e=recoveryInit(),mail=recoveryFetch(t,'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly');
 await activateFixture(e);await activateFixture(e,ID2,'two@example.test');
 assert.equal((await recoveryRequest(e,'two@example.test')).status,202);
 assert.equal((await recoveryRequest(e)).status,202);assert.equal(mail.length,0);
 assert.equal(e.CLIENT_RECORDS_DB.s.prepare('SELECT COUNT(*) AS c FROM mm_client_password_recovery WHERE account_id=?').get(ID2).c,0);
});
