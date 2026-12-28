const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('../project-production-core.js'),weather=require('../studio-weather-data.js');
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const day='2026-12-29',now=new Date('2026-12-28T17:00:00Z');
const p=(n,extra={})=>({id:id(n),name:'Client '+n,service:'Photography',event_type:'Portrait',event_date:day,status:'approved',signed_at:'2026-12-27',...extra});
const appt=(n,extra={})=>({id:id(100+n),project_id:id(n),status:'confirmed',date:day,time:'11:30:00',timezone:'America/Chicago',location:'Amarillo, TX',starts_at:'2026-12-29T17:30:00Z',...extra});
const data={
 projects:[p(1),p(2,{name:'Tentative client',signed_at:null}),p(3,{name:'Cancelled client',status:'cancelled'}),p(4,{name:'Rebooked client'}),p(5,{name:'Editing client',event_date:'2026-12-20'}),p(6,{name:'Range request',event_date:'2026-12-27',event_date_end:'2026-12-30'}),p(7,{name:'Completed client'})],
 appointments:[appt(1),appt(3),appt(4,{date:'2027-02-01',starts_at:'2027-02-01T17:30:00Z'}),appt(7,{status:'completed'})],
 project_production:[{project_id:id(1),stage:'booked',total_cents:30000,deposit_cents:10000,deposit_due:day,balance_due:'2026-12-30',delivery_due:'2027-01-15'},{project_id:id(5),stage:'editing',total_cents:20000,deposit_cents:10000,balance_due:day,delivery_due:day}],
 project_payment_records:[{id:id(201),project_id:id(1),kind:'payment',amount_cents:10000,voided_at:null},{id:id(202),project_id:id(1),kind:'refund',amount_cents:2500,voided_at:null},{id:id(203),project_id:id(1),kind:'payment',amount_cents:50000,voided_at:'2026-12-28'},{id:id(204),project_id:id(5),kind:'payment',amount_cents:20000,voided_at:null}],
 studio_service_requests:[{id:id(301),project_id:id(1),status:'pending'}]
};
let fail=new Set(),mutations=0,readCalls=[];
function query(table){
 let filters=[],offset=0,limit=Infinity;
 const q={select(){readCalls.push(table);return q;},gte(k,v){filters.push(r=>r[k]!=null&&r[k]>=v);return q;},lte(k,v){filters.push(r=>r[k]!=null&&r[k]<=v);return q;},lt(k,v){filters.push(r=>r[k]!=null&&r[k]<v);return q;},in(k,v){filters.push(r=>v.includes(r[k]));return q;},order(){return q;},range(a,b){offset=a;limit=b-a+1;return q;},then(resolve){resolve(fail.has(table)?{error:{message:'test error'}}:{data:data[table].filter(r=>filters.every(f=>f(r))).slice(offset,offset+limit)});},insert(){mutations++;throw Error('unexpected write');},update(){mutations++;throw Error('unexpected write');},delete(){mutations++;throw Error('unexpected write');}};
 return q;
}
const db={from:query};
const saved={fetchedAt:'2026-12-28T16:00:00Z',periods:[{startTime:'2026-12-29T12:00:00-06:00',isDaytime:true,temperature:55,temperatureUnit:'F',shortForecast:'Sunny',probabilityOfPrecipitation:{value:10}}],hours:[]};
const window={MonseProductionCore:core,MonseWeatherData:weather,MonseDesktopWorkspace:{snapshot:()=>({tasks:[{title:'Typography assignment',category:'School',due:day,done:false},{title:'Already done',category:'Personal',due:day,done:true}]})}};
const sessionStorage={getItem:()=>JSON.stringify(saved)};
let ctx=vm.createContext({window,sessionStorage,Intl,Date,console});
vm.runInContext(fs.readFileSync('ace-autopilot.js','utf8'),ctx);
const ace=window.MonseAceAutopilot;
(async()=>{
 for(const command of ["Prepare me for tomorrow's photoshoot","ACE, prepare my next shoot","Plan my next 7 days","prepárame para mañana","planifica mi semana"])assert.equal(ace.matches(command),true,command);
 assert.equal(ace.matches('Write a professional reply to a client'),false);
 const result=await ace.answer(db,"Prepare me for tomorrow's photoshoot",now);
 assert.match(result.text,/Confirmed appointment: Tue, Dec 29 · 11:30 AM/);
 assert.match(result.text,/Verified deposit remaining: \$25.00/);
 assert.match(result.text,/Recorded outstanding balance: \$225.00/);
 assert.match(result.text,/1 pending booking change/);
 assert.match(result.text,/Amarillo daily forecast.*Sunny/);
 assert.match(result.text,/Tentative client/);
 assert.match(result.text,/Range request/);
 assert.match(result.text,/Typography assignment/);
 assert.doesNotMatch(result.text,/Cancelled client|Rebooked client|Completed client|Already done|Confirmation draft/);
 assert(result.actions.some(x=>x.href.includes(id(1))));
 const week=await ace.answer(db,'Plan my next 7 days',now);
 assert.match(week.text,/Delivery deadline — Editing client/);
 assert.match(week.text,/Deposit due · \$25.00/);
 assert.match(week.text,/Final balance deadline · \$225.00/);
 assert.doesNotMatch(week.text,/Final balance deadline.*Editing client/); // fully paid
 assert.match(week.text,/Typography assignment/);
 assert.doesNotMatch(week.text,/Cancelled client|Rebooked client|Completed client/);
 data.studio_service_requests=[];data.project_payment_records[1].voided_at='2026-12-28';
 const ready=await ace.answer(db,'Prepare my next shoot',now);
 assert.match(ready.text,/Confirmation draft — review before sending/);
 data.appointments[0].location='Lubbock, TX';data.projects[0].event_location='Lubbock, TX';
 const outside=await ace.answer(db,'Prepare my next shoot',now);
 assert.match(outside.text,/Location-specific weather not verified/);assert.doesNotMatch(outside.text,/Amarillo daily forecast/);
 fail.add('project_payment_records');
 const incomplete=await ace.answer(db,'Prepare my next shoot',now);
 assert.match(incomplete.text,/Verified payment status unavailable/);assert.doesNotMatch(incomplete.text,/No outstanding balance|Confirmation draft/);
 const weekFail=await ace.answer(db,'Plan my week',now);
 assert.match(weekFail.text,/deadlines could not be fully verified/);assert.match(weekFail.text,/Confirmed: Client 1/);
 fail.add('appointments');await assert.rejects(ace.answer(db,'Prepare my next shoot',now));assert.equal(mutations,0);
 console.log('PASS: command matching, confirmed vs tentative/cancelled/completed/rebooked dates, deposit/refund/voided-record arithmetic, verified forecast boundary, task/deadline integration, drafts restricted to readiness, partial failure, read-only queries.');
})().catch(e=>{console.error(e);process.exitCode=1;});
