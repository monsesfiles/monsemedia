import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url),{build}=require('../../portfolio-static.js');
const manifest=JSON.parse(fs.readFileSync(new URL('../../portfolio-manifest.json',import.meta.url),'utf8'));
const originals=Array.from({length:30},(_,i)=>({src:'original'+(i+1)}));
const base={all:originals,photography:[],videography:[],'graphic-design':[],'web-design':[]};
const names=Object.fromEntries(Object.keys(base).map(x=>[x,x]));
// Self-contained staged fixture: same shape, capacity and slot math as the recovered
// selections, without depending on any recovery copy in the repository.
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function photo(n,category,position){
 return {id:id(n),category,position,source:id(n)+'.jpg',src:'images/portfolio-migrated/'+id(n)+'.jpg',bytes:1000+n,mime:'image/jpeg'};
}
const staged={
 version:1,active:false,captured:'2026-12-29',
 capacity:[{category:'all',capacity:40},{category:'graphic-design',capacity:10},{category:'photography',capacity:50},{category:'videography',capacity:10},{category:'web-design',capacity:10}],
 originals:[{position:9,original_number:12},{position:12,original_number:9},{position:30,original_number:null},{position:31,original_number:30}],
 photos:[photo(1,'all',3),photo(2,'all',10),photo(3,'all',29),photo(4,'all',30),
  ...Array.from({length:20},(_,i)=>photo(5+i,'photography',i+1))]
};
test('staged manifest preserves all recovered rows and never activates missing files',()=>{
 assert.equal(staged.photos.length,24);assert.equal(staged.active,false);assert.equal(build(staged,base,originals,names),null);
 const ready=build({...staged,active:true},base,originals,names);
 assert.equal(ready.photography.length,50);assert.equal(ready.all.length,40);
 assert.equal(ready.all[8].src,'original12');assert.equal(ready.all[11].src,'original9');assert.equal(ready.all[30].src,'original30');
 assert.equal(ready.photography[0].src,staged.photos.find(x=>x.category==='photography'&&x.position===1).src);
 assert.equal(base.all[8].src,'original9');
});
test('active manifest requires the exact repository JPEGs and verified byte counts',()=>{
 if(!manifest.active)return;
 assert.ok(build(manifest,base,originals,names));
 for(const p of manifest.photos){const data=fs.readFileSync(new URL('../../'+p.src,import.meta.url));assert.equal(data.length,p.bytes);assert.equal(data[0],0xff);assert.equal(data[1],0xd8);}
});
test('rejects unsafe URL or duplicate slot',()=>{
 const invalid=structuredClone(staged);invalid.active=true;invalid.photos[0].src='https://example.com/img.jpg';assert.throws(()=>build(invalid,base,originals,names));
 const dupe=structuredClone(staged);dupe.active=true;dupe.photos[1].position=dupe.photos[0].position;assert.throws(()=>build(dupe,base,originals,names));
});
