import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const storage=data('export const b2Configured=()=>true; export const createB2=e=>e.testStore;');
const realRetention=data(source('cloudflare/b2-retention-worker.js').replace('./b2-storage.js',storage));
const {default:rehearsal}=await import(data(source('cloudflare/rehearsal/worker.js')
 .replace('../b2-retention-worker.js',realRetention).replace('../b2-storage.js',storage)));
const purpose='monse-retention-test-20261230', start=2e12, fiveMinutes=300000;

function setup(t){
 const sq=new DatabaseSync(':memory:');
 const quota=new DatabaseSync(':memory:');
 t.after(()=>{sq.close();quota.close();});
 for(const name of ['005-client-records','006-b2-delivery','007-b2-retention'])sq.exec(source('cloudflare/d1/'+name+'.sql'));
 for(const d of [sq,quota]){
  d.exec('CREATE TABLE mm_rehearsal_guard(id INTEGER PRIMARY KEY,purpose TEXT)');
  d.prepare('INSERT INTO mm_rehearsal_guard VALUES(1,?)').run(purpose);
 }
 sq.exec('CREATE TABLE mm_rehearsal_result(id INTEGER PRIMARY KEY,status TEXT,checked_at INTEGER,detail TEXT)');
 const db=d=>({prepare(s){return{bind(...args){return{
  first:async()=>d.prepare(s).get(...args)||null,
  run:async()=>({meta:{changes:Number(d.prepare(s).run(...args).changes)}})
 };}};}});
 const objects=new Map(), origin=Date.now;
 let now=start, reads=0, failAt=3, advanceOnRead=0;
 const testStore={
  verifyBucket:async()=>{},
  put:async(k,b)=>objects.set(k,b),
  get:async k=>{
   if(++reads===failAt)throw Error('simulated missed observation');
   if(reads===advanceOnRead)now+=fiveMinutes;
   return objects.has(k)?{body:objects.get(k)}:null;
  },
  purgeNativePart:async(k,guard)=>{assert.equal(guard(),true);objects.delete(k);},
  delete:async ks=>ks.forEach(k=>objects.delete(k)),
  budget:async()=>({used:objects.size})
 };
 const env={CLIENT_RECORDS_DB:db(sq),B2_QUOTA:db(quota),B2_BUCKET_NAME:'monse-media-retention-test-20261230',REHEARSAL_ENABLED:'true',testStore};
 const tick=async at=>{
  now=at;Date.now=()=>now;
  try{
   let work; rehearsal.scheduled({},env,{waitUntil:p=>work=p});await work;
   const row=sq.prepare('SELECT * FROM mm_rehearsal_result').get();
   try{row.detail=JSON.parse(row.detail);}catch{}
   return row;
  }finally{Date.now=origin;}
 };
 return {tick,objects,sq,crossDeadlineAtRead:n=>{advanceOnRead=n;}};
}
test('next scheduled tick can recover a missed pre-expiry observation',async t=>{
 const s=setup(t);
 assert.equal((await s.tick(start)).status,'retry-required');
 assert.equal(s.objects.size,2);
 const before=await s.tick(start+fiveMinutes);
 assert.equal(before.status,'pre-expiry-verified');
 assert.deepEqual(before.detail,{preExpiryObservedAt:start+fiveMinutes,dueAt:start+3*fiveMinutes});
 assert.equal((await s.tick(start+2*fiveMinutes)).status,'pre-expiry-verified');
 assert.equal(s.objects.size,2);
 const after=await s.tick(start+3*fiveMinutes);
 assert.equal(after.status,'verified');
 assert.equal(after.detail.preExpiryObservedAt,start+fiveMinutes);
 assert.equal(after.detail.deletedObservedAt,start+3*fiveMinutes);
 assert.equal(after.detail.recordsPreserved,true);
 assert.equal(s.objects.size,0);
});
test('expired fixture without prior evidence requires a fresh isolated seed',async t=>{
 const s=setup(t);
 assert.equal((await s.tick(start)).status,'retry-required');
 const after=await s.tick(start+3*fiveMinutes);
 assert.equal(after.status,'fresh-fixture-required');
 assert.equal(after.detail.deletedObservedAt,start+3*fiveMinutes);
 assert.equal(s.objects.size,1,'independent draft remains for explicit reset');
 assert.equal((await s.tick(start+4*fiveMinutes)).status,'fresh-fixture-required');
});
test('an observation that straddles expiry is never accepted',async t=>{
 const s=setup(t);
 assert.equal((await s.tick(start)).status,'retry-required');
 s.crossDeadlineAtRead(5);
 const after=await s.tick(start+2*fiveMinutes);
 assert.equal(after.status,'fresh-fixture-required');
 assert.equal(after.detail.deletedObservedAt,start+3*fiveMinutes);
});
