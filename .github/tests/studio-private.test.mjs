import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
const file=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const moduleURL=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const auth=moduleURL(file('cloudflare/studio-auth.js'));
const store=moduleURL(file('cloudflare/studio-private.js').replace('./studio-auth.js',auth));
const {studioAuth}=await import(auth);
const {onRequest}=await import(moduleURL(file('functions/api/studio-private.js').replace('../../cloudflare/studio-private.js',store)));
const origin='https://monsemedia.pages.dev';
const adapter=db=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)||null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}};}});
function fixture(){
 const authDB=new DatabaseSync(':memory:'),privateDB=new DatabaseSync(':memory:');
 authDB.exec(file('cloudflare/d1/003-studio-auth.sql'));
 privateDB.exec(file('cloudflare/d1/006-studio-private.sql'));
 const email='owner@example.test',password='synthetic-test-private-pass';
 const env={STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:password,STUDIO_AUTH_DB:adapter(authDB),STUDIO_PRIVATE_DB:adapter(privateDB)};
 const req=(url,body,cookie,extra={})=>new Request(url,{
  method:body?'POST':'GET',
  headers:{...(body?{Origin:origin,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...extra},
  ...(body?{body:JSON.stringify(body)}:{})
 });
 const call=(kind,body,cookie,extra)=>onRequest({env,request:req(origin+'/api/studio-private?kind='+kind,body,cookie,extra)});
 const activate=k=>privateDB.prepare('INSERT INTO mm_studio_private_migration VALUES(?,?)').run(k,'2026-12-29T20:00:00Z');
 const login=async()=>{
  const r=await studioAuth({env,request:req(origin+'/api/studio-auth',{action:'login',email,password})});
  assert.equal(r.status,200);
  return r.headers.get('Set-Cookie').split(';')[0];
 };
 return {env,req,call,activate,login,privateDB};
}
test('Studio Pages route requires the correct owner cookie and migration marker',async()=>{
 const f=fixture(),cookie=await f.login();
 assert.equal((await f.call('finance')).status,401);
 assert.equal((await f.call('finance',null,'__Host-monse_client='+cookie.split('=')[1])).status,401);
 assert.deepEqual(await (await f.call('finance',null,cookie)).json(),{ready:false});
 f.activate('finance');
 assert.deepEqual(await (await f.call('finance',null,cookie)).json(),{ready:true,document:null,revision:null});
 assert.equal((await f.call('nonexistent',null,cookie)).status,404);
 assert.equal((await f.call('finance',{document:{},revision:null},cookie,{Origin:'https://untrusted.test'})).status,403);
 assert.equal((await f.call('finance',null,cookie,{'Sec-Fetch-Site':'cross-site'})).status,403);
});
test('Browser storage client loads and saves imported private records; stale saves do not overwrite',async()=>{
 const f=fixture(),cookie=await f.login(),window={};
 vm.runInNewContext(file('studio-private-store.js'),{window,Error,fetch:(path,opts)=>{
  assert.equal(opts.cache,'no-store');assert.equal(opts.credentials,'same-origin');
  return onRequest({env:f.env,request:new Request(origin+path,{...opts,headers:{...opts.headers,Cookie:cookie,Origin:origin}})});
 }});
 const api=window.MonseStudioPrivate;
 assert.equal(await api.load('finance'),null);
 f.activate('finance');
 const rev=crypto.randomUUID();
 f.privateDB.prepare('INSERT INTO mm_studio_private_state VALUES(?,?,?)').run('finance',JSON.stringify({notes:"Mañana's draft"}),rev);
 assert.deepEqual((await api.load('finance')).document,{notes:"Mañana's draft"});
 const updated=await api.save('finance',{notes:'New private note'},rev);
 assert.notEqual(updated.revision,rev);
 await assert.rejects(api.save('finance',{notes:'Stale'},rev),/another session/);
 assert.deepEqual((await api.load('finance')).document,{notes:'New private note'});
 assert.equal((await f.call('finance',null,cookie)).headers.get('cache-control'),'no-store, private');
});
test('Planner rejects invalid tasks and workspace enforces byte limit before persistence',async()=>{
 const f=fixture(),cookie=await f.login();f.activate('planner');f.activate('workspace');
 assert.equal((await f.call('planner',{document:{tasks:[{id:'a',text:'',done:false}],notes:''},revision:null},cookie)).status,400);
 assert.equal((await f.call('workspace',{document:{note:'€'.repeat(147000)},revision:null},cookie)).status,413);
 assert.equal(f.privateDB.prepare('SELECT count(*) AS n FROM mm_studio_private_state').get().n,0);
 const document={tasks:[{id:'a',text:'Private task',done:false}],notes:'Ready.'};
 assert.equal((await f.call('planner',{document,revision:null},cookie)).status,200);
 assert.deepEqual((await (await f.call('planner',null,cookie)).json()).document,document);
});
