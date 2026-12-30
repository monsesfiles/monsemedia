/* Offline comparison only. Never writes to either database or prints record values. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const planFields = {
  project_id:'uuid', stage:'text', total_cents:'cents?', deposit_cents:'cents?',
  delivery_due:'date?', client_visible:'bool', updated_at:'time', payment_method:'text?',
  payment_url:'text?', payment_note:'text?', payment_options:'json?', deposit_due:'date?',
  balance_due:'date?', guest_payments_visible:'bool'
};
const paymentFields = {
  id:'uuid', project_id:'uuid', kind:'text', amount_cents:'cents', method:'text',
  received_on:'date', recorded_at:'time', voided_at:'time?'
};
const tables = {project_production:planFields,project_payment_records:paymentFields};
const idFor = {project_production:'project_id',project_payment_records:'id'};
const matchingUUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const dictionary = v => !!v && typeof v==='object' && !Array.isArray(v);
const mismatch = reason => {throw new Error(reason);};

function dateOnly(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))return false;
 const d=new Date(value+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
function normalizeTime(value){
 if(typeof value!=='string')mismatch('INVALID_TIMESTAMP');
 const m=value.match(/^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::?\d\d)?)$/i);
 if(!m||!dateOnly(m[1])||!/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(m[2]))mismatch('INVALID_TIMESTAMP');
 let zone=m[4].toUpperCase();if(zone!=='Z'&&zone.length===3)zone+=':00';
 const d=new Date(m[1]+'T'+m[2]+zone);
 if(!Number.isFinite(d.getTime()))mismatch('INVALID_TIMESTAMP');
 return d.toISOString().slice(0,19)+'.'+(m[3]||'').padEnd(6,'0')+'Z';
}
function sortJSON(value){
 if(Array.isArray(value))return value.map(sortJSON);
 if(dictionary(value))return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sortJSON(value[k])]));
 if(value===null||typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value))))return value;
 mismatch('INVALID_JSON_VALUE');
}
const canon=v=>JSON.stringify(sortJSON(v));
function valueOf(value,type){
 if(type.endsWith('?'))return value===null?null:valueOf(value,type.slice(0,-1));
 switch(type){
  case 'uuid':if(typeof value==='string'&&matchingUUID.test(value))return value.toLowerCase();break;
  case 'text':if(typeof value==='string')return value;break;
  case 'bool':if(typeof value==='boolean')return value;break;
  case 'cents':if(Number.isSafeInteger(value)&&value>=0)return value;break;
  case 'date':if(dateOnly(value))return value;break;
  case 'time':return normalizeTime(value);
  case 'json':return sortJSON(value);
 }
 mismatch('INVALID_FIELD_TYPE');
}
function cleaned(row,fields){
 if(!dictionary(row)||Object.keys(row).length!==Object.keys(fields).length||Object.keys(fields).some(k=>!Object.hasOwn(row,k)))mismatch('FIELD_SET_MISMATCH');
 return Object.fromEntries(Object.entries(fields).map(([k,type])=>[k,valueOf(row[k],type)]));
}
function rowsFor(snapshot,table,cloudflare){
 const rows=snapshot?.[table];
 if(!Array.isArray(rows))mismatch('INCOMPLETE_SNAPSHOT');
 const out=new Map(), field=idFor[table];
 for(const input of rows){
  let row=input;
  if(cloudflare){
   if(!dictionary(input)||typeof input.record_json!=='string')mismatch('INVALID_CLOUDFLARE_ROW');
   try{row=JSON.parse(input.record_json);}catch{mismatch('INVALID_CLOUDFLARE_ROW');}
   if(valueOf(input.id,'uuid')!==valueOf(row?.[field],'uuid'))mismatch('RECORD_KEY_MISMATCH');
  }
  row=cleaned(row,tables[table]);
  if(table==='project_payment_records'&&(!['payment','refund'].includes(row.kind)||row.amount_cents<=0))mismatch('INVALID_PAYMENT');
  if(out.has(row[field]))mismatch('DUPLICATE_KEY');
  out.set(row[field],row);
 }
 return out;
}
function verifyProjectLinks(source,dest,approved,ids){
 if(!Array.isArray(source?.projects)||!Array.isArray(dest?.projects)||!Array.isArray(approved))mismatch('INCOMPLETE_PROJECT_MAPPING');
 const index=(rows,k)=>{const m=new Map();for(const row of rows){
  if(!dictionary(row)||!Object.hasOwn(row,k))mismatch('INCOMPLETE_PROJECT_MAPPING');
  const id=valueOf(row.id,'uuid');
  if(m.has(id))mismatch('DUPLICATE_PROJECT_MAPPING');
  m.set(id,valueOf(row[k],'uuid?'));
 }return m;};
 const before=index(source.projects,'account_id'),after=index(dest.projects,'owner_id');
 const ok=new Map();
 for(const row of approved){
  if(!dictionary(row)||!Object.hasOwn(row,'legacyAccount')||!Object.hasOwn(row,'cloudflareOwner'))mismatch('UNVERIFIED_PROJECT_LINK');
  const id=valueOf(row.project,'uuid');
  if(!ids.has(id)||ok.has(id))mismatch('UNVERIFIED_PROJECT_LINK');
  ok.set(id,[valueOf(row.legacyAccount,'uuid?'),valueOf(row.cloudflareOwner,'uuid?')]);
 }
 const verified=[];
 for(const id of [...ids].sort()){
  if(!before.has(id)||!after.has(id))mismatch('UNMAPPED_PROJECT');
  const prior=before.get(id),now=after.get(id),expected=ok.get(id);
  if(!(prior===null&&now===null&&!expected)&&(!expected||expected[0]!==prior||expected[1]!==now))mismatch('UNVERIFIED_PROJECT_LINK');
  verified.push({id,account_id:prior,owner_id:now});
 }
 return verified;
}
export function comparePaymentSnapshots(source,destination,approvedMappings,{requireFences=true}={}){
 const observed=requireFences?normalizeTime(source?.observedAt):null;
 if(requireFences){
  const actual=source?.fences;
  if(!Array.isArray(actual)||canon(actual.map(x=>[x.table,x.enabled]).sort())!==canon(Object.keys(tables).sort().map(table=>[table,'A'])))mismatch('FENCES_NOT_VERIFIED');
 }
 const left={},ids=new Set(),net=new Map(),counts={};
 for(const table of Object.keys(tables)){
  const a=rowsFor(source,table,false),b=rowsFor(destination,table,true);
  if(a.size!==b.size)mismatch('ROW_COUNT_MISMATCH');
  counts[table]=a.size;
  left[table]=[];
  for(const id of [...a.keys()].sort()){
   const row=a.get(id);if(!b.has(id)||canon(row)!==canon(b.get(id)))mismatch('ROW_VALUE_MISMATCH');
   ids.add(row.project_id);left[table].push(row);
   if(table==='project_payment_records'&&!row.voided_at){
    const v=(net.get(row.project_id)??0)+(row.kind==='refund'?-row.amount_cents:row.amount_cents);
    if(!Number.isSafeInteger(v))mismatch('INVALID_NET_PAYMENT');
    net.set(row.project_id,v);
   }
  }
 }
 const projects=verifyProjectLinks(source,destination,approvedMappings,ids);
 const digest=requireFences?createHash('sha256').update(canon({...left,projects})).digest('hex'):null;
 return {matched:true,mode:requireFences?'fenced comparison':'read-only preflight',counts,observedAt:observed,digest};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const args=process.argv.slice(2),preflight=args[0]==='--preflight';
  if(preflight)args.shift();
  if(args.length!==3)mismatch('USAGE: [--preflight] source.json destination.json approved-mappings.json');
  const [pg,d1,map]=args.map(file=>{try{return JSON.parse(readFileSync(file,'utf8'));}catch{mismatch('INPUT_NOT_READABLE');}});
  process.stdout.write(JSON.stringify(comparePaymentSnapshots(pg,d1,map,{requireFences:!preflight}))+'\n');
 }catch(err){process.stderr.write(String(err.message&&/^[A-Z_]+$|^USAGE:/.test(err.message)?err.message:'INVALID_SNAPSHOT')+'\n');process.exitCode=1;}
}
