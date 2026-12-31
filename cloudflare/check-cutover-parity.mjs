import {createHash} from 'node:crypto';
import {readFileSync,statSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Operator-only, offline reconciliation. Nothing here connects or changes a database.
const kinds=['projects','project_production','project_payment_records','appointments','email_reminders'];
const tsFields=new Set(['created_at','updated_at','recorded_at','voided_at','starts_at','due_at','expires_at','claimed_at','sent_at','signed_at']);
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const digest=s=>createHash('sha256').update(s).digest('hex');
const fail=(code)=>{throw Error(code);};
const max=100000000;

function canonical(x,depth=0){
 if(depth>32)fail('snapshot_too_deep');
 if(!x||typeof x!=='object'){
  if(typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>Number.MAX_SAFE_INTEGER))fail('invalid_number');
  return x;
 }
 if(Array.isArray(x))return x.map(v=>canonical(v,depth+1));
 return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k],depth+1)]));
}
function normalize(record){
 const r={...record};
 for(const k of tsFields)if(r[k]!==undefined&&r[k]!==null){
  if(typeof r[k]!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(r[k])||!Number.isFinite(Date.parse(r[k]))||new Date(r[k].slice(0,10)+'T00:00:00Z').toISOString().slice(0,10)!==r[k].slice(0,10))fail('invalid_timestamp');
  // Date normalizes timezone but truncates beyond milliseconds; preserve those
  // microseconds so a differing PG revision timestamp is not hidden.
  const fractional=(r[k].match(/\.(\d{1,6})/)?.[1]||'').padEnd(6,'0');
  r[k]=new Date(r[k]).toISOString().slice(0,-1)+fractional.slice(3)+'Z';
 }
 return canonical(r);
}
function index(s){
 if(!object(s)||Object.keys(s).length!==kinds.length||!kinds.every(k=>Array.isArray(s[k])))fail('snapshot_shape');
 if(!s.projects.length)fail('empty_projects');
 const table={};
 for(const k of kinds){
  if(s[k].length>10000)fail('snapshot_limit');
  table[k]=new Map();
  for(const row of s[k]){
   if(!object(row)||!(uuid(row.id)||k==='email_reminders'&&typeof row.id==='string'&&/^[0-9]{1,18}$/.test(row.id))||!(row.owner_id===null||uuid(row.owner_id))||!object(row.record))fail('row_shape');
   const id=row.id.toLowerCase();
   if(table[k].has(id))fail('duplicate_id');
   if(k!=='project_production'&&(k==='email_reminders'?String(row.record.id)!==row.id:row.record.id!==row.id))fail('record_id_mismatch');
   table[k].set(id,{id:row.id,owner_id:row.owner_id,record:normalize(row.record)});
  }
 }
 const project=id=>typeof id==='string'?table.projects.get(id.toLowerCase()):null;
 const onePerProject=new Set(), reminderKeys=new Set(), net=new Map();
 for(const p of table.projects.values()){
  if(p.record.account_id!==p.owner_id)fail('project_owner_mismatch');
 }
 for(const [kind,map] of Object.entries(table)){
  if(kind==='projects')continue;
  for(const row of map.values()){
   const r=row.record;
   // Reminders reference an appointment rather than exposing the project.
   const appointment=kind==='email_reminders'&&uuid(r.appointment_id)?table.appointments.get(r.appointment_id.toLowerCase()):null;
   const linked=project(kind==='email_reminders'?appointment?.record.project_id:r.project_id);
   if(!linked||row.owner_id!==linked.owner_id)fail('unverified_relationship');
   if(kind==='project_production'){
    if(r.project_id!==row.id||!Object.hasOwn(r,'total_cents')||!(r.total_cents===null||Number.isInteger(r.total_cents)&&r.total_cents>=0&&r.total_cents<=max))fail('invalid_plan');
   }
   if(kind==='project_payment_records'){
    if(!table.project_production.has(r.project_id.toLowerCase())||!['payment','refund'].includes(r.kind)||!Number.isInteger(r.amount_cents)||r.amount_cents<1||r.amount_cents>max||!Object.hasOwn(r,'voided_at'))fail('invalid_payment');
    if(!r.voided_at)net.set(r.project_id,(net.get(r.project_id)||0)+(r.kind==='payment'?r.amount_cents:-r.amount_cents));
   }
   if(kind==='appointments'){
    if(onePerProject.has(r.project_id.toLowerCase()))fail('multiple_appointments');
    onePerProject.add(r.project_id.toLowerCase());
   }
   if(kind==='email_reminders'){
    if(!appointment||!['week','day','morning'].includes(r.kind)||!['pending','processing','sent','skipped','cancelled','unknown','failed'].includes(r.status)||r.appointment_revision===undefined||r.appointment_revision===null)fail('invalid_reminder');
    if(r.status==='processing')fail('inflight_reminder');
    const key=JSON.stringify([r.appointment_id,String(r.appointment_revision),r.kind]);
    if(reminderKeys.has(key))fail('duplicate_reminder');
    reminderKeys.add(key);
   }
  }
 }
 return {table,net};
}
export function compareCutoverSnapshots(source,destination){
 try{
  const a=index(source),b=index(destination),counts={},differences={},payload={};
  let equal=true;
  for(const k of kinds){
   const l=a.table[k],r=b.table[k];
   counts[k]={source:l.size,destination:r.size};
   const missing=[...l.keys()].filter(id=>!r.has(id)).length;
   const extra=[...r.keys()].filter(id=>!l.has(id)).length;
   const changed=[...l].filter(([id,row])=>r.has(id)&&JSON.stringify(row)!==JSON.stringify(r.get(id))).length;
   differences[k]={missing,extra,changed};if(missing||extra||changed)equal=false;
   payload[k]=[...l].sort(([i],[j])=>i.localeCompare(j)).map(([,row])=>row);
  }
  const netMatch=a.net.size===b.net.size&&[...a.net].every(([id,cents])=>b.net.get(id)===cents);
  return {ok:equal&&netMatch,counts,differences,netMatch,sourceDigest:equal&&netMatch?digest(JSON.stringify(payload)):null};
 }catch(e){
  const known=new Set(['empty_projects','snapshot_shape','snapshot_too_deep','snapshot_limit','invalid_number','invalid_timestamp','row_shape','duplicate_id','record_id_mismatch','project_owner_mismatch','unverified_relationship','invalid_plan','invalid_payment','multiple_appointments','invalid_reminder','inflight_reminder','duplicate_reminder']);
  return {ok:false,reason:known.has(e.message)?e.message:'unreadable_snapshot',sourceDigest:null};
 }
}
function localSnapshot(path){
 const s=statSync(path);
 if(!s.isFile()||s.size>8000000)fail('unreadable_snapshot');
 return JSON.parse(readFileSync(path,'utf8'));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv.length!==4){console.log(JSON.stringify({ok:false,reason:'expected_two_local_snapshots'}));process.exitCode=2;}
 else{
  let result;
  try{result=compareCutoverSnapshots(localSnapshot(process.argv[2]),localSnapshot(process.argv[3]));}
  catch{result={ok:false,reason:'unreadable_snapshot',sourceDigest:null};}
  console.log(JSON.stringify(result));if(!result.ok)process.exitCode=1;
 }
}
