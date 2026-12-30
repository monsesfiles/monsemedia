import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const {readStudioServiceInvite:read}=await import('data:text/javascript;base64,'+Buffer.from(source('cloudflare/studio-service-invite.js')).toString('base64'));
const origin='https://staging.invalid',live='https://monsemedia.pages.dev',api='/api/studio-service-invite',valid='a'.repeat(64),wrong='b'.repeat(64);
const digest=async t=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))).toString('hex');
async function fixture(){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(source('cloudflare/d1/005-client-records.sql'));
 sqlite.prepare("INSERT INTO mm_client_migration VALUES('fixture','verified','fixture','{}')").run();
 const store=(kind,id,data)=>sqlite.prepare('INSERT OR REPLACE INTO mm_records(kind,id,owner_id,record_json) VALUES (?,?,NULL,?)').run(kind,id,JSON.stringify(data));
 const project={inquiry_origin:'studio',service:'Photography',event_type:'Graduation',event_date:'2030-05-20',status:'pending',id:'project-a',name:'PRIVATE NAME',email:'private@invalid.test',contract:'PRIVATE SIGNATURE AGREEMENT'};
 const contact={project_id:'project-a',token_hash:await digest(valid),expires_at:new Date(Date.now()+3600000).toISOString(),phone:'+15555550123',private_note:'PRIVATE NOTE'};
 store('projects','project-a',project);store('studio_service_contacts','project-a',contact);
 const params=[];
 const db={prepare(s){return{first:()=>sqlite.prepare(s).get(),bind(...args){params.push(...args);return{all:()=>({results:sqlite.prepare(s).all(...args)})}}};}};
 const env={CLIENT_RECORDS_DB:db,STUDIO_D1_GUEST_SERVICE_READ:'true',STUDIO_D1_GUEST_SERVICE_ORIGIN:origin};
 const request=(options={})=>new Request((options.host||origin)+api+(options.query||''),{method:options.method||'POST',headers:{'Content-Type':'application/json','Origin':options.from||origin,...options.headers},...(options.method==='GET'?{}:{body:JSON.stringify(options.body||{token:options.token||valid})})});
 return {sqlite,env,request,contact,project,params,store,ask:(options)=>read({request:request(options),env})};
}

test('native invite reads only public service facts, with token hashed before D1 and no mutation',async()=>{
 const s=await fixture();const changes=s.sqlite.prepare('SELECT total_changes() AS n').get().n;
 const r=await s.ask();assert.equal(r.status,200);
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');
 assert.equal(r.headers.get('Referrer-Policy'),'no-referrer');
 assert.deepEqual(await r.json(),{service:'Photography',category:'Graduation',requested_date:'2030-05-20',status:'pending'});
 assert(s.params.includes(await digest(valid)));assert(!s.params.includes(valid));
 assert.equal(s.sqlite.prepare('SELECT total_changes() AS n').get().n,changes);
});

test('native invite denies unknown, invalid, expired, revoked, cancelled or mismatched project links equally',async()=>{
 const s=await fixture();
 for(const options of [{token:wrong},{token:'garbage'},{body:{token:valid,project:'project-b'}},{body:{token:valid,extra:'x'.repeat(300)}}]){
  const r=await s.ask(options);assert.equal(r.status,404);assert.deepEqual(await r.json(),{error:'Invitation unavailable.'});
 }
 for(const patch of [{expires_at:'2000-01-01T00:00:00.000Z'},{expires_at:'not-a-date'},{token_hash:null},{project_id:'different'}]){
  s.store('studio_service_contacts','project-a',{...s.contact,...patch});assert.equal((await s.ask()).status,404);
 }
 s.store('studio_service_contacts','project-a',s.contact);
 s.store('projects','project-a',{...s.project,status:'cancelled'});assert.equal((await s.ask()).status,404);
});

test('native invite remains off on production, without flag or verified migration; rejects cross-origin and query tokens',async()=>{
 const s=await fixture();
 for(const options of [{from:'https://elsewhere.invalid'},{headers:{'Sec-Fetch-Site':'cross-site'}},{query:'?token='+valid}]){
  assert.equal((await s.ask(options)).status,403);
 }
 assert.equal((await s.ask({method:'GET'})).status,405);
 assert.equal((await s.ask({host:live,from:live})).status,503);
 s.env.STUDIO_D1_GUEST_SERVICE_READ='false';assert.equal((await s.ask()).status,503);
 s.env.STUDIO_D1_GUEST_SERVICE_READ='true';s.sqlite.exec('DELETE FROM mm_client_migration');assert.equal((await s.ask()).status,503);
});

async function portal(isNative,{status=200,hold=false}={}){
 const nodes=new Map(),listener=new Map(),requests=[];let legacy=0,scheduled;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:id.startsWith('sv')&&id!=='svStatus',textContent:''});return nodes.get(id);};
 const document={getElementById:node};
 const location={hash:'#token='+valid,search:isNative?'?source=cloudflare':'',reload(){}};
 const window={addEventListener:(k,v)=>listener.set(k,v),MonseAPI:{guestService:async()=>{legacy++;return {name:'Fixture',service:'Legacy'};}},MonseProduction:{paymentSummary(){},history(){}}};
 const run=vm.runInNewContext(source('studio-service-guest.js'),{document,location,window,URLSearchParams,AbortController,Intl,Date,setTimeout,clearTimeout,fetch:async(url,options)=>{
  requests.push({url,options});
  if(hold)await new Promise(resolve=>{scheduled=resolve;});
  return {ok:status===200,status,json:async()=>({service:'Photography',category:'Graduation',requested_date:'2030-05-20',status:'pending',contract:'SHOULD NOT RENDER'})};
 }});
 return {run,node,listener,requests,legacy:()=>legacy,resolve:()=>scheduled()};
}

test('explicit native portal renders the read-only screen, never calls legacy or exposes message/payment controls',async()=>{
 const p=await portal(true);await p.run;
 assert.match(source('service.html'),/id="svNativeContent" hidden/);
 assert.equal(p.requests[0].url,api);
 assert.equal(p.requests[0].options.referrerPolicy,'no-referrer');
 assert.equal(p.requests[0].options.credentials,'omit');
 assert.equal(p.requests[0].options.cache,'no-store');
 assert.equal(p.requests[0].options.redirect,'error');
 assert.equal(p.requests[0].options.body,JSON.stringify({token:valid}));
 assert.equal(p.node('svNativeContent').hidden,false);
 assert.equal(p.node('svContent').hidden,true);
 assert.equal(p.node('svNativeDate').textContent,'Requested date: May 20, 2030');
 assert.equal(p.legacy(),0);
 p.listener.get('pagehide')();assert.equal(p.node('svNativeContent').hidden,true);assert.equal(p.node('svNativeService').textContent,'');
});

test('explicit native failure never falls back; legacy URLs keep their existing behavior',async()=>{
 const p=await portal(true,{status:503});await p.run;
 assert.equal(p.legacy(),0);assert.equal(p.node('svNativeContent').hidden,true);
 assert.match(p.node('svStatus').textContent,/temporarily unavailable/);
 const old=await portal(false);await old.run;
 assert.equal(old.legacy(),1);assert.equal(old.requests.length,0);
 assert.equal(old.node('svContent').hidden,false);
});

test('navigation before native request completes does not repopulate the page',async()=>{
 const p=await portal(true,{hold:true});p.listener.get('pagehide')();p.resolve();await p.run;
 assert.equal(p.node('svNativeContent').hidden,true);assert.equal(p.node('svNativeService').textContent,'');
});
