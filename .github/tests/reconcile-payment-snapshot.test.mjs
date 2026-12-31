import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcilePaymentSnapshot as compare} from '../../scripts/reconcile-payment-snapshot.mjs';
const id=n=>'f1111111-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 const project=id(1),account=id(2),plan={project_id:project,stage:'booked',total_cents:50000,deposit_cents:10000,client_visible:true,updated_at:'2026-12-31T01:00:00.000Z',payment_note:'fixture note'};
 const p={id:id(3),project_id:project,kind:'payment',amount_cents:10000,voided_at:null,received_on:'2026-12-30'};
 const refund={id:id(4),project_id:project,kind:'refund',amount_cents:1500,voided_at:null,received_on:'2026-12-30'};
 const voided={...p,id:id(5),amount_cents:5000,voided_at:'2026-12-31T01:00:00.000Z'};
 const source={projects:[{id:project,account_id:account}],project_production:[plan],project_payment_records:[p,refund,voided]};
 const row=(kind,id,record)=>({kind,id,owner_id:account,record_json:JSON.stringify(record)});
 const destination={records:[row('projects',project,{id:project,account_id:account}),row('project_production',project,{...plan,updated_at:'2026-12-30T19:00:00-06:00'}),...source.project_payment_records.slice().reverse().map(r=>row('project_payment_records',r.id,r))]};
 return {source,destination};
}
test('complete matching rows, stable account ids, voids, refunds and equivalent timestamps compare deterministically',()=>{
 const {source,destination}=fixture(),out=compare(source,destination);assert.match(out.source_digest,/^[0-9a-f]{64}$/);assert.equal(out.payment_rows,3);
 source.project_payment_records.reverse();destination.records.reverse();assert.deepEqual(compare(source,destination),out);
});
test('same counts or net amount do not conceal a changed stage, reference, method, receipt, or void',()=>{
 for(const change of [r=>{r.stage='ready';},r=>{r.payment_note=null;},r=>{r.total_cents='50000';},r=>{delete r.updated_at;}]){
  const {source,destination}=fixture(),item=destination.records.find(r=>r.kind==='project_production');const row=JSON.parse(item.record_json);change(row);item.record_json=JSON.stringify(row);assert.throws(()=>compare(source,destination));
 }
 for(const change of [r=>{r.id=id(8);},r=>{r.voided_at='2026-12-31T00:00:00Z';},r=>{r.received_on='2026-12-29';},r=>{r.method='cash';}]){
  const {source,destination}=fixture(),item=destination.records.find(r=>r.id===id(3));const row=JSON.parse(item.record_json);change(row);item.record_json=JSON.stringify(row);assert.throws(()=>compare(source,destination));
 }
});
test('missing or duplicate rows, cross-account map, or unexpected native payment are rejected',()=>{
 for(const change of [d=>d.records.pop(),d=>d.records.push(d.records[0]),d=>{d.records[0].owner_id=id(9);},d=>{d.records[0].record_json='{}';},d=>{d.records.push({...d.records[2],id:id(10)});}]){const {source,destination}=fixture();change(destination);assert.throws(()=>compare(source,destination));}
});
