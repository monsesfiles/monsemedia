import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
test('Studio Clients loads the real existing form script in order and native creation never calls legacy',async()=>{
 const h=source('admin-clients.html');assert.match(h,/studio-booking-authority\.js[^<]+defer><\/script><script src="studio-clients\.js[^<]+defer/);
 class El {
  constructor(){this.value='';this.hidden=false;this.disabled=false;this.children=[];this.classList={toggle(){}};}
  set value(v){this.v=String(v);}
  get value(){return this.v;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;if(nodes.length)this.value=nodes[0].value;}
  addEventListener(){}
  removeAttribute(){}
  scrollIntoView(){}
  focus(){}
  reset(){}
 }
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,new El());return nodes.get(id);};
 const document={getElementById:el,createElement:()=>new El()};
 const sent=[],window={MonseAPI:{deliveryClient(){assert.fail('native must never open the legacy client');}}};
 let mode='native',block=false,created;
 const fetch=async(url,cfg)=>{
  assert.equal(url,'/api/studio-bookings');
  if(cfg.method==='GET')return new Response(JSON.stringify({ok:true,mode}));
  const d=JSON.parse(cfg.body);sent.push(d);
  if(d.action==='create-service'){if(block)return new Response(JSON.stringify({error:'Native unavailable'}),{status:503});created={id:d.project,name:d.name,event_type:d.category,service:d.service,email:d.email,status:'pending'};}
  return new Response(JSON.stringify(d.action==='owner-list'?{ok:true,projects:created?[created]:[],contacts:[]}:{ok:true,id:created.id}));
 };
 const ctx={window,document,fetch,Response,crypto,Intl,URL,URLSearchParams,location:{href:'https://monsemedia.pages.dev/admin-clients.html',search:''},addEventListener(){}};
 vm.runInNewContext(source('studio-booking-authority.js'),ctx);
 vm.runInNewContext(source('studio-clients.js'),ctx);
 for(let i=0;i<8&&!el('scForm').onsubmit;i++)await new Promise(r=>setTimeout(r,0));
 assert.equal(typeof el('scForm').onsubmit,'function',el('scDeniedMessage').textContent);
 Object.entries({scName:'Fixture',scPhone:'+15005550111',scEmail:'fixture@example.test',scService:'Photography',scCategory:'Wedding',scDate:'',scOverride:'120',scDeposit:'20',scPaid:'40',scMethod:'cash',scReceived:'2020-01-01'}).forEach(([id,v])=>el(id).value=v);
 el('scConfirmPaid').checked=true;block=true;await el('scForm').onsubmit({preventDefault(){}});
 assert.match(el('scFormStatus').textContent,/Native unavailable/);
 block=false;await el('scForm').onsubmit({preventDefault(){}});
 const submissions=sent.filter(d=>d.action==='create-service');assert.equal(submissions.length,2);assert.equal(submissions[0].project,submissions[1].project);
 assert.equal(submissions[1].paid_cents,4000);assert.equal(submissions[1].payment_confirmed,true);
 assert.match(el('scFormStatus').textContent,/Service created/);
 mode='legacy';await assert.rejects(window.MonseStudioBookings.route(()=>{},()=>assert.fail('sticky native mode cannot fall back')),/paused/);
});

test('Studio Sessions page dispatches scheduling and cancellation only through native authority',async()=>{
 const html=source('studio-booking-controls.html');
 assert.match(html,/studio-booking-authority\.js[^<]+defer><\/script><script src="studio-booking-controls\.js[^<]+defer/);
 class El{
  constructor(){this.value='';this.options=[];this.classList={toggle(){}};this.hidden=true;}
  append(x){this.options.push(x);}
  replaceChildren(...x){this.options=x;this.value='';}
 }
 const m=new Map(),el=id=>{if(!m.has(id))m.set(id,new El());return m.get(id);};
 const form=el('bookingForm');form.elements=Object.fromEntries(['date','time','timezone','location'].map(k=>[k,new El()]));form.reset=()=>{for(const x of Object.values(form.elements))x.value='';};
 const id='abcd1234-0000-0000-0000-111111111111';
 let record={id,name:'Fixture',service:'Photography',status:'approved'},mode='native';
 const writes=[];
 const fetch=async(url,cfg)=>{
  assert.equal(url,'/api/studio-bookings');
  if(cfg.method==='GET')return new Response(JSON.stringify({ok:true,mode}));
  const d=JSON.parse(cfg.body);
  if(d.action==='owner-list')return new Response(JSON.stringify({ok:true,projects:[record]}));
  writes.push(d);
  if(d.action==='schedule')record.appointment={...d,status:'confirmed',revision:'revision-1'};
  if(d.action==='cancel-session')record.appointment.status='cancelled';
  return new Response(JSON.stringify({ok:true}));
 };
 const ctx={window:{},document:{getElementById:el,createElement:()=>new El()},fetch,Response,Intl,Date,Set,URLSearchParams,location:{search:'?project='+id},addEventListener(){},confirm:()=>true};
 vm.runInNewContext(source('studio-booking-authority.js'),ctx);
 vm.runInNewContext(source('studio-booking-controls.js'),ctx);
 const wait=async predicate=>{for(let i=0;i<50&&!predicate();i++)await new Promise(r=>setTimeout(r,1));assert.equal(predicate(),true);};
 await wait(()=>el('bookingProject').value===id);
 for(const [k,v] of Object.entries({date:'2035-06-05',time:'13:30',timezone:'America/Chicago',location:'Fixture studio'}))form.elements[k].value=v;
 form.onsubmit({preventDefault(){}});
 await wait(()=>el('bookingStatus').textContent==='Session confirmed. No notice was sent.');
 assert.equal(writes[0].starts_at,'2035-06-05T18:30:00.000Z');assert.equal(writes[0].expected_revision,null);
 mode='paused';
 el('bookingCancelSession').onclick();
 await wait(()=>/paused/.test(el('bookingStatus').textContent));
 assert.equal(writes.length,1);
 mode='native';
 el('bookingCancelSession').onclick();
 await wait(()=>el('bookingStatus').textContent==='Session cancelled. No notice was sent.');
 assert.equal(writes[1].expected_revision,'revision-1');
});
