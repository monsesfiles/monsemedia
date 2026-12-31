import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
const file=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const mod=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {createAvailabilityHandler}=await import(mod(file('cloudflare/studio-availability.js').replace('./studio-auth.js',mod('export const ownerSession=()=>false;'))));
const ownerSession=async(_e,r)=>r.headers.get('Cookie')==='synthetic-owner';
const handler=createAvailabilityHandler(ownerSession);
const origin='https://monsemedia.pages.dev';
const adapter=db=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)||null,run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})};}};}});
const revision='seed-revision';
const weekly=Array.from({length:7},(_,weekday)=>({weekday,available:true,opens_at:'08:00:00',closes_at:'18:00:00'}));
const futureDate=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
function fixture(seed=true){
 const db=new DatabaseSync(':memory:');db.exec(file('cloudflare/d1/008-studio-availability.sql'));
 if(seed)db.prepare('INSERT INTO mm_studio_availability VALUES(1,?,?,?)').run(JSON.stringify({weekly,overrides:[]}),revision,'2026-12-31T12:00:00Z');
 const call=(query,body,cookie,headers={})=>handler({env:{STUDIO_PRIVATE_DB:adapter(db)},request:new Request(origin+'/api/studio-availability'+query,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json',Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})})});
 return {call,db};
}
test('Public reads require a verified schedule and return only relevant dates; private revision never leaks',async()=>{
 const f=fixture(false);assert.equal((await f.call('?date='+futureDate(1))).status,503);
 const g=fixture();assert.equal((await g.call('?date=2026-02-30')).status,400);
 assert.equal((await g.call('?owner=1')).status,401);
 assert.deepEqual(await (await g.call('?date='+futureDate(1))).json(),{weekly,overrides:[]});
 assert.equal((await g.call('?date='+futureDate(1),null,null,{'Sec-Fetch-Site':'cross-site'})).status,403);
});
test('Authenticated writes preserve untouched data and reject stale editors, invalid rows and cross-site requests',async()=>{
 const f=fixture(),day=futureDate(10),d={appointment_date:day,available:false,opens_at:'08:00',closes_at:'12:00'};
 const body={action:'override',revision,override:d};
 assert.equal((await f.call('?owner=1',body)).status,401);
 assert.equal((await f.call('?owner=1',body,'synthetic-owner',{Origin:'https://bad.test'})).status,403);
 const saved=await f.call('?owner=1',body,'synthetic-owner');assert.equal(saved.status,200);
 const {revision:next}=await saved.json();assert.notEqual(next,revision);
 assert.equal((await f.call('?owner=1',body,'synthetic-owner')).status,409);
 assert.equal((await f.call('?owner=1',{action:'weekly',weekly:weekly.slice(0,6),revision:next},'synthetic-owner')).status,400);
 assert.deepEqual((await (await f.call('?date='+day)).json()).overrides,[{...d,opens_at:'08:00:00',closes_at:'12:00:00'}]);
 assert.deepEqual((await (await f.call('?date='+futureDate(50))).json()).overrides,[]);
 const r=await f.call('?owner=1',{action:'weekly',revision:next,weekly:weekly.map(x=>({...x,closes_at:'20:00'}))},'synthetic-owner');
 assert.equal(r.status,200);const v=(await r.json()).revision;
 const privateResult=await (await f.call('?owner=1',null,'synthetic-owner')).json();
 assert.equal(privateResult.weekly[0].closes_at,'20:00:00');assert.equal(privateResult.overrides.length,1);
 const remove=await f.call('?owner=1',{action:'remove',revision:v,date:day},'synthetic-owner');
 assert.equal(remove.status,200);
 assert.deepEqual((await (await f.call('?date='+day)).json()).overrides,[]);
});
test('Booking and studio retain shared timezone logic and no longer read or write legacy Supabase schedule tables',async()=>{
 const s=file('studio-availability.js');
 assert.match(s,/scheduleCall\("\?date="/);
 assert.match(s,/saveSchedule\(\{action:"weekly"/);
 assert.match(s,/saveSchedule\(\{action:"override"/);
 assert.match(s,/saveSchedule\(\{action:"remove"/);
 assert.doesNotMatch(s,/deliveryClient|studio_weekly_availability|studio_date_availability/);
 const {openAt}=createRequire(import.meta.url)('../../studio-availability.js');
 assert.equal(openAt('2027-01-04','09:00','America/Chicago',weekly,[],0),true);
 assert.equal(openAt('2027-01-04','17:00','America/Los_Angeles',weekly,[],0),false);
});
