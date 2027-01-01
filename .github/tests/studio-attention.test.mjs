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
 assert.match(read('studio-workflow.js'),/brief=\{pending:changesReady\?activeRequests\.length:null,due,confirmedToday,asOf\}/);
});

test('Ash ranks at most three distinct tools, combining booking and payment triage',()=>{
 const r=A.nextActions({
  today:'2026-12-29',
  tasks:[{done:false,due:'2026-12-28',title:'PRIVATE MARKER'},{done:false,due:'2026-12-29'}],
  booking:{asOf:'2026-12-29',pending:2,due:1},inquiries:3,edits:'4'
 });
 assert.deepEqual(r.actions.map(x=>x.toolId),['tasks','workflow','projects']);
 assert.match(r.actions[1].label,/1 payment deadline and 2 booking changes/);
 assert.equal(r.actions.filter(x=>x.toolId==='tasks').length,1);
 assert.match(r.text,/more to review/);
 assert.doesNotMatch(JSON.stringify(r),/PRIVATE MARKER/);
});
test('unknown or stale data never turns into a reassuring zero',()=>{
 const r=A.nextActions({today:'2026-12-29',booking:{asOf:'2026-12-28',pending:99,due:99},edits:'—'});
 assert.deepEqual(r.actions,[]);
 assert.match(r.text,/don’t have enough verified information/);
 assert.match(r.text,/couldn’t verify: dated tasks, bookings and payments, inquiries, photo edit requests/);
 const clean=A.nextActions({today:'2026-12-29',tasks:[{done:false,due:'2026-11-31'}],booking:{asOf:'2026-12-29',pending:0,due:0},inquiries:0,edits:'0'});
 assert.deepEqual(clean.actions,[]);
 assert.match(clean.text,/Nothing urgent showed up in what I could verify/);
 assert.doesNotMatch(clean.text,/couldn’t verify/);
});
test('partial data still supplies verified next actions; Spanish commands stay local',()=>{
 assert(A.nextMatches('Ash, ¿Qué hago primero?'));
 assert(A.nextMatches('What should I do next?'));
 assert(!A.nextMatches('Write an email to ask what should I do next'));
 const r=A.nextActions({today:'2026-12-29',inquiries:1},true);
 assert.equal(r.actions[0].toolId,'projects');
 assert.match(r.actions[0].label,/1 consulta abierta/);
 assert.match(r.text,/No pude verificar/);
 const read=name=>readFileSync(new URL('../../'+name,import.meta.url),'utf8');
 const html=read('admin.html'),ash=read('ace.js');
 assert.match(html,/data-ace-local="What should I do next\?"/);
 assert(ash.indexOf('if(nextCommand())')<ash.indexOf('const data=await api({action:\'ask\''));
 assert.match(ash,/nextCommand\(\)\|\|musicCommand\(\)/);
});

test('missing payment data does not suppress a verified booking priority',()=>{
 const r=A.nextActions({today,booking:{asOf:today,pending:1,due:null}});
 assert.equal(r.actions[0].label,'Review 1 booking change');
 assert.match(r.text,/couldn’t verify:.*bookings and payments/);
 const es=A.nextActions({today,booking:{asOf:today,pending:null,due:2}},true);
 assert.equal(es.actions[0].label,'Revisar 2 plazos de pago');
 assert.match(es.text,/No pude verificar:.*reservas y pagos/);
});
