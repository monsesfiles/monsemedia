import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import A from '../../studio-attention.js';
const today='2026-12-28';
test('unknown, stale, completed and zero values produce no action links',()=>{
 const data={today,tasks:[{due:today,done:true},{done:false},{due:today,done:null}],inquiries:'—',edits:'00',booking:{asOf:'2026-12-27',pending:4,due:5,confirmedToday:2}};
 assert.deepEqual(A.actions(data),[]);
});
test('separates actionable Today entries from overdue and inbox counts',()=>{
 const tasks=[{done:false,due:today},{done:false,due:'2026-12-27'},{done:false,due:'2026-12-29'}];
 const rows=A.actions({today,tasks,booking:{asOf:today,confirmedToday:2,pending:1,due:0},inquiries:'02',edits:'1'});
 assert.deepEqual(rows.map(r=>[r.group,r.n,r.label]),[['today',2,'confirmed sessions'],['today',1,'task due'],['attention',1,'overdue task'],['attention',2,'open inquiries'],['attention',1,'pending booking change'],['attention',1,'open photo edit']]);
 assert.equal(rows.find(r=>r.filter).href,'#studioProjects');assert.ok(rows.some(r=>r.href==='#workflowStudio'));
});
test('Studio-only markup leaves calendar controls and data loading untouched',()=>{
 const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 const html=read('admin.html'),script=read('studio-attention.js');
 assert.ok(html.indexOf('id="studioAttention"')>html.indexOf('id="workspace"'));
 assert.match(html,/id="desktopCalendarMonth"/);assert.match(html,/id="studioAttention" data-ops-show="overview"/);
 assert.doesNotMatch(read('client.html')+read('dashboard.html'),/studio-attention\.js/);
 assert.doesNotMatch(script,/fetch\(|deliveryClient|localStorage|sessionStorage/);
 assert.match(read('studio-workflow.js'),/brief=\{pending:activeRequests.length,due,confirmedToday,asOf\}/);
});
