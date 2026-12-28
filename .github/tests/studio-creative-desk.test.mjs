import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import C from '../../studio-creative-desk-core.js';
const pack=entries=>JSON.stringify({schema:'monse-creative-desk-v1',entries});
test('normalizes date and draft text without requiring a date for an idea',()=>{
 const idea=C.entry({id:'x',title:' Small film ',type:'idea',date:'2026-12-25',rights:'made up'});
 assert.equal(idea.title,'Small film');assert.equal(idea.date,'');assert.equal(idea.rights,'unknown');
 assert.equal(C.entry({id:'y',title:'Draft',type:'post',date:'2026-02-30'}),null);
 const post=C.entry({id:'y',title:'Draft',type:'post',date:'2026-03-05',archived:true});
 assert.equal(post.date,'2026-03-05');assert.equal(post.archived,true);
});
test('calendar weeks retain years and weekdays across month boundaries',()=>{
 assert.equal(C.week('2027-01-01')[0],'2026-12-28');assert.equal(C.week('2027-01-01').at(-1),'2027-01-03');
 assert.deepEqual(C.week('2026-02-30'),[]);
});
test('portable backups merge validated drafts without overwriting or duplicating',()=>{
 const first={id:'a',type:'idea',title:'Original'},second={id:'b',type:'post',title:'Other',date:'2026-12-30'};
 const current=[C.entry(first)];
 const result=C.merge(pack([{...first,title:'Changed'},second]),current);
 assert.equal(result.added,1);assert.equal(result.entries[0].title,'Original');assert.equal(result.entries[1].type,'post');
 assert.equal(current.length,1);
 assert.throws(()=>C.merge(pack([first,first]),current),/duplicate/);
 assert.throws(()=>C.merge(pack([first,{...second,date:''}]),current),/invalid/);
});
test('refuses oversized collections and keeps local drafts out of portal code',()=>{
 const rows=Array.from({length:101},(_,i)=>({id:'r'+i,type:'idea',title:'Idea'}));assert.throws(()=>C.merge(pack(rows)),/100 ideas/);
 const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 assert.match(read('admin.html'),/id="studioCreativeDesk"/);
 assert.doesNotMatch(read('client.html')+read('dashboard.html'),/creative-desk/);
 assert.doesNotMatch(read('studio-creative-desk.js'),/fetch\(|deliveryClient|localStorage|sessionStorage/);
});
