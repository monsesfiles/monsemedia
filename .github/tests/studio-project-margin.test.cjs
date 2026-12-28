const {test}=require('node:test');
const assert=require('node:assert/strict');
const {estimate}=require('../../studio-project-margin.js');
test('computes contribution, margin and effective hourly from direct costs and all time types',()=>{
  assert.deepEqual(estimate({quote:'1200.25',vendor:'100.50',materials:'40.25',travelCost:'30.50',otherCost:'29',shoot:'2.5',edit:'4',travelTime:'.5',admin:'1'}),{
    quote:120025,spending:20025,contribution:100000,hours:8,margin:100000/120025*100,effectiveHourly:12500
  });
});
test('keeps a cost overage negative, including negative half-cent effective-hour rounding',()=>{
  assert.deepEqual(estimate({quote:'200',materials:'500',edit:'12'}),{quote:20000,spending:50000,contribution:-30000,hours:12,margin:-150,effectiveHourly:-2500});
  assert.equal(estimate({quote:'0',otherCost:'.01',admin:'2'}).effectiveHourly,-1);
});
test('zero quote or hour totals do not divide by zero',()=>{
  assert.deepEqual(estimate({quote:'0'}),{quote:0,spending:0,contribution:0,hours:0,margin:null,effectiveHourly:null});
  assert.equal(estimate({quote:'0',shoot:'4',vendor:'100'}).effectiveHourly,-2500);
  assert.equal(estimate({quote:'10'}).effectiveHourly,null);
});
test('rejects missing quote and unsafe, ill-formed, or out-of-range numbers',()=>{
  for(const data of [{},{quote:' '},{quote:'$12'},{quote:'1,000'},{quote:'NaN'},{quote:'1e2'},{quote:'1000000.01'},{quote:'1.234'},{quote:'-5'},{quote:'2',edit:'10000.01'},{quote:'1',otherCost:'-1'}])assert.equal(estimate(data),null);
});
