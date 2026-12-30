import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparePaymentSnapshots} from '../../tools/verify-payment-cutover.mjs';

const project='11111111-1111-4111-8111-111111111111', person='22222222-2222-4222-8222-222222222222';
const sample=()=>{
 const plan={project_id:project,stage:'editing',total_cents:5000,deposit_cents:500,delivery_due:null,client_visible:false,updated_at:'2026-12-30 05:00:01.123456-06',payment_method:null,payment_url:null,payment_note:null,payment_options:[{label:'Test',enabled:false}],deposit_due:null,balance_due:null,guest_payments_visible:false};
 const payment={id:'33333333-3333-4333-8333-333333333333',project_id:project,kind:'payment',amount_cents:500,method:'cash',received_on:'2026-12-24',recorded_at:'2026-12-30T11:00:01Z',voided_at:'2026-12-30T11:00:02Z'};
 const wrap=(id,r)=>({id,record_json:JSON.stringify(r)});
 return [{observedAt:'2026-12-30T11:00:41.004Z',fences:['project_production','project_payment_records'].map(table=>({table,enabled:'A'})),projects:[{id:project,account_id:null}],project_production:[plan],project_payment_records:[payment]},
 {projects:[{id:project,owner_id:null}],project_production:[wrap(project,{...plan,updated_at:'2026-12-30T11:00:01.123456Z',payment_options:[{enabled:false,label:'Test'}]})],project_payment_records:[wrap(payment.id,payment)]}];
};
test('matches complete sets with equivalent offsets and JSON key order, without routing or changing rows',()=>{
 const [a,b]=sample(),before=JSON.stringify([a,b]);
 const r=comparePaymentSnapshots(a,b,[]);
 assert.deepEqual(r.counts,{project_production:1,project_payment_records:1});assert.match(r.digest,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify([a,b]),before);
});
test('rejects matching totals with altered void dates, lost notes or changed microseconds',()=>{
 const [a,b]=sample();
 for(const [table,field,value] of [['project_payment_records','voided_at',null],['project_production','payment_note',''],['project_production','updated_at','2026-12-30T11:00:01.123457Z']]){
  const changed=structuredClone(b);const row=changed[table][0];row.record_json=JSON.stringify({...JSON.parse(row.record_json),[field]:value});
  assert.throws(()=>comparePaymentSnapshots(a,changed,[]),/ROW_VALUE_MISMATCH/);
 }
});
test('rejects an unfenced cutover; count-only/current preflight never issues a digest',()=>{
 const [a,b]=sample();a.fences[0].enabled='O';
 assert.throws(()=>comparePaymentSnapshots(a,b,[]),/FENCES_NOT_VERIFIED/);
 assert.equal(comparePaymentSnapshots(a,b,[],{requireFences:false}).digest,null);
});
test('requires explicit verified linkage; rejects unexpected rows, duplicates, and stale schemas',()=>{
 const [a,b]=sample();b.projects[0].owner_id=person;
 assert.throws(()=>comparePaymentSnapshots(a,b,[]),/UNVERIFIED_PROJECT_LINK/);
 const links=[{project,legacyAccount:null,cloudflareOwner:person}];
 assert.equal(comparePaymentSnapshots(a,b,links).matched,true);
 b.project_production.push(structuredClone(b.project_production[0]));
 assert.throws(()=>comparePaymentSnapshots(a,b,links),/DUPLICATE_KEY/);
 b.project_production.pop();delete a.project_production[0].payment_note;
 assert.throws(()=>comparePaymentSnapshots(a,b,links),/FIELD_SET_MISMATCH/);
});
test('intentionally empty payment ledger is distinct from an omitted snapshot',()=>{
 const [a,b]=sample();a.project_payment_records=[];b.project_payment_records=[];
 assert.equal(comparePaymentSnapshots(a,b,[]).counts.project_payment_records,0);
 delete b.project_payment_records;assert.throws(()=>comparePaymentSnapshots(a,b,[]),/INCOMPLETE_SNAPSHOT/);
});
