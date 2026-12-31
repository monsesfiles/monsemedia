import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const inline=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const clientCode=source('cloudflare/client-records.js').replace('./studio-auth.js',inline("export const ownerSession=async()=>null;"));
const {readStudioServiceInvite:read}=await import(inline(source('cloudflare/studio-service-invite.js').replace('./client-records.js',inline(clientCode)).replace('./payment-cutover.js',inline(source('cloudflare/payment-cutover.js')))));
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
 const params=[];let beforeWrite;
 const db={prepare(s){return{first:()=>sqlite.prepare(s).get(),bind(...args){params.push(...args);return{first:()=>{if(s.includes('UPDATE mm_records'))beforeWrite?.();return sqlite.prepare(s).get(...args);},all:()=>({results:sqlite.prepare(s).all(...args)})}}};}};
 const env={CLIENT_RECORDS_DB:db,STUDIO_D1_GUEST_SERVICE_READ:'true',STUDIO_D1_GUEST_SERVICE_ORIGIN:origin};
 const request=(options={})=>new Request((options.host||origin)+api+(options.query||''),{method:options.method||'POST',headers:{'Content-Type':'application/json','Origin':options.from||origin,...options.headers},...(options.method==='GET'?{}:{body:JSON.stringify(options.body||{token:options.token||valid})})});
 return {sqlite,env,request,contact,project,params,store,onWrite:fn=>{beforeWrite=fn;},ask:(options)=>read({request:request(options),env})};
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

async function portal(isNative,{status=200,hold=false,paymentSummary}={}){
 const nodes=new Map(),listener=new Map(),requests=[];let legacy=0,scheduled;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:id.startsWith('sv')&&id!=='svStatus',textContent:''});return nodes.get(id);};
 const document={getElementById:node};
 const location={hash:'#token='+valid,search:isNative?'?source=cloudflare':'',reload(){}};
 const window={addEventListener:(k,v)=>listener.set(k,v),MonseAPI:{guestService:async()=>{legacy++;return {name:'Fixture',service:'Legacy'};}},MonseProduction:{paymentSummary(){},history(){}}};
 const run=vm.runInNewContext(source('studio-service-guest.js'),{document,location,window,URLSearchParams,AbortController,Intl,Date,setTimeout,clearTimeout,fetch:async(url,options)=>{
  requests.push({url,options});
  if(hold)await new Promise(resolve=>{scheduled=resolve;});
  if(paymentSummary&&JSON.parse(options.body).action==='payment-summary')return {ok:true,status:200,json:async()=>paymentSummary};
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

const aId='11111111-1111-4111-8111-111111111111', bId='22222222-2222-4222-8222-222222222222', aCookie='e'.repeat(64),bCookie='f'.repeat(64);
async function agreementFixture(){
 const s=await fixture(),text='Owner-approved fictional terms. Downloads are available for three days after delivery.';
 const approved={...s.project,account_id:aId,native_contract_origin:'cloudflare-agreement-v1',status:'approved',contract_text:text,owner_signature_consent:true,owner_signed_at:'2026-12-30T00:00:00.000Z',contract_sha256:await digest(text)};
 const update=(p=approved)=>s.sqlite.prepare("UPDATE mm_records SET owner_id=?,record_json=? WHERE kind='projects' AND id='project-a'").run(aId,JSON.stringify(p));
 update();
 for(const [id,key,email] of [[aId,aCookie,'a@invalid.test'],[bId,bCookie,'b@invalid.test']]){
  s.sqlite.prepare("INSERT INTO mm_accounts(id,email,verified_at,password_hash) VALUES (?,?,?,?)").run(id,email,'verified','test-hash');
  s.sqlite.prepare("INSERT INTO mm_client_sessions VALUES (?,?,?,?)").run(await digest(key),id,0,Date.now()+60000);
 }
 s.env.STUDIO_D1_GUEST_AGREEMENTS='true';
 const request=(action,data={},cookie=aCookie)=>s.ask({body:{token:valid,action,...data},headers:cookie?{Cookie:'__Host-monse_client='+cookie}:{}});
 const record=()=>JSON.parse(s.sqlite.prepare("SELECT record_json FROM mm_records WHERE kind='projects' AND id='project-a'").get().record_json);
 return {...s,text,approved,update,record,agreement:()=>request('agreement'),request,sign:(revision,fields={},cookie=aCookie)=>request('sign',{revision,consent:true,signed_name:'Fictional Client',...fields},cookie)};
}

test('the invitation alone never reveals an agreement, and imported or unapproved contracts stay unavailable',async()=>{
 const s=await agreementFixture();
 for(const cookie of [null,bCookie]){
  const r=await s.request('agreement',{},cookie);assert.deepEqual(await r.json(),{state:'account-required'});
 }
 const basic=await s.ask();assert.equal((await basic.json()).text,undefined);
 s.update({...s.approved,native_contract_origin:null});
 assert.deepEqual(await (await s.agreement()).json(),{state:'not-ready'});
 s.update({...s.approved,contract_sha256:'0'.repeat(64)});
 assert.deepEqual(await (await s.agreement()).json(),{state:'not-ready'});
 s.env.STUDIO_D1_GUEST_AGREEMENTS='false';
 assert.equal((await s.agreement()).status,503);
});

test('verified linked client signs the reviewed revision once with explicit consent and exact immutable snapshot',async()=>{
 const s=await agreementFixture(),draft=await (await s.agreement()).json();
 assert.equal(draft.text,s.text);assert.equal(draft.state,'review');
 assert.equal((await s.sign(draft.revision,{consent:false})).status,404);
 assert.equal((await s.sign(draft.revision,{},bCookie)).status,401);
 const [first,second]=await Promise.all([s.sign(draft.revision),s.sign(draft.revision)]);
 assert.deepEqual([first.status,second.status].sort(),[200,409]);
 const p=s.record();
 assert.equal(p.signature_account_id,aId);assert.equal(p.signature_sha256,await digest(s.text));
 assert.equal(p.signature_contract_text,s.text);assert.equal(p.signature_consent,true);
 assert.equal(p.signed_name,'Fictional Client');
 assert.deepEqual(await (await s.agreement()).json(),{state:'signed',text:s.text,signed_at:p.signed_at});
 assert.equal((await s.sign(draft.revision,{signed_name:'Someone Else'})).status,409);
 assert.equal(s.record().signed_name,'Fictional Client');
});

test('stale terms and concurrent token revocation or session invalidation cannot record consent',async()=>{
 for(const race of ['terms','invite','session']){
  const s=await agreementFixture(),draft=await (await s.agreement()).json();
  if(race==='terms')s.update({...s.approved,contract_text:'New terms',contract_sha256:await digest('New terms')});
  if(race==='invite')s.onWrite(()=>s.sqlite.exec("UPDATE mm_records SET record_json=json_set(record_json,'$.token_hash',NULL) WHERE kind='studio_service_contacts'"));
  if(race==='session')s.onWrite(()=>s.sqlite.exec("DELETE FROM mm_client_sessions"));
  assert.equal((await s.sign(draft.revision)).status,409);
  assert(!s.record().signed_at);
 }
});


test('native payment summary requires a reconciled ledger, verified linked account and explicit visibility; refunds and voids reconcile',async()=>{
 const s=await agreementFixture();
 s.sqlite.exec(source('cloudflare/d1/007-payment-cutover.sql'));
 const now=new Date().toISOString();
 s.sqlite.prepare('INSERT INTO mm_payment_cutover(id,legacy_fenced_at,verified_at,source_digest) VALUES(1,?,?,?)').run(now,now,'a'.repeat(64));
 s.env.STUDIO_D1_GUEST_PAYMENT_READ='true';
 const plan={project_id:'project-a',client_visible:true,total_cents:50000,deposit_cents:10000,private_note:'DO NOT SHARE'};
 s.store('project_production','project-a',plan);
 for(const [id,kind,amount_cents,voided_at] of [['one','payment',20000,null],['two','refund',2500,null],['three','payment',5000,now]]){
  s.store('project_payment_records',id,{project_id:'project-a',kind,amount_cents,voided_at,note:'PRIVATE'});
 }
 s.store('project_payment_records','other-project',{project_id:'other',kind:'payment',amount_cents:900000,voided_at:null});
 assert.deepEqual(await (await s.request('payment-summary')).json(),{state:'available',total_cents:50000,deposit_cents:10000,paid_cents:17500,balance_cents:32500});
 for(const cookie of [null,bCookie])assert.deepEqual(await (await s.request('payment-summary',{},cookie)).json(),{state:'account-required'});
 assert.equal((await s.ask({body:{token:valid,action:'payment-summary',project:'other'}})).status,404);
 s.store('project_production','project-a',{...plan,client_visible:false});assert.deepEqual(await (await s.request('payment-summary')).json(),{state:'not-ready'});
 s.store('project_production','project-a',plan);
 s.store('project_payment_records','bad',{project_id:'project-a',kind:'refund',amount_cents:'100',voided_at:null});
 assert.deepEqual(await (await s.request('payment-summary')).json(),{state:'not-ready'});
 s.sqlite.exec('DELETE FROM mm_payment_cutover');
 assert.equal((await s.request('payment-summary')).status,503);
 s.env.STUDIO_D1_GUEST_PAYMENT_READ='false';
 assert.equal((await s.request('payment-summary')).status,503);
});

test('native payment UI renders only authorized summary and clears all visible amounts on departure',async()=>{
 const p=await portal(true,{paymentSummary:{state:'available',total_cents:50000,deposit_cents:10000,paid_cents:17500,balance_cents:32500}});
 await p.run;await new Promise(resolve=>setImmediate(resolve));
 const req=p.requests.find(r=>JSON.parse(r.options.body).action==='payment-summary');
 assert.equal(req.options.credentials,'same-origin');
 assert.equal(p.node('svNativePayment').hidden,false);
 assert.equal(p.node('svNativeTotal').textContent,'$500.00');
 assert.equal(p.node('svNativeDeposit').textContent,'$100.00');
 assert.equal(p.node('svNativePaid').textContent,'$175.00');
 assert.equal(p.node('svNativeBalance').textContent,'$325.00');
 p.listener.get('pagehide')();
 assert.equal(p.node('svNativePayment').hidden,true);
 assert.equal(p.node('svNativeBalance').textContent,'');
 assert.equal(p.legacy(),0);
});
test('native payment UI never displays balances without the authorized result',async()=>{
 for(const paymentSummary of [{state:'account-required'},{state:'not-ready'},{state:'available',total_cents:50000,deposit_cents:10000,paid_cents:-1,balance_cents:32500}]){
  const p=await portal(true,{paymentSummary});await p.run;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.node('svNativePaymentAmounts').hidden,true);
  assert.equal(p.node('svNativeTotal').textContent,'');
  assert.equal(p.legacy(),0);
 }
});
