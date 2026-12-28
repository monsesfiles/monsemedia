import test from 'node:test';
import assert from 'node:assert/strict';
import F from '../../studio-follow-up.js';
test('follow-up requires the exact loaded review or delivered state, not an inference about email',()=>{
 const p=(status,more={})=>({id:1,status,...more});
 assert.deepEqual(F.choices(p('pending')),['review']);
 assert.deepEqual(F.choices(p('more_info')),['review']);
 assert.deepEqual(F.choices(p('pending',{signed_at:'present'})),[]);
 assert.deepEqual(F.choices(p('pending',{published:true})),[]);
 for(const s of ['approved','completed','cancelled','declined'])assert.deepEqual(F.choices(p(s)),[]);
 assert.deepEqual(F.choices(p('delivered')),['delivered']);
 assert.deepEqual(F.choices({status:'pending'}),[]);
});
test('owner confirms before preparing editable bilingual text and message does not promise an action',()=>{
 const p={id:1,status:'delivered'};
 assert.equal(F.compose(p,{kind:'delivered',verified:false}),null);
 assert.equal(F.compose(p,{kind:'review',verified:true}),null);
 const es=F.compose(p,{kind:'delivered',verified:true,language:'es',name:'Ana\nMontes',note:'Confirmé la fecha con el estudio.'});
 assert.match(es.body,/Hola, Ana Montes:/);
 assert.match(es.body,/Confirmé la fecha con el estudio/);
 assert.match(es.subject,/entrega/);
 assert.doesNotMatch(es.body,/https?:/);
 const en=F.compose({id:2,status:'pending'},{kind:'review',verified:true});
 assert.match(en.body,/Hi there/);
 assert.match(en.body,/follow up on your inquiry/);
});
