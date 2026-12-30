import test from 'node:test';
import assert from 'node:assert/strict';
import care from '../../studio-cat-care-core.js';
test('defaults to Monday or Wednesday without inventing completions from legacy data',()=>{
 const legacy={care:[{name:'Old checklist item',next:'2026-12-01',done:true}],litterDone:'2026-12-02'};
 assert.equal(care.next(legacy,'2026-12-29').litter.date,'2026-12-30');
 assert.equal(care.next(legacy,'2026-12-31').filter.date,'2027-01-04');
 assert.equal(care.next(legacy,'2026-12-29').litter.lastCompleted,null);
 assert.equal(care.normalize(legacy).history.length,0);
});
test('explicit move allows other weekdays and keeps an overdue date visible',()=>{
 const base=Object.freeze(care.normalize());
 const s=care.move(base,'litter','2026-12-31','2026-12-29');
 assert.equal(base.schedule.litter,null);
 assert.equal(care.next(s,'2027-01-02').litter.date,'2026-12-31');
 assert.equal(care.next(s,'2027-01-02').filter.date,'2027-01-04');
 assert.throws(()=>care.move(s,'litter','2026-12-28','2026-12-29'),/future/);
});
test('completion records the actual day, advances only that routine and prevents a duplicate tap',()=>{
 const s=care.move({},'litter','2026-12-31','2026-12-29');
 const done=care.complete(s,'litter','2027-01-02');
 assert.deepEqual(done.history,[{kind:'litter',due:'2026-12-31',completed:'2027-01-02'}]);
 assert.equal(care.next(done,'2027-01-02').litter.date,'2027-02-01');
 assert.equal(care.next(done,'2027-01-02').filter.lastCompleted,null);
 assert.throws(()=>care.complete(done,'litter','2027-01-02'),/already/);
 assert.equal(care.complete({},'filter','2026-12-31').schedule.filter,'2027-01-04');
 const early=care.complete(care.move({},'litter','2027-01-05','2026-12-30'),'litter','2026-12-30');
 assert.equal(early.schedule.litter,'2027-01-04');
});
test('spending uses actual dated purchases and integer cents',()=>{
 const a=care.addSupply({}, {date:'2026-12-31',label:'Litter',amount:'12.34'},'2027-01-05');
 const b=care.addSupply(a,{date:'2027-01-04',label:'Vet / care',amount:'21.54'},'2027-01-05');
 assert.deepEqual(care.spending({...b,estimatedSpend:999},'2026-12'),{cents:1234,count:1});
 assert.deepEqual(care.spending(b,'2027-01'),{cents:2154,count:1});
 assert.throws(()=>care.addSupply(b,{date:'2027-01-06',label:'Treats',amount:'2'},'2027-01-05'),/actual/);
});
test('appointments, recorded care and low stock do not alter one another',()=>{
 const a=care.setVet({},'2027-01-09','2027-01-05');
 const b=care.addCareNote(a,{kind:'weight',date:'2027-01-05',weight:'6.35',note:'At home'},'2027-01-05');
 const c=care.addCareNote(b,{kind:'vaccine',date:'2027-01-04',note:'Recorded by owner'},'2027-01-05');
 const d=care.setLow(c,'food',true);
 assert.equal(c.low.food,false);
 assert.deepEqual(d.notes[1],{kind:'weight',date:'2027-01-05',weight:6.35,note:'At home'});
 assert.equal(d.history.length,0);
 assert.equal(care.spending(d,'2027-01').cents,0);
 assert.equal(care.nextVet(d,'2027-01-09'),'2027-01-09');
 assert.equal(care.nextVet(d,'2027-01-10'),null);
 assert.equal(d.nextVetDate,'2027-01-09');
 assert.equal(care.setVet(d,'','2027-01-05').nextVetDate,null);
});
test('normalization rejects invalid dates and repeated chore completions',()=>{
 const row={kind:'litter',due:'2028-02-28',completed:'2028-02-29'};
 const s=care.normalize({schedule:{litter:'2027-02-29'},history:[row,row,{kind:'filter',due:'2027-01-02'}],supplies:[{date:'2027-01-03',label:'Bad',cents:-1}],low:{litter:'true'}});
 assert.equal(s.schedule.litter,null);assert.deepEqual(s.history,[row]);assert.equal(s.supplies.length,0);assert.equal(s.low.litter,false);
});
