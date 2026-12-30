import {test} from 'node:test';
import assert from 'node:assert/strict';
import tax from '../../studio-tax-core.js';
const biz=(date,actual,category)=>({scope:'Business',actual,date,category});
test('uses transaction dates across ledger months and only includes actual business activity through the cutoff',()=>{
 const plan={budgetMonths:[
  {month:'2025-12',income:[biz('2026-01-01',200),biz('2025-12-31',500)]},
  {month:'2026-01',income:[biz('2026-01-10',1800),{...biz('2026-01-02',400),scope:'Personal'}, {scope:'Business',date:'2026-01-14',planned:300}],lines:[biz('2026-01-11',400),biz('2026-01-12',60,'Savings'),biz('2026-02-15',100),biz('2026-02-30',90),biz('',10)],extras:[{scope:'Business',date:'2026-01-13',amount:'25.19'}]},
  {month:'2026-02',income:[biz('2026-02-01',1000)]}]};
 assert.deepEqual(tax.businessYtd(plan,2026,'2026-01-31'),{income:2000,expenses:425.19,value:1574.81,months:1,entries:4,undated:2,future:2,excluded:1,through:'2026-01-31'});
 assert.equal(tax.businessYtd(plan,2026,'2027-04-15').through,'2026-12-31');
 assert.equal(tax.businessYtd({},2026,'2026-12-30').entries,0);
 assert.throws(()=>tax.businessYtd({},2026,'2026-02-30'),/Invalid/);
});
test('business-only federal estimate excludes wage-only tax, while self-employment part is visible separately',()=>{
 const input={status:'single',w2:[{wages:20000,withheld:1000}]};
 const model=tax.estimate({...input,businessNet:1500});
 assert.equal(model.seTax,211.94);
 assert.ok(model.addedByBusiness>model.seTax);
 assert.equal(model.addedByBusiness,Math.round((model.total-tax.estimate(input).total)*100)/100);
 assert.equal(tax.estimate({status:'single',businessNet:100}).seTax,0);
});
