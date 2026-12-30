import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../../delivery.js',import.meta.url),'utf8');
const dashboardScript = readFileSync(new URL('../../dashboard.js',import.meta.url),'utf8');

async function setup({native=false}={}) {
 class Node extends EventTarget {
  constructor(tag, text='') {
   super();
   this.tag=tag;this.hidden=false;this.children=[];this.classes = new Set();
   this.classList = {contains: value=>this.classes.has(value)};
   this.textContent=text;
  }
  replaceChildren(...children) {this.textContent='';this.children=children;}
  append(...children){this.children.push(...children);}
 }
 const workspace=new Node('main'),list=new Node('div'),requests=[],nativeRequests=[];
 let observe,load,account='first';
 const nodes={dashboardWorkspace:workspace,directDeliveryList:list};
 const document={getElementById:id=>nodes[id]||null,createElement:tag=>new Node(tag),
  addEventListener:(type,callback)=>{if(type==='DOMContentLoaded')load=callback;}};
 const quietResponse=()=>new Promise(resolve=>setImmediate(resolve));
 const ctx=vm.createContext({document,URL,AbortController,MutationObserver:class{
  constructor(cb){observe=cb;}
  observe(target, options){assert.equal(target,workspace);assert.equal(options.attributeOldValue,true);}
 },
 window:{MonseAPI:{deliveryClient:async()=>({auth:{getSession:async()=>({data:{session:{access_token:account}}})}})}},
 fetch:(address,options)=>new Promise((resolve,reject)=>{
  // Entire response is synthetic; deliberately ignore AbortSignal on settlement
  // to prove response epoch guards work even if a cancellation is too late.
  assert.equal(JSON.parse(options.body).action,'list');
  const hit={resolve,reject,auth:options.headers.Authorization,signal:options.signal};
  if(address==='/api/delivery-records'){
   assert.equal(options.credentials,'same-origin');
   assert.equal(options.headers.Authorization,undefined);
   assert.equal(options.cache,'no-store');
   if(!native){resolve({status:503,ok:false,json:async()=>({error:'Cloudflare gallery delivery is off.'})});return;}
   nativeRequests.push(hit);
  }else requests.push(hit);
 })
 });
 vm.runInContext(script,ctx);
 load();await quietResponse();
 return {
  workspace,list,requests,nativeRequests,observe,
  async rollover(useLock) {
   workspace.hidden=true;
   if(useLock)workspace.dispatchEvent(new Event('monse-dashboard-lock'));
   account='second';workspace.hidden=false;
   observe([{attributeName:'hidden',oldValue:null},{attributeName:'hidden',oldValue:''}]);
   await quietResponse();
  },
  async reply(index,title) {
   requests[index].resolve({ok:true,json:async()=>({galleries:[{id:'sample',title,locked:true}]})});
   await quietResponse();
  },
  async fail(index){requests[index].reject(new Error('synthetic request failure'));await quietResponse();},
  async replyNative(index,title){
   nativeRequests[index].resolve({ok:true,json:async()=>({galleries:[{id:'sample-native',title}]})});
   await quietResponse();
  },
  titles:()=>list.children.map(link=>link.children[0].textContent)
 };
}

test('Dashboard lock clears cards and prevents a previous gallery response from replacing new client results',async()=>{
 const t=await setup();
 assert.match(dashboardScript,/dispatchEvent\(new Event\("monse-dashboard-lock"\)\)/);
 assert.equal(t.requests[0].auth,'Bearer first');
 await t.rollover(true);
 assert.equal(t.requests[0].signal.aborted,true);
 assert.equal(t.requests[1].auth,'Bearer second');
 await t.reply(1,'Second gallery');
 await t.reply(0,'Previous gallery');
 assert.deepEqual(t.titles(),['Second gallery']);
 assert.match(t.list.children[0].children[1].textContent,/Gallery locked/);
});

test('A close/reopen delivered as one mutation batch ignores a stale failure',async()=>{
 const t=await setup();
 await t.rollover(false);
 assert.equal(t.requests[0].signal.aborted,true);
 await t.reply(1,'Current gallery');
 await t.fail(0);
 assert.deepEqual(t.titles(),['Current gallery']);
 assert.equal(t.list.textContent,'');
});

test('Locked dashboard cancels and clears visible gallery content without another request',async()=>{
 const t=await setup();
 await t.reply(0,'Prior gallery');
 assert.deepEqual(t.titles(),['Prior gallery']);
 t.workspace.hidden=true;
 t.workspace.dispatchEvent(new Event('monse-dashboard-lock'));
 t.observe([{attributeName:'hidden',oldValue:null}]);
 assert.deepEqual(t.titles(),[]);
 assert.equal(t.requests.length,1);
});

test('Verified D1 deliveries show their native view even if the legacy request is stalled or fails',async()=>{
 const t=await setup({native:true});
 await t.replyNative(0,'Native gallery');
 assert.deepEqual(t.titles(),['Native gallery']);
 assert.equal(t.list.children[0].href,'private-gallery.html?delivery=b2&gallery=sample-native');
 await t.fail(0);
 assert.deepEqual(t.titles(),['Native gallery']);
});
test('Native and legacy gallery links retain distinct routes; stale native responses do not cross accounts',async()=>{
 const t=await setup({native:true});
 await t.rollover(true);
 assert.equal(t.nativeRequests[0].signal.aborted,true);
 await t.reply(1,'Legacy gallery');
 await t.replyNative(1,'Native gallery');
 await t.replyNative(0,'Previous account');
 assert.deepEqual(t.titles(),['Native gallery','Legacy gallery']);
 assert.equal(t.list.children[1].href,'private-gallery.html?gallery=sample');
});
