import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const run=readFileSync(new URL('../../booking-draft.js',import.meta.url),'utf8');
const auth=readFileSync(new URL('../../auth.js',import.meta.url),'utf8');
const ok=data=>({data,error:null});
const bad=message=>({data:null,error:{message}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const owner='synthetic-owner';
const previous={payload:{message:'Saved private note'},revision:7,references_list:[{path:owner+'/aabbccdd-1122-3344-5566-abcdef123456.jpg',name:'synthetic.jpg',mime:'image/jpeg',bytes:1}]};

function fixture({read=async()=>ok(previous),del=async()=>ok({account_id:owner}),update=async()=>ok({revision:8}),download=async()=>ok(new Blob(['x'])),edge}={}){
 class Node extends EventTarget{
  constructor(){super();this.children=[];this.value='';this.textContent='';this.classList={toggle(){}};}
  replaceChildren(...items){this.children=items;}
  append(...items){this.children.push(...items);}
 }
 const form=new Node(),ids={'booking-form':form};
 for(const id of ['bookingDraftBar','bookingDraftStatus','bookingSaveDraft','bookingSaveExit','bookingDiscardDraft','bookingSavedReferences','bookingReferences','bookingReferenceSummary'])ids[id]=new Node();
 const message=new Node();
 message.name='message';
 form.elements={namedItem:name=>name==='message'?message:null};
 form.reset=()=>{message.value='';};
 const document=new EventTarget();
 document.getElementById=id=>ids[id]||null;
 document.createElement=()=>new Node();
 let authChange, nextTimer=0;
 const timers=new Map(),writes=[];
 const client={
  auth:{getUser:async()=>ok({user:{id:owner,email_confirmed_at:'yes'}}),onAuthStateChange:handler=>{authChange=handler;}},
  from(name){
   assert.equal(name,'client_booking_drafts');let op='get';
   const query={
    select:()=>query,eq:()=>query,
    update:row=>{op='update';writes.push(row);return query;},
    delete(){op='delete';return query;},
    maybeSingle:()=>op==='get'?read():op==='update'?update():del()
   };
   return query;
  },
  storage:{from:()=>({download,remove:async()=>ok([])})}
 };
 const globals={document,Event,CustomEvent,File,Blob,setTimeout:fn=>{timers.set(++nextTimer,fn);return nextTimer;},clearTimeout:id=>timers.delete(id),addEventListener(){},confirm:()=>true,location:{},window:{MonseAPI:edge?{cloudflareClient:true,account:edge,deliveryClient:async()=>assert.fail("Cloudflare must not access Supabase") }:{deliveryClient:async()=>client}}};
 vm.runInNewContext(run,vm.createContext(globals));
 document.dispatchEvent(new Event('DOMContentLoaded'));
 return {document,form,ids,message,writes,timers,
  draft:globals.window.MonseBookingDraft,
  edit(text){message.value=text;const event=new Event('input');Object.defineProperty(event,'target',{value:message});form.dispatchEvent(event);},
  signal:(event,session)=>authChange(event,session)
 };
}

test('discard blocks overlap with debounced autosave and submit, then clears only after confirmed deletion',async()=>{
 const gate=deferred(),f=fixture({del:()=>gate.promise});
 await f.draft.initialize({id:owner});
 f.edit('Unsent private note');assert.equal(f.timers.size,1);
 const discarding=f.ids.bookingDiscardDraft.onclick();
 await tick();
 assert.equal(f.form.inert,true);
 assert.equal(f.ids.bookingSaveDraft.disabled,true);
 assert.equal(f.timers.size,0);
 await f.ids.bookingSaveDraft.onclick();assert.equal(f.writes.length,0);
 await assert.rejects(f.draft.beforeSubmit({}),/finish before submitting/);
 assert.equal(f.message.value,'Unsent private note');
 gate.resolve(ok({account_id:owner}));await discarding;
 assert.equal(f.form.inert,false);
 assert.equal(f.message.value,'');
 assert.equal(f.ids.bookingDraftStatus.textContent,'Draft discarded.');
});

test('recoverable discard error keeps entered text, attachment metadata, and editable controls',async()=>{
 const f=fixture({del:async()=>bad('Temporary network problem')});
 await f.draft.initialize({id:owner});
 f.edit('Keep these edits');
 await f.ids.bookingDiscardDraft.onclick();
 assert.equal(f.form.inert,false);
 assert.equal(f.message.value,'Keep these edits');
 assert.equal(f.ids.bookingSavedReferences.children.length,1);
 assert.equal(f.ids.bookingSaveDraft.disabled,false);
 assert.match(f.ids.bookingDraftStatus.textContent,/not discarded.+Temporary network problem/);
});

test('sign-out during a pending draft restore prevents private data from rendering',async()=>{
 const gate=deferred(),f=fixture({read:()=>gate.promise});
 let signaled=0;
 f.document.addEventListener('monse:booking-draft-locked',()=>signaled++);
 const initialize=f.draft.initialize({id:owner});await tick();
 f.signal('SIGNED_OUT',null);gate.resolve(ok(previous));
 assert.equal(await initialize,false);assert.equal(signaled,1);
 assert.equal(f.message.value,'');
 assert.equal(f.ids.bookingSavedReferences.children.length,0);
 await assert.rejects(f.draft.beforeSubmit({}),/Sign in again/);
 assert.match(auth,/sessionInvalidated \|\| draftAccess === false/);
});

test('sign-out during an attachment read blocks a pending submission and clears unsent fields',async()=>{
 const gate=deferred(),f=fixture({download:()=>gate.promise});
 await f.draft.initialize({id:owner});f.edit('Unset customer note');
 const before=f.draft.beforeSubmit({});await tick();
 f.signal('SIGNED_IN',{user:{id:'different-owner'}});
 gate.resolve(ok(new Blob(['private fixture'])));
 await assert.rejects(before,/Sign in again/);
 assert.equal(f.message.value,'');
 assert.equal(f.ids.bookingReferences.disabled,true);
 assert.match(f.ids.bookingDraftStatus.textContent,/Sign in/);
});

test('submit acquires the draft before waiting on an active save, so a later discard cannot start',async()=>{
 const gate=deferred();let discards=0;
 const f=fixture({update:()=>gate.promise,del:async()=>{discards++;return ok({account_id:owner});}});
 await f.draft.initialize({id:owner});
 f.edit('Unsent note while saving');
 const saving=f.ids.bookingSaveDraft.onclick();await tick();
 assert.equal(f.writes.length,1);
 const submission=f.draft.beforeSubmit({});
 await f.ids.bookingDiscardDraft.onclick();
 assert.equal(discards,0);
 gate.resolve(ok({revision:8}));
 await saving;const prepared=await submission;
 assert.equal(prepared.length,1);
 assert.equal(f.ids.bookingDiscardDraft.disabled,true);
 assert.equal(f.message.value,'Unsent note while saving');
});

test('Cloudflare booking view restores and saves text drafts without calling legacy services',async()=>{
 const writes=[];
 const f=fixture({edge:async(path,method,data)=>{
  if(path==='/session')return {authenticated:true,profile:{id:owner}};
  assert.equal(path,'/booking-draft');assert.equal(data.account,owner);
  if(method==='GET')return {draft:{version:'legacy:7',payload:{message:'Restored privately'}}};
  writes.push({method,data});
  if(method==='PUT')return {ok:true,version:'cloud-version-2'};
  return {ok:true};
 }});
 assert.equal(await f.draft.initialize({id:owner}),true);
 assert.equal(f.message.value,'Restored privately');
 assert.equal(f.ids.bookingReferences.disabled,true);
 f.edit('Updated privately');await f.ids.bookingSaveDraft.onclick();
 assert.equal(writes[0].method,'PUT');assert.equal(writes[0].data.version,'legacy:7');assert.equal(writes[0].data.payload.message,'Updated privately');
 assert.equal((await f.draft.beforeSubmit({})).length,0);
 await f.draft.finishSubmit();
 assert.equal(writes[1].method,'DELETE');assert.equal(writes[1].data.version,'cloud-version-2');
 assert.equal(f.ids.bookingReferences.disabled,true);
});
