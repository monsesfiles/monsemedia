/* Offline migration slice. Not imported by any request route or browser script.
 * The caller must enforce an independently verified Studio owner session, same-origin
 * mutation checks, and explicit rollout approval before executing the returned statement.
 */
const SERVICES=new Set(['Photography','Videography','Graphic Design','Website']);
const METHODS=new Set(['cash','check','cash_app','paypal','zelle','chime','onepay','other']);
const MAX_CENTS=100_000_000;
const FIELDS=new Set(['name','phone','email','service','category','date','scope','privateNote','totalCents','depositCents','paidCents','paymentConfirmed','paymentMethod','receivedOn']);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL=/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const PHONE=/^\+[1-9][0-9]{7,14}$/;
const VALID_TEXT=/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]*$/u;
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000')&&
 Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
function error(message){throw new TypeError(message);}
function bounded(value,max,label,required=false,multiline=false){
 if(value==null&&!required)return '';
 if(typeof value!=='string'||value.length>max||!VALID_TEXT.test(value)||(!multiline&&/[\r\n\t]/.test(value)))error('Check '+label+'.');
 const result=value.trim();
 if(required&&!result)error('Check '+label+'.');
 return result;
}
const cents=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const validId=v=>typeof v==='string'&&UUID.test(v);
const formatDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'});

/** Build a single, atomic insert. No reads, writes, access links, or automatic notifications. */
export function buildStudioIntakeInsert(input,server){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!FIELDS.has(k)))error('Check service details.');
 if(!validId(server?.projectId)||!(server?.now instanceof Date)||!Number.isFinite(server.now.getTime()))error('Invalid server intake context.');
 const at=server.now.toISOString(),today=formatDay.format(server.now),id=server.projectId;
 const name=bounded(input.name,120,'client name',true);
 const phone=bounded(input.phone,16,'phone number',true);
 const email=bounded(input.email,254,'email address').toLowerCase();
 if(!PHONE.test(phone)||(email&&!EMAIL.test(email)))error('Check the phone number and email address.');
 if(!SERVICES.has(input.service))error('Choose a valid service.');
 const eventType=bounded(input.category,100,'service category',true);
 const eventDate=input.date==null||input.date===''?null:input.date;
 if(eventDate!==null&&!validDate(eventDate))error('Check the preferred date.');
 const scope=bounded(input.scope,5000,'service scope',false,true);
 const note=bounded(input.privateNote,1000,'private note',false,true);
 const {totalCents,depositCents,paidCents}=input;
 if(!cents(totalCents,MAX_CENTS)||!cents(depositCents,totalCents)||!cents(paidCents,totalCents))error('Check the quote, deposit, and payment amounts.');
 const rows=[
  ['projects',id,{id,account_id:null,name,email,service:input.service,event_type:eventType,event_date:eventDate,
    message:scope,status:'pending',published:false,portfolio_permission:'pending',inquiry_origin:'studio',created_at:at,updated_at:at}],
  ['project_production',id,{project_id:id,stage:'quoted',total_cents:totalCents,deposit_cents:depositCents,client_visible:false,guest_payments_visible:false}],
  ['studio_service_contacts',id,{project_id:id,phone,private_note:note||null,token_hash:null,expires_at:null}]
 ];
 if(paidCents>0){
  if(input.paymentConfirmed!==true||!METHODS.has(input.paymentMethod)||!validDate(input.receivedOn)||input.receivedOn>today)
   error('Confirm the payment, method, and received date.');
  if(!validId(server.paymentId))error('Missing server payment identifier.');
  rows.push(['project_payment_records',server.paymentId,{id:server.paymentId,project_id:id,kind:'payment',amount_cents:paidCents,
   method:input.paymentMethod,received_on:input.receivedOn,recorded_at:at,voided_at:null}]);
 }
 return {
  projectId:id,
  sql:'INSERT INTO mm_records(kind,id,owner_id,record_json) VALUES '+rows.map(()=>'(?,?,NULL,?)').join(','),
  bindings:rows.flatMap(([kind,rowId,record])=>[kind,rowId,JSON.stringify(record)])
 };
}
