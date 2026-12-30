#!/usr/bin/env node
// Local packaging only: no network, Cloudflare CLI, billing, or credential access.
import {createHash} from 'node:crypto';
import {mkdir,realpath,writeFile,readFile,rm} from 'node:fs/promises';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const allowed=[
 'cloudflare/b2-retention-worker.js',
 'cloudflare/b2-storage.js',
 'cloudflare/wrangler.b2-retention.example.toml',
 'cloudflare/d1/002-b2-quota.sql',
 'cloudflare/d1/005-client-records.sql',
 'cloudflare/d1/006-b2-delivery.sql',
 'cloudflare/d1/007-b2-retention.sql'
];
const name=p=>p.replace(/^cloudflare\//,'');
const digest=v=>createHash('sha256').update(v).digest('hex');
const under=(parent,child)=>{const back=relative(parent,child);return back===''||!isAbsolute(back)&&back!=='..'&&!back.startsWith('..'+sep);};
async function main(){
 const [command,requested,...rest]=process.argv.slice(2);
 if(command!=='--out'||!requested||rest.length)throw Error('Usage: node cloudflare/prepare-b2-retention.mjs --out <new directory outside the repo>');
 const target=resolve(requested), parent=await realpath(dirname(target));
 const out=join(parent,target.split(sep).at(-1));
 if(under(await realpath(root),out))throw Error('Output must be outside the repository.');
 const input=await Promise.all(allowed.map(async p=>[name(p),await readFile(join(root,p))]));
 const config=input.find(([p])=>p==='wrangler.b2-retention.example.toml')[1].toString('utf8');
 const required=[/^main = "b2-retention-worker\.js"$/m,/^workers_dev = false$/m,/^preview_urls = false$/m,/^DELIVERY_B2_D1_RETENTION = "false"$/m];
 if(required.some(pattern=>!pattern.test(config))||/^\s*(routes?|zone_id|account_id|B2_APPLICATION_KEY_ID|B2_APPLICATION_KEY)\s*=/m.test(config))throw Error('Refusing to package a retention template that is not private, disabled and credential-free.');
 if((config.match(/^database_id = "REPLACE_WITH_VERIFIED_[A-Z0-9_]+_DATABASE_ID"$/gm)||[]).length!==2)throw Error('D1 settings must remain placeholders in the packaged template.');
 await mkdir(out,{mode:0o700});
 try{
  await mkdir(join(out,'d1'),{mode:0o700});
  for(const [p,bytes] of input)await writeFile(join(out,p),bytes,{flag:'wx',mode:0o600});
  const manifest={purpose:'Cloudflare native gallery retention: staging source only; no deployment',files:Object.fromEntries(input.map(([p,v])=>[p,digest(v)]))};
  await writeFile(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
 }catch(error){
  await rm(out,{recursive:true,force:true});
  throw error;
 }
 console.log('Prepared seven allowlisted source files and a checksum manifest. Delivery remains disabled; no services contacted.');
}
main().catch(error=>{console.error(error.code==='EEXIST'?'Refusing to overwrite an existing directory.':error.message);process.exitCode=1;});
