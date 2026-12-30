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
