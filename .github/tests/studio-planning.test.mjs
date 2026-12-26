import {test} from 'node:test';
import assert from 'node:assert/strict';
import api from '../../studio-planning-tools.js';
test('private project fee and deposit are calculated in cents',()=> {
 assert.deepEqual(api.quote(300,25,'',true,75),{total:320,deposit:80,balance:245,afterDeposit:240});
 assert.equal(api.quote(300,25,50,false,0).deposit,50);
 assert.throws(()=>api.quote(300,25,400,false,0));
});
test('grade recovery and paycheck allocation',()=>{
 assert.equal(Math.round(api.grade(75,30,80)*10)/10,91.7);
 assert.equal(api.budget(882.15,668,0,206),8.15);
});
test('weather clothing estimates use forecast temperatures',()=>{
 assert.match(api.clothing(55,35,'15 mph'),/Jacket/);
 assert.match(api.clothing(70,55,'10 mph'),/Sweater/);
 assert.match(api.clothing(null,null,''),/unavailable/);
});
