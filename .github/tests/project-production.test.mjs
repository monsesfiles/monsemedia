import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../project-production-core.js';
const read=(file)=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
test('currency parsing is exact; missing values are not zero',()=>{
 assert.equal(C.parseCents('150.05'),15005);
 assert.equal(C.parseCents('0.01'),1);
 assert.equal(C.parseCents('0'),0);
 assert.equal(C.parseCents('',true),null);
 for(const invalid of ['', '1e2', '12.345', '-10','NaN','1000000.01'])assert.throws(()=>C.parseCents(invalid));
});
test('ledger totals include refunds and omit voided records',()=>{
 const payments=[{kind:'payment',amount_cents:5000,voided_at:null},{kind:'payment',amount_cents:10000,voided_at:null},{kind:'refund',amount_cents:2000,voided_at:null},{kind:'payment',amount_cents:90000,voided_at:'2026-12-26'}];
 assert.deepEqual(C.summarize({total_cents:30000,deposit_cents:10000},payments),{paid:13000,remaining:17000,depositRemaining:0,credit:0});
 assert.equal(C.summarize({total_cents:null,deposit_cents:null},payments).remaining,null);
 assert.deepEqual(C.summarize({total_cents:10000,deposit_cents:5000},payments),{paid:13000,remaining:0,depositRemaining:0,credit:3000});
});
test('tracking is opt-in and isolated from existing gallery access',()=>{
 const sql=read('database/project-production.sql');
 assert.match(sql,/client_visible boolean not null default false/);
 assert.equal((sql.match(/enable row level security/g)||[]).length,2);
 assert.match(sql,/revoke all on public.project_production, public.project_payment_records from public, anon, authenticated/);
 assert.match(sql,/p.account_id=\(select auth.uid\(\)\)/);
 assert.match(sql,/grant update\(voided_at\)/);
 assert.doesNotMatch(sql,/alter table public\.(projects|delivery_galleries|delivery_files)/);
});
test('client and admin modules are integrated and clear private state',()=>{
 const a=read('admin.html'),d=read('dashboard.html'),ajs=read('admin.js'),djs=read('dashboard.js');
 for(const html of [a,d]){assert.match(html,/project-production-core\.js/);assert.match(html,/project-production-ui\.js/);assert.match(html,/project-production\.css/);}
 assert.match(ajs,/MonseProduction\?\.resetAdmin\(\)/);
 assert.match(ajs,/MonseProduction\?\.loadAdmin\(id\)/);
 assert.match(djs,/MonseProduction\?\.resetClient\(\)/);
 assert.match(djs,/MonseProduction\?\.loadClient\(data\)/);
 assert.match(a,/id="productionConfirmed" required/);
});
test('imported accounts link only intentionally through a studio-checked verified email lookup',()=>{
 const sql=read('database/project-account-link.sql');
 assert.match(sql,/studio_production_private\.link_verified_account/);
 assert.match(sql,/u\.email_confirmed_at is not null/);
 assert.match(sql,/a\.user_id=auth\.uid\(\)/);
 assert.match(sql,/where id=p_project and account_id is null/);
 assert.match(sql,/security invoker set search_path=''/);
 assert.match(sql,/revoke all on function public\.studio_link_verified_project_account\(uuid\) from public,anon,authenticated/);
});
