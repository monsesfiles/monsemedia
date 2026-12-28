import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../studio-personal-scenarios.js';
test('move-upfront target includes explicitly entered months and separate one-time costs',()=>{
 const r=C.move({months:'2',rent:'950',utilities:'130',movers:'300',deposit:'400',setup:'50',essentials:'200',buffer:'150',saved:'1000'});
 assert.deepEqual(r,{housing:216000,upfront:110000,target:326000,saved:100000,remaining:226000});
});
test('move distinguishes missing inputs from explicit zero and uses exact cents',()=>{
 assert.equal(C.move({months:'2',rent:'950',utilities:''}).housing,null);
 const data={months:'1',rent:'0.01',utilities:'0.02',movers:'0',deposit:'0',setup:'0',essentials:'0',buffer:'0',saved:'0'};
 assert.equal(C.move(data).target,3);
 assert.equal(C.move({...data,rent:'1e2'}).target,null);
 assert.equal(C.move({...data,saved:'100'}).remaining,0);
});
test('vehicle separates prep cash, uncertain resale, and replacement-before-sale budget',()=>{
 const r=C.vehicle({repairs:'300',detail:'180',prepOther:'140',saleCosts:'100',payoff:'1000',ask:'9000',expected:'8000',
 replacement:'12000',replacementFees:'500',replacementBuffer:'300',saved:'2200'});
 assert.equal(r.prep,62000);assert.equal(r.prepRemaining,0);
 assert.equal(r.replacement,1280000);assert.equal(r.preSaleRemaining,1122000);
 assert.equal(r.atAsk.net,728000);assert.equal(r.atAsk.remaining,332000);
 assert.equal(r.atExpected.net,628000);assert.equal(r.atExpected.remaining,432000);
});
test('sale can be negative; an unknown expected sale never erases cost or shows funding secured',()=>{
 const data={repairs:'100',detail:'0',prepOther:'0',saleCosts:'0',payoff:'1000',ask:'500',expected:'',replacement:'2000',replacementFees:'0',replacementBuffer:'0',saved:'0'};
 const r=C.vehicle(data);assert.equal(r.atAsk.net,-60000);assert.equal(r.atAsk.remaining,260000);
 assert.equal(r.atExpected.remaining,null);assert.equal(r.preSaleRemaining,210000);
});
test('temporarily calculated inside Personal Operations without a browser data write',()=>{
 const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 const html=read('admin.html');const part=html.slice(html.indexOf('id="studioPersonal"'),html.indexOf('id="studioAsh"'));
 assert.match(part,/studioPersonalScenarios/);assert.match(part,/copy the result into a Moving or Vehicle goal above/);
 assert.doesNotMatch(read('client.html')+read('dashboard.html'),/studio-personal-scenarios/);
 assert.doesNotMatch(read('studio-personal-scenarios.js'),/fetch\(|deliveryClient|localStorage|sessionStorage/);
});
