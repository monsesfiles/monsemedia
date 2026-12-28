import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../../studio-milestones-core.js';

test('accepts exact real deadlines only',()=>{
  for(const input of ['','2027-2-02','2027-02-29','2028-04-31','0000-04-01','2028-02-29T00:00:00Z',null])assert.equal(core.date(input),'');
  assert.equal(core.date('2028-02-29'),'2028-02-29');
});
test('keeps only known milestone progress and valid dates in fixed order',()=>{
  assert.deepEqual(core.normalize([
    {key:'deliver',done:true,due:'bogus',clientEmail:'not copied'},
    {key:'edit',done:'true',due:'2027-03-01'},
    {key:'review',done:false},
    {key:'fake',done:true}
  ]),[{key:'edit',due:'2027-03-01',done:false},{key:'deliver',due:'',done:true}]);
});
test('distinguishes overdue, due today, upcoming, complete and no date',()=>{
  const today='2027-04-20';
  assert.equal(core.timing({due:'2027-04-19'},today),'Overdue');
  assert.equal(core.timing({due:today},today),'Due today');
  assert.equal(core.timing({due:'2027-04-21'},today),'Upcoming');
  assert.equal(core.timing({due:'2027-04-19',done:true},today),'Complete');
  assert.equal(core.timing({},today),'No date');
});
