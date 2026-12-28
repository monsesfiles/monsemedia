import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../studio-capacity-core.js';
test('deduplicates overlapping private blocks and identifies session start conflicts and school due',()=>{
 const r=C.build({date:'2026-12-29',budget:'18',shoots:'4',editing:'3',buffer:'1',
 blocks:'2026-12-28 10:00-12:00 work\n2026-12-28 11:00-13:00 school',
 tasks:[{due:'2026-12-28',category:'School',done:false},{due:'2026-12-28',category:'Business',done:true}],
 calendar:{month:'2026-12',starts:[{day:'2026-12-28',time:'11:30'},{day:'2026-12-28',time:'13:00'}]}});
 assert.equal(r.days[0].date,'2026-12-28');assert.equal(r.fixedHours,3);assert.equal(r.total,7);
 assert.equal(r.days[0].sessions,2);assert.equal(r.days[0].school,1);assert.equal(r.days[0].due,1);
 assert.deepEqual(r.days[0].startsInside,['11:30']);assert.equal(r.days[0].overlaps,1);
 assert.equal(r.days.at(-1).sessions,null);assert.equal(r.days[1].sessions,0);
});
test('unknown estimates/records do not become zero; rejects invalid shifts',()=>{
 const r=C.build({date:'2026-12-28',budget:'10',shoots:'',editing:'0',buffer:'0',blocks:'2026-12-28 20:00-01:00 work\n2027-01-04 10:00-11:00 school'});
 assert.deepEqual(r.invalid,[1,2]);assert.equal(r.total,null);
 assert.equal(r.days[0].sessions,null);assert.equal(r.days[0].due,null);
 assert.equal(C.build({date:'2026-02-30'}).days.length,0);
 assert.equal(C.build({date:'2026-12-29',budget:'1',shoots:'2',editing:'1',buffer:'1'}).total,-3);
});
test('admin-only integration exposes timing-only snapshot and adds no planner query',()=>{
 const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 assert.match(read('admin.html'),/id="studioWeeklyCapacity"/);
 assert.doesNotMatch(read('client.html')+read('dashboard.html'),/studio-capacity/);
 assert.doesNotMatch(read('studio-capacity-ui.js'),/fetch\(|deliveryClient|localStorage|sessionStorage/);
 assert.match(read('studio-planner.js'),/capacitySnapshot\(\)[\s\S]+calendarState!=="ready"/);
 assert.match(read('studio-planner.js'),/\.map\(a=>\(\{day:localDate\(a.starts_at\),time:clock.format/);
});
