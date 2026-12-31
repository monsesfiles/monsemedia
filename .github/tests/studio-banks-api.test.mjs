import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {onRequest} from '../../functions/api/studio-banks.js';
const origin='https://monsemedia.pages.dev', today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const hex=x=>Buffer.from(x).toString('hex'),enc=new TextEncoder();
const bankSQL=await readFile(new URL('../../cloudflare/studio-banks.sql',import.meta.url),'utf8');
function makeDB(sql){
 const db=new DatabaseSync(':memory:');db.exec(sql);
 return {db,prepare(q){const s=db.prepare(q);return {bind(...a){return {async first(){return s.get(...a)??null},async all(){return {results:s.all(...a)}},async run(){const r=s.run(...a);return {meta:{changes:r.changes}}}}}}}};
}
async function fixture(){
 const token='f'.repeat(64),password='synthetic password never used',email='tester@example.invalid';
 const auth=makeDB('CREATE TABLE studio_auth_sessions(token_hash TEXT PRIMARY KEY, credential_tag TEXT, expires_at INTEGER);'),bank=makeDB(bankSQL);
 const digest=hex(await crypto.subtle.digest('SHA-256',enc.encode(token)));
 const k=await crypto.subtle.importKey('raw',enc.encode(password),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const tag=hex(await crypto.subtle.sign('HMAC',k,enc.encode(email+'\n'+token)));
 auth.db.prepare('INSERT INTO studio_auth_sessions VALUES(?,?,?)').run(digest,tag,Date.now()+60000);
 const env={STUDIO_AUTH_DB:auth,STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:password,STUDIO_BANK_DB:bank,
 STUDIO_BANK_ENABLED:'true',STUDIO_PLAID_CLIENT_ID:'fake',STUDIO_PLAID_SECRET:'test-only',STUDIO_PLAID_ENV:'sandbox',STUDIO_BANK_TOKEN_KEY:Buffer.alloc(32,8).toString('base64url')};
 const call=async (action,data={},options={})=>{
  const response=await onRequest({env,request:new Request(origin+'/api/studio-banks',{method:'POST',headers:{Origin:options.origin||origin,'Content-Type':'application/json',...(options.noAuth?{}:{Cookie:'__Host-monse_studio='+token})},body:JSON.stringify({action,...data})})});
  return [response.status,await response.json(),response.headers];
 };
 return {env,call,bank};
}
test('owner-only, exact origin, private no-store, production separate opt-in',async()=>{
 const {env,call}=await fixture();
 assert.equal((await call('status',{}, {noAuth:true}))[0],401);
 assert.equal((await call('status',{}, {origin:'https://example.invalid'}))[0],403);
 const [status,data,headers]=await call('status');
 assert.equal(status,200);assert.equal(data.mode,'sandbox');assert.match(headers.get('cache-control'),/no-store/);
 env.STUDIO_PLAID_ENV='production';assert.equal((await call('status'))[0],503);
 env.STUDIO_PLAID_ENV='sandbox';env.STUDIO_BANK_ENABLED='false';assert.equal((await call('status'))[0],503);
});
test('two banks, one-use hosted consent, encrypted tokens, partial result, provider disconnect',async()=>{
 const {call,bank}=await fixture(),priorFetch=globalThis.fetch;
 let sequence=0,exchanges=0,partial=false,removed=0,duplicate=false;
 const token=(type,n)=>type+'-sandbox-00000000-0000-0000-0000-'+String(n).padStart(12,'0');
 function ok(data,status=200){return Response.json(data,{status});}
 globalThis.fetch=async (url,opt)=>{
  assert.match(url,/^https:\/\/sandbox\.plaid\.com\//);assert.equal(opt.redirect,'error');
  const action=new URL(url).pathname,body=JSON.parse(opt.body);
  if(action==='/link/token/create'){assert.deepEqual(body.products,['transactions']);assert.equal(body.hosted_link.completion_redirect_uri,origin+'/admin?section=finances&bank=return');sequence++;return ok({hosted_link_url:'https://secure.plaid.com/hl/fixture'+sequence,link_token:token('link',sequence)});}
  if(action==='/link/token/get'){assert.equal(body.link_token,token('link',sequence));return ok({link_sessions:[{finished_at:'done',results:{item_add_results:[{public_token:token('public',sequence),institution:{name:'Test Bank '+sequence,institution_id:'ins_'+(duplicate?1:sequence)}}]}}]});}
  if(action==='/item/public_token/exchange'){exchanges++;return ok({item_id:'mock_item_valid_'+sequence,access_token:token('access',sequence)});}
  if(action==='/transactions/get'){
   if(partial&&body.access_token===token('access',2))return ok({error_code:'ITEM_LOGIN_REQUIRED'},400);
   return ok({total_transactions:1,transactions:[{transaction_id:'test-1',date:today,amount:3.75,pending:false,iso_currency_code:'USD',merchant_name:'synthetic merchant',personal_finance_category:{primary:'FOOD_AND_DRINK',detailed:'FOOD_AND_DRINK_GROCERIES'}}]});
  }
  if(action==='/item/remove'){removed++;return ok({});}
  throw Error('Unexpected outbound call');
 };
 try{
  assert.equal((await call('begin'))[0],400);
  assert.equal((await call('begin',{confirm:true}))[0],200);
  assert.equal((await call('begin',{confirm:true}))[0],409);
  assert.equal((await call('complete'))[1].connected,true);
  assert.equal((await call('complete'))[1].connected,false);
  assert.equal((await call('begin',{confirm:true}))[0],200);
  assert.equal((await call('complete'))[1].connected,true);assert.equal(exchanges,2);
  duplicate=true;assert.equal((await call('begin',{confirm:true}))[0],200);
  assert.equal((await call('complete'))[1].alreadyConnected,true);assert.equal(exchanges,2);
  const records=bank.db.prepare('SELECT * FROM studio_bank_connections').all();
  assert.equal(records.length,2);assert(!JSON.stringify(records).includes('access-sandbox'));
  const [s,d]=await call('summary',{start:today,end:today});assert.equal(s,200);assert.equal(d.summary.spendingCents,750);assert.equal(d.partial,false);
  assert(!JSON.stringify(d).includes('synthetic merchant'));
  partial=true;const [,p]=await call('summary',{start:today,end:today});assert.equal(p.summary.spendingCents,375);assert.equal(p.partial,true);assert.equal(p.failures.length,1);
  assert.equal((await call('disconnect',{id:records[1].id}))[0],400);assert.equal(removed,0);
  assert.equal((await call('disconnect',{id:records[1].id,confirm:true}))[0],200);assert.equal(removed,1);
  assert.equal((await call('status'))[1].accounts.length,1);
 }finally{globalThis.fetch=priorFetch;}
});

test('an uncertain exchange remains locked after consent expiry and never re-exchanges',async()=>{
 const {call,bank}=await fixture(),prior=globalThis.fetch;
 let starts=0,exchanges=0;
 const token=kind=>kind+'-sandbox-00000000-0000-0000-0000-000000000001';
 globalThis.fetch=async url=>{
  const path=new URL(url).pathname;
  if(path==='/link/token/create'){starts++;return Response.json({hosted_link_url:'https://secure.plaid.com/hl/synthetic',link_token:token('link')});}
  if(path==='/link/token/get')return Response.json({link_sessions:[{finished_at:'fixture',results:{item_add_results:[{public_token:token('public'),institution:{institution_id:'ins_1'}}]}}]});
  if(path==='/item/public_token/exchange'){exchanges++;throw Error('mock uncertain exchange');}
  assert.fail(path);
 };
 try{
  assert.equal((await call('begin',{confirm:true}))[0],200);
  const [status,body]=await call('complete');assert.equal(status,409);assert.match(body.error,/review before retrying/);
  bank.db.exec('UPDATE studio_bank_flows SET expires_at=1');
  assert.equal((await call('begin',{confirm:true}))[0],409);
  assert.equal((await call('complete'))[0],409);
  assert.equal(starts,1);assert.equal(exchanges,1);
  assert.equal(bank.db.prepare('SELECT count(*) AS count FROM studio_bank_connections').get().count,0);
 }finally{globalThis.fetch=prior;}
});
test('a configured Plaid environment change never sends the previous environment Link token',async()=>{
 const {env,call}=await fixture(),prior=globalThis.fetch;
 let requests=0;
 globalThis.fetch=async url=>{requests++;assert.equal(url,'https://sandbox.plaid.com/link/token/create');return Response.json({hosted_link_url:'https://secure.plaid.com/hl/synthetic',link_token:'link-sandbox-00000000-0000-0000-0000-000000000001'});};
 try{
  assert.equal((await call('begin',{confirm:true}))[0],200);
  env.STUDIO_PLAID_ENV='production';env.STUDIO_BANK_ALLOW_LIVE='true';
  const [status,body]=await call('complete');
  assert.equal(status,409);assert.match(body.error,/different Plaid environment/);assert.equal(requests,1);
 }finally{globalThis.fetch=prior;}
});
