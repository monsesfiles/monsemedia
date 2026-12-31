import test from 'node:test';
import assert from 'node:assert/strict';
import {compareCutoverSnapshots as compare} from '../../cloudflare/check-cutover-parity.mjs';
const p='11111111-1111-4111-8111-111111111111',a='11111111-1111-4111-8111-222222222222',x='11111111-1111-4111-8111-333333333333',payment='11111111-1111-4111-8111-444444444444';
const row=(id,record,owner_id=a)=>({id,owner_id,record});
function fixture(){
 return {
  projects:[row(p,{id:p,account_id:a,status:'signed',name:'Synthetic fixture'})],
  project_production:[row(p,{project_id:p,total_cents:2500,deposit_cents:null,payment_options:[],payment_note:null,guest_payments_visible:false,updated_at:'2026-02-01T08:00:00.000011Z'})],
  project_payment_records:[],
  appointments:[row(x,{id:x,project_id:p,status:'confirmed',starts_at:'2026-02-01T08:00:00Z',revision:1})],
  email_reminders:[row('1',{id:1,appointment_id:x,appointment_revision:1,kind:'morning',status:'unknown'})]
 };
}
test('exact parity including empty payments produces digest; equivalent timestamp zone spellings accepted',()=>{
 const a=fixture(),b=fixture();
 b.project_production[0].record.updated_at='2026-02-01T02:00:00.000011-06:00';
 const result=compare(a,b);
 assert.equal(result.ok,true);assert.match(result.sourceDigest,/^[a-f0-9]{64}$/);
 assert.deepEqual(result.counts.project_payment_records,{source:0,destination:0});
 assert.equal(JSON.stringify(result).includes(p),false);
 assert.equal(JSON.stringify(result).includes('Synthetic'),false);
});
test('a missing field or one changed microsecond hard-fails without outputting a digest',()=>{
 const a=fixture(),b=fixture();
 delete b.project_production[0].record.payment_note;
 assert.deepEqual(compare(a,b).differences.project_production,{missing:0,extra:0,changed:1});
 b.project_production[0].record.payment_note=null;b.project_production[0].record.updated_at='2026-02-01T08:00:00.000012Z';
 assert.equal(compare(a,b).sourceDigest,null);
});
test('matching balance is insufficient when voided payment history differs',()=>{
 const a=fixture(),b=fixture();
 b.project_payment_records.push(row(payment,{id:payment,project_id:p,kind:'payment',amount_cents:2500,voided_at:'2026-02-01T09:00:00Z'}));
 const result=compare(a,b);assert.equal(result.ok,false);assert.equal(result.netMatch,true);assert.equal(result.differences.project_payment_records.extra,1);
});
test('rejects accidental project linkage, duplicate IDs and undrained reminders',()=>{
 const a=fixture(),b=fixture();
 b.appointments[0].owner_id=null;assert.equal(compare(a,b).reason,'unverified_relationship');
 b.appointments[0].owner_id=a.appointments[0].owner_id;b.email_reminders[0].record.status='processing';assert.equal(compare(a,b).reason,'inflight_reminder');
 b.email_reminders[0].record.status='unknown';b.projects.push(b.projects[0]);assert.equal(compare(a,b).reason,'duplicate_id');
});
