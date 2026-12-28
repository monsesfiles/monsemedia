import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import C from '../../project-production-core.js';
const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');

test('only supported HTTPS recipient links are accepted',()=>{
 const urls=[['cash_app','https://cash.app/$ExampleBusiness'],['paypal','https://paypal.me/ExampleBusiness'],['zelle','https://enroll.zellepay.com/qr-codes/?data=EXAMPLE%3D']];
 for(const [m,u] of urls)assert.equal(C.paymentLink(m,u),u);
 for(const [m,u] of [['cash_app','https://cash.app.evil.example/$ExampleBusiness'],['cash_app','http://cash.app/$ExampleBusiness'],['paypal','https://paypal.me@evil.example/payment'],['cash_app','javascript:alert(1)'],['zelle','https://enroll.zellepay.com/qr-codes/?data=EXAMPLE&next=https://evil.example'],['chime','https://chime.com/example'],['onepay','https://onepay.com/example'],['cash','https://example.com']])assert.throws(()=>C.paymentLink(m,u));
 assert.equal(C.paymentLink('cash',''),null);
});
test('additional methods cannot duplicate preferred or one another and require useful details',()=>{
 const items=[{method:'paypal',url:'https://paypal.me/ExampleBusiness',note:''},{method:'chime',url:'',note:'Pay eligible business'}];
 const canonical=C.normalizePaymentOptions(items,'cash_app');
 assert.deepEqual(canonical,[{method:'paypal',url:'https://paypal.me/ExampleBusiness',note:null},{method:'chime',url:null,note:'Pay eligible business'}]);
 assert.throws(()=>C.normalizePaymentOptions(items,'paypal'));
 assert.throws(()=>C.normalizePaymentOptions([items[0],items[0]]));
 assert.throws(()=>C.normalizePaymentOptions([{method:'zelle'}]));
 assert.throws(()=>C.normalizePaymentOptions([{method:'card',note:'Unsupported'}]));
 assert.throws(()=>C.normalizePaymentOptions([{method:'cash',note:'x'.repeat(501)}]));
 assert.equal(C.paymentOptions({payment_method:'cash_app',payment_url:'https://cash.app/$ExampleBusiness',payment_options:canonical}).length,3);
 assert.equal(C.paymentOptions({payment_method:'paypal',payment_url:'javascript:alert(1)'})[0].url,null);
});
test('paid, cancelled, and unquoted projects do not display payment links',()=>{
 const plan={total_cents:10000,deposit_cents:3000,stage:'booked'};
 assert.equal(C.paymentAction(plan,[]).available,true);
 assert.equal(C.paymentAction(plan,[{kind:'payment',amount_cents:10000}]).available,false);
 assert.equal(C.paymentAction({...plan,stage:'cancelled'},[]).available,false);
 assert.equal(C.paymentAction({...plan,total_cents:null},[]).available,false);
});
test('vendored QR library encodes exact URLs locally; both pages include it',()=>{
 const context=vm.createContext({});
 vm.runInContext(read('vendor/qrcodegen.js'),context);
 const Q=context.qrcodegen.QrCode,code=Q.encodeText('https://cash.app/$ExampleBusiness',Q.Ecc.MEDIUM);
 assert.ok(code.size>=21&&code.size<=177);assert.equal(code.getModule(-1,0),false);assert.equal(code.getModule(0,0),true);
 const a=read('admin.html'),d=read('dashboard.html');
 for(const p of [a,d])assert.match(p,/vendor\/qrcodegen\.js/);
 assert.match(a,/id="productionPayAlternates"/);
 const ui=read('project-production-ui.js');
 assert.match(ui,/a\.href=option\.url/);assert.match(ui,/border=4/);
 assert.match(ui,/no-referrer/);assert.doesNotMatch(ui,/api\.qrserver\.com|chart\.googleapis\.com/);
});


test('actual Client Space renderer creates valid options and clears them when paid or signed out',async()=>{
 const elements={};
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.dataset={};this.className='';this.textContent='';this.classList={add:x=>this.className+=' '+x};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attributes[k]=v;}
  getContext(){return {fillStyle:'#fff',fillRect(){}};}
 }
 const doc={documentElement:{lang:'en'},createElement:t=>new Element(t),getElementById:id=>elements[id]||null};
 for(const id of ['productionClient','productionClientList','productionClientStatus','productionClientReload'])elements[id]=new Element('div');
 const plan={stage:'booked',total_cents:30000,deposit_cents:10000,client_visible:true,payment_method:'cash_app',payment_url:'https://cash.app/$ExampleBusiness',payment_options:[{method:'paypal',url:'https://paypal.me/ExampleBusiness',note:null},{method:'zelle',url:'https://enroll.zellepay.com/qr-codes/?data=EXAMPLE%3D',note:'Synthetic test recipient'},{method:'chime',url:null,note:'Synthetic instructions'}]};
 let records=[];
 const MonseAPI={deliveryClient:async()=>({auth:{getUser:async()=>({data:{user:{id:'synthetic',email_confirmed_at:'test'}}})},from(name){const q={select(){return q},eq(){return q},order(){return q},range(){return q},maybeSingle(){return q},then(resolve){resolve({data:name==='project_production'?plan:records,error:null});}};return q;}})};
 const context=vm.createContext({document:doc,MonseAPI});context.window=context;
 for(const file of ['vendor/qrcodegen.js','project-production-core.js','project-production-ui.js'])vm.runInContext(read(file),context);
 const data={profile:{id:'synthetic'},upcoming:[{id:'synthetic-project',service:'Portraits'}],requests:[],past:[]};
 const all=(e,fn)=>[...(fn(e)?[e]:[]),...e.children.flatMap(c=>all(c,fn))];
 const paymentLinks=()=>all(elements.productionClientList,e=>e.className==='production-pay-option').flatMap(option=>all(option,e=>e.tag==='a')).map(a=>a.href);
 await context.MonseProduction.loadClient(data);
 assert.equal(elements.productionClientStatus.textContent,'');
 assert.deepEqual(paymentLinks(),[plan.payment_url,plan.payment_options[0].url,plan.payment_options[1].url]);
 assert.equal(all(elements.productionClientList,e=>e.tag==='canvas').length,3);
 assert.equal(all(elements.productionClientList,e=>e.className==='production-pay-option').length,4);
 records=[{kind:'payment',amount_cents:30000,method:'cash_app',received_on:'2026-12-27',recorded_at:'2026-12-27T12:00:00Z'}];
 await context.MonseProduction.loadClient(data);
 assert.equal(elements.productionClientStatus.textContent,'');
 assert.deepEqual(paymentLinks(),[]);
 assert.equal(all(elements.productionClientList,e=>e.tag==='canvas').length,0);
 assert.ok(all(elements.productionClientList,e=>e.tag==='a').every(e=>e.href==='contact.html#contact'));
 assert.ok(all(elements.productionClientList,e=>e.textContent==='No remaining balance is recorded.').length);
 context.MonseProduction.resetClient();
 assert.equal(elements.productionClientList.children.length,0);
});
