import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import prints from '../../gallery-print-request.js';
const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');
const gallery='9bc8f223-e47a-4fda-9968-9e60f5316d01',photo='c2530852-a0a8-4e67-a0f3-c21e9bbf4b3d',other='e7de7c3b-6ac9-4c7e-9f39-f1a379fb1322';
const valid={kind:'gallery',reference:gallery,lines:[{photo,size:'4x6',qty:2},{photo,size:'8x10',qty:1},{photo:other,size:'5x7',qty:4}]};

test('serializes only identifiers, sizes and quantity without copying filenames or capabilities',()=>{
 const hostile={...valid,token:'privateToken',url:'https://private.example/#token=a',lines:valid.lines.map(r=>({...r,src:'https://signed.example/media?token=abc',filename:'private.jpg'}))};
 const message=prints.format(hostile);
 assert.match(message,new RegExp('Gallery reference: '+gallery));
 assert.match(message,new RegExp('Photo '+photo+' \\| 4x6 in \\| Qty 2'));
 assert.match(message,/not an order, payment, or approval to print/);
 assert.doesNotMatch(message,/privateToken|https:|private\.jpg/);
 assert.equal(prints.format({kind:'project',reference:14,lines:[{photo:5,size:'4x6',qty:'2'}]}).includes('Photo 5'),true);
});
test('rejects private links, tokens, duplicate lines, unsafe sizes and invalid quantities',()=>{
 const row=valid.lines[0];
 for(const candidate of [
  {...valid,reference:'https://gallery.example/#token=abc'},{...valid,reference:'fakeAccessToken'},
  {...valid,reference:'12'},{...valid,kind:'guest',reference:gallery},
  {...valid,lines:[{...row,photo:'https://signed.example/x'}]},{...valid,lines:[row,row]},
  {...valid,lines:[{...row,size:'8x10 https://example'}]},
  ...[0,21,-1,true,1.5,'0x12','1e1',''].map(qty=>({...valid,lines:[{...row,qty}]})),
  {...valid,lines:Array(13).fill(row)}
 ])assert.equal(prints.format(candidate),null);
});
test('contact handoff consumes one validated draft without reading other storage keys',()=>{
 let row=JSON.stringify(valid);let requested=[];
 const storage={getItem:k=>{requested.push(k);return row||null;},removeItem:k=>{requested.push(k);row=null;}};
 assert.match(prints.consume(storage),/please confirm availability/);assert.equal(prints.consume(storage),null);
 assert.ok(requested.every(k=>k===prints.KEY));row='not valid';assert.equal(prints.consume(storage),null);assert.equal(row,null);
});
test('mounted gallery rejects unlisted photos and only sends selected IDs on explicit review',()=>{
 class E {
  constructor(tag,doc){this.tagName=tag;this.ownerDocument=doc;this.children=[];this.dataset={};this.attrs={};this.listeners={};this.isConnected=true;this.classList={add(){}};}
  append(x){this.children.push(x);}
  replaceChildren(){this.children=[];}
  addEventListener(name,fn){this.listeners[name]=fn;}
  setAttribute(k,v){this.attrs[k]=v;}
  querySelectorAll(){return [];}
  focus(){}
  remove(){this.isConnected=false;}
 }
 const doc={documentElement:{lang:'en'},createElement:t=>new E(t,doc)};
 const context={document:doc,addEventListener(){},removeEventListener(){},location:{assign:route=>nav.push(route)},sessionStorage:{setItem:(key,value)=>writes.push([key,value])}};
 const writes=[],nav=[];
 vm.createContext(context);vm.runInContext(read('gallery-print-request.js'),context);
 const holder=new E('article',doc),slot=new E('div',doc);let allowed=true;
 const tool=context.MonseGalleryPrints.mount({container:slot,kind:'gallery',reference:gallery,files:[{id:photo,filename:'secretName',preview:'https://signed.example'}],isActive:()=>allowed});
 tool.action({id:other},holder);assert.equal(holder.children.length,0);
 tool.action({id:photo},holder);holder.children[0].listeners.click();
 assert.equal(nav.length,0);assert.equal(writes.length,0);
 const panel=slot.children[0],pre=panel.children.find(x=>x.tagName==='pre');
 assert.match(pre.textContent,new RegExp(photo));
 assert.doesNotMatch(pre.textContent,/secretName|https/);
 const controls=panel.children.at(-1),review=controls.children.at(-1);
 allowed=false;review.listeners.click();assert.equal(writes.length,0);
 allowed=true;review.listeners.click();assert.equal(writes.length,1);
 assert.equal(writes[0][0],prints.KEY);assert.deepEqual(JSON.parse(writes[0][1]).lines,[{photo,size:'4x6',qty:1}]);
 assert.deepEqual(nav,['contact.html#contact']);
 tool.destroy();assert.equal(panel.isConnected,false);
});
test('gallery controls use previously loaded releases; contact only prefills and does not submit',()=>{
 const guest=read('delivery.js'),account=read('client-gallery.js'),contact=read('contact.html'),draft=read('gallery-print-request.js');
 assert.ok(guest.indexOf('await call("view"')<guest.indexOf('MonseGalleryPrints?.mount'));
 assert.match(account,/files: files\.filter\(file => fileType\(file\) === "image"\)/);
 assert.match(account,/printDraft\?\.destroy\(\)/);
 assert.match(contact,/MonseGalleryPrints\?\.consume\(sessionStorage\)/);
 assert.match(contact,/textarea\.value = printRequest \|\| ashQuestion\.slice/);
 assert.doesNotMatch(draft,/\bfetch\s*\(|requestSubmit\s*\(|navigator\.clipboard|location\.(?:search|hash)/);
 for(const file of ['client-gallery.html','private-gallery.html','contact.html'])assert.match(read(file),/gallery-print-request\.js\?v=1/);
});
