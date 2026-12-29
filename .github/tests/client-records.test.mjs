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
