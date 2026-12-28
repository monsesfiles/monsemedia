import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../studio-creative-core.js';
test('service templates are separate and editable',()=>{
 const wedding=C.template('wedding'), grad=C.template('graduation');
 assert.notDeepEqual(wedding,grad);wedding.pop();assert.notEqual(wedding.length,C.template('wedding').length);
 assert.deepEqual(C.template('__proto__'),C.template('portrait'));
});
test('does not invent missing call sheet details or unreasonable date-time',()=>{
 const r=C.build({date:'2026-02-31',start:'28:20',duration:'900',type:'video'});
 assert.deepEqual(r.schedule,[]);assert.equal(r.shots.length,0);assert.equal(r.project.date,'');
 assert.ok(r.missing.includes('Crew or owner-confirmed solo coverage'));
 assert.equal(r.outline.length,3);assert.match(C.asText(r),/No timeline calculated/);
 const overnight=C.build({start:'23:30',duration:'60'});
 assert.deepEqual(overnight.schedule,[]);assert.ok(overnight.missing.some(s=>s.includes('midnight')));
});
test('builds tentative timings from entered details and checked shots into the draft',()=>{
 const r=C.build({title:'Example',date:'2026-06-01',type:'video',start:'09:00',duration:'60',zone:'America/Chicago',location:'Test venue',crew:'Solo coverage',shots:'wide\nportrait\n'});
 assert.deepEqual(r.missing,[]);assert.equal(r.schedule.at(-1).time,'10:00');
 const text=C.asText(r,[1]);assert.match(text,/\[ \] wide/);assert.match(text,/\[x\] portrait/);assert.match(text,/DRAFT CALL SHEET/);
 assert.match(text,/This does not confirm a booking or notify anyone/);
});
test('files load only in Studio and controls stay within signed-in workspace',()=>{
 const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 const admin=read('admin.html'),ui=read('studio-creative-ui.js');
 assert.ok(admin.indexOf('id="studioCreativePlanner"')>admin.indexOf('id="workspace"'));
 for(const file of ['studio-creative-core.js','studio-creative-ui.js','studio-creative.css']){
  assert.ok(admin.includes(file));for(const portal of ['dashboard.html','client.html'])assert.ok(!read(portal).includes(file));
 }
 assert.doesNotMatch(ui,/fetch\(|localStorage|sessionStorage/);
 assert.match(ui,/if\(workspace.hidden\)clear\(\)/);
});
