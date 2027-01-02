'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','cloudflare','client-records.js'),'utf8')
 .replace(/^import [^\n]+\n/gm,'').replace(/^export {[^}]+};$/gm,'').replace('export async function clientRecords','async function clientRecords');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
function fixture(owner=true) {
 const rows=[{id:A,record_json:JSON.stringify({id:A,name:'Same name',message:'First private note',email:'ignored@example.test',signed_at:'2027-01-01',contract_text:'Private contract contents'})},
 {id:B,record_json:JSON.stringify({id:B,name:'Same name',message:'Second private note'})}];
 let touched=[];
 const mock={prepare(sql){
  touched.push(sql);
  assert.match(sql,/^SELECT /);
  return {bind(...args){return {
   async first(){return sql.includes('mm_client_migration')?{batch:'fixture'}:rows.find(r=>r.id===args[0])},
   async all(){return {results:rows}}
  }}};
 }};
 const worker=vm.runInNewContext(code+'\nclientRecords',{ownerSession:async()=>owner,TextEncoder,TextDecoder,URL,Request,Response,console});
 async function send(action,project){
   const r=await worker({request:new Request('https://monsemedia.pages.dev/api/client-records',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://monsemedia.pages.dev'},body:JSON.stringify({action,project})}),env:{CLIENT_RECORDS_DB:mock}});
   return [r.status,await r.json()];
 }
 return {send,touched};
}
test('contact sheet exact lookup requires the existing Studio owner session',async()=>{
 const f=fixture(false);
 const [status]=await f.send('owner-project-contact-sheet',A);
 assert.equal(status,401);
 assert.ok(!f.touched.some(sql=>sql.includes('mm_records')));
});
test('two projects with identical names open only by their exact ID with minimal data',async()=>{
 const f=fixture();
 const [,summary]=await f.send('owner-project-summary');
 assert.deepEqual(summary.projects.map(x=>x.id),[A,B]);
 assert.ok(summary.projects.every(x=>!Object.hasOwn(x,'notes')));
 assert.deepEqual(await f.send('owner-project-contact-sheet',B),[200,{ok:true,id:B,notes:'Second private note',signed:false,hasAgreement:false}]);
 assert.deepEqual(await f.send('owner-project-contact-sheet',A),[200,{ok:true,id:A,notes:'First private note',signed:true,hasAgreement:true}]);
 assert.equal((await f.send('owner-project-contact-sheet','Same name'))[0],400);
 assert.equal((await f.send('owner-project-contact-sheet','33333333-3333-4333-8333-333333333333'))[0],404);
});
