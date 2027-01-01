const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

const script=readFileSync(require.resolve('../studio-workflow.js'),'utf8');
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date());
function node(tag,text=''){
 return {tag, own:text, children:[], hidden:false,
  append(...items){this.children.push(...items);},
  replaceChildren(...items){this.children=items;},
  set textContent(text){this.own=String(text);this.children=[];},
  get textContent(){return [this.own,...this.children.map(c=>c.textContent)].filter(Boolean).join(' ');}
 };
}
function setup({failed=[],owner=true,empty=false,hold=null}={}){
 const workspace=node('main'),host=node('section'),queries=[],events=[];
 let onMutation;
 const rows=empty?{}:{
  projects:[{id:'test-project',name:'Demo shoot',status:'approved',event_date:day}],
  project_production:[{project_id:'test-project',stage:'booked',total_cents:10000,deposit_cents:5000,deposit_due:day}],
  project_payment_records:[{project_id:'test-project',kind:'payment',amount_cents:3000,received_on:day}],
  appointments:[{project_id:'test-project',status:'confirmed',date:day}],
  studio_service_requests:[{id:'test-request',project_id:'test-project',status:'pending',created_at:day,date_start:day}]
 };
 const s={auth:{getUser:async()=>({data:{user:{id:'test-owner',email_confirmed_at:day}}})},from(table){
  queries.push(table);
  return {select(){return this;},eq(){return this;},order(){return this;},
   maybeSingle:async()=>({data:owner?{user_id:'test-owner'}:null}),
   range:async()=>{if(table===hold?.table)await hold.wait;return failed.includes(table)?{error:{message:'DO NOT DISPLAY provider detail'}}:{data:rows[table]||[]};}};
 }};
 const window={MonseAPI:{deliveryClient:async()=>s},dispatchEvent:e=>events.push(e.type)};
 runInNewContext(script,{window,document:{getElementById:id=>id==='workspace'?workspace:id==='workflowStudio'?host:null,createElement:tag=>node(tag)},Event,MutationObserver:class{constructor(cb){onMutation=cb;}observe(){}}});
 return {host,queries,events,workflow:window.MonseWorkflow,hide(){workspace.hidden=true;onMutation();}};
}
test('payment source failure keeps verified changes and appointment counts without inventing a balance',async()=>{
 const s=setup({failed:['project_payment_records']});await s.workflow.refreshStudio();
 assert.equal(s.workflow.briefing().pending,1);
 assert.equal(s.workflow.briefing().confirmedToday,1);
 assert.equal(s.workflow.briefing().due,null);
 assert.match(s.host.textContent,/Open client balances Unavailable/);
 assert.match(s.host.textContent,/Pending client changes · 1/);
 assert.doesNotMatch(s.host.textContent,/Copy payment reminder|DO NOT DISPLAY|No open verified balances recorded/);
});
test('request and appointment failures keep real receipt math but hide unverified dates',async()=>{
 const s=setup({failed:['studio_service_requests','appointments']});await s.workflow.refreshStudio();
 assert.equal(s.workflow.briefing().pending,null);
 assert.equal(s.workflow.briefing().confirmedToday,null);
 assert.equal(s.workflow.briefing().due,1);
 assert.match(s.host.textContent,/Month-to-date net receipts \$30\.00/);
 assert.match(s.host.textContent,/Open client balances \$70\.00/);
 assert.match(s.host.textContent,/Requested and confirmed dates couldn’t be checked/);
 assert.doesNotMatch(s.host.textContent,/Tentative · not reserved/);
});
test('verified empty is distinct from unavailable; non-owners do not query inbox records',async()=>{
 const s=setup({empty:true});await s.workflow.refreshStudio();
 assert.match(s.host.textContent,/No pending change requests/);
 assert.match(s.host.textContent,/No open verified balances recorded/);
 assert.equal(s.workflow.briefing().due,0);
 const denied=setup({owner:false});await denied.workflow.refreshStudio();
 assert.deepEqual(denied.queries,['studio_admins']);
 assert.equal(denied.workflow.briefing(),null);
 assert.doesNotMatch(denied.host.textContent,/Demo shoot/);
});
test('sign-out clears prior and in-flight records',async()=>{
 let release; const wait=new Promise(r=>{release=r;});
 const s=setup({hold:{table:'projects',wait}});
 const pending=s.workflow.refreshStudio();
 while(!s.queries.includes('projects'))await new Promise(setImmediate);
 s.hide();release();await pending;
 assert.equal(s.host.hidden,true);assert.equal(s.host.textContent,'');
 assert.equal(s.workflow.briefing(),null);
 assert.deepEqual(s.events,[]);
});
