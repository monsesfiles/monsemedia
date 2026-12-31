import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import core from '../../studio-work-schedule-core.js';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const id=n=>'10000000-1000-4000-8000-'+String(n).padStart(12,'0');
const p={id:id(1),start:'2027-01-01',end:'2027-01-14',rate:1600,takeHome:10000,deposit:9000};
const s=(n,status,values={})=>({id:id(n),date:'2027-01-0'+n,start:'13:00',end:'21:00',breakMinutes:30,status,...values});
test('worked and projected gross are separate, neither uses deposits or entered take-home',()=>{
 const q={...p,shifts:[s(2,'worked'),s(3,'scheduled'),s(4,'worked',{end:'21:15'})]};
 assert.deepEqual(core.totals(q),{worked:915,scheduled:450,workedCount:2,grossWorked:24400,grossProjected:36400});
 assert.equal(core.totals({...q,rate:null}).grossProjected,null);
});
test('rejects impossible dates, overlapping shifts, invalid rates, breaks and excessive periods',()=>{
 assert.equal(core.validDate('2027-02-29'),false);
 assert.equal(core.period({...p,end:'2027-03-05'}),false);
 assert.equal(core.period({...p,rate:-1}),false);
 assert.equal(core.shift(s(2,'worked',{breakMinutes:481}),p),false);
 assert.equal(core.shift(s(2,'worked',{end:'01:00'}),p),false);
 assert.equal(core.shift(s(2,'worked',{date:'2027-01-15'}),p),false);
 const a=s(2,'worked'),b=s(3,'worked',{date:a.date,start:'20:00'});
 assert.equal(core.overlaps(a,b),true);
 assert.equal(core.normalize([{...p,shifts:[a,b]}])[0].shifts.length,1);
});
test('shift planner is outside the existing finance form; saving touches only Work Schedule in the Cloudflare workspace',()=>{
 const html=read('admin.html'),workspace=read('studio-owner-workspace.js'),ui=read('studio-work-schedule.js');
 const finance=html.match(/<form id="financePlan">[\s\S]*?<\/form>/)[0];
 assert.ok(!/workSchedule|workPeriodForm|workShiftForm/.test(finance));
 assert.match(html,/<section id="studioWorkSchedule"[^>]+data-studio-finance-panel="shifts"/);
 assert.match(workspace,/shiftOnly&&\(db\|\|!shiftCore\)/);
 assert.match(workspace,/shiftOnly\?\{\.\.\.basePlan,workSchedule:shiftCore\.normalize\(key\)\}/);
 assert.match(workspace,/MonseStudioPrivate\.save\('workspace',plan,stamp\)/);
 assert.doesNotMatch(ui,/\bfetch\(|localStorage|sessionStorage/);
});
