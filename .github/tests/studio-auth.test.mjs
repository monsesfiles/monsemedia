import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const code=fs.readFileSync(new URL('../../cloudflare/studio-auth.js',import.meta.url),'utf8');
const {studioAuth,ownerSession,independentConfigured}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const origin='https://monsemedia.pages.dev',email='owner@example.test',password='synthetic-unique-password-for-tests';
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(fs.readFileSync(new URL('../../cloudflare/d1/003-studio-auth.sql',import.meta.url),'utf8'));
 const env={STUDIO_OWNER_CREDENTIAL:JSON.stringify({email,password}),STUDIO_AUTH_DB:{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)||null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})}}}}}};
 const request=(payload,cookie=null,overrides={})=>new Request(origin+'/api/studio-auth',{method:payload?'POST':'GET',headers:{'CF-Connecting-IP':'203.0.113.4',...(payload?{Origin:origin,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...overrides},...(payload?{body:JSON.stringify(payload)}:{})});
 return{db,env,request,run:(p,c,h)=>studioAuth({env,request:request(p,c,h)})};
}
test('no config explicitly preserves the legacy owner sign-in; required missing config fails closed',async()=>{
 const {request}=fixture();
 const r=await studioAuth({request:request(null),env:{}});
 assert.deepEqual(await r.json(),{mode:'legacy',authenticated:false});
 const failed=await studioAuth({request:request(null),env:{STUDIO_AUTH_REQUIRED:'true'}});
 assert.equal(failed.status,503);
});
test('independent login does not contact Supabase and securely revokes on logout and credential rotation',async()=>{
 const f=fixture();
 assert.equal((await (await f.run(null)).json()).authenticated,false);
 assert.equal((await f.run({action:'login',email,password:'incorrect'})).status,401);
 const r=await f.run({action:'login',email,password});assert.equal(r.status,200);
 const raw=r.headers.get('Set-Cookie');assert.match(raw,/HttpOnly; SameSite=Strict/);assert.match(raw,/Secure/);
 const cookie=raw.split(';')[0];assert.ok((await ownerSession(f.env,f.request(null,cookie))).id);
 assert.equal((await (await f.run(null,cookie)).json()).authenticated,true);
 assert.equal((await (await f.run(null,cookie+'x')).json()).authenticated,false);
 const row=f.db.prepare('SELECT * FROM studio_auth_sessions').get();assert.notEqual(row.token_hash,cookie.split('=')[1]);assert.ok(!JSON.stringify(row).includes(password));
 const rotated={...f.env,STUDIO_OWNER_CREDENTIAL:JSON.stringify({email,password:password+'-rotated'})};
 assert.equal(await ownerSession(rotated,f.request(null,cookie)),null);
 assert.equal((await f.run({action:'logout'},cookie)).status,200);assert.equal(await ownerSession(f.env,f.request(null,cookie)),null);
});
test('cross-origin requests rejected and rate limit is durable',async()=>{
 const f=fixture();
 assert.equal((await f.run({action:'login',email,password},null,{Origin:'https://other.example'})).status,403);
 for(let i=0;i<8;i++)assert.equal((await f.run({action:'login',email,password:'bad'})).status,401);
 assert.equal((await f.run({action:'login',email,password})).status,429);
 const f2=fixture();const r=await f2.run({action:'login',email,password});const cookie=r.headers.get('Set-Cookie').split(';')[0];
 f2.db.prepare('UPDATE studio_auth_sessions SET expires_at=0').run();
 assert.equal(await ownerSession(f2.env,f2.request(null,cookie)),null);
});
test('Ash status accepts the independent cookie without any Supabase fetch; old bearer cannot bypass native login',async t=>{
 const f=fixture(),r=await f.run({action:'login',email,password});const cookie=r.headers.get('Set-Cookie').split(';')[0];
 const native='data:text/javascript;base64,'+Buffer.from(code).toString('base64');
 const source=fs.readFileSync(new URL('../../functions/api/ace.js',import.meta.url),'utf8').replace('../../cloudflare/studio-auth.js',native);
 const {onRequest}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const old=globalThis.fetch;globalThis.fetch=async()=>{assert.fail('Independent owner status must not contact Supabase or any upstream.');};t.after(()=>globalThis.fetch=old);
 const req=(headers={})=>new Request(origin+'/api/ace',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify({action:'status'})});
 assert.equal((await onRequest({request:req({Cookie:cookie}),env:f.env})).status,200);
 assert.equal((await onRequest({request:req({Authorization:'Bearer not-a-real-session'}),env:f.env})).status,401);
});

test('read-only setup probe safely distinguishes missing binding, invalid secret and unavailable database',async()=>{
 const {request,env}=fixture();
 for(const [cfg,expected] of [[{STUDIO_AUTH_REQUIRED:'true'},'credential_missing'],[{...env,STUDIO_OWNER_CREDENTIAL:'broken-json'},'credential_format'],[{...env,STUDIO_OWNER_CREDENTIAL:'null'},'credential_format'],[{...env,STUDIO_OWNER_CREDENTIAL:JSON.stringify({email:'a@example.test',password:'short'})},'credential_format'],[{...env,STUDIO_AUTH_DB:undefined},'database_binding_missing'],[{...env,STUDIO_AUTH_DB:{prepare(){throw Error('private upstream detail')}}},'database_unavailable']]){
   const response=await studioAuth({request:request(null),env:cfg});assert.equal(response.status,503);const result=await response.json();assert.equal(result.code,expected);assert.ok(!JSON.stringify(result).includes('private upstream detail'));assert.ok(!JSON.stringify(result).includes('broken-json'));
 }
});


test('separate email and password take precedence over malformed JSON and permit literal punctuation',async()=>{
 const f=fixture();
 const rawPassword=String.raw`synthetic "quoted" \ unique password`;
 Object.assign(f.env,{STUDIO_OWNER_CREDENTIAL:'malformed',STUDIO_OWNER_EMAIL:' OWNER@example.test ',STUDIO_OWNER_PASSWORD:rawPassword});
 const status=await f.run(null);assert.equal(status.status,200);assert.equal((await status.json()).mode,'independent');
 const rejected=await f.run({action:'login',email,password});assert.equal(rejected.status,401);
 const ok=await f.run({action:'login',email,password:rawPassword});assert.equal(ok.status,200);
 const cookie=ok.headers.get('Set-Cookie').split(';')[0];assert.ok(await ownerSession(f.env,f.request(null,cookie)));
 assert(!JSON.stringify(f.db.prepare('SELECT * FROM studio_auth_sessions').get()).includes(rawPassword));
 f.env.STUDIO_OWNER_PASSWORD+='!';assert.equal(await ownerSession(f.env,f.request(null,cookie)),null);
});

test('partial, empty or invalid separate credentials never fall back or reveal configured values',async()=>{
 for(const vars of [{STUDIO_OWNER_EMAIL:email},{STUDIO_OWNER_PASSWORD:password},{STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:''},{STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:'too-short'},{STUDIO_OWNER_EMAIL:'not-an-email',STUDIO_OWNER_PASSWORD:password}]){
  const f=fixture();Object.assign(f.env,vars);assert.equal(independentConfigured(f.env),true);
  const r=await f.run({action:'login',email,password});assert.equal(r.status,503);
  const body=await r.text();assert(!body.includes(email)&&!body.includes(password));
  const status=await f.run(null);assert.equal(status.status,503);
  const statusBody=await status.text();assert.match(statusBody,/credential_(format|missing)/);assert(!statusBody.includes(email)&&!statusBody.includes(password));
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM studio_auth_sessions').get().n,0);
 }
});

test('accepts an existing 15–19 character unique password, still rejects shorter passwords with safe diagnostics',async()=>{
 const f=fixture();Object.assign(f.env,{STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:'Synthetic-15Pwd'});
 assert.equal(f.env.STUDIO_OWNER_PASSWORD.length,15);
 assert.equal((await f.run(null)).status,200);
 assert.equal((await f.run({action:'login',email,password:f.env.STUDIO_OWNER_PASSWORD})).status,200);
 f.env.STUDIO_OWNER_PASSWORD='Synthetic14Pwd';
 const invalid=await f.run(null);assert.equal(invalid.status,503);
 const body=await invalid.json();assert.equal(body.setup,'password_invalid');assert.ok(!JSON.stringify(body).includes(f.env.STUDIO_OWNER_PASSWORD));
 f.env.STUDIO_OWNER_EMAIL='invalid-email';
 const invalidEmail=await f.run(null);assert.equal(invalidEmail.status,503);
 assert.equal((await invalidEmail.json()).setup,'email_invalid');
 const post=await f.run({action:'login',email,password});assert.equal(post.status,503);assert.ok(!('setup' in await post.json()));
});
