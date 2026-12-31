import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
const moduleURL=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const studioURL=moduleURL(readFileSync(new URL('../../cloudflare/studio-auth.js',import.meta.url),'utf8'));
const {studioAuth}=await import(studioURL);
const {clientRecords}=await import(moduleURL(readFileSync(new URL('../../cloudflare/client-records.js',import.meta.url),'utf8').replace('./studio-auth.js',studioURL)));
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
 const tracking=await (await account(env,'/tracking','GET',{},c)).json();assert.equal(tracking.tracking[0].plan.total_cents,50000);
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

test('email setup is off until migration and sending config are both present', async()=>{
 const env=init(), get=()=>clientRecords({env,request:new Request(origin+'/api/client-records')});
 assert.equal((await (await get()).json()).selfSetupEmail,false);
 const schema=readFileSync(new URL('../../cloudflare/d1/012-client-email-links.sql',import.meta.url),'utf8');
 env.CLIENT_RECORDS_DB.s.exec(schema);
 assert.equal((await (await get()).json()).selfSetupEmail,false);
 assert.equal((await call(env,{action:'request-setup-email',email:'one@example.test'})).status,503);
 assert.equal((await call(env,{action:'redeem-setup-email',token:'a'.repeat(64)})).status,503);
});

test('one-time email replaces manual setup and supports reset without ever claiming a project by email', async()=>{
 const env=init(), db=env.CLIENT_RECORDS_DB.s, pending=[],sent=[],olderFetch=globalThis.fetch;
 db.exec(readFileSync(new URL('../../cloudflare/d1/012-client-email-links.sql',import.meta.url),'utf8'));
 Object.assign(env,{STUDIO_CLIENT_EMAIL_LINKS:'true',STUDIO_CLIENT_EMAIL_FROM:'help@monse.example',STUDIO_CLIENT_EMAIL_LIVE:'true',STUDIO_CLIENT_EMAIL_ACCOUNT_ID:'a'.repeat(32),STUDIO_CLIENT_EMAIL_API_TOKEN:'test-token-not-a-secret'});
 const run=(data,site=origin)=>clientRecords({env,request:req(data,'',site),waitUntil:p=>pending.push(p)});
 const send=async email=>{
  const r=await run({action:'request-setup-email',email});
  assert.equal(r.status,202);assert.deepEqual(await r.json(),{ok:true});await Promise.all(pending.splice(0));
 };
 const getToken=()=>{
  const url=new URL(sent.at(-1).text.match(/https:\/\/[^\s]+/)[0]);
  assert.equal(url.origin,origin);assert.equal(url.pathname,'/client-access.html');assert.equal(url.search,'');
  assert.match(url.hash,/^#setup=[a-f0-9]{64}$/);
  return new URLSearchParams(url.hash.slice(1)).get('setup');
 };
 globalThis.fetch=async (url,opts)=>{
  assert.equal(url,'https://api.cloudflare.com/client/v4/accounts/'+'a'.repeat(32)+'/email/sending/send');
  assert.equal(opts.redirect,'error');
  const parsed=JSON.parse(opts.body);assert.equal(parsed.from,'help@monse.example');sent.push(parsed);
  return Response.json({success:true,result:{queued:[parsed.to]}});
 };
 try{
  assert.equal((await run({action:'request-setup-email',email:'one@example.test'},'https://another.example')).status,403);
  const capabilities=await (await clientRecords({env,request:new Request(origin+'/api/client-records')})).json();
  assert.equal(capabilities.selfSetupEmail,true);assert.equal(capabilities.emailConfigured,false);
  await send('missing@example.test');assert.equal(sent.length,0);
  db.prepare('UPDATE mm_accounts SET disabled=1 WHERE id=?').run(ID2);
  await send('two@example.test');assert.equal(sent.length,0);
  await send('one@example.test');assert.equal(sent.length,0,'old inactive account must be vetted first');
  const sr=await studioAuth({env,request:req({action:'login',email:env.STUDIO_OWNER_EMAIL,password:env.STUDIO_OWNER_PASSWORD})});const owner=cookieFrom(sr);
  const approve={action:'owner-enable-email-setup',id:ID1,email:'one@example.test',confirmVerifiedEmail:true};
  assert.equal((await call(env,approve)).status,401);
  assert.equal((await call(env,{...approve,email:'other@example.test'},owner)).status,404);
  assert.equal((await call(env,approve,owner)).status,200);
  await send('ONE@example.test');await send('one@example.test');assert.equal(sent.length,1);
  assert.deepEqual(Object.keys(sent[0]).sort(),['from','subject','text','to']);
  const setup=getToken();assert(!JSON.stringify(db.prepare('SELECT * FROM mm_client_email_links').all()).includes(setup));
  const manual=await (await call(env,{action:'owner-invite',id:ID1},owner)).json();
  const redeemed=await run({action:'redeem-setup-email',token:setup});assert.equal(redeemed.status,200);
  assert.match(redeemed.headers.get('Cache-Control'),/no-store/);assert.match(redeemed.headers.get('Set-Cookie'),/Max-Age=0/);
  const {accessKey}=await redeemed.json();assert.match(accessKey,/^[a-f0-9]{64}$/);
  assert.notEqual(accessKey,setup);
  assert.equal((await run({action:'redeem-setup-email',token:setup})).status,400);
  assert.equal((await call(env,{action:'activate',email:'one@example.test',code:manual.code})).status,400);
  const loggedIn=await account(env,'/login','POST',{email:'one@example.test',password:accessKey});assert.equal(loggedIn.status,200);
  assert.equal((await account(env,'/project','GET',{},cookieFrom(loggedIn),P)).status,404);
  // An explicitly owner-linked project remains linked across a password reset.
  assert.equal((await call(env,{action:'owner-link',project:P,id:ID1,confirm:true},owner)).status,200);
  db.exec("DELETE FROM mm_client_email_attempts");
  await send('one@example.test');assert.equal(sent.length,2);
  const reset=getToken();db.prepare('UPDATE mm_client_email_links SET expires_at=?').run(Date.now()-1);
  assert.equal((await run({action:'redeem-setup-email',token:reset})).status,400);
  assert.equal((await account(env,'/project','GET',{},cookieFrom(loggedIn),P)).status,200);
  db.exec("DELETE FROM mm_client_email_attempts");
  await send('one@example.test');assert.equal(sent.length,3);
  const newCred=await (await run({action:'redeem-setup-email',token:getToken()})).json();assert.notEqual(newCred.accessKey,accessKey);
  assert.equal((await account(env,'/project','GET',{},cookieFrom(loggedIn),P)).status,401);
  assert.equal((await account(env,'/login','POST',{email:'one@example.test',password:accessKey})).status,401);
  const newSession=await account(env,'/login','POST',{email:'one@example.test',password:newCred.accessKey});
  assert.equal((await account(env,'/project','GET',{},cookieFrom(newSession),P)).status,200);
 }finally{globalThis.fetch=olderFetch;}
});

test('a send-only Gmail connection supports a fixed test recipient and never reads inbox data',async()=>{
 const env=init(),db=env.CLIENT_RECORDS_DB.s,prior=globalThis.fetch,pending=[],messages=[],calls=[];
 db.exec(readFileSync(new URL('../../cloudflare/d1/012-client-email-links.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO mm_client_email_approvals VALUES(?,?,?)').run(ID1,'one@example.test',Date.now());
 db.prepare('INSERT INTO mm_client_email_approvals VALUES(?,?,?)').run(ID2,'two@example.test',Date.now());
 Object.assign(env,{STUDIO_CLIENT_EMAIL_LINKS:'true',STUDIO_CLIENT_EMAIL_PROVIDER:'gmail',
  STUDIO_CLIENT_EMAIL_FROM:'owner@example.test',STUDIO_CLIENT_EMAIL_TEST_TO:'one@example.test',
  STUDIO_CLIENT_GMAIL_CLIENT_ID:'fixture-dev-account.apps.googleusercontent.com',
  STUDIO_CLIENT_GMAIL_CLIENT_SECRET:'completely-fake-secret',
  STUDIO_CLIENT_GMAIL_REFRESH_TOKEN:'completely-fake-refresh-token'});
 const get=()=>clientRecords({env,request:new Request(origin+'/api/client-records')});
 const request=async email=>{
  const r=await clientRecords({env,request:req({action:'request-setup-email',email}),waitUntil:p=>pending.push(p)});
  if(r.status===202){assert.deepEqual(await r.json(),{ok:true});await Promise.all(pending.splice(0));}
  return r.status;
 };
 let scopes='https://www.googleapis.com/auth/gmail.send';
 globalThis.fetch=async (url,options)=>{
  calls.push(url);assert.equal(options.redirect,'error');
  if(url==='https://oauth2.googleapis.com/token'){
   assert.equal(options.body.get('grant_type'),'refresh_token');
   assert.equal(options.body.get('client_id'),env.STUDIO_CLIENT_GMAIL_CLIENT_ID);
   assert.equal(options.body.get('refresh_token'),env.STUDIO_CLIENT_GMAIL_REFRESH_TOKEN);
   return Response.json({token_type:'Bearer',scope:scopes,access_token:'fake-gmail-access-token'});
  }
  assert.equal(url,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  assert.equal(options.headers.Authorization,'Bearer fake-gmail-access-token');
  const {raw}=JSON.parse(options.body);
  assert.match(raw,/^[A-Za-z0-9_-]+$/);
  const [header,body]=Buffer.from(raw,'base64url').toString().split('\r\n\r\n');
  messages.push({header,text:Buffer.from(body,'base64').toString('utf8')});
  return Response.json({id:'synthetic-accepted'});
 };
 try{
  assert.equal((await (await get()).json()).selfSetupEmail,true);
  assert.equal(await request('two@example.test'),202);
  assert.equal(calls.length,0,'untested destination must not reach Gmail');
  assert.equal(await request('one@example.test'),202);
  assert.equal(messages.length,1);
  assert.match(messages[0].header,/From: Monse Media <owner@example.test>/);
  assert.match(messages[0].header,/To: <one@example.test>/);
  assert.match(messages[0].text,/https:\/\/monsemedia\.pages\.dev\/client-access\.html#setup=[a-f0-9]{64}/);
  assert.equal(messages[0].text.includes('Test agreement'),false);
  db.exec("DELETE FROM mm_client_email_links; DELETE FROM mm_client_email_attempts");
  scopes='https://www.googleapis.com/auth/gmail.send https://mail.google.com/';
  assert.equal(await request('one@example.test'),202);assert.equal(messages.length,1,'a broader grant must not be used');
  delete env.STUDIO_CLIENT_EMAIL_TEST_TO;
  assert.equal((await (await get()).json()).selfSetupEmail,false);
  assert.equal(await request('one@example.test'),503,'arbitrary recipients require the explicit live flag');
 }finally{globalThis.fetch=prior;}
});
