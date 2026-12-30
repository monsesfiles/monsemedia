import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {buildStudioIntakeInsert} from '../../cloudflare/studio-intake-draft.mjs';

const input={name:'Synthetic Client',phone:'+12025550100',email:'Fake@example.test',
 service:'Photography',category:'Graduation',date:'2027-05-15',scope:'Synthetic scope',
 privateNote:'Owner-only example',totalCents:15_000,depositCents:3_750,paidCents:0};
const server={projectId:'00000000-0000-4000-8000-000000000001',
 paymentId:'00000000-0000-4000-8000-000000000002',now:new Date('2026-12-30T05:30:00.000Z')};
const schema=readFileSync(new URL('../../cloudflare/d1/005-client-records.sql',import.meta.url),'utf8');
function open(){const db=new DatabaseSync(':memory:');db.exec(schema);return db;}
function apply(db,form=input,context=server){
 const result=buildStudioIntakeInsert(form,context);
 db.prepare(result.sql).run(...result.bindings);
 return result.projectId;
}
const rows=db=>db.prepare('SELECT * FROM mm_records ORDER BY kind').all();

test('creates an unlinked draft even if the supplied email matches an activated D1 account',()=>{
 const db=open();
 db.prepare('INSERT INTO mm_accounts(id,email,password_hash,verified_at) VALUES(?,?,?,?)')
   .run('synthetic-existing','fake@example.test','fixture-only','2026-12-20T00:00:00Z');
 assert.equal(apply(db),server.projectId);
 const byKind=Object.fromEntries(rows(db).map(row=>{
  assert.equal(row.owner_id,null);return [row.kind,JSON.parse(row.record_json)];
 }));
 assert.deepEqual(Object.keys(byKind),['project_production','projects','studio_service_contacts']);
 assert.equal(byKind.projects.account_id,null);
 assert.equal(byKind.projects.status,'pending');
 assert.equal(byKind.projects.published,false);
 assert.equal(byKind.projects.inquiry_origin,'studio');
 assert.equal(byKind.project_production.client_visible,false);
 assert.equal(byKind.project_production.guest_payments_visible,false);
 assert.equal(byKind.projects.private_note,undefined);
 assert.equal(byKind.studio_service_contacts.private_note,input.privateNote);
 assert.equal(byKind.studio_service_contacts.token_hash,null);
 assert.equal(db.prepare('SELECT count(*) AS n FROM mm_client_invites').get().n,0);
 db.close();
});
test('records only an explicitly confirmed advance with a valid method/date, never treating it as a transfer',()=>{
 const db=open(),form={...input,paidCents:3_750,paymentConfirmed:true,paymentMethod:'cash',receivedOn:'2026-12-29'};
 for(const overrides of [{paymentConfirmed:false},{paymentConfirmed:'true'},{paymentMethod:'charge'},{receivedOn:'2026-12-30'},{receivedOn:'2026-02-29'},{paidCents:15001},{paidCents:0.1}])
  assert.throws(()=>apply(db,{...form,...overrides}));
 assert.equal(rows(db).length,0);
 apply(db,form);
 const payment=JSON.parse(rows(db).find(r=>r.kind==='project_payment_records').record_json);
 assert.equal(payment.received_on,'2026-12-29'); // Still Dec. 29 in America/Chicago.
 assert.equal(payment.amount_cents,3_750);
 assert.equal(payment.project_id,server.projectId);
 assert.equal(payment.kind,'payment');
 db.close();
});
test('injected later-row conflict aborts every write; replay cannot duplicate or overwrite intake',()=>{
 const db=open();
 db.prepare('INSERT INTO mm_records(kind,id,owner_id,record_json) VALUES(?,?,NULL,?)')
   .run('studio_service_contacts',server.projectId,'{}');
 assert.throws(()=>apply(db));
 assert.equal(rows(db).length,1);
 db.prepare('DELETE FROM mm_records').run();apply(db);
 assert.throws(()=>apply(db,{...input,totalCents:20_000}));
 const row=db.prepare("SELECT record_json FROM mm_records WHERE kind='project_production'").get();
 assert.equal(JSON.parse(row.record_json).total_cents,15_000);
 assert.equal(rows(db).length,3);
 db.close();
});
test('rejects malformed and unexpected fields rather than importing authority or truncating input',()=>{
 for(const form of [
   {...input,account_id:'synthetic-existing'},{...input,token_hash:'made-up'},
   {...input,client_visible:true},{...input,published:true},{...input,phone:'2025550100'},
   {...input,email:'not an email'},{...input,date:'2027-04-31'},{...input,scope:'x'.repeat(5001)},
   {...input,privateNote:'x'.repeat(1001)},{...input,totalCents:100000001},{...input,depositCents:16000}
 ])assert.throws(()=>buildStudioIntakeInsert(form,server));
});
