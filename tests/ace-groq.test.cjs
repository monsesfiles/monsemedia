const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../functions/api/ace.js'),'utf8');
test('Groq routing, auth, isolation and quota regression',async()=>{
 const {onRequest}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const user='12345678-1234-1234-1234-123456789012',key='synthetic-groq-key-not-real-12345';
 let calls=[],hasAdmin=true,groqStatus=200,cloudCalls=0,cloudError=null;
 const original=global.fetch;
 global.fetch=async(url,opts)=>{
   calls.push({url,opts});
   if(url.includes('/auth/v1/user'))return Response.json({id:user,email_confirmed_at:'2025-01-01'});
   if(url.includes('/rest/v1/studio_admins'))return Response.json(hasAdmin?[{user_id:user}]:[]);
   assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');
   if(groqStatus!==200)return Response.json({error:'private upstream details '+key},{status:groqStatus});
   return Response.json({choices:[{message:{content:'Groq connected',reasoning:'private reasoning'}}]});
 };
 const env={GROQ_API_KEY:key,AI:{run:async()=>{cloudCalls++;if(cloudError)throw cloudError;return {response:'Cloudflare connected'};}},ACE_GITHUB_TOKEN:'synthetic-github-not-real-12345'};
 const req=async(body,options={})=>{
   const r=await onRequest({request:new Request('https://monsemedia.pages.dev/api/ace',{method:'POST',headers:{Origin:options.origin||'https://monsemedia.pages.dev',Authorization:'Bearer synthetic.jwt.token','Content-Type':'application/json'},body:JSON.stringify(body)}),env:options.env||env});
   return {status:r.status,data:await r.json()};
 };
 const ask={action:'ask',provider:'groq',messages:[{role:'user',content:'Synthetic connection check'}]};
 try{
   let r=await req({action:'status'});assert.equal(r.data.configured.groq,true);assert.equal(calls.length,2);assert(!JSON.stringify(r).includes(key));
   r=await req(ask);assert.equal(r.status,200);assert.deepEqual(r.data,{answer:'Groq connected',provider:'groq'});assert.equal(cloudCalls,0);
   const sent=calls.at(-1);assert.equal(sent.opts.redirect,'manual');assert.equal(sent.opts.headers.Authorization,'Bearer '+key);
   const payload=JSON.parse(sent.opts.body);assert.equal(payload.model,'openai/gpt-oss-20b');assert.equal(payload.messages.at(-1).content,'Synthetic connection check');assert(!sent.opts.body.includes(key));assert(!sent.opts.body.includes('synthetic.jwt.token'));assert(!payload.tools);
   groqStatus=429;r=await req(ask);assert.equal(r.status,429);assert.equal(r.data.code,'groq_rate_limit');assert(!r.data.resetAt);assert(!JSON.stringify(r).includes(key));
   groqStatus=401;r=await req(ask);assert.equal(r.data.code,'groq_auth');assert(!JSON.stringify(r).includes(key));
   groqStatus=302;r=await req(ask);assert.equal(r.data.code,'groq_unavailable');groqStatus=200;
   r=await req({...ask,provider:'cloudflare'});assert.equal(r.data.answer,'Cloudflare connected');assert.equal(cloudCalls,1);
   r=await req({...ask,provider:undefined});assert.equal(r.data.provider,'cloudflare');assert.equal(cloudCalls,2);
   let before=calls.length;r=await req({...ask,images:['data:image/jpeg;base64,/9j/2Q==']});assert.equal(r.status,400);assert.equal(calls.length,before+2);
   r=await req(ask,{env:{AI:env.AI}});assert.equal(r.data.code,'groq_not_configured');
   cloudError={code:3036};r=await req({...ask,provider:'cloudflare'});assert.equal(r.data.code,'ai_daily_limit');assert(Number.isFinite(r.data.resetAt));
   r=await req(ask);assert.equal(r.data.provider,'groq');
   hasAdmin=false;before=calls.length;r=await req(ask);assert.equal(r.status,403);assert.equal(calls.length,before+2);
   before=calls.length;r=await req(ask,{origin:'https://not-monse.example'});assert.equal(r.status,403);assert.equal(calls.length,before);
 }finally{global.fetch=original;}
});
