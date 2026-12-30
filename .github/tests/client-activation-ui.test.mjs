import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const html=read('client-access.html'),auth=read('auth.js'),source=read('client-records-ui.js');
const key='c'.repeat(64),code='e'.repeat(64);
function fixture({hash='',http=200,keyValue=key,delay=false}={}){
 const events={},windowEvents={},requests=[],copied=[],inputs={email:{value:'client@example.invalid'},code:{value:code}};
 const make=()=>({value:'',hidden:false,open:false,textContent:'',classList:{toggle(){}},attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]},focus(){this.focused=true}});
 inputs.code.focus=function(){this.focused=true;};
 const ids=Object.fromEntries(['activateClient','issuedAccessKey','newAccessKey','revealAccessKey','copyAccessKey','accessStepCode','accessStepKey','accessStatus','activationHelp','issuedAccessHeading'].map(x=>[x,make()]));
 const button={disabled:false},form=ids.activateClient;
 form.elements=inputs;
 form.reset=()=>{inputs.email.value='';inputs.code.value='';};
 form.querySelector=()=>button;
 form.addEventListener=(name,fn)=>{events[name]=fn;};
 ids.issuedAccessKey.hidden=true;
 let resolver;
 const fetch=async(url,params)=>{
  requests.push({url,payload:JSON.parse(params.body)});
  if(delay)await new Promise(r=>{resolver=r;});
  return {ok:http===200,status:http,json:async()=>http===200?{ok:true,accessKey:keyValue}:{error:'Synthetic error'}};
 };
 const adapters={document:{getElementById:id=>ids[id]},window:{addEventListener:(name,fn)=>windowEvents[name]=fn},location:{hash,reload(){}},
 navigator:{clipboard:{writeText:async v=>copied.push(v)}}, FormData:class{get(k){return inputs[k].value;}},fetch};
 runInNewContext(source,adapters);
 const submit=()=>events.submit({preventDefault(){}});
 return {ids,requests,copied,inputs,windowEvents,submit,finish:()=>resolver?.()};
}
test('first-run help distinguishes credentials and stays on verified contact and sign-in routes',()=>{
 assert.match(html,/Use your code/);
 assert.match(html,/Save your sign-in key/);
 assert.match(html,/href="contact\.html#contact"/);
 assert.match(html,/href="client\.html"/);
 assert.match(auth,/client-access\.html#activationHelp/);
 assert.equal(fixture({hash:'#activationHelp'}).ids.activationHelp.open,true);
});
test('one-time activation only submits code; key is masked and copied by explicit action',async()=>{
 const f=fixture();
 await f.submit();
 assert.equal(f.requests.length,1);
 assert.equal(f.requests[0].url,'/api/client-records');
 assert.deepEqual(f.requests[0].payload,{action:'activate',email:'client@example.invalid',code});
 assert.equal(f.ids.activateClient.hidden,true);
 assert.equal(f.ids.newAccessKey.value,key);
 assert.equal(f.ids.newAccessKey.type,'password');
 assert.equal(f.ids.accessStepKey.attrs['aria-current'],'step');
 assert.equal(f.ids.issuedAccessHeading.focused,true);
 assert.deepEqual(f.copied,[]);
 await f.ids.copyAccessKey.onclick();assert.deepEqual(f.copied,[key]);
 f.windowEvents.pagehide();assert.equal(f.ids.newAccessKey.value,'');assert.equal(f.ids.issuedAccessKey.hidden,true);
});
test('invalid and stale access requests do not expose a key or duplicate attempts',async()=>{
 const bad=fixture({http:400});await bad.submit();
 assert.equal(bad.ids.activationHelp.open,true);assert.match(bad.ids.accessStatus.textContent,/fresh one/);
 assert.equal(bad.ids.issuedAccessKey.hidden,true);
 const malformed=fixture({keyValue:'untrusted'});await malformed.submit();
 assert.equal(malformed.ids.newAccessKey.value,'');assert.equal(malformed.ids.issuedAccessKey.hidden,true);
 const pending=fixture({delay:true});const first=pending.submit();await pending.submit();
 pending.windowEvents.pagehide();pending.finish();await first;
 assert.equal(pending.requests.length,1);assert.equal(pending.ids.issuedAccessKey.hidden,true);
 assert.equal(pending.ids.newAccessKey.value,'');
});
