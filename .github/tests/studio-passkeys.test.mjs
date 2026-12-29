import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {encodeCBOR} from '@levischuck/tiny-cbor';
const root=new URL('../../',import.meta.url);
const src=p=>fs.readFileSync(new URL(p,root),'utf8');
const uri=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const authURL=uri(src('cloudflare/studio-auth.js'));
const {studioAuth}=await import(authURL);
const {studioPasskeys}=await import(uri(src('cloudflare/studio-passkeys.js').replace("'./studio-auth.js'",JSON.stringify(authURL)).replace("'@simplewebauthn/server'",JSON.stringify(import.meta.resolve('@simplewebauthn/server')))));
const origin='https://monsemedia.pages.dev',rp='monsemedia.pages.dev',email='owner@example.test',password='Test-only-unique-password-123';
const b64=v=>Buffer.from(v).toString('base64url');
const bytes=v=>Buffer.from(v,'base64url');
const sha=async v=>Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(v)));
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(src('cloudflare/d1/003-studio-auth.sql'));
 const wrap=(sql,args=[])=>({bind(...args){return wrap(sql,args)},first:async()=>db.prepare(sql).get(...args)||null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:{changes:Number(db.prepare(sql).run(...args).changes)}})});
 const binding={prepare:sql=>wrap(sql),async batch(stmts){db.exec('BEGIN');try{let out=[];for(const stmt of stmts)out.push(await stmt.run());db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const env={STUDIO_OWNER_EMAIL:email,STUDIO_OWNER_PASSWORD:password,STUDIO_AUTH_REQUIRED:'true',STUDIO_AUTH_DB:binding};
 const request=(url,payload,cookie,headers={})=>new Request(url,{method:payload?'POST':'GET',headers:{'CF-Connecting-IP':'203.0.113.17',...(payload?{Origin:origin,'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...headers},...(payload?{body:JSON.stringify(payload)}:{})});
 const call=(payload,cookie,headers,url=origin+'/api/studio-passkeys')=>studioPasskeys({env,request:request(url,payload,cookie,headers)});
 const auth=(payload,cookie)=>studioAuth({env,request:request(origin+'/api/studio-auth',payload,cookie)});
 return {db,env,call,auth};
}
const cookie=r=>r.headers.get('Set-Cookie').split(';')[0];
async function device(){
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',pair.publicKey);
 const cose=encodeCBOR(new Map([[1,2],[3,-7],[-1,1],[-2,bytes(jwk.x)],[-3,bytes(jwk.y)]]));
 const id=crypto.getRandomValues(new Uint8Array(32)),id64=b64(id);
 const data=async(flags,counter)=>{const count=Buffer.alloc(4);count.writeUInt32BE(counter);return Buffer.concat([await sha(rp),Buffer.from([flags]),count]);};
 const client=(type,challenge,site=origin)=>Buffer.from(JSON.stringify({type,challenge,origin:site,crossOrigin:false}));
 function der(sig){
   const ints=[sig.subarray(0,32),sig.subarray(32)].map(v=>{let x=Buffer.from(v);while(x.length>1&&x[0]===0)x=x.subarray(1);if(x[0]&128)x=Buffer.concat([Buffer.from([0]),x]);return Buffer.concat([Buffer.from([2,x.length]),x]);});
   return Buffer.concat([Buffer.from([48,ints[0].length+ints[1].length]),...ints]);
 }
 return {
   id:id64,
   async registration(options,flags=0x45,site=origin){
     const attested=Buffer.concat([Buffer.alloc(16),Buffer.from([0,id.length]),Buffer.from(id),Buffer.from(cose)]);
     const authData=Buffer.concat([await data(flags,0),attested]);
     const attestationObject=encodeCBOR(new Map([['fmt','none'],['attStmt',new Map()],['authData',authData]]));
     return {id:id64,rawId:id64,type:'public-key',response:{clientDataJSON:b64(client('webauthn.create',options.challenge,site)),attestationObject:b64(attestationObject),transports:['internal']},clientExtensionResults:{}};
   },
   async assertion(options,userHandle,counter=1,flags=5,site=origin){
     const authData=await data(flags,counter),clientData=client('webauthn.get',options.challenge,site);
     const sig=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,Buffer.concat([authData,await sha(clientData)])));
     return {id:id64,rawId:id64,type:'public-key',response:{clientDataJSON:b64(clientData),authenticatorData:b64(authData),signature:b64(der(sig)),userHandle},clientExtensionResults:{}};
   }
 };
}
test('real ES256 WebAuthn registration and assertion; authenticated session, replay and revocation',async()=>{
 const f=fixture();const initial=await f.auth({action:'login',email,password});assert.equal(initial.status,200);const ownerCookie=cookie(initial);
 assert.equal((await f.call({action:'register-start',password})).status,401);
 assert.equal((await f.call({action:'register-start',password:'wrong'},ownerCookie)).status,401);
 assert.equal((await f.call({action:'register-start',password},ownerCookie,{Origin:'https://evil.example'})).status,403);
 const start=await f.call({action:'register-start',password,label:'iPhone'},ownerCookie);assert.equal(start.status,200,await start.clone().text());const reg=await start.json();
 assert.equal(reg.options.authenticatorSelection.userVerification,'required');assert.equal(reg.options.authenticatorSelection.residentKey,'required');
 const dev=await device(),response=await dev.registration(reg.options);
 assert.equal((await f.call({action:'register-finish',token:reg.token,response})).status,401);
 const secondCookie=cookie(await f.auth({action:'login',email,password}));
 assert.equal((await f.call({action:'register-finish',token:reg.token,response},secondCookie)).status,400);
 const finish=await f.call({action:'register-finish',token:reg.token,response},ownerCookie);assert.equal(finish.status,200,await finish.clone().text());assert.equal((await finish.json()).keys[0].label,'iPhone');
 assert.equal((await f.call({action:'register-finish',token:reg.token,response},ownerCookie)).status,400);
 const loggedOut=await f.auth({action:'logout'},ownerCookie);assert.equal(loggedOut.status,200);
 const challenge=await (await f.call({action:'login-start'})).json();assert.deepEqual(challenge.options.allowCredentials,[]);
 const assertion=await dev.assertion(challenge.options,reg.options.user.id);
 const login=await f.call({action:'login-finish',token:challenge.token,response:assertion});assert.equal(login.status,200,await login.clone().text());
 const pkCookie=cookie(login);assert.match(login.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Strict/);
 assert.equal((await (await f.auth(null,pkCookie)).json()).authenticated,true);
 assert.equal((await f.call({action:'login-finish',token:challenge.token,response:assertion})).status,400);
 assert.equal((await f.call({action:'revoke',id:dev.id,password:'wrong'},pkCookie)).status,401);
 const revoke=await f.call({action:'revoke',id:dev.id,password},pkCookie);assert.equal(revoke.status,200,await revoke.clone().text());
 assert.equal((await (await f.auth(null,pkCookie)).json()).authenticated,false);
 const again=await (await f.call({action:'login-start'})).json();
 assert.equal((await f.call({action:'login-finish',token:again.token,response:await dev.assertion(again.options,reg.options.user.id,2)})).status,401);
 assert.equal((await f.auth({action:'login',email,password})).status,200);
});
test('rejects wrong RP/origin, missing verification, expired challenges, wrong signatures and unsupported previews',async()=>{
 const f=fixture(),ownerCookie=cookie(await f.auth({action:'login',email,password}));
 assert.equal((await f.call(null,null,{},'https://preview.monsemedia.pages.dev/api/studio-passkeys')).status,403);
 assert.equal((await f.call({action:'list'})).status,401);
 const dev=await device();
 const start=async()=>await (await f.call({action:'register-start',password},ownerCookie)).json();
 let x=await start();assert.equal((await f.call({action:'register-finish',token:x.token,response:await dev.registration(x.options,0x41)},ownerCookie)).status,400);
 x=await start();assert.equal((await f.call({action:'register-finish',token:x.token,response:await dev.registration(x.options,0x45,'https://evil.example')},ownerCookie)).status,400);
 x=await start();f.db.prepare('UPDATE studio_passkey_challenges SET expires_at=0').run();assert.equal((await f.call({action:'register-finish',token:x.token,response:await dev.registration(x.options)},ownerCookie)).status,400);
 x=await start();const ok=await f.call({action:'register-finish',token:x.token,response:await dev.registration(x.options)},ownerCookie);assert.equal(ok.status,200,await ok.clone().text());
 const challenge=async()=>await (await f.call({action:'login-start'})).json();
 let a=await challenge();assert.equal((await f.call({action:'login-finish',token:a.token,response:await dev.assertion(a.options,x.options.user.id,1,1)})).status,401);
 a=await challenge();assert.equal((await f.call({action:'login-finish',token:a.token,response:await dev.assertion(a.options,x.options.user.id,1,5,'https://evil.example')})).status,401);
 a=await challenge();const broken=await dev.assertion(a.options,x.options.user.id);broken.response.signature=b64(Buffer.alloc(64,1));assert.equal((await f.call({action:'login-finish',token:a.token,response:broken})).status,401);
 a=await challenge();assert.equal((await f.call({action:'login-finish',token:a.token,response:await dev.assertion(a.options,'wrong-user')})).status,401);
});
