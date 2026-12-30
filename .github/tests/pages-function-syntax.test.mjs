import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../functions/',import.meta.url));
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
test('All Pages Function JavaScript modules parse before deployment',()=>{
 for(const file of walk(root).filter(f=>f.endsWith('.js'))){
  const r=spawnSync(process.execPath,['--input-type=module','--check'],{input:fs.readFileSync(file),encoding:'utf8'});
  assert.equal(r.status,0,path.relative(root,file)+' failed to parse\n'+r.stderr);
 }
});

test('All /api Pages Functions are included in the deployed route manifest',()=>{
 const routes=JSON.parse(fs.readFileSync(new URL('../../_routes.json',import.meta.url),'utf8'));
 const matches=(pattern,url)=>pattern.endsWith('*')?url.startsWith(pattern.slice(0,-1)):pattern===url;
 for(const file of fs.readdirSync(path.join(root,'api')).filter(p=>p.endsWith('.js'))){
  const url='/api/'+file.slice(0,-3);
  assert.ok(routes.include.some(p=>matches(p,url))&&!routes.exclude.some(p=>matches(p,url)),url+' is missing from _routes.json');
 }
});
