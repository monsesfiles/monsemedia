const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname,'../../auth.js'),'utf8');
const tick = () => new Promise(resolve=>setImmediate(resolve));
async function signup({cloudflareClient=true, rejectLogin=false, language='en'}={}) {
 const elements = new Map(), calls=[], navigations=[];
 function elt(id) {
  const events = {};
  const x={events,value:'',textContent:'',classList:{toggle(){},add(){},remove(){}},append(){},prepend(){},focus(){},after(){},setAttribute(){}, removeAttribute(){}, setCustomValidity(){},reportValidity(){return true;},closest(){return null;},querySelector(){return elt();},addEventListener(n,f){events[n]=f;}};
  Object.defineProperty(x,'id',{set(value){elements.set(value,x);},get(){return id;}});
  if(id)elements.set(id,x);
  return x;
 }
 for(const id of ['clientLoginForm','clientLoginFields','client-email','client-password','createAccount','accountStatus','forgotPassword'])elt(id);
 const document={documentElement:{lang:language},createElement:()=>elt(),getElementById:id=>elements.get(id)||null,addEventListener:(n,fn)=>fn()};
 const window={addEventListener(){},MonseAPI:{cloudflareClient,isConfigured:()=>true,checkHealth:async()=>({clientAccounts:true}),account:async(path,method,data)=>{
  calls.push({path,data});
  if(path==='/login'&&rejectLogin)throw Object.assign(new Error('old inaccurate message'),{status:401});
  return path==='/session'?{authenticated:true,profile:{id:'fixture'}}:{ok:true};
 }}};
 vm.runInNewContext(source,{document,window,AbortController,URLSearchParams,location:{hash:'',search:'',assign:x=>navigations.push(x)}});
 await tick();
 elements.get('createAccount').events.click();
 elements.get('client-email').value='example@example.test';
 elements.get('client-password').value='sample-password-only';
 elements.get('registerConfirmPassword').value='sample-password-only';
 elements.get('registerFirstName').value='Test';
 elements.get('registerLastName').value='Client';
 elements.get('clientLoginForm').events.submit({preventDefault(){}});
 await tick();
 return {calls,navigations,status:elements.get('accountStatus').textContent};
}
test('Cloudflare signup verifies the session before opening the dashboard',async()=>{
 const r=await signup();
 assert.deepEqual(r.calls.map(x=>x.path),['/register','/login','/session']);
 assert.equal(r.calls[1].data.password,r.calls[0].data.password);
 assert.deepEqual(r.navigations,['dashboard.html']);
});
test('a generic registration response never grants access when the password fails',async()=>{
 const r=await signup({rejectLogin:true,language:'es'});
 assert.deepEqual(r.calls.map(x=>x.path),['/register','/login']);
 assert.deepEqual(r.navigations,[]);
 assert.match(r.status,/no coinciden/);
 assert.doesNotMatch(r.status,/old inaccurate/);
});
test('legacy registration still expects its existing email flow',async()=>{
 const r=await signup({cloudflareClient:false});
 assert.deepEqual(r.calls.map(x=>x.path),['/register']);
 assert.deepEqual(r.navigations,[]);
 assert.match(r.status,/Check your email/);
});
