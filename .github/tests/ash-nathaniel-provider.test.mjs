import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const auth=data('export const independentConfigured=()=>true;export const ownerSession=(_env,req)=>req.headers.has("X-Fake-Owner")?{id:"fixture"}:null;');
const source=await readFile(new URL('../../functions/api/ace.js',import.meta.url),'utf8');
const {onRequest}=await import(data(source.replace('../../cloudflare/studio-auth.js',auth)));
const env={ELEVENLABS_API_KEY:'synthetic-key'};
function req(consent=true,owner=true){return new Request('https://monsemedia.pages.dev/api/ace',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://monsemedia.pages.dev',...(owner?{'X-Fake-Owner':'yes'}:{})},body:JSON.stringify({action:'speak_elevenlabs',consent,text:'Synthetic preview.'})});}
test('Nathaniel classifies provider errors without disclosing the raw response',async()=>{
 const failures=[
  [402,'insufficient_credits','voice_no_credits'],[403,'subscription_required','voice_paid_required'],
  [403,'voice_access_denied','voice_nathaniel_unavailable'],[401,'invalid_api_key','voice_key_rejected'],
  [400,'unusual_activity','voice_account_restricted'],[400,'invalid_parameters','voice_model_access'],
  [302,'','voice_provider_redirect'],[500,'','voice_provider_http']
 ];
 for(const [status,value,expected] of failures){
  globalThis.fetch=async(url,opt)=>{
   assert.equal(new URL(url).origin,'https://api.us.elevenlabs.io');assert.equal(opt.redirect,'manual');
   return Response.json({detail:{status:value,message:'private provider content must not escape'}},{status});
  };
  const response=await onRequest({env,request:req()});
  const body=await response.json();
  assert.equal(body.code,expected);
  assert.doesNotMatch(JSON.stringify(body),/synthetic-key|private provider content/);
 }
});
test('Nathaniel still requires owner authentication and consent',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;return new Response('synthetic audio',{headers:{'Content-Type':'audio/mpeg'}});};
 assert.equal((await onRequest({env,request:req(true,false)})).status,401);
 assert.equal((await onRequest({env,request:req(false)})).status,400);
 assert.equal(calls,0);
 const yes=await onRequest({env,request:req()});
 assert.equal(yes.headers.get('content-type'),'audio/mpeg');
 assert.equal(calls,1);
});
