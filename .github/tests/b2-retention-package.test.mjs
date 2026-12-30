import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
const exec=promisify(execFile),cmd=fileURLToPath(new URL('../../cloudflare/prepare-b2-retention.mjs',import.meta.url));
test('packages exactly the named worker sources, safe template and schema, with no overwrite',async()=>{
 const root=await mkdtemp(join(tmpdir(),'mm-retention-staging-')),out=join(root,'prepared');
 try{
  await exec(process.execPath,[cmd,'--out',out]);
  const manifest=JSON.parse(await readFile(join(out,'manifest.json'),'utf8'));
  assert.deepEqual((await readdir(out)).sort(),['b2-retention-worker.js','b2-storage.js','d1','manifest.json','wrangler.b2-retention.example.toml']);
  assert.deepEqual(Object.keys(manifest.files).sort(),['b2-retention-worker.js','b2-storage.js','d1/002-b2-quota.sql','d1/005-client-records.sql','d1/006-b2-delivery.sql','d1/007-b2-retention.sql','wrangler.b2-retention.example.toml']);
  for(const [p,want] of Object.entries(manifest.files)){
   const bytes=await readFile(join(out,p));assert.equal(createHash('sha256').update(bytes).digest('hex'),want);
  }
  const config=await readFile(join(out,'wrangler.b2-retention.example.toml'),'utf8');
  assert.match(config,/^workers_dev = false$/m);assert.match(config,/^preview_urls = false$/m);
  assert.match(config,/^DELIVERY_B2_D1_RETENTION = "false"$/m);assert.doesNotMatch(config,/^\s*B2_APPLICATION_KEY\s*=/m);
  assert.equal(JSON.stringify(manifest).includes('key-id'),false);
  // Import the exact prepared Worker package. It must expose scheduled only,
  // use no network on import, and must not contact services in its off state.
  const worker=await import(pathToFileURL(join(out,'b2-retention-worker.js')).href);
  assert.deepEqual(Object.keys(worker.default),['scheduled']);
  assert.deepEqual(await worker.processDueDeliveryMedia({}, {bucket:()=>assert.fail('No provider when disabled')}),{active:false,completed:0,removed:0,retrying:0});
  await assert.rejects(exec(process.execPath,[cmd,'--out',out]),/Refusing to overwrite/);
  await assert.rejects(exec(process.execPath,[cmd,'--out',fileURLToPath(new URL('../../forbidden-output',import.meta.url))]),/outside the repository/);
 }finally{await rm(root,{recursive:true,force:true});}
});
