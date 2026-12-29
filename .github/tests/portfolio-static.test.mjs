import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url),{build}=require('../../portfolio-static.js');
const staged=JSON.parse(fs.readFileSync(new URL('../../portfolio-recovery-20261229.json',import.meta.url),'utf8'));
const manifest=JSON.parse(fs.readFileSync(new URL('../../portfolio-manifest.json',import.meta.url),'utf8'));
const originals=Array.from({length:30},(_,i)=>({src:'original'+(i+1)}));
const base={all:originals,photography:[],videography:[],'graphic-design':[],'web-design':[]};
const names=Object.fromEntries(Object.keys(base).map(x=>[x,x]));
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
 for(const photo of manifest.photos){const data=fs.readFileSync(new URL('../../'+photo.src,import.meta.url));assert.equal(data.length,photo.bytes);assert.equal(data[0],0xff);assert.equal(data[1],0xd8);}
});
test('rejects unsafe URL or duplicate slot',()=>{
 const invalid=structuredClone(staged);invalid.active=true;invalid.photos[0].src='https://example.com/img.jpg';assert.throws(()=>build(invalid,base,originals,names));
 const dupe=structuredClone(staged);dupe.active=true;dupe.photos[1].position=dupe.photos[0].position;assert.throws(()=>build(dupe,base,originals,names));
});
