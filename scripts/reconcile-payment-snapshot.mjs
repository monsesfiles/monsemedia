// Read-only offline payment cutover comparison. Never commit snapshot inputs.
// Snapshot shape:
//   source: {projects:[{id,account_id}], project_production:[<complete rows>],
//            project_payment_records:[<complete rows>]}
//   destination: {records:[{kind,id,owner_id,record_json}, ...]} (three kinds)
// Export the source in one consistent post-fence transaction, and stop D1
// ledger writes during comparison. This program cannot create a cutover marker.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const instant=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/;
const stages=new Set(['inquiry','quoted','deposit_pending','booked','captured','editing','review','ready','delivered','cancelled']);
const isId=x=>typeof x==='string'&&UUID.test(x);
const cents=x=>Number.isSafeInteger(x)&&x>=0;
function fail(code){throw Object.assign(new Error(code),{code});}
function mapRows(rows,key,code){
 if(!Array.isArray(rows))fail(code);
 const entries=new Map();
 for(const row of rows){
  if(!row||typeof row!=='object'||Array.isArray(row))fail(code);
  const id=key(row);
  if(!isId(id)||entries.has(id))fail(code);
  entries.set(id,row);
 }
 return entries;
}
function canonical(value,key=''){
 if(value===null||typeof value==='boolean'||typeof value==='string'){
  // Normalize only an explicit timezone-qualified timestamp with at most ms
  // precision. Preserve dates, free text and finer precision exactly.
  if(typeof value==='string'&&(/(?:_at|_until)$/.test(key))&&instant.test(value)&&Number.isFinite(Date.parse(value)))return new Date(value).toISOString();
  return value;
 }
 if(typeof value==='number'){if(!Number.isFinite(value)||Number.isInteger(value)&&!Number.isSafeInteger(value))fail('invalid-number');return value;}
 if(Array.isArray(value))return value.map(x=>canonical(x));
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k],k)]));
 fail('invalid-value');
}
function validatePlan(row,id){
 if(row.project_id!==id||!stages.has(row.stage)||
    !(row.total_cents===null||cents(row.total_cents))||
    !(row.deposit_cents===null||(cents(row.deposit_cents)&&row.total_cents!==null&&row.deposit_cents<=row.total_cents))||
    typeof row.client_visible!=='boolean')fail('invalid-production-row');
}
function validatePayment(row,id){
 if(row.id!==id||!isId(row.project_id)||!['payment','refund'].includes(row.kind)||
    !cents(row.amount_cents)||row.amount_cents===0||
    !(row.voided_at===null||typeof row.voided_at==='string'&&Number.isFinite(Date.parse(row.voided_at))))fail('invalid-payment-row');
}
const ordered=map=>[...map].sort(([a],[b])=>a<b?-1:a>b?1:0);
function exact(a,b,code){
 if(a.size!==b.size)fail(code+'-count');
 for(const [id,row] of a){
  if(!b.has(id)||JSON.stringify(canonical(row))!==JSON.stringify(canonical(b.get(id))))fail(code+'-mismatch');
 }
}
function totals(payments){
 const net=new Map();
 for(const row of payments.values()){
  if(row.voided_at!==null)continue;
  const curr=(net.get(row.project_id)||0)+(row.kind==='payment'?row.amount_cents:-row.amount_cents);
  if(!Number.isSafeInteger(curr))fail('unsafe-net-amount');
  net.set(row.project_id,curr);
 }
 return net;
}
export function reconcilePaymentSnapshot(source,destination){
 const srcProjects=mapRows(source?.projects,r=>r.id,'invalid-source-project-map');
 for(const [id,row] of srcProjects){
  if(row.account_id!==null&&!isId(row.account_id))fail('invalid-source-account-map');
 }
 const records=destination?.records;
 if(!Array.isArray(records)||records.some(r=>!r||!['projects','project_production','project_payment_records'].includes(r.kind)))fail('invalid-destination-records');
 const destRows=kind=>mapRows(records.filter(r=>r.kind===kind),r=>r.id,'invalid-destination-'+kind);
 const decode=row=>{try{const p=typeof row.record_json==='string'?JSON.parse(row.record_json):row.record_json;if(!p||typeof p!=='object'||Array.isArray(p))fail('invalid-destination-json');return p;}catch{fail('invalid-destination-json');}};
 const projects=destRows('projects');
 const planSrc=mapRows(source?.project_production,r=>r.project_id,'invalid-source-production');
 const paySrc=mapRows(source?.project_payment_records,r=>r.id,'invalid-source-payments');
 const planDst=new Map(),payDst=new Map();
 for(const [id,row] of destRows('project_production'))planDst.set(id,decode(row));
 for(const [id,row] of destRows('project_payment_records'))payDst.set(id,decode(row));
 const reference=new Set([...planSrc.keys(),...planDst.keys(),...[...paySrc.values(),...payDst.values()].map(x=>x.project_id)]);
 const mappings=[];
 for(const id of reference){
  const a=srcProjects.get(id),b=projects.get(id);
  if(!a||!b)fail('unmapped-project');
  const record=decode(b);
  if(record.id!==id||record.account_id!==a.account_id||b.owner_id!==a.account_id)fail('stable-account-map-mismatch');
  mappings.push([id,a.account_id]);
 }
 for(const m of [planSrc,planDst])for(const [id,row] of m)validatePlan(row,id);
 for(const m of [paySrc,payDst])for(const [id,row] of m)validatePayment(row,id);
 exact(planSrc,planDst,'production');exact(paySrc,payDst,'payments');
 const srcNet=totals(paySrc),destNet=totals(payDst);
 if(JSON.stringify(ordered(srcNet))!==JSON.stringify(ordered(destNet)))fail('net-amount-mismatch');
 const snapshot=canonical({projects:mappings.sort(([a],[b])=>a<b?-1:a>b?1:0),project_production:ordered(planSrc),project_payment_records:ordered(paySrc)});
 return {ok:true,projects:reference.size,production_rows:planSrc.size,payment_rows:paySrc.size,
  source_digest:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  if(process.argv.length!==4)fail('usage-source-json-destination-json');
  const source=JSON.parse(readFileSync(process.argv[2],'utf8')),destination=JSON.parse(readFileSync(process.argv[3],'utf8'));
  process.stdout.write(JSON.stringify(reconcilePaymentSnapshot(source,destination))+'\n');
 }catch(error){
  // Privacy: never print file paths, identifiers, row contents or raw errors.
  process.stderr.write(JSON.stringify({ok:false,reason:error?.code&&/^[a-z-]+$/.test(error.code)?error.code:'unreadable-or-invalid-snapshot'})+'\n');process.exitCode=1;
 }
}
