import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const moduleSource=source('cloudflare/b2-retention-worker.js')
 .replace('./b2-storage.js',data("export const b2Configured=()=>true;export const createB2=e=>({verifyBucket:async()=>{if(e.testBadProvider)throw Error('synthetic provider unavailable');return {};},purgeNativePart:async()=>{throw Error('no live writes');}})"));
const {processDueDeliveryMedia,default:worker}=await import(data(moduleSource));
const id=n=>'eeeeeeee-0000-4000-8000-'+String(n).padStart(12,'0'), DAY=86400000, start=2000000000000;
function setup(){
 const sq=new DatabaseSync(':memory:');
 for(const s of ['005-client-records','006-b2-delivery','007-b2-retention'])sq.exec(source('cloudflare/d1/'+s+'.sql'));
 const sql=(s,...args)=>sq.prepare(s).run(...args),get=(s,...args)=>sq.prepare(s).get(...args);
 const db={prepare(s){return{bind(...a){return{first:async()=>get(s,...a)||null,run:async()=>({meta:{changes:Number(sql(s,...a).changes)}})};}};}};
 let now=start;
 const env={CLIENT_RECORDS_DB:db,DELIVERY_B2_D1_RETENTION:'true'};
 const d={calls:[],parts:new Set(),fail:false};
 const bucket=()=>({verifyBucket:async()=>({}),purgeNativePart:async(k,guard)=>{assert.ok(guard());d.calls.push(k);if(d.fail){d.fail=false;throw Error("synthetic retry");}d.parts.delete(k);}});
 const tick=(at,from=bucket)=>{now=at;return processDueDeliveryMedia(env,{clock:()=>now,bucket:from});};
 const acct=id(1),project=id(2);sql("INSERT INTO mm_client_migration VALUES('fixture','verified','now','{}')");
 sql('INSERT INTO mm_accounts(id,email,verified_at) VALUES(?,?,?)',acct,'test@invalid.example','now');
 for(const [kind,i] of [['projects',project],['project_payment_records',id(3)],['project_contracts',id(4)]])
  sql('INSERT INTO mm_records VALUES(?,?,?,?)',kind,i,acct,JSON.stringify({project_id:project,location:'synthetic only'}));
 const newGallery=(n,parts=1,publish=true,deadline=start+3*DAY)=>{
  const gid=id(n),fid=id(n+100);
  sql('INSERT INTO mm_b2_galleries(id,sequence,account_id,project_id,title) VALUES(?,?,?,?,?)',gid,n,acct,project,'Synthetic');
  sql("INSERT INTO mm_b2_files(id,gallery_id,filename,mime,bytes,parts) VALUES(?,?,?,'image/jpeg',1,?)",fid,gid,'synthetic.jpg',parts);
  if(publish){
   sql("UPDATE mm_b2_galleries SET state='checking' WHERE id=?",gid);
   sql("UPDATE mm_b2_galleries SET state='published',guest_hash=?,expires_at=? WHERE id=?",gid,deadline,gid);
  }
  for(let i=1;i<=parts;i++)d.parts.add(gid+'/b2-'+fid+(parts===1?'':'.part-'+i));
  return {gid,fid};
 };
 return {tick,env,sql,get,newGallery,d,project,bucket,now:()=>now};
}
test('strict original 72-hour expiry, includes revoked native photos, leaves drafts, unknown keys and all records intact',async()=>{
 const s=setup();
 const file=s.newGallery(10,2),draft=s.newGallery(20,1,false);
 const unknown=id(90)+'/b2-'+id(91);s.d.parts.add(unknown);
 s.sql("UPDATE mm_b2_galleries SET state='revoked',guest_hash=NULL,expires_at=NULL WHERE id=?",file.gid);
 assert.throws(()=>s.sql('UPDATE mm_b2_retention SET due_at=due_at-1 WHERE gallery_id=?',file.gid),/IMMUTABLE/);
 assert.throws(()=>s.sql('DELETE FROM mm_b2_files WHERE id=?',file.fid),/IMMUTABLE/);
 assert.throws(()=>s.sql('UPDATE mm_b2_files SET parts=1 WHERE id=?',file.fid),/IMMUTABLE/);
 assert.equal((await s.tick(start+3*DAY-1)).removed,0);assert.equal(s.d.calls.length,0);
 const done=await s.tick(start+3*DAY);assert.equal(done.removed,2);assert.equal(done.completed,1);
 assert.deepEqual(s.d.calls,[file.gid+'/b2-'+file.fid+'.part-1',file.gid+'/b2-'+file.fid+'.part-2']);
 assert.equal(s.get('SELECT state FROM mm_b2_galleries WHERE id=?',file.gid).state,'revoked');
 assert.equal(s.get('SELECT project_id FROM mm_b2_galleries WHERE id=?',file.gid).project_id,s.project);
 assert.equal(s.get('SELECT count(*) c FROM mm_b2_files').c,2);
 assert.equal(s.get('SELECT count(*) c FROM mm_records').c,3);
 assert.equal(s.d.parts.has(draft.gid+'/b2-'+draft.fid),true);assert.equal(s.d.parts.has(unknown),true);
 assert.equal((await s.tick(start+4*DAY)).removed,0);
});
test('one lease, bounded chunking, delayed retry, and stale leases guarded before deleting',async()=>{
 const s=setup(),file=s.newGallery(30,7),expiry=start+3*DAY;s.d.fail=true;
 const errors=await s.tick(expiry);assert.equal(errors.retrying,1);assert.equal(s.d.calls.length,1);
 assert.equal((await s.tick(expiry+299999)).removed,0);
 let begin,release;const held=()=>({verifyBucket:async()=>({}),purgeNativePart:async(k,guard)=>{assert.ok(guard());if(begin){const f=begin;begin=null;f();await new Promise(resolve=>release=resolve);}assert.ok(guard());s.d.parts.delete(k);}});
 const entered=new Promise(resolve=>begin=resolve),busy=s.tick(expiry+300000,held);await entered;
 assert.equal((await s.tick(expiry+300000)).removed,0);
 release();assert.equal((await busy).removed,4);
 const done=await s.tick(expiry+600000);assert.equal(done.removed,3);assert.equal(done.completed,1);
 assert.equal(s.get('SELECT attempts FROM mm_b2_retention WHERE gallery_id=?',file.gid).attempts,0);
});
test('expired gallery with no publication job or changed expiry is not inferred; worker flag remains off by default',async()=>{
 const s=setup(),tracked=s.newGallery(40),untracked=s.newGallery(41,1,false);
 s.sql("UPDATE mm_b2_galleries SET state='published',guest_hash=?,expires_at=? WHERE id=?",untracked.gid,start+3*DAY,untracked.gid);
 s.sql('UPDATE mm_b2_galleries SET expires_at=expires_at+1 WHERE id=?',tracked.gid);
 const result=await s.tick(start+4*DAY);assert.equal(result.removed,0);assert.equal(s.d.calls.length,0);
 s.env.DELIVERY_B2_D1_RETENTION='false';
 assert.equal((await s.tick(start+4*DAY,()=>assert.fail('No provider call'))).active,false);
 let work;await worker.scheduled({},s.env,{waitUntil:p=>work=p});await work;
 assert.equal(s.get('SELECT id FROM mm_b2_retention_worker_status'),undefined);
 s.env.DELIVERY_B2_D1_RETENTION='true';
 await worker.scheduled({},s.env,{waitUntil:p=>work=p});await work;
 assert.ok(s.get('SELECT checked_at FROM mm_b2_retention_worker_status WHERE id=1').checked_at>0);
 s.sql('DELETE FROM mm_b2_retention_worker_status');s.env.testBadProvider=true;
 await worker.scheduled({},s.env,{waitUntil:p=>work=p});await work;
 assert.equal(s.get('SELECT id FROM mm_b2_retention_worker_status'),undefined,'no heartbeat on invalid credentials, even with no due jobs');
});
test('100-photo gallery with multipart originals drains across scheduled ticks',async()=>{
 const s=setup(),expiry=start+3*DAY;
 const {gid}=s.newGallery(60,1,false);
 const draft=s.newGallery(61,1,false);
 const draftKey=draft.gid+'/b2-'+draft.fid;
 for(let i=1;i<100;i++){
  const f=id(200+i),parts=i===41||i===89?3:1;
  s.sql("INSERT INTO mm_b2_files(id,gallery_id,filename,mime,bytes,parts) VALUES(?,?,?,'image/jpeg',1,?)",f,gid,'synthetic-'+i+'.jpg',parts);
  for(let part=1;part<=parts;part++)s.d.parts.add(gid+'/b2-'+f+(parts===1?'':'.part-'+part));
 }
 s.sql("UPDATE mm_b2_galleries SET state='checking' WHERE id=?",gid);
 s.sql("UPDATE mm_b2_galleries SET state='published',guest_hash=?,expires_at=? WHERE id=?",'a'.repeat(64),expiry,gid);
 assert.equal(s.d.parts.size,105);
 assert.equal((await s.tick(expiry-1)).removed,0);
 for(let i=0;i<26;i++){
  const result=await s.tick(expiry+300000*i);
  assert.equal(result.removed,4);
  assert.equal(result.completed,0);
  assert.equal(s.d.parts.size,105-4*(i+1));
 }
 const finished=await s.tick(expiry+26*300000);
 assert.equal(finished.completed,1);
 assert.deepEqual([...s.d.parts],[draftKey]);
 assert.equal(s.get('SELECT count(*) c FROM mm_b2_files WHERE gallery_id=?',gid).c,100);
 assert.equal(s.get('SELECT count(*) c FROM mm_records').c,3);
 assert.equal(new Set(s.d.calls).size,104);
});
