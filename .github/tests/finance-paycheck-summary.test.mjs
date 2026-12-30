import test from 'node:test';
import assert from 'node:assert/strict';
import api from '../../finance-paycheck-summary-core.js';
const options={today:'2026-12-15',check:'1'};
const bill=(name,fields={})=>({check:'1',name,planned:30,actual:null,paid:false,due:'2026-12-15',...fields});
const month=(lines=[],income=[{name:'First paycheck',planned:200,actual:null}])=>({month:'2026-12',carry:1000,reserve:20,extras:[{amount:800}],income,lines});
const frozen=value=>{if(value&&typeof value==='object'){Object.freeze(value);Object.values(value).forEach(frozen);}return value;};

test('orders open bills by date and excludes business, unassigned, and completed payments',()=>{
 const s=api.summarize(frozen(month([
  bill('Later',{due:'2026-12-18'}),bill('Overdue',{due:'2026-12-10',actual:12}),bill('Due today'),
  bill('Paid',{actual:15,paid:true,due:'2026-12-01'}),bill('Second',{check:'2',planned:900}),
  bill('Unassigned',{check:'',planned:800}),bill('Already funded',{actual:30}),bill('Business',{scope:'Business',planned:700})
 ])),options);
 assert.deepEqual(s.upcoming.map(x=>[x.name,x.remaining,x.overdue]),[['Overdue',1800,true],['Due today',3000,false],['Later',3000,false]]);
 assert.equal(s.plannedPayments,15000);assert.equal(s.recordedPayments,5700);assert.equal(s.plannedRemaining,7800);
 assert.equal(s.expectedLeft,5000);assert.equal(s.projectedLeft,6500);assert.equal(s.recordedLeft,null);
});
test('does not double-count partial payments and separates recorded and projected amounts',()=>{
 const s=api.summarize(month([
  bill('Partial',{planned:55.1,actual:20}),bill('Closed under budget',{planned:28,actual:25,paid:true}),
  bill('Over budget',{planned:8,actual:12,paid:true})
 ],[{name:' Second PAYCHECK ',planned:1000,actual:990},{name:' first PAYCHECK ',planned:200,actual:170}]),options);
 assert.equal(s.plannedIncome,20000);assert.equal(s.recordedIncome,17000);assert.equal(s.recordedPayments,5700);
 assert.equal(s.recordedLeft,11300);assert.equal(s.plannedRemaining,3510);assert.equal(s.projectedLeft,7790);
 assert.deepEqual(s.needsReview,[{index:2,name:'Over budget',kind:'over-budget'}]);
});
test('flags missing dates and unknown amounts without guessing a balance',()=>{
 const s=api.summarize(month([
  bill('Unknown',{planned:null}),bill('Undated',{due:'2026-02-31'}),bill('Checked without logged amount',{paid:true}),bill('Zero',{planned:0,due:''})
 ],[{name:'First paycheck',planned:180,actual:182}]),options);
 assert.deepEqual(s.needsReview.map(r=>[r.index,r.kind]),[[0,'unknown-amount'],[1,'missing-due'],[2,'unknown-amount']]);
 assert.equal(s.upcoming[0].remaining,null);assert.equal(s.recordedPayments,null);assert.equal(s.plannedRemaining,null);
 assert.equal(s.recordedLeft,null);assert.equal(s.projectedLeft,null);
});
test('never assigns renamed, duplicate, or business income rows by position',()=>{
 for(const income of [[{name:'Deposit',planned:99,actual:99}],[{name:'First paycheck',planned:10},{name:'FIRST PAYCHECK',planned:99}],[{name:'First paycheck',planned:5000,scope:'Business'}]]){
  const s=api.summarize(month([],income),options);
  assert.equal(s.plannedIncome,null);assert.equal(s.recordedIncome,null);assert.equal(s.projectedLeft,null);
 }
 assert.equal(api.summarize(month([], [{name:'Second paycheck',planned:50,actual:0}]),{...options,check:'2'}).projectedLeft,0);
});
test('does not manufacture a month and validates dates before marking overdue',()=>{
 assert.equal(api.summarize(null,options).available,false);
 assert.equal(api.summarize(month(),{...options,check:'other'}).available,false);
 assert.equal(api.summarize({...month(),month:'2026-13'},options).available,false);
 const s=api.summarize(month([bill('One',{due:'2026-12-10'})]),{...options,today:'2026-02-31'});
 assert.equal(s.upcoming[0].overdue,false);
});
