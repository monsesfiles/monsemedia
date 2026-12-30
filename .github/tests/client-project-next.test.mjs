import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import next from '../../client-project-next.js';
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const signed={id:'synthetic-project',status:'signed',signed_at:'2026-12-30T00:00:00Z'};
const released={...signed,published:true,status:'delivered'};
const file={id:'synthetic-file'};
const paid={state:{totals:{remaining:0},action:{available:false}}};
const owed={hasInstructions:true,state:{amount:2000,kind:'deposit',totals:{remaining:5000},action:{available:true}}};
test('Suggests sign only for an approved, signable agreement and stops on cancelled state',()=>{
  const p={...signed,signed_at:null,status:'approved',contract_text:'Synthetic agreement'};
  assert.equal(next.describe(p,[],owed,'ready',false),'contract');
  assert.equal(next.describe({...p,contract_text:''},[],owed,'ready',false),'payment');
  assert.equal(next.describe({...p,status:'declined'},[],owed,'ready',false),'closed');
  assert.equal(next.describe({...p,status:'pending'},[],owed,'ready',false),'review');
  assert.equal(next.message('review','es-US').href,undefined);
});
test('Requires shared instructions and a positive verified payment; unavailable is not paid',()=>{
  assert.equal(next.describe(signed,[],owed,'ready',false),'payment');
  assert.equal(next.describe(signed,[],{...owed,hasInstructions:false},'ready',false),'instructions');
  assert.equal(next.describe(signed,[],null,'loading',false),'loading');
  assert.equal(next.describe(signed,[],null,'unavailable',false),'unavailable');
});
test('Requires signed, released, verified paid files and never advertises recovered metadata',()=>{
  assert.equal(next.describe(released,[file],paid,'ready',false),'gallery');
  assert.equal(next.describe(released,[],paid,'ready',false),'release');
  assert.equal(next.describe(released,[file],paid,'ready',true),'recovery');
  assert.equal(next.describe(released,[file],null,'ready',false),'release');
  assert.equal(next.describe({...released,published:false},[file],paid,'ready',false),'release');
  assert.equal(next.describe({...released,signed_at:null},[file],paid,'ready',false),'release');
  assert.equal(next.describe(released,[{}],paid,'ready',false),'release');
});
test('D1 detail payment lookup selects only the current project’s shared verified instructions',async()=>{
  const plans=[{id:'other',plan:{client_visible:true,payment_note:'other private project'},records:[]},
    {id:signed.id,plan:{client_visible:true,payment_note:'synthetic instructions'},records:[{project_id:signed.id}]}];
  const ctx=vm.createContext({window:{MonseProductionCore:{paymentOptions:()=>[],paymentSchedule:()=>owed.state},MonseAPI:{cloudflareClient:true,account:async path=>{assert.equal(path,'/tracking');return {tracking:plans};}}},document:{getElementById:()=>null},Intl,Date});
  vm.runInContext(read('project-production-ui.js'),ctx);
  const load=ctx.window.MonseProduction.loadProjectPayment;
  assert.equal((await load(signed)).plan.payment_note,'synthetic instructions');
  assert.equal((await load(signed)).hasInstructions,true);
  plans[1].plan.client_visible=false;assert.equal(await load(signed),null);
  plans[1].plan.client_visible=true;plans[1].records=[{project_id:'other'}];
  await assert.rejects(load(signed),/Payment records unavailable/);
});
