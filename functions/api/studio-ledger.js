import {paymentCutoverVerified,projectLedgerWritable,isNativeLedgerProject} from '../../cloudflare/payment-cutover.js';
import {ownerSession} from '../../cloudflare/studio-auth.js';

const origin='https://monsemedia.pages.dev';
const stages=['inquiry','quoted','deposit_pending','booked','captured','editing','review','ready','delivered','cancelled'];
const methods=['cash','check','cash_app','paypal','zelle','chime','onepay','card','other'];
const allowedMethods=new Set(methods.filter(m=>m!=='card'));
const officialLinks={
 cash_app:/^https:\/\/cash[.]app\/[$][A-Za-z0-9_]+\/?$/,
 paypal:/^https:\/\/(?:paypal[.]me|www[.]paypal[.]com|paypal[.]com)\/[A-Za-z0-9/_-]+\/?$/,
 zelle:/^https:\/\/enroll[.]zellepay[.]com\/qr-codes\/?[?]data=[A-Za-z0-9%+_~.=-]+$/
};
const idOK=x=>typeof x==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const amountOK=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(status,error)=>reply({error},status);
const now=()=>new Date().toISOString();
const central=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'});
const changed=x=>x.meta?.changes===1;
const planVer="COALESCE(json_extract(record_json,'$.ledger_revision'),json_extract(record_json,'$.updated_at'),'legacy')";
const record=e=>({one:(sql,...a)=>e.prepare(sql).bind(...a).first(),all:async(sql,...a)=>(await e.prepare(sql).bind(...a).all()).results,run:(sql,...a)=>e.prepare(sql).bind(...a).run()});
function paymentMessage(v){
 if(v===null)return null;
 if(typeof v!=='string'||v.length>500||v.includes('\u0000'))throw Error('Keep each set of payment instructions under 500 characters.');
 return v.trim()||null;
}
function paymentLink(m,v){
 if(v===null)return null;
 if(typeof v!=='string'||v.length>500||/[\s\u0000-\u001f\u007f]/.test(v)||!Object.hasOwn(officialLinks,m)||!officialLinks[m].test(v))throw Error('Only an official link for the selected Cash App, PayPal or Zelle method is allowed.');
 return v;
}
function paymentConfigChanges(input,previous,confirmed){
 if(!plain(input)||!Object.keys(input).length||Object.keys(input).some(key=>!['deposit_due','balance_due','recipient'].includes(key)))throw Error('Invalid payment settings.');
 const changes={};
 for(const key of ['deposit_due','balance_due'])if(Object.hasOwn(input,key)){
  if(input[key]!==null&&!dateOK(input[key]))throw Error('Enter a valid payment deadline.');
  changes[key]=input[key];
 }
 const dd=Object.hasOwn(changes,'deposit_due')?changes.deposit_due:previous.deposit_due;
 const bd=Object.hasOwn(changes,'balance_due')?changes.balance_due:previous.balance_due;
 if(Object.keys(changes).length&&dd&&bd&&bd<dd)throw Error('The balance deadline must be on or after the deposit deadline.');
 if(Object.hasOwn(input,'recipient')){
  if(confirmed!==true)throw Error('Confirm these are approved business payment details.');
  const a=input.recipient;
  if(!plain(a)||Object.keys(a).some(k=>!['method','url','note','alternates'].includes(k))||!(a.method===null||allowedMethods.has(a.method))||!Array.isArray(a.alternates)||a.alternates.length>7)throw Error('Choose a supported preferred method and up to seven alternatives.');
  const seen=new Set(a.method===null?[]:[a.method]);
  const alternates=a.alternates.map(x=>{
   if(!plain(x)||Object.keys(x).some(k=>!['method','url','note'].includes(k))||!allowedMethods.has(x.method)||seen.has(x.method))throw Error('Choose a different supported method for each option.');
   seen.add(x.method);
   const url=paymentLink(x.method,x.url??null),note=paymentMessage(x.note??null);
   if(!url&&!note)throw Error('Each additional method needs a provider link or recipient instructions.');
   return {method:x.method,url,note};
  });
  Object.assign(changes,{payment_method:a.method,payment_url:paymentLink(a.method,a.url??null),payment_note:paymentMessage(a.note??null),payment_options:alternates});
 }
 return changes;
}
async function body(r){
 if(!r.headers.get('Content-Type')?.startsWith('application/json'))return null;
 const q=r.body?.getReader();if(!q)return null;
 const parts=[];let n=0;
 try{
  while(true){const {done,value}=await q.read();if(done)break;n+=value.length;if(n>12000){await q.cancel();return null;}parts.push(value);}
  return JSON.parse(await new Blob(parts).text());
 }catch{return null;}finally{q.releaseLock();}
}
export async function onRequest({request:r,env:e}){
 try{
  const u=new URL(r.url);
  if(u.origin!==origin||r.headers.get('Sec-Fetch-Site')==='cross-site'||r.headers.get('Origin')!==origin)return error(403,'Invalid request origin.');
  if(r.method!=='POST')return error(405,'Method not allowed.');
  if(!await ownerSession(e,r))return error(401,'Sign in to Studio first.');
  if(!e.CLIENT_RECORDS_DB?.prepare)return error(503,'Cloudflare ledger is not available.');
  const d=await body(r);
  if(!plain(d))return error(400,'Invalid request.');
  const {one,all,run}=record(e.CLIENT_RECORDS_DB);
  if(!await one("SELECT batch FROM mm_client_migration WHERE state='verified' LIMIT 1"))return error(503,'Client records have not been verified.');
  const legacyVerified=await paymentCutoverVerified(e.CLIENT_RECORDS_DB);
  if(d.action==='list'){
   const rows=await all("SELECT id,owner_id,record_json,json_extract(record_json,'$.service') AS service,json_extract(record_json,'$.event_type') AS event_type,json_extract(record_json,'$.event_date') AS event_date,json_extract(record_json,'$.name') AS client FROM mm_records WHERE kind='projects' ORDER BY json_extract(record_json,'$.created_at') DESC LIMIT 250");
   return reply({ok:true,projects:rows.map(({record_json,...row})=>({...row,writable:projectLedgerWritable(e,JSON.parse(record_json),legacyVerified),native:isNativeLedgerProject(JSON.parse(record_json))})),writable:e.STUDIO_D1_LEDGER_WRITES==='true'&&legacyVerified,nativeWrites:e.STUDIO_D1_NATIVE_LEDGER_WRITES==='true'});
  }
  if(!idOK(d.project))return error(404,'Project unavailable.');
  const p=await one("SELECT id,owner_id,record_json FROM mm_records WHERE kind='projects' AND id=?",d.project);
  if(!p)return error(404,'Project unavailable.');
  const source=JSON.parse(p.record_json),native=isNativeLedgerProject(source),writable=projectLedgerWritable(e,source,legacyVerified);
  const plan=await one(`SELECT record_json,${planVer} AS revision FROM mm_records WHERE kind='project_production' AND id=?`,p.id);
  const match="kind='project_payment_records' AND json_extract(record_json,'$.project_id')=?";
  if(d.action==='read'){
   const rows=await all(`SELECT record_json FROM mm_records WHERE ${match} ORDER BY json_extract(record_json,'$.received_on') DESC, id LIMIT 1001`,p.id);
   if(rows.length>1000)return error(409,'This project needs a manual ledger review.');
   return reply({ok:true,plan:plan?JSON.parse(plan.record_json):null,revision:plan?.revision??null,writable,native,legacyVerified,payments:rows.map(x=>JSON.parse(x.record_json))});
  }
  if(['plan','payment-config','payment','void'].includes(d.action)&&!writable)return error(503,native?'Native payment changes are paused.':'Recovered payments are read-only until the old ledger is frozen and verified.');
  if(d.action==='payment-config'){
   if(!plan||d.revision!==plan.revision)return error(409,'Reload and save the project plan before editing payment settings.');
   const previous=JSON.parse(plan.record_json);
   let patch;try{patch=paymentConfigChanges(d.config,previous,d.confirm_recipient);}catch(e){return error(400,e.message);}
   const revision=crypto.randomUUID();
   const result=await run(`UPDATE mm_records SET record_json=? WHERE kind='project_production' AND id=? AND ${planVer}=?`,JSON.stringify({...previous,...patch,updated_at:now(),ledger_revision:revision}),p.id,d.revision);
   return changed(result)?reply({ok:true,revision}):error(409,'Project changed elsewhere. Reload before saving.');
  }
  if(d.action==='plan'){
   const b=d.plan;
   if(!plain(b)||d.revision!==(plan?.revision??null)||!stages.includes(b.stage)||
      !(b.total_cents===null||amountOK(b.total_cents))||
      !(b.deposit_cents===null||(amountOK(b.deposit_cents)&&b.total_cents!==null&&b.deposit_cents<=b.total_cents))||
      !(b.delivery_due===null||dateOK(b.delivery_due))||typeof b.client_visible!=='boolean')return error(409,'Reload and verify the project stage, quote, or deposit before saving.');
   const revision=crypto.randomUUID(),previous=plan?JSON.parse(plan.record_json):{};
   const value=JSON.stringify({...previous,project_id:p.id,stage:b.stage,total_cents:b.total_cents,deposit_cents:b.deposit_cents,delivery_due:b.delivery_due,client_visible:b.client_visible,updated_at:now(),ledger_revision:revision});
   const result=plan?await run(`UPDATE mm_records SET record_json=? WHERE kind='project_production' AND id=? AND ${planVer}=?`,value,p.id,d.revision):
    await run("INSERT INTO mm_records(kind,id,owner_id,record_json) SELECT 'project_production',id,owner_id,? FROM mm_records WHERE kind='projects' AND id=? AND COALESCE(json_extract(record_json,'$.status'),'')<>'cancelled' ON CONFLICT(kind,id) DO NOTHING",value,p.id);
   return changed(result)?reply({ok:true,revision}):error(409,'Project changed elsewhere. Reload before saving.');
  }
  if(d.action==='payment'){
   const b=d.payment;
   if(!plan)return error(409,'Save a production plan first.');
   if(!plain(b)||d.confirm!==true||!idOK(b.id)||!['payment','refund'].includes(b.kind)||!amountOK(b.amount_cents)||b.amount_cents===0||!methods.includes(b.method)||!dateOK(b.received_on)||b.received_on>central.format(new Date()))return error(400,'Verify the amount, payment method, and date.');
   const value={id:b.id,project_id:p.id,kind:b.kind,amount_cents:b.amount_cents,method:b.method,received_on:b.received_on,recorded_at:now(),voided_at:null};
   const result=await run(`INSERT INTO mm_records(kind,id,owner_id,record_json) SELECT 'project_payment_records',?,owner_id,? FROM mm_records WHERE kind='projects' AND id=? AND (SELECT count(*) FROM mm_records WHERE ${match})<1000 ON CONFLICT(kind,id) DO NOTHING`,b.id,JSON.stringify(value),p.id,p.id);
   if(changed(result))return reply({ok:true,replayed:false});
   const prior=await one(`SELECT record_json FROM mm_records WHERE ${match} AND id=?`,p.id,b.id);
   if(prior){const x=JSON.parse(prior.record_json);if(['kind','amount_cents','method','received_on'].every(k=>x[k]===value[k]))return reply({ok:true,replayed:true});}
   return error(409,'Payment was not added. Reload the ledger before retrying.');
  }
  if(d.action==='void'){
   if(d.confirm!==true||!idOK(d.id))return error(400,'Confirm the payment to void.');
   const result=await run(`UPDATE mm_records SET record_json=json_set(record_json,'$.voided_at',?) WHERE ${match} AND id=? AND json_extract(record_json,'$.voided_at') IS NULL`,now(),p.id,d.id);
   return changed(result)?reply({ok:true}):error(409,'That payment is unavailable or already voided.');
  }
  return error(404,'Unknown ledger action.');
 }catch{return error(503,'The Studio ledger could not be reached.');}
}
