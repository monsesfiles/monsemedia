import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import core from '../../client-experience.js';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const row={id:'test-project',event_type:'Graduation',status:'signed',signed_at:'2026-12-22'};
test('Project selection prioritizes upcoming, then requests, then history; de-duplicates records',()=>{
  assert.deepEqual(core.projectList({upcoming:[row],requests:[{id:'request'}],past:[{...row,status:'delivered'},{id:'past'}]}).map(p=>p.id),[row.id,'request','past']);
  assert.equal(core.projectList({upcoming:[row],past:[{...row,status:'delivered'}]})[0].status,'signed');
});
test('No tracking means no fabricated payment completion or gallery release',()=>{
  const p={...row,published:true,fileCount:2};
  assert.equal(core.describe(p,undefined).gallery,false);
  assert.equal(core.describe(p,undefined).steps.find(s=>s.key==='deposit').state,'waiting');
  assert.equal(core.describe(p,{remaining:100,depositStatus:'satisfied'}).gallery,false);
  assert.equal(core.describe(p,{remaining:0,depositStatus:'satisfied'}).gallery,true);
  assert.equal(core.describe({...p,signed_at:null},{remaining:0}).gallery,false);
  assert.equal(core.describe({...p,fileCount:0,status:"delivered"},{remaining:0}).next,"progress");
});
test('Booking is only confirmed by the appointment; payment, contract and cancellation remain distinct',()=>{
  const approved={id:'project',status:'approved',contract_text:'Agreement',event_date:'2027-01-16'};
  assert.equal(core.describe(approved,{kind:'deposit',amount:7500,paymentAvailable:true}).next,'contract');
  assert.equal(core.describe({...row,event_date:'2027-01-16'},{}).next,'progress');
  assert.equal(core.describe(row,{kind:'deposit',amount:7500,paymentAvailable:true}).next,'deposit');
  assert.equal(core.describe({...row,appointment:{status:'confirmed'}},{remaining:22500,depositStatus:'satisfied',paymentAvailable:true}).next,'session');
  assert.equal(core.describe({...row,status:'cancelled',published:true},{remaining:0}).gallery,false);
  assert.equal(core.describe({...row,appointment:{status:'cancelled'}},{remaining:22500,paymentAvailable:true}).next,'cancelled');
});
test('Existing verified data source and protected account/guest gallery wrappers remain in place',()=>{
  const html=read('dashboard.html'),script=read('dashboard.js'),prod=read('project-production-ui.js');
  assert.match(html,/id="dashboardWorkspace" hidden/);
  for(const id of ['dashboardLogout','upcomingSessions','bookingRequests','clientAgreementList','productionClientList','directDeliveryList','clientEditRequests','clientNotificationInbox','saveDashboardReminders'])
    assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(script,/data\?\.profile\?\.id !==\s*session\.profile\.id/);
  assert.match(script,/show\("dashboardWorkspace", true\);\s*window\.MonseClientExperience\?\.mount\(data\)/);
  assert.match(prod,/user\.id!==data\.profile\.id/);
  assert.match(prod,/\.eq\('client_visible',true\)/);
  assert.match(prod,/tracking\.push\(\{id:String\(id\)/);
  assert.match(read('private-gallery.html'),/id="guestActions" hidden/);
  assert.doesNotMatch(read('client-experience.js'),/\bfetch\(|localStorage|sessionStorage/);
});
test('Overview mounts only after authentication, uses verified amount, supports switching and clears private state on lock',()=>{
  class Element extends EventTarget{
    constructor(){super();this.hidden=false;this.textContent='';this.children=[];this.dataset={};this.attributes={};}
    setAttribute(k,v){this.attributes[k]=v;}
    removeAttribute(k){delete this.attributes[k];}
    replaceChildren(...v){this.children=v;this.options=v;this.textContent='';}
    append(...v){this.children.push(...v);}
    contains(el){return this.children.includes(el);}
    prepend(el){
      if(el.parentElement)el.parentElement.children=el.parentElement.children.filter(c=>c!==el);
      el.parentElement=this;this.children.unshift(el);
    }
    querySelector(){return null;}
  }
  const nodes={};const get=id=>nodes[id]??(nodes[id]=new Element());
  const document={documentElement:{lang:'en'},body:{dataset:{}},getElementById:get,createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener:(type,fn)=>{if(type==='DOMContentLoaded')fn();}};
  const media=new EventTarget();media.matches=true;
  const events={};const ctx=vm.createContext({document,Intl,Date,matchMedia:()=>media,location:{hash:''},addEventListener:(type,fn)=>{events[type]=fn;},requestAnimationFrame:()=>{},scrollTo:()=>{}});
  get('dashboardWorkspace').hidden=true;get('journeyOverview').hidden=true;
  vm.runInContext(read('client-experience.js'),ctx);
  const ui=ctx.MonseClientExperience;
  const data={authenticated:true,profile:{id:'fake'},upcoming:[{...row,appointment:{status:'confirmed',date:'2027-01-16',time:'15:00'}}],requests:[{id:'second',event_type:'Family',status:'pending'}],past:[],capabilities:{sessionDetails:true}};
  ui.mount(data);assert.equal(get('journeyOverview').hidden,true);
  get('dashboardWorkspace').hidden=false;ui.mount(data);
  assert.equal(get('journeyPriority').parentElement,get('journeyPriorityMobile'));
  assert.equal(get('journeyPriorityMobile').hidden,false);
  media.matches=false;media.dispatchEvent(new Event('change'));
  assert.equal(get('journeyPriority').parentElement,get('journeyOverview'));
  assert.equal(get('journeyPriorityMobile').hidden,true);
  media.matches=true;media.dispatchEvent(new Event('change'));
  assert.equal(get('journeyPriority').parentElement,get('journeyPriorityMobile'));
  assert.equal(get('journeyNextHeading').textContent,'Your session is confirmed.');
  assert.equal(get('journeyBalanceValue').textContent,'Not confirmed');
  ui.setTracking([{id:'test-project',remaining:22500,depositStatus:'satisfied'},{id:'unrelated',remaining:999999}],'ready');
  assert.equal(get('journeyBalanceValue').textContent,'$225.00');
  get('journeyProjectSelect').value='second';get('journeyProjectSelect').dispatchEvent(new Event('change'));
  assert.equal(get('journeyNextHeading').textContent,'Waiting for Monsé to review your request.');
  assert.equal(get('journeyBalanceValue').textContent,'Not confirmed');
  document.documentElement.lang='es';events['monse-language-change']();
  assert.equal(get('journeyNextHeading').textContent,'Esperando que Monsé revise tu solicitud.');
  get('dashboardWorkspace').dispatchEvent(new Event('monse-dashboard-lock'));
  assert.equal(get('journeyOverview').hidden,true);
  assert.equal(get('journeyProjectSelect').children.length,0);
  assert.equal(get('journeyPriorityMobile').hidden,true);
  assert.equal(get('journeyPriority').parentElement,get('journeyOverview'));
  assert.equal(get('journeyBalanceValue').textContent,'');
  ui.setTracking([{id:'test-project',remaining:22500}],'ready');
  assert.equal(get('journeyBalanceValue').textContent,'');
});
