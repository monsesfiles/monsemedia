const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const owner='11111111-1111-4111-8111-111111111111',gallery='22222222-2222-4222-8222-222222222222',file='33333333-3333-4333-8333-333333333333';
const records=[],events=[],calls=[];let allowed=true,signedIn=true,authHandler;
function table(name){
 const q={select(){return q;},eq(){return q;},order(){return q;},range(){return q;},limit(){return q;},ilike(){return q;},
 maybeSingle(){return Promise.resolve({data:name==='studio_admins'?(allowed?{user_id:owner}:null):name==='delivery_galleries'?{id:gallery,title:'Test gallery',cover_file_id:file}:name==='delivery_files'?{id:file,path:gallery+'/a.jpg',mime:'image/jpeg',part_count:1}:null});},
 insert(value){calls.push(['insert',name,value]);records.push({id:file,...value});return Promise.resolve({data:null});},
 delete(){calls.push(['delete',name]);return q;},
 then(resolve){resolve({data:name==='ace_owner_memory'?records:name==='delivery_galleries'?[{id:gallery,title:'Synthetic gallery',published:true}]:name==='delivery_files'?[{id:file,path:gallery+'/a.jpg',filename:'a.jpg',mime:'image/jpeg',part_count:1,favorite:true}]:[]});}};
 return q;
}
const s={auth:{getUser:async()=>({data:{user:signedIn?{id:owner,email_confirmed_at:'yes'}:null}}),onAuthStateChange:fn=>{authHandler=fn;}},from:table,storage:{from:()=>({list:async()=>({data:[{id:file,name:'a.jpg.preview.jpg'}]}),createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'https://example.test/'+path}))}),createSignedUrl:async path=>({data:{signedUrl:'https://example.test/'+path}})})}};
const w={hidden:false},elements={workspace:w,studioInquiryCount:{textContent:'2'}};
const window={MonseAPI:{deliveryClient:async()=>s},MonseDesktopWorkspace:{snapshot:()=>({tasks:[],care:[],goals:[]})},MonseFinanceLocal:{briefing:()=>({overdue:0,due:0})},MonseWorkflow:{briefing:()=>({due:0,pending:0})},MonseNotifications:{unread:()=>0},addEventListener(){}};
const doc={addEventListener(){},getElementById:id=>elements[id],querySelector:()=>({replaceChildren(){events.push('cleared');}})};
const location={search:'?gallery='+gallery+'&studio_preview=1',hash:'',replace:()=>events.push('redirect')};
const ctx=vm.createContext({window,document:doc,location,URLSearchParams,console,Date});
vm.runInContext(fs.readFileSync('ace-executive.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('studio-gallery-preview.js','utf8'),ctx);
(async()=>{
 const a=window.MonseAceExecutive,p=window.MonseStudioGalleryPreview;
 assert(a.matches('ACE, open finances'));assert(a.matches('abre galerías archivadas'));assert(!a.matches('write a reply to my client'));
 assert.equal((await a.answer('Open archived galleries')).actions[0].href,'admin-deliveries.html?archive=1#galleryHistory');
 assert(a.matches('remember that'));assert(!(await a.answer('Remember that my password is secret')).actions);
 const pending=await a.answer('Remember that I like morning briefings');assert.equal(records.length,0);await pending.actions[0].run();assert.equal(records.length,1);
 assert.match((await a.answer('Show my memories')).text,/morning briefings/);
 const priority=await a.answer('What needs my attention today?');assert.match(priority.text,/2 new inquiries/);assert(!priority.text.includes('0 overdue'));
 const result=await a.answer('Find gallery synthetic');assert.match(result.actions[0].href,/studio_preview=1/);
 const preview=await p.call('view',{gallery});assert.equal(preview.files[0].favorite,true);assert(!('path' in preview.files[0]));assert.match(preview.files[0].preview,/preview.jpg$/);
 await assert.rejects(p.call('favorite',{gallery,file}),/read-only/);await assert.rejects(p.call('download',{gallery,file}),/read-only/);await assert.rejects(p.call('view',{gallery:owner}),/read-only/);
 assert((await p.call('preview-original',{gallery,file})).url.endsWith('/a.jpg'));
 allowed=false;await assert.rejects(a.answer('Open finances'));await assert.rejects(p.call('view',{gallery}));await assert.rejects(pending.actions[0].run());
 assert.equal(records.length,1);allowed=true;signedIn=false;await assert.rejects(p.call('view',{gallery}));await assert.rejects(a.answer('Show my memories'));
 authHandler('SIGNED_OUT',null);assert(events.includes('cleared'));assert(events.includes('redirect'));
 console.log('PASS: local routing, explicit save, private memory recall, nonzero priority, gallery selection, read-only preview, owner checks, sign-out');
})().catch(e=>{console.error(e);process.exitCode=1;});
