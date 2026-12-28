const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../studio-academics.js');
const Planning=require('../studio-planning-tools.js');
test('one-assignment scenario agrees with original single-weight calculator',()=>{
 const r=A.model(75,80,[{weight:30,score:''}]);
 assert.equal(r.outcome,'possible');assert.equal(r.completedWeight,70);
 assert.equal(r.needed,Planning.grade(75,30,80));
});
test('weighted outcomes distinguish possible, unreachable, already met, and fully projected',()=>{
 const r=A.model(80,90,[{weight:20,score:95},{weight:40,score:''}]);
 assert.equal(r.outcome,'possible');assert.equal(r.min,51);assert.equal(r.max,91);
 assert.ok(Math.abs(r.needed-97.5)<1e-9);
 assert.equal(A.model(80,99,[{weight:20,score:95},{weight:40,score:''}]).outcome,'unreachable');
 assert.equal(A.model(80,50,[{weight:20,score:95},{weight:40,score:''}]).outcome,'met');
 assert.equal(A.model(80,70,[{weight:20,score:0}]).max,64);
 assert.equal(A.model(0,92,[{weight:100,score:''}]).needed,92);
});
test('missing grades, invalid scores and overweight scenarios are rejected; zero is not blank',()=>{
 assert.throws(()=>A.model('',80,[{weight:30,score:''}]),/current and target/);
 assert.throws(()=>A.model(80,90,[{weight:0,score:100}]),/positive/);
 assert.throws(()=>A.model(80,90,[{weight:70,score:100},{weight:30.01,score:''}]),/exceed/);
 assert.throws(()=>A.model(80,90,[{weight:30,score:101}]),/scores/);
 assert.equal(A.model(100,80,[{weight:20,score:0}]).min,80);
});
test('deadline creates a compatible one-time School task and rejects invalid dates',()=>{
 assert.deepEqual(A.assignment('Final project','2028-02-29','Typography (Spring 2028)'),{title:'Typography (Spring 2028) · Final project',due:'2028-02-29',category:'School',repeat:'none',done:false});
 assert.throws(()=>A.assignment('Report','2027-02-29','Studio'),/valid due date/);
 assert.throws(()=>A.assignment(' ','2027-01-15',''),/assignment name/);
 assert.equal(A.assignment('x'.repeat(110),'2027-01-15','a'.repeat(300)).title.length,150);
});
test('calendar export limits to unfinished School tasks and safely handles reminders and Unicode',()=>{
 const normal={...A.assignment('Diseño, sesión; edición '+'ó'.repeat(40),'2027-01-03','Visuales'),id:'pending-1'};
 const other={...normal,title:'Not School',category:'Business',id:'other'};
 const done={...normal,title:'Done',done:true,id:'done'};
 const injected={...normal,title:'line\nBEGIN:VEVENT',id:'injected'};
 assert.deepEqual(A.upcoming([other,done,normal]),[normal]);
 const file=A.calendar([other,done,normal,injected],{alarm:true,now:new Date('2026-12-28T00:00:00Z')});
 assert.match(file,/DTSTART;VALUE=DATE:20270103/);
 assert.match(file,/UID:pending-1@monsemedia.local/);
 assert.match(file,/\\, sesión\\; edición/);
 assert.match(file,/SUMMARY:line\\nBEGIN:VEVENT/);
 assert.equal((file.match(/^BEGIN:VEVENT/gm)||[]).length,2);
 assert.doesNotMatch(file,/UID:(other|done)/);
 assert.match(file,/BEGIN:VALARM\r\nTRIGGER:-P1D/);
 assert.ok(file.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
 assert.doesNotMatch(A.calendar([normal]),/VALARM/);
});
