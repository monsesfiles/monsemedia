import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
const read=path=>readFile(new URL('../../'+path, import.meta.url),'utf8');
const asModule=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const ace=asModule((await read('functions/api/ace.js')).replace('../../cloudflare/studio-auth.js',asModule(await read('cloudflare/studio-auth.js'))));
const {onRequest,triage}=await import(asModule((await read('functions/api/studio-gmail.js')).replace('./ace.js',ace)));
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OWNER='https://monsemedia.pages.dev', ROUTE=OWNER+'/api/studio-gmail';
const SCOPE='https://www.googleapis.com/auth/gmail.metadata';
const MOD='https://www.googleapis.com/auth/gmail.modify';
const json=(data,status=200)=>Response.json(data,{status});
test('Studio OAuth requires owner checks, uses metadata and cleanly disconnects', async t=>{
  const db=new DatabaseSync(':memory:');db.exec(await read('cloudflare/studio-gmail.sql'));db.exec(await read('cloudflare/studio-gmail-archive.sql'));t.after(()=>db.close());
  const binding={prepare(sql){return {bind(...params){return {
    async first(){return db.prepare(sql).get(...params)||null;},
    async all(){return {results:db.prepare(sql).all(...params)};},
    async run(){return {meta:{changes:db.prepare(sql).run(...params).changes}};}
  };}};}};
  const env={STUDIO_GMAIL_DB:binding,STUDIO_GOOGLE_CLIENT_ID:'dummy.apps.googleusercontent.com',STUDIO_GOOGLE_CLIENT_SECRET:'test-secret',STUDIO_GMAIL_TOKEN_KEY:randomBytes(32).toString('base64url')};
  const oldFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=oldFetch;});
  let granted=SCOPE,profile='personal@example.test',requests=[], archived=[],changed=false;
  globalThis.fetch=async (raw,options={})=>{
    const u=new URL(raw);requests.push([u,options]);assert.equal(options.redirect,'manual');
    if(u.hostname.endsWith('.supabase.co')){
      const which=options.headers.Authorization;
      if(u.pathname==='/auth/v1/user')return json({id:which==='Bearer alice'?A:B,email_confirmed_at:'2026-12-04'});
      if(u.pathname==='/rest/v1/studio_admins')return json(which==='Bearer denied'?[]:[{user_id:which==='Bearer alice'?A:B}]);
      throw Error('Unexpected Supabase call');
    }
    if(u.origin==='https://oauth2.googleapis.com'){
      const data=options.body;
      assert.equal(options.method,'POST');
      if(u.pathname==='/revoke'){assert.equal(data.get('token'),'refresh:school@example.test');return json({});}
      if(data.get('grant_type')==='authorization_code'){
        assert.equal(data.get('code_verifier').length,43);
        assert.equal(data.get('redirect_uri'),ROUTE);
        return json({scope:granted,refresh_token:'refresh:'+profile,access_token:'secret-access'});
      }
      assert.equal(data.get('refresh_token'),'refresh:'+profile);
      return json({scope:granted,access_token:'secret-access'});
    }
    assert.equal(u.origin,'https://gmail.googleapis.com');
    assert.equal(options.headers.Authorization,'Bearer secret-access');
    if(u.pathname.endsWith('/profile'))return json({emailAddress:profile});
    if(u.pathname.endsWith('/labels/INBOX'))return json({messagesUnread:24});
    if(u.pathname.endsWith('/messages')){
      assert.deepEqual(u.searchParams.getAll('labelIds'),['INBOX','UNREAD']);
      assert.equal(u.searchParams.get('q'),null);
      return json({messages:[{id:'message1'},{id:'message2'}]});
    }
    if(u.pathname.endsWith('/messages/batchModify')){
      assert.equal(options.method,'POST');
      const body=JSON.parse(options.body);
      assert.deepEqual(body,{ids:['message2'],removeLabelIds:['INBOX']});
      archived.push(...body.ids);
      return new Response(null,{status:204});
    }
    if(u.pathname.includes('/messages/message')){
      assert.equal(u.searchParams.get('format'),'metadata');
      assert.deepEqual(u.searchParams.getAll('metadataHeaders'),['From','Subject']);
      const first=u.pathname.endsWith('1');
      return json({id:first?'message1':'message2',threadId:first?'thread1':'thread2',snippet:'NEVER RETURN',labelIds:first?['IMPORTANT','INBOX','UNREAD']:changed?['IMPORTANT','CATEGORY_PROMOTIONS','INBOX','UNREAD']:['CATEGORY_PROMOTIONS','INBOX','UNREAD'],internalDate:'1765000000000',payload:{headers:[{name:'Subject',value:first?'Registration deadline':'Holiday offers'},{name:'From',value:'Example <example@example.test>'}],body:{data:'NEVER RETURN'}}});
    }
    throw Error('Unexpected endpoint '+u.pathname);
  };
  const post=(body,token='alice',origin=OWNER,bindings=env)=>onRequest({env:bindings,request:new Request(ROUTE,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})});
  const start=async slot=>(await post({action:'begin',slot})).json();
  assert.equal((await post({action:'status'},'alice','https://elsewhere.example')).status,403);assert.equal(requests.length,0);
  assert.equal((await post({action:'status'},'denied')).status,403);
  assert.deepEqual(await (await post({action:'status'},'alice',OWNER,{})).json(),{configured:false,accounts:[]});
  const personal=await start('personal'), google=new URL(personal.url);
  assert.equal(google.searchParams.get('scope'),SCOPE);assert.equal(google.searchParams.get('code_challenge_method'),'S256');
  const callback=await onRequest({env,request:new Request(ROUTE+'?state='+personal.state+'&code=synthetic')});
  assert.equal(callback.status,303);assert.equal(callback.headers.get('Referrer-Policy'),'no-referrer');assert.match(callback.headers.get('Location'),/\/admin.html#gmail_state=/);
  const connect={action:'complete',state:personal.state,code:'synthetic'};
  assert.equal((await post(connect,'bob')).status,400);
  assert.equal((await post(connect)).status,200);
  assert.equal((await post(connect)).status,400);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM studio_gmail_accounts').all()).includes('refresh:'));
  const dupe=await start('school');
  assert.equal((await post({...connect,state:dupe.state})).status,409);
  const school=await start('school');profile='school@example.test';
  assert.equal((await post({...connect,state:school.state})).status,200);
  const status=await (await post({action:'status'})).json();
  assert.deepEqual(status.accounts.map(a=>a.slot),['personal','school']);
  assert.ok(!JSON.stringify(status).includes('encrypted_token'));
  assert.equal((await (await post({action:'status'},'bob')).json()).accounts.length,0);
  const res=await post({action:'inbox',slot:'school'});
  assert.equal(res.status,200);
  const inbox=await res.json();
  assert.equal(inbox.unread,24);assert.deepEqual(inbox.items.map(m=>m.group),['attention','review']);assert.ok(!JSON.stringify(inbox).includes('NEVER RETURN'));
  assert.equal((await post({action:'archive',slot:'school',selections:[],confirmed:true})).status,403);
  env.STUDIO_GMAIL_ARCHIVE_ENABLED='true';
  assert.equal((await post({action:'archive',slot:'school',selections:['aaaa.bbbb'],confirmed:true})).status,403);
  const upgrade=await (await post({action:'begin',slot:'school',archive:true})).json();
  assert.equal(new URL(upgrade.url).searchParams.get('scope'),MOD);
  granted=MOD;
  assert.equal((await post({...connect,state:upgrade.state})).status,200);
  const selectable=await (await post({action:'inbox',slot:'school'})).json();
  assert.equal(selectable.items[0].selection,undefined);
  const selection=selectable.items[1].selection;
  assert.equal(typeof selection,'string');
  const archive={action:'archive',slot:'school',selections:[selection],confirmed:true};
  assert.equal((await post({...archive,confirmed:false})).status,403);
  assert.equal((await post(archive,'bob')).status,403);
  assert.equal((await post({...archive,selections:['aaaa.bbbb']})).status,400);
  changed=true;
  assert.equal((await post(archive)).status,409);assert.deepEqual(archived,[]);
  changed=false;
  assert.deepEqual(await (await post(archive)).json(),{archived:1});
  assert.deepEqual(archived,['message2']);
  assert.equal((await post({action:'disconnect',slot:'school'})).status,200);
  assert.equal((await post({action:'inbox',slot:'school'})).status,404);
  const broader=await start('school');granted=SCOPE+' '+MOD;
  assert.equal((await post({...connect,state:broader.state})).status,403);
});
test('priority rules protect important and urgent mail from cleanup suggestions',()=>{
  assert.equal(triage(['CATEGORY_PROMOTIONS','STARRED'],'Sale'),'attention');
  assert.equal(triage(['CATEGORY_SOCIAL'],'Tuition deadline tomorrow'),'attention');
  assert.equal(triage(['CATEGORY_PERSONAL'],'Hi'),'inbox');
});
test('UI loads only in Studio and email metadata is never sent to AI',async ()=>{
  const ui=await read('studio-gmail.js');
  assert.match(await read('admin.html'),/studio-gmail\.js/);
  assert.ok((await read('_routes.json')).includes('/api/studio-gmail'));
  assert.match(ui,/textContent=value/);
  assert.doesNotMatch(ui,/\/api\/ace|mailto:|innerHTML/);
});

