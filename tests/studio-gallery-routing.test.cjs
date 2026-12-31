const vm=require("node:vm"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const test=require("node:test");
const source=fs.readFileSync(path.join(__dirname,"..","delivery.js"),"utf8");
const nativeSource=fs.readFileSync(path.join(__dirname,"..","studio-delivery-b2.js"),"utf8");
function node(){return{hidden:true,value:"",textContent:"",files:[],checked:false,disabled:false,classList:{toggle(){}},toggleAttribute(){},replaceChildren(){},removeAttribute(){},append(){},closest(){return null},focus(){}}}
async function route(opts={}){
 const elements=new Map(["deliveryWorkspace","manageClient","sendQueuedNow","resumeUpload","deliveryStatus","deliveryRecovery","deliveryRecoveryText","deliveryConnectionLink","deliveryRetry"].map(x=>[x,node()]));
 let callback,redirect,legacyCalls=0;const session=opts.session??{mode:"independent",authenticated:true};
 const context={document:{getElementById:id=>elements.get(id)||null,addEventListener:(_name,callbackArg)=>callback=callbackArg},window:{MonseStudioAuth:{status:async()=>{if(opts.offline)throw Error("offline");return session;}},MonseAPI:{deliveryClient:async()=>{legacyCalls++;return {auth:{getUser:async()=>({error:{message:"Auth session missing!",status:400}})}}}}},location:{href:"https://example.test/admin-deliveries.html"+(opts.query||"")+(opts.hash||""),search:opts.query||"",hash:opts.hash||"",replace:x=>redirect=x},URL,URLSearchParams,Error,console};
 vm.runInNewContext(source,context);callback();await new Promise(r=>setTimeout(r,10));
 return {redirect,legacyCalls,message:elements.get("deliveryStatus").textContent,workspace:elements.get("deliveryWorkspace").hidden,connection:elements.get("deliveryConnectionLink").hidden};
}
async function native(session,response){
 const nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 let calls=0;const context={document:{getElementById:get,activeElement:{},createElement:node},window:{MonseStudioAuth:{status:async()=>session},addEventListener(){}},fetch:async(url,opts)=>{calls++;assert.equal(url,"/api/delivery-records");assert.equal(JSON.parse(opts.body).action,"owner-list");assert.equal(opts.credentials,"same-origin");return {ok:response.ok,status:response.status,json:async()=>response.body}},URL,URLSearchParams,Error,console};
 vm.runInNewContext(nativeSource,context);await new Promise(r=>setTimeout(r,10));return{calls,notice:get("notice").textContent,workspace:get("workspace").hidden,signIn:get("signIn").hidden,recovery:get("galleryRecovery").hidden};
}
test("Gallery owner session routing, legacy access and native readiness",async()=>{
 assert.deepEqual(await route(),{redirect:"studio-delivery-b2.html",legacyCalls:0,message:"",workspace:true,connection:true});
 assert.equal((await route({hash:"#newGallery"})).redirect,"studio-delivery-b2.html#newGallery");
 let r=await route({hash:"#studioEditRequests"});assert.equal(r.legacyCalls,1);assert.equal(r.redirect,undefined);assert.match(r.message,/not connected/);assert.equal(r.workspace,true);assert.equal(r.connection,false);
 r=await route({query:"?gallery=123"});assert.equal(r.legacyCalls,1);
 r=await route({query:"?legacy=1"});assert.equal(r.legacyCalls,1);
 r=await route({session:{mode:"legacy",authenticated:false}});assert.equal(r.legacyCalls,1);assert.match(r.message,/Sign in/);
 r=await route({session:{mode:"independent",authenticated:false}});assert.equal(r.legacyCalls,0);assert.match(r.message,/Sign in/);assert.equal(r.workspace,true);
 r=await route({offline:true});assert.equal(r.legacyCalls,0);assert.match(r.message,/Retry/);
 r=await native({mode:"independent",authenticated:false},{});assert.equal(r.calls,0);assert.equal(r.signIn,false);assert.equal(r.workspace,true);
 r=await native({mode:"legacy",authenticated:false},{});assert.equal(r.calls,0);assert.match(r.notice,/Existing galleries/);
 r=await native({mode:"independent",authenticated:true},{ok:false,status:503,body:{error:"Gallery delivery is paused until payments are verified."}});assert.equal(r.calls,1);assert.equal(r.workspace,true);assert.match(r.notice,/payment ledger/);assert.equal(r.recovery,false);
 r=await native({mode:"independent",authenticated:true},{ok:true,status:200,body:{projects:[],galleries:[],writable:false,ledgerAuthoritative:false}});assert.equal(r.calls,1);assert.equal(r.workspace,false);assert.match(r.notice,/read-only/);
});
