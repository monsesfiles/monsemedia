import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const base=new URL('../../',import.meta.url);
const source=p=>fs.readFileSync(new URL(p,base),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const authURL=moduleURL(source('cloudflare/studio-auth.js'));
const aceURL=moduleURL(source('functions/api/ace.js').replace('../../cloudflare/studio-auth.js',authURL));
const healthURL=moduleURL(source('cloudflare/studio-health.js'));
const b2URL=moduleURL(source('cloudflare/b2-storage.js'));
const {capacity,snapshot}=await import(healthURL);
const {studioAuth}=await import(authURL);
const {onRequest}=await import(moduleURL(source('functions/api/studio-health.js').replace('../../cloudflare/studio-auth.js',authURL).replace('./ace.js',aceURL).replace('../../cloudflare/studio-health.js',healthURL).replace('../../cloudflare/b2-storage.js',b2URL)));
test('capacity thresholds and unknown metrics are precise',()=>{
 for(const [n,state] of [[0,'healthy'],[69,'healthy'],[70,'warning'],[84,'warning'],[85,'high'],[94,'high'],[95,'critical'],[99,'critical'],[100,'full'],[110,'full']])assert.equal(capacity(n,100).state,state);
 for(const invalid of [undefined,null,'0',-1,Infinity,NaN])assert.equal(capacity(invalid,100).state,'unknown');
});
test('measured D1 size, B2 reservations, unknown and failures stay distinct',async()=>{
 const binding=(used,ledger)=>({prepare:()=>({run:async()=>({success:true,meta:{size_after:used}}),first:async()=>ledger})});
 const result=await snapshot({STUDIO_AUTH_DB:binding(350e6),STUDIO_GMAIL_DB:{prepare(){throw Error('private upstream detail');}},B2_QUOTA:binding(40e6,{reserved_bytes:7600000000,bucket_name:'private-secret'})});
 assert.equal(result.databases[0].state,'warning');
 assert.equal(result.databases[1].state,'unavailable');
 assert.equal(result.databases[2].used,40e6);
 assert.equal(result.databases[3].state,'not-bound');
 assert.equal(result.delivery.state,'critical');
 assert.equal(result.dailyQuotas.measured,false);
 assert.equal(result.accountD1Bytes.measured,false);
 assert.ok(!JSON.stringify(result).includes('private-secret'));assert.ok(!JSON.stringify(result).includes('private upstream detail'));
 assert.equal((await snapshot({B2_QUOTA:binding(123,null)})).delivery.state,'not-initialized');
});
test('health requires a verified independent cookie and protects both snapshots and the Backblaze check',async t=>{
 const db=new DatabaseSync(':memory:');db.exec(source('cloudflare/d1/003-studio-auth.sql'));t.after(()=>db.close());
 const env={STUDIO_OWNER_CREDENTIAL:JSON.stringify({email:'owner@example.test',password:'test-unique-password-not-real'}),STUDIO_AUTH_DB:{
 prepare(sql){const execute=(...args)=>({first:async()=>db.prepare(sql).get(...args)||null,run:async()=>{const stmt=db.prepare(sql);if(sql.startsWith('SELECT'))return{success:true,results:stmt.all(...args),meta:{size_after:32000}};return{success:true,meta:{changes:Number(stmt.run(...args).changes),size_after:32000}};}});return{...execute(),bind:execute};}
 }};
 const origin='https://monsemedia.pages.dev';
 const req=(headers={},method='GET')=>new Request(origin+'/api/studio-health',{method,headers});
 const call=(headers={},method='GET')=>onRequest({env,request:req(headers,method)});
 assert.equal((await call()).status,401);
 assert.equal((await call({Authorization:'Bearer fake'})).status,401);
 assert.equal((await call({Origin:'https://untrusted.example'})).status,403);
 assert.equal((await call({},'POST')).status,403);
 assert.equal((await call({Origin:origin},'POST')).status,401);
 assert.equal((await call({Origin:origin},'PUT')).status,405);
 const login=await studioAuth({env,request:new Request(origin+'/api/studio-auth',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'login',email:'owner@example.test',password:'test-unique-password-not-real'})})});
 assert.equal(login.status,200);
 const cookie=login.headers.get('Set-Cookie').split(';')[0];
 const diagnostic=await call({Cookie:cookie,Origin:origin},'POST');
 assert.equal(diagnostic.status,200);assert.match(diagnostic.headers.get('Cache-Control'),/no-store/);
 const check=await diagnostic.json();
 assert.equal(check.connected,false);assert.equal(check.uploaded,false);
 assert.match(check.message,/Missing Backblaze/);
 assert.equal((await call({Cookie:cookie,Origin:'https://untrusted.example'},'POST')).status,403);
 const ok=await call({Cookie:cookie});
 assert.equal(ok.status,200);assert.match(ok.headers.get('Cache-Control'),/no-store/);
 const data=await ok.json();assert.equal(data.databases[0].used,32000);
 assert.ok(!JSON.stringify(data).includes('test-unique-password'));
 assert.equal((await call({Cookie:cookie,'Sec-Fetch-Site':'cross-site'})).status,403);
 db.prepare('UPDATE studio_auth_sessions SET expires_at=0').run();
 assert.equal((await call({Cookie:cookie})).status,401);
});
test('route is explicit and health UI uses authenticated no-store requests',()=>{
 const routes=JSON.parse(source('_routes.json'));assert.ok(routes.include.includes('/api/studio-health'));assert.ok(!routes.include.includes('/*'));
 const ui=source('studio-health.js');assert.match(ui,/MonseStudioAuth\.headers/);assert.match(ui,/cache:'no-store'/);assert.doesNotMatch(ui,/setInterval\(/);
 assert.match(source('admin.html'),/id="studioHealth"/);
});
