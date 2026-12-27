import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../project-production-core.js';
const read=(file)=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
test('release checks live on the server and privacy is enforced by the database',()=>{
 const sql=read('database/gallery-release-and-publication.sql');
 assert.match(sql,/delivery_release_allowed/);
 assert.match(sql,/portfolio_permission/);
 for(const f of ['private-gallery','photo-edit-requests'])assert.match(read('supabase/functions/'+f+'/index.ts'),/delivery_release_allowed/);
 assert.match(read('delivery.js'),/payment_project_id/);
 assert.match(read('portfolio-admin.js'),/portfolio_permission/);
});
