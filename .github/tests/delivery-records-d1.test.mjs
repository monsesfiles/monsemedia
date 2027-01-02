import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';

const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const stub=source('functions/api/delivery-records.js')
 .replace('../../cloudflare/studio-auth.js',data("export const ownerSession=async(e,r)=>r.headers.get('x-test-owner')==='1'?{}:null"))
 .replace('../../cloudflare/client-records.js',data("export const clientSession=async(e,r)=>r.headers.has('x-test-account')?{id:r.headers.get('x-test-account')}:null"))
 .replace('../../cloudflare/payment-cutover.js',data(source('cloudflare/payment-cutover.js')))
 .replace('../../cloudflare/b2-storage.js',data("export const MAX_PART=8;export const b2Configured=()=>true;export const createB2=()=>{throw Error('not live');}"));
const {deliver}=await import(data(stub));
test('private gallery handles native links and only trusts same-origin signed media',()=>{
 const page=source('private-gallery.html'),js=source('delivery.js');
 assert.match(page,/name="referrer" content="no-referrer"/);
 assert.match(page,/href="dashboard\.html#upcoming"/);
 assert.match(page,/href="dashboard\.html#agreements"/);
 assert.match(js,/knownExpiry\?"Ask Monsé about another copy"/);
 assert.match(js,/data\.gallery\.delivery_expires_at/);

 assert.match(page,/<script src="delivery\.js\?v=[\w.-]+" defer><\/script>/);
 assert.match(js,/get\("delivery"\)==="b2"/);
 assert.match(js,/fetch\("\/api\/delivery-records"/);
 assert.match(js,/u\.origin===location\.origin&&\["\/api\/delivery-storage","\/api\/delivery-records"\]/);
});
const id=n=>'dddddddd-0000-0000-0000-'+String(n).padStart(12,'0');
const origin='https://monsemedia.pages.dev',api=origin+'/api/delivery-records';
function setup(){
 const sq=new DatabaseSync(':memory:');
 for(const schema of ['005-client-records','006-b2-delivery','007-payment-cutover','007-b2-retention'])sq.exec(source('cloudflare/d1/'+schema+'.sql'));
 sq.prepare('INSERT INTO mm_b2_retention_worker_status VALUES(1,?)').run(Date.now());
 const sql=(s,...args)=>sq.prepare(s).run(...args);
 sql('INSERT INTO mm_payment_cutover VALUES(1,?,?,?)','2026-01-01T00:00:00Z','2026-01-02T00:00:00Z','a'.repeat(64));
 const record=(kind,k,owner,value)=>sql('INSERT INTO mm_records VALUES (?,?,?,?)',kind,k,owner,JSON.stringify(value));
 const db={prepare(s){return{bind(...a){return{first:()=>sq.prepare(s).get(...a)||null,all:()=>({results:sq.prepare(s).all(...a)}),run:()=>{const before=Number(sq.prepare('SELECT total_changes() AS n').get().n);sql(s,...a);return {meta:{changes:Number(sq.prepare('SELECT total_changes() AS n').get().n)-before}};}};}};}};
 const env={CLIENT_RECORDS_DB:db,DELIVERY_B2_D1:'true',DELIVERY_B2_D1_WRITES:'true',DELIVERY_B2_D1_LEDGER_AUTHORITATIVE:'true',DELIVERY_SIGNING_SECRET:'synthetic signing secret for local test only'};
 const key=id(1),other=id(2),project=id(3),payment=id(4);
 sql("INSERT INTO mm_client_migration VALUES('fixture','verified','now','{}')");
 for(const [i,email] of [[key,'client@invalid.test'],[other,'other@invalid.test']])sql('INSERT INTO mm_accounts(id,email,verified_at) VALUES(?,?,?)',i,email,'now');
 record('projects',project,key,{email:'client@invalid.test'});
 record('project_production',project,null,{project_id:project,total_cents:100,stage:'ready'});
 record('project_payment_records',payment,null,{project_id:project,kind:'payment',amount_cents:100});
 const media=new Map();let reads=0;
 const obj={put:async(k,b)=>media.set(k,Buffer.from(b)),list:async({prefix})=>({objects:[...media].filter(([k])=>k.startsWith(prefix)).map(([key,v])=>({key,size:v.length})),truncated:false}),get:async k=>{reads++;return media.has(k)?{body:media.get(k),size:media.get(k).length}:null;}};
 const doReq=(url,options)=>deliver({request:new Request(url,options),env},()=>obj);
 const post=(body,who={})=>doReq(api,{method:'POST',body:JSON.stringify(body),headers:{Origin:origin,...who}});
 const owner={'x-test-owner':'1'};
 const create=async()=>{const r=await post({action:'owner-create',title:'Test only',account:key,project},owner);assert.equal(r.status,201);return r.json();};
 const stage=async(g,contents)=>{const r=await post({action:'owner-add-file',gallery:g,filename:'sample.jpg',mime:'image/jpeg',bytes:contents.length},owner);assert.equal(r.status,201);const f=await r.json();for(let p=1;p<=f.parts;p++){const put=await doReq(api+'?gallery='+g+'&file='+f.id+'&part='+p,{method:'PUT',body:contents.slice((p-1)*f.partBytes,p*f.partBytes),headers:{Origin:origin,...owner}});assert.equal(put.status,200);}return f.id;};
 const publish=(gallery)=>post({action:'owner-publish',gallery,confirm:true,backupConfirmed:true},owner);
 return {key,other,project,env,sql,record,create,stage,publish,post,doReq,owner,reads:()=>reads,retention:gallery=>sq.prepare('SELECT * FROM mm_b2_retention WHERE gallery_id=?').get(gallery)};
}
test('guest link and signed-in media use independent D1 routes; refund and revocation stop previously issued media',async()=>{
 const s=setup(),g=await s.create();assert.equal(g.number,'MM-0002');assert.equal((await s.create()).number,'MM-0003');
 const f=await s.stage(g.id,Buffer.from('one image'));
 const p=await s.publish(g.id);assert.equal(p.status,200);
 const out=await p.json(),u=new URL(out.url),token=new URLSearchParams(u.hash.slice(1)).get('token');
 assert.equal(u.pathname,'/private-gallery.html');assert.equal(u.searchParams.get('delivery'),'b2');
 assert.ok(Date.parse(out.gallery.delivery_expires_at)-Date.now()<=72*3600000);
 const guest=(action,body={})=>s.post({action,token,...body});
 const view=await guest('view');assert.equal(view.status,200);assert.equal((await view.json()).files[0].id,f);
 const clientView=await s.post({action:'view',gallery:g.id},{'x-test-account':s.other});assert.equal(clientView.status,404);
 const downloads=await guest('download',{file:f});assert.equal(downloads.status,200);
 const {urls}=await downloads.json();assert.equal(urls.length,2);
 const chunks=[];for(const url of urls){const r=await s.doReq(url);assert.equal(r.status,200);chunks.push(Buffer.from(await r.arrayBuffer()));}assert.equal(Buffer.concat(chunks).toString(),'one image');
 const sessionTickets=await s.post({action:'download',gallery:g.id,file:f},{'x-test-account':s.key});
 const {urls:assignee}=await sessionTickets.json();assert.equal((await s.doReq(assignee[0])).status,401);assert.equal((await s.doReq(assignee[0],{headers:{'x-test-account':s.key}})).status,200);
 const n=s.reads();
 s.record('project_payment_records',id(5),null,{project_id:s.project,kind:'refund',amount_cents:1});
 assert.equal((await s.doReq(urls[0])).status,403);assert.equal(s.reads(),n);
 assert.equal((await s.post({action:'owner-revoke',gallery:g.id},s.owner)).status,200);
 assert.equal((await s.doReq(urls[0])).status,404);assert.equal(s.reads(),n);
});
test('not enabled by default, refuses wrong owner/partial uploads, expired invitations and stale ledgers',async()=>{
 const s=setup();
 const rejected=await s.post({action:'owner-create',title:'Denied',account:s.key,project:s.project});
 assert.equal(rejected.status,401);
 const g=await s.create();assert.equal((await s.publish(g.id)).status,409);
 await s.stage(g.id,Buffer.from('abc'));
 s.env.DELIVERY_B2_D1_LEDGER_AUTHORITATIVE='false';assert.equal((await s.publish(g.id)).status,403);
 s.env.DELIVERY_B2_D1_LEDGER_AUTHORITATIVE='true';const p=await s.publish(g.id);assert.equal(p.status,200);
 const {url}=await p.json();const token=new URLSearchParams(new URL(url).hash.slice(1)).get('token');
 s.sql("UPDATE mm_b2_galleries SET expires_at=? WHERE id=?",Date.now()-1,g.id);
 assert.equal((await s.post({action:'view',token})).status,410);
 s.env.DELIVERY_B2_D1='false';assert.equal((await s.post({action:'view',token})).status,503);
});

test('Studio owner page picks a tracked client, uploads exact image bytes and publishes without any Supabase call',async()=>{
 const s=setup(),html=source('studio-delivery-b2.html');
 class Element{
  constructor(id=''){this.id=id;this.value='';this.textContent='';this.disabled=false;this.hidden=/signIn|workspace|draftTools|publishedTools|linkBox/.test(id);this.files=[];this.children=[];}
  append(child){this.children.push(child);}
  replaceChildren(...children){this.children=children;}
  toggleAttribute(){}
  closest(){return null;}
  focus(){}
  reset(){}
 }
 const elements=new Map(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],new Element(m[1])]));
 assert.match(html,/studio-delivery-b2\.js\?v=[A-Za-z0-9._-]+/);
 let copied;
 const calls=[],document={getElementById:id=>elements.get(id),createElement:()=>new Element()};
 runInNewContext(source('studio-delivery-b2.js'),{
  document,location:{origin},navigator:{clipboard:{writeText:async v=>{copied=v;} }},
  window:{addEventListener(){},MonseStudioAuth:{status:async()=>({mode:"independent",authenticated:true})}},confirm:()=>true,URL,URLSearchParams,Intl,Date,
  fetch:async(url,options)=>{
   const u=new URL(url,origin);
   assert.equal(u.origin,origin);assert.equal(u.pathname,'/api/delivery-records');
   calls.push([options.method,options.body]);
   return s.doReq(u.href,{...options,headers:{...options.headers,Origin:origin,...s.owner}});
  }
 });
 const get=id=>elements.get(id),event={preventDefault(){}};
 for(let i=0;i<50&&(get('workspace').hidden||get('galleryChoice').disabled);i++)await new Promise(resolve=>setTimeout(resolve,2));
 assert.equal(get('workspace').hidden,false);
 assert.equal(get('projectChoice').children[1].value,s.project);
 get('projectChoice').value=s.project;get('projectChoice').onchange();
 get('galleryTitle').value='Synthetic from owner UI';
 await get('newGallery').onsubmit(event);
 assert.match(get('notice').textContent,/Created MM-0002/);
 const image=new Blob([Uint8Array.of(1,2,3,4)],{type:'image/jpeg'});Object.defineProperty(image,'name',{value:'test.jpg'});
 get('photoFiles').files=[image];get('photoFiles').onchange();
 await get('upload').onclick(event);assert.equal(get('notice').textContent,'Photo uploaded.');
 get('backupConfirmed').checked=true;get('backupConfirmed').onchange();await get('publish').onclick(event);assert.equal(get('linkBox').hidden,false);assert.match(get('shareUrl').value,/\?delivery=b2#token=/);
 await get('copyLink').onclick(event);assert.equal(copied,get('shareUrl').value);
 assert.equal(get('ownerCopyHint').hidden,false);
 const previewButton=get('uploadList').children[0].children.find(el=>el.textContent==='Preview');
 assert.ok(previewButton);await previewButton.onclick(event);
 assert.equal(get('ownerPreview').hidden,false);assert.match(get('ownerPreviewImage').src,/ticket=/);
 assert.equal(get('shareUrl').value,copied);
 const guest=u=>new URLSearchParams(new URL(u).hash.slice(1)).get('token');
 const first=guest(copied),firstView=await s.post({action:'view',token:first});assert.equal(firstView.status,200);const deadline=(await firstView.json()).gallery.delivery_expires_at;
 await get('rotate').onclick(event);assert.notEqual(get('shareUrl').value,copied);
 const token=guest(get('shareUrl').value);assert.equal((await s.post({action:'view',token:first})).status,404);
 const view=await s.post({action:'view',token});const r=await view.json();assert.equal(r.gallery.delivery_expires_at,deadline);
 const file=await s.post({action:'download',token,file:r.files[0].id});
 const bytes=await s.doReq((await file.json()).url);assert.deepEqual(new Uint8Array(await bytes.arrayBuffer()),Uint8Array.of(1,2,3,4));
 await get('revoke').onclick(event);assert.equal(get('linkBox').hidden,true);assert.equal((await s.post({action:'view',token})).status,404);
 assert.equal(calls.filter(([method])=>method==='PUT').length,1);
});
test('paused writes distinguish verified Studio read-only and cannot reveal link secrets',async()=>{
 const s=setup();const g=await s.create();await s.stage(g.id,Buffer.from('one'));assert.equal((await s.publish(g.id)).status,200);
 s.env.DELIVERY_B2_D1_WRITES='false';
 assert.equal((await s.post({action:'owner-list'})).status,401);
 const all=await (await s.post({action:'owner-list'},s.owner)).json();assert.equal(all.writable,false);
 assert.equal(all.galleries[0].id,g.id);assert.equal(Object.hasOwn(all.galleries[0],'guest_hash'),false);
 assert.equal((await s.post({action:'owner-rotate-link',gallery:g.id},s.owner)).status,503);
});

test('no verified payment cutover pauses even previously issued media tickets',async()=>{
 const s=setup(),g=await s.create(),f=await s.stage(g.id,Buffer.from('proof'));
 assert.equal((await s.publish(g.id)).status,200);
 const tickets=await (await s.post({action:'download',gallery:g.id,file:f},{'x-test-account':s.key})).json();
 assert.match(tickets.url,/ticket=/);
 s.sql('DELETE FROM mm_payment_cutover');
 assert.equal((await s.post({action:'owner-create'},s.owner)).status,503);
 assert.equal((await s.post({action:'view',gallery:g.id},{'x-test-account':s.key})).status,503);
 const reads=s.reads();
 assert.equal((await s.doReq(tickets.url,{headers:{'x-test-account':s.key}})).status,503);
 assert.equal(s.reads(),reads);
});

test('owner cannot publish without a recent scheduled retention heartbeat',async()=>{
 const s=setup(),g=await s.create();await s.stage(g.id,Buffer.from('sample'));
 s.sql('UPDATE mm_b2_retention_worker_status SET checked_at=?',Date.now()-21*60000);
 const p=await s.publish(g.id);assert.equal(p.status,503);assert.match((await p.json()).error,/retention/);
 s.sql('UPDATE mm_b2_retention_worker_status SET checked_at=?',Date.now());
 assert.equal((await s.publish(g.id)).status,200);
});

test('publication returns the only plaintext invitation even when D1 counts the retention trigger insert',async()=>{
 const s=setup(),g=await s.create();await s.stage(g.id,Buffer.from('synthetic'));
 const result=await s.publish(g.id);assert.equal(result.status,200);
 const view=await result.json();
 assert.match(view.url,/private-gallery\.html\?delivery=b2#token=[a-f0-9]{64}$/);
 const due=Date.parse(view.gallery.delivery_expires_at),retention=s.retention(g.id);
 assert.equal(retention.due_at,due);
 assert.equal(retention.published_at,due-3*86400000);
});

test('owner copy is a separate short-lived Studio-only ticket and cannot extend or rotate the sent link',async()=>{
 const s=setup(),g=await s.create(),f=await s.stage(g.id,Buffer.from('abc'));
 assert.equal((await s.post({action:'owner-publish',gallery:g.id,confirm:true},s.owner)).status,400);
 assert.equal((await s.post({action:'owner-copy',gallery:g.id,file:f},s.owner)).status,404);
 const out=await (await s.publish(g.id)).json(),token=new URLSearchParams(new URL(out.url).hash.slice(1)).get('token');
 const copy={action:'owner-copy',gallery:g.id,file:f};
 assert.equal((await s.post(copy,{'x-test-account':s.key})).status,401);
 assert.equal((await s.post({...copy,token})).status,401);
 const ticket=(await (await s.post(copy,s.owner)).json()).url;
 assert.match(ticket,/ticket=/);
 const reads=s.reads();
 assert.equal((await s.doReq(ticket)).status,401);
 assert.equal((await s.doReq(ticket,{headers:{'x-test-account':s.key}})).status,401);
 assert.equal(s.reads(),reads);
 const file=await s.doReq(ticket,{headers:s.owner});assert.equal(file.status,200);assert.equal(await file.text(),'abc');
 const preview=(await (await s.post({...copy,preview:true},s.owner)).json()).url;
 assert.equal((await s.doReq(preview,{headers:s.owner})).headers.get('Content-Type'),'image/jpeg');
 assert.equal((await s.post({action:'view',token})).status,200);
 s.env.DELIVERY_B2_D1_WRITES='false';
 assert.equal((await s.post(copy,s.owner)).status,200,'owner copy must also be available while writes are paused');
 s.sql('UPDATE mm_b2_galleries SET expires_at=? WHERE id=?',Date.now()-1,g.id);
 assert.equal((await s.post(copy,s.owner)).status,410);
 assert.equal((await s.doReq(ticket,{headers:s.owner})).status,410);
});


test('Studio gallery boot respects independent sign-in and shows only read-only readiness diagnostics when disabled',async()=>{
 const html=source('studio-delivery-b2.html');
 function boot(session){
  class Element{
   constructor(id=''){this.id=id;this.value='';this.textContent='';this.disabled=false;this.hidden=/signIn|workspace|draftTools|publishedTools|linkBox|galleryRecovery|checkGallerySetup|gallerySetupReport/.test(id);this.files=[];this.children=[];}
   append(child){this.children.push(child);}
   replaceChildren(...children){this.children=children;}
   toggleAttribute(){}
   closest(){return null;}
  }
  const elements=new Map(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>[m[1],new Element(m[1])]));
  const calls=[],document={getElementById:id=>elements.get(id),createElement:()=>new Element()};
  const checks=Object.fromEntries(['deliveryEnabled','clientDatabase','clientSchema','clientMigration','gallerySchema','storageConfigured','quotaSafeguards','quotaBucketMatched','signingConfigured','paymentsVerified','ledgerAuthoritative','writesEnabled','retentionSchema','retentionActive'].map(k=>[k,!['deliveryEnabled','paymentsVerified','ledgerAuthoritative','writesEnabled','retentionActive'].includes(k)]));
  runInNewContext(source('studio-delivery-b2.js'),{
   document,location:{origin},window:{addEventListener(){},MonseStudioAuth:{status:async()=>session}},URL,URLSearchParams,Intl,Date,
   fetch:async(url,options)=>{
    calls.push([url,options.method,JSON.parse(options.body)]);
    return url==='/api/gallery-readiness'?
     Response.json({checks}):Response.json({error:'Cloudflare gallery delivery is off.'},{status:503});
   }
  });
  return {get:id=>elements.get(id),calls};
 }
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const signedOut=boot({mode:'independent',authenticated:false});await settle();
 assert.equal(signedOut.get('workspace').hidden,true);
 assert.equal(signedOut.get('signIn').hidden,false);
 assert.equal(signedOut.calls.length,0);
 const disabled=boot({mode:'independent',authenticated:true});await settle();
 assert.equal(disabled.get('workspace').hidden,true);
 assert.equal(disabled.get('checkGallerySetup').hidden,false);
 await disabled.get('checkGallerySetup').onclick();
 assert.match(disabled.get('gallerySetupStatus').textContent,/9 of 14/);
 assert.equal(disabled.get('gallerySetupItems').children.length,5);
 assert.deepEqual(disabled.calls.map(([path,method])=>[path,method]),[['/api/delivery-records','POST'],['/api/gallery-readiness','POST']]);
});
