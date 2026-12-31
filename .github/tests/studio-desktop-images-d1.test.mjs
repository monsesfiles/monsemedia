import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';import {createHash} from 'node:crypto';
const file=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const mod=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const {createDesktopImagesHandler}=await import(mod(file('cloudflare/studio-desktop-images.js').replace('./studio-auth.js',mod('export const ownerSession=()=>false;'))));
const bytes=Buffer.from('synthetic desktop image record');
const base64=bytes.toString('base64'),hash=createHash('sha256').update(bytes).digest('hex');
const owner=async(_e,r)=>r.headers.get('Cookie')==='synthetic-owner';
function fixture(activation='2026-12-31T12:00:00Z',badHash=false){
 const db=new DatabaseSync(':memory:');db.exec(file('cloudflare/d1/009-studio-desktop-images.sql'));
 const put=db.prepare('INSERT INTO mm_studio_desktop_images VALUES(?,?,?,?,?)');
 put.run('ash','image/webp',base64,badHash?'0'.repeat(64):hash,activation);
 put.run('ash_walk','image/webp',base64,hash,activation);
 put.run('vision','image/webp',base64,hash,activation);
 const env={STUDIO_PRIVATE_DB:{prepare:sql=>({all:async()=>({results:db.prepare(sql).all()})})}};
 const handler=createDesktopImagesHandler(owner);
 const call=(cookie,headers={},method='GET')=>handler({env,request:new Request('https://monsemedia.pages.dev/api/studio-desktop-images',{method,headers:{...(cookie?{Cookie:cookie}:{}),...headers}})});
 return {call};
}
test('Verified private desktop images require an owner session, correct origin, and no cache',async()=>{
 const f=fixture();
 assert.equal((await f.call()).status,401);
 assert.equal((await f.call('synthetic-owner',{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await f.call('synthetic-owner',{Origin:'https://other.test'})).status,403);
 assert.equal((await f.call('synthetic-owner',{},'POST')).status,405);
 const res=await f.call('synthetic-owner');assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'no-store, private');
 assert.deepEqual(await res.json(),{images:[{slot:'ash',mime:'image/webp',image_base64:base64},{slot:'ash_walk',mime:'image/webp',image_base64:base64}]});
});
test('Pending and corrupted source records fail closed without returning imagery',async()=>{
 assert.equal((await fixture('pending').call('synthetic-owner')).status,503);
 const res=await fixture('2026-12-31T12:00:00Z',true).call('synthetic-owner');assert.equal(res.status,503);assert.doesNotMatch(await res.text(),new RegExp(base64));
});
