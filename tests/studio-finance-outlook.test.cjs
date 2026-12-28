const test=require('node:test');
const assert=require('node:assert/strict');
const O=require('../studio-finance-outlook.js');
const base={target:1200,saved:200,monthly:250};
test('savings outlook uses integer cents and rolls over December',()=>{
  const r=O.forecast(base,'2026-12');
  assert.equal(r.remaining,100000);
  assert.equal(r.months,4);
  assert.equal(r.month,'2027-04');
  assert.deepEqual(r.outlook,[95000,170000,320000]);
  assert.equal(O.forecast({target:.31,saved:.1,monthly:.07},'2026-01').months,3);
});
test('unknown, zero, achieved and out-of-calendar inputs never masquerade as estimates',()=>{
  assert.equal(O.forecast({...base,saved:null},'2026-12').state,'incomplete');
  assert.equal(O.forecast({...base,target:0},'2026-12').state,'incomplete');
  assert.equal(O.forecast({...base,monthly:0},'2026-12').state,'no-pace');
  assert.equal(O.forecast({...base,saved:1200},'2026-12').state,'reached');
  assert.equal(O.plusMonths('2026-00',2),null);
  assert.equal(O.plusMonths('9999-12',1),null);
});
test('snapshot replacement, sorting, precision and negative net values',()=>{
  let rows=O.upsert([],'2026-12',100.05,200.01);
  rows=O.upsert(rows,'2026-10',200,50);
  assert.deepEqual(O.snapshots(rows).map(x=>[x.month,x.net]),[['2026-12',-9996],['2026-10',15000]]);
  rows=O.upsert(rows,'2026-12',100.01,0);
  assert.deepEqual(rows,[{month:'2026-12',assets:100.01,liabilities:0},{month:'2026-10',assets:200,liabilities:50}]);
  assert.throws(()=>O.upsert(rows,'2026-13',100,0));
  assert.throws(()=>O.upsert(rows,'2026-12',' ',0));
  assert.throws(()=>O.upsert(rows,'2026-12',100,-1));
  assert.deepEqual(O.snapshots([{month:'2026-12',assets:'',liabilities:0}]),[]);
});
test('existing snapshots are never evicted to append the 121st one',()=>{
  const rows=Array.from({length:120},(_,i)=>({month:O.plusMonths('2000-01',i),assets:1,liabilities:2}));
  assert.throws(()=>O.upsert(rows,'2027-01',0,0),/120/);
  assert.equal(O.upsert(rows,'2000-01',0,0).length,120);
});
test('local Ash recognition never treats unknown owner figures as known',()=>{
  assert.equal(O.isQuery('What is my net worth?'),true);
  assert.equal(O.isQuery('proyección de ahorros'),true);
  assert.equal(O.isQuery('what is my credit limit?'),false);
  assert.match(O.answer(null,'my net worth','2026-12'),/load your private plan/);
  assert.match(O.answer({},'my net worth','2026-12'),/No net-worth snapshots/);
  assert.match(O.answer({},'patrimonio neto','2026-12'),/No hay registros/);
  assert.match(O.answer({goals:[{...base,name:'Car'}]},'savings forecast','2026-12'),/Car: \$1,000\.00 to go · 4 months · around 2027-04/);
  assert.match(O.answer({netWorthSnapshots:[{month:'2026-12',assets:100,liabilities:50}]},'net worth','2026-12'),/\$50\.00.*not a live balance/);
});
