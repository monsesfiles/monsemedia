const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../studio-credit-tracker.js');
const today='2026-12-28';
const credit=(score,date,source='experian',model='fico8')=>({score,date,source,model});
test('recognizes legacy scores once without treating an undated score as comparable',()=>{
  const p={creditScore:711,creditDate:''};
  assert.deepEqual(C.snapshots(p),[credit(711,'','unspecified','unspecified')]);
  C.putSnapshot(p,credit(721,'2026-12-01'),today);
  assert.deepEqual(C.snapshots(p),[credit(721,'2026-12-01'),credit(711,'','unspecified','unspecified')]);
  assert.equal(C.trend(C.snapshots(p)[0],C.snapshots(p)),null);
  C.writeSnapshots(p,[]);
  assert.equal(p.creditScore,null);
  assert.deepEqual(C.snapshots(p),[]);
});
test('compares only earlier matched scoring series and can replace a snapshot date',()=>{
  const p={};
  for(const row of [
    credit(701,'2026-11-01'),credit(645,'2026-12-02','transunion'),credit(715,'2026-12-01'),
    credit(650,'2026-12-10','experian','vantage3')
  ])C.putSnapshot(p,row,today);
  const items=C.snapshots(p),r=items.find(x=>x.score===715);
  assert.deepEqual(C.trend(r,items),{change:14,previousDate:'2026-11-01'});
  assert.equal(C.trend(items[0],items),null);
  C.putSnapshot(p,credit(720,'2026-12-15'),today,'2026-12-01|experian|fico8');
  assert.equal(C.snapshots(p).length,4);
  assert.equal(C.snapshots(p)[0].score,720);
  assert.equal(p.creditScore,720);
  assert.equal(p.creditDate,'2026-12-15');
});
test('rejects invalid ranges, inexact dates, future dates and excess entries',()=>{
  const p={};
  assert.throws(()=>C.putSnapshot(p,credit(721,'2026-02-29'),today),/not in the future/);
  assert.throws(()=>C.putSnapshot(p,credit(721,'2027-01-01'),today));
  assert.throws(()=>C.putSnapshot(p,credit(899,'2026-11-01'),today));
  assert.throws(()=>C.putSnapshot(p,credit(711.5,'2026-11-01'),today));
  assert.throws(()=>C.putSnapshot(p,credit(701,'2026-11-01','wrong'),today));
  for(let year=1900;year<2020;year++)C.putSnapshot(p,credit(700,year+'-01-01'),today);
  assert.throws(()=>C.putSnapshot(p,credit(720,'2026-12-15'),today),/120/);
  assert.equal(C.putSnapshot(p,credit(710,'1900-01-01'),today).length,120);
});
test('actions persist optional dates, prevent duplicates and retain completion when edited',()=>{
  const p={};
  C.putAction(p,{kind:'debt',title:'Compare statements',due:'2026-12-27'},'one');
  C.putAction(p,{kind:'credit',title:'Check score source',due:''},'two');
  assert.throws(()=>C.putAction(p,{kind:'debt',title:'compare statements',due:'2026-12-27'},'three'),/already open/);
  assert.throws(()=>C.putAction(p,{kind:'debt',title:'Check acct 1111 2222',due:''},'four'),/account or reference numbers/);
  p.creditActions[0].done=today;
  C.putAction(p,{kind:'debt',title:'Compare December statements',due:'2026-12-27'},'one');
  const history=C.actions(p);
  assert.deepEqual(history.map(x=>[x.id,x.done]),[['two',''],['one',today]]);
});
test('queries route to local credit only and express comparison caveats',()=>{
  assert.equal(C.isQuery('my credit history'),true);
  assert.equal(C.isQuery('acciones de deuda'),true);
  assert.equal(C.isQuery('weather'),false);
  assert.match(C.answer(null,'my credit score',today),/load your private plan/);
  assert.match(C.answer({creditScore:730,creditDate:today},'mi puntaje de crédito',today),/730.*no una consulta/);
  const p={};C.putAction(p,{kind:'credit',title:'Annotate statement',due:'2026-12-27'},'one');
  assert.match(C.answer(p,'Credit actions',today),/actions: 1\. Overdue: 1/);
});
