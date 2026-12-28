const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const read=filename=>readFileSync(path.join(__dirname,'..',filename),'utf8');
const L=require('../studio-locations.js');
const a='12345678-1234-4123-8123-123456789123';
const b='22222222-1111-4111-8111-111111111111';
const today='2026-12-28';
const base={name:'Río overlook',area:'West side, park gate',parking:'Gravel lot',light:'Late afternoon',permit:'Phone the park to confirm',permitStatus:'check',checked:'2026-12-26',tags:'landscape sunny'};
test('searches reusable location, parking, light, and permit notes without accents',()=>{
 const rows=L.put([],base,a,today);
 assert.deepEqual(L.search(rows,'rio gravel afternoon confirm','check').map(r=>r.id),[a]);
 assert.equal(L.search(rows,'landscape','unknown').length,0);
 assert.equal(L.search(rows,'west gate').length,1);
 assert.equal(L.search(rows,'not found').length,0);
});
test('saved fields are bounded and invalid manual-check dates are rejected',()=>{
 assert.throws(()=>L.put([],{...base,name:' '},a,today),/name/);
 assert.throws(()=>L.put([],{...base,parking:'x'.repeat(321)},a,today),/too long/);
 assert.throws(()=>L.put([],{...base,checked:'2026-02-29'},a,today),/valid last-check/);
 assert.throws(()=>L.put([],{...base,checked:'2027-01-01'},a,today),/valid last-check/);
 assert.equal(L.put([],{...base,permitStatus:'invalid'},a,today)[0].permitStatus,'unknown');
});
test('photo binding stores only opaque unique IDs, and changing notes cannot replace IDs',()=>{
 let rows=L.put([],{...base,photos:[b]},a,today);
 assert.deepEqual(rows[0].photos,[]);
 assert.throws(()=>L.bindPhoto(rows,a,'https://example.test/pic.jpg'),/private photo ID/);
 assert.throws(()=>L.bindPhoto(rows,b,a),/no longer/);
 rows=L.bindPhoto(rows,a,b);
 rows=L.bindPhoto(rows,a,b);
 assert.deepEqual(rows[0].photos,[b]);
 const edited=L.put(rows,{...base,photos:['data:image/jpeg;base64,invalid'],parking:'New parking'},a,today);
 assert.deepEqual(edited[0].photos,[b]);
 assert.equal(edited[0].parking,'New parking');
});
test('Creative Prep only receives a bounded location name and area, not permit or photo metadata',()=>{
 assert.equal(L.creativeLocation({...base,photos:[b]}),'Río overlook · West side, park gate');
 const result=L.creativeLocation({...base,name:'A'.repeat(100),area:'B'.repeat(140)});
 assert.equal(result.length,180);
 assert.ok(result.endsWith('B'.repeat(140)));
});
test('existing schema defines owner-only workspace and ciphertext-only private media',()=>{
 const sql=read('supabase/migrations/20261228011429_service_requests_deposit_reservation_and_owner_vault.sql');
 const workspace=read('database/studio-owner-workspace.sql');
 assert.match(sql,/owner-encrypted-vault','owner-encrypted-vault',false,22000000,array\['application\/octet-stream'\]/);
 assert.match(sql,/create policy owner_vault_upload.*select auth.uid\(\).*studio_admins/);
 assert.match(workspace,/create policy owner_workspace_update.*owner_id=.*auth.uid/);
 const admin=read('admin.html');
 const app=read('studio-owner-workspace.js');
 assert.ok(admin.indexOf('studio-locations.js')<admin.indexOf('studio-owner-workspace.js'));
 assert.match(app,/locations:\[\]/);
 assert.match(app,/locations\?\.clear\(\)/);
});
test('photo vault sends only MMV1 ciphertext, round trips locally and blocks bad scopes',async()=>{
 const host={append(){}},space={hidden:false},uploads=new Map(),calls=[];
 let admin=true;
 const bucket={async upload(path,blob,params){calls.push(['upload',path,params]);uploads.set(path,blob);return {data:{path}};},
   async download(path){calls.push(['download',path]);return {data:uploads.get(path)||null};}};
 const storage={from(name){assert.equal(name,'owner-encrypted-vault');return bucket;}};
 const s={storage,auth:{async getUser(){return {data:{user:{id:a,email_confirmed_at:'yes'}}};}},
   from(name){assert.equal(name,'studio_admins');return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:admin?{user_id:a}:null};}};}};
 const sandbox={Blob,File,crypto,TextEncoder,TextDecoder,Uint8Array,DataView,URL,Set,JSON,
   window:{MonseAPI:{async deliveryClient(){return s;}},addEventListener(){}},
   document:{getElementById(id){return id==='ownerVault'?host:space;},createElement(){return {append(){},setAttribute(){}};}},
   MutationObserver:class{observe(){}},confirm(){return false;},setTimeout};
 vm.runInNewContext(read('owner-vault.js'),sandbox);
 const vault=sandbox.window.MonseLocationPhotoVault;
 const photo=new Blob([new Uint8Array([255,216,255,7,8,9]),'synthetic bytes'],{type:'image/jpeg'});
 const phrase='A unique dummy test passphrase';
 const id=await vault.put(photo,phrase,()=>true);
 assert.equal(calls[0][1],a+'/'+id+'.vault');
 assert.deepEqual({...calls[0][2]},{contentType:'application/octet-stream',upsert:false});
 const encrypted=Buffer.from(await uploads.get(calls[0][1]).arrayBuffer());
 assert.equal(encrypted.subarray(0,4).toString(),'MMV1');
 assert.equal(encrypted.includes(Buffer.from('synthetic bytes')),false);
 assert.equal(encrypted.includes(Buffer.from('location-reference.jpg')),false);
 assert.deepEqual(Buffer.from(await (await vault.read(id,phrase,()=>true)).arrayBuffer()),Buffer.from(await photo.arrayBuffer()));
 await assert.rejects(()=>vault.read(id,'a different dummy phrase',()=>true),/Incorrect passphrase/);
 const callCount=calls.length;
 await assert.rejects(()=>vault.read('../../outside',phrase,()=>true),/Invalid private photo ID/);
 await assert.rejects(()=>vault.read(id,phrase,()=>false),/locked/);
 admin=false;
 await assert.rejects(()=>vault.read(id,phrase,()=>true),/Verified studio owner/);
 space.hidden=true;
 await assert.rejects(()=>vault.put(photo,phrase,()=>true),/locked/);
 assert.equal(calls.length,callCount);
});
