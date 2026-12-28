const assert=require('node:assert/strict'),core=require('../studio-action-core.js'),production=require('../project-production-core.js');
const id=n=>String(n).padStart(8,'0')+'-1111-4111-8111-111111111111';
const monday='2026-12-28',tuesday='2026-12-29',nextMonday='2027-01-04';
const shifts=[{weekday:1,shift_date:null,start_time:'12:00:00',end_time:'22:00:00',day_off:false},{weekday:1,shift_date:null,start_time:'12:00:00',end_time:'22:00:00',day_off:false},{weekday:null,shift_date:monday,day_off:true},{weekday:null,shift_date:tuesday,start_time:'09:00',end_time:'17:30',day_off:false}];
assert.equal(core.workForDay(null,monday).known,false);
assert.equal(core.workForDay(shifts,monday).shift,null);
assert.equal(core.workForDay(shifts,nextMonday).shift.label,'Work · 12:00 PM – 10:00 PM CT');
assert.equal(core.workForDay(shifts,tuesday).shift.label,'Work · 9:00 AM – 5:30 PM CT');
assert.equal(core.workForDay(shifts,'2026-12-30').shift,null);
assert.equal(core.workForDay([{weekday:1,start_time:'22:00',end_time:'12:00'}],monday).known,false);
assert.equal(core.validDay('2026-02-30'),false);
const p=(n,extra={})=>({id:id(n),name:'Client '+n,status:'approved',published:false,...extra});
const complete={
 projects:[p(1,{status:'pending'}),p(2),p(3),p(4,{status:'cancelled'}),p(5,{published:true}),p(6),p(7,{status:'delivered'}),p(8)],
 changes:[{id:id(100),project_id:id(2),status:'pending'},{id:id(101),project_id:id(4),status:'pending'}],
 plans:[{project_id:id(2),stage:'deposit_pending',total_cents:30000,deposit_cents:10000,deposit_due:'2026-12-27',balance_due:monday},{project_id:id(3),stage:'ready',total_cents:10000,deposit_cents:1000,deposit_due:monday,delivery_due:monday},{project_id:id(4),stage:'ready',total_cents:5000,deposit_cents:5000,deposit_due:monday},{project_id:id(5),stage:'ready',delivery_due:monday},{project_id:id(6),stage:'editing',delivery_due:monday},{project_id:id(7),stage:'delivered',total_cents:5000,balance_due:monday},{project_id:id(8),stage:'booked',total_cents:5000,deposit_cents:5000,deposit_due:monday}],
 payments:[{id:id(200),project_id:id(2),kind:'payment',amount_cents:10000,voided_at:null},{id:id(201),project_id:id(2),kind:'refund',amount_cents:2500,voided_at:null},{id:id(202),project_id:id(2),kind:'payment',amount_cents:50000,voided_at:monday},{id:id(203),project_id:id(3),kind:'payment',amount_cents:10000}],
 appointments:[{project_id:id(8),status:'cancelled'}],
 directGalleries:[{id:id(301),title:'Uploaded draft',published:false,fileCount:6},{id:id(302),title:'Empty draft',published:false,fileCount:0},{id:id(303),title:'Published gallery',published:true,fileCount:4}],
 tasks:[{id:id(501),title:'Typography assignment',category:'School',due:monday,done:false},{id:id(502),title:'Finished essay',category:'School',due:monday,done:true},{id:id(503),title:'Future project',category:'School',due:tuesday,done:false}],
 production
};
const result=core.needs(complete,monday);
assert.deepEqual(result.rows.booking.map(x=>x.key),[id(1),id(100)]);
assert(result.rows.payment.some(x=>x.key===id(2)&&x.detail.includes('$25.00')&&x.detail.includes('$225.00')));
assert(result.rows.payment.some(x=>x.key===id(7))); // delivered projects may still have outstanding balance
assert(!result.rows.payment.some(x=>[id(3),id(4),id(8)].includes(x.key)));
assert.deepEqual(result.rows.gallery.map(x=>x.key),[id(3),id(6),id(301)]);
assert.deepEqual(result.rows.school.map(x=>x.key),[id(501)]);
assert.equal(result.missing.length,0);
const partial=core.needs({...complete,payments:null,directGalleries:null,tasks:null},monday);
assert.equal(partial.rows.payment.length,0);assert(partial.missing.includes('client payments'));assert(partial.missing.includes('direct gallery drafts'));assert(partial.missing.includes('school tasks'));
console.log('PASS: weekday and date-specific shifts, day-off precedence, unknown and invalid schedules, nonzero action queue, refunds/voids, cancelled and delivered-project payment handling, ready and uploaded galleries, assignments, partial data.');
