'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {taskCompletion}=require('../studio-owner-core.js');
const task=(id,repeat='none')=>({id,title:id,category:'Personal',due:'2027-01-08',done:false,repeat});
test('completes only the exact selected one-time task, including when titles match',()=>{
 const a=task('a'),b={...task('b'),title:a.title};
 const next=taskCompletion([a,b],{id:'a',done:true,nextId:'next'});
 assert.deepEqual(next,[{...a,done:true},b]);
 assert.equal(a.done,false);assert.equal(next[1],b);
});
test('weekly completion creates one successor, even when the old occurrence is reopened and completed again',()=>{
 const a=task('a','weekly');
 const completed=taskCompletion([a],{id:a.id,done:true,nextId:'next'});
 assert.deepEqual(completed,[{...a,done:true},{...a,id:'next',due:'2027-01-15',parent:'a'}]);
 const reopened=taskCompletion(completed,{id:a.id,done:false,nextId:'unused'});
 assert.deepEqual(taskCompletion(reopened,{id:a.id,done:true,nextId:'unused'}),completed);
});
test('missing saved task fails closed; an explicitly new local task can be saved directly as completed',()=>{
 assert.throws(()=>taskCompletion([],{id:'missing',done:true,nextId:'unused'}),/no longer exists/);
 assert.throws(()=>taskCompletion([],{id:'missing',done:true,nextId:'unused',newTask:task('other')}),/no longer exists/);
 const a=task('a'),b=task('b');
 assert.deepEqual(taskCompletion([b],{id:'a',done:true,nextId:'unused',newTask:a}),[b,{...a,done:true}]);
});
test('a full recurring checklist cannot silently lose its next reminder',()=>{
 const rows=Array.from({length:500},(_,i)=>task('t'+i,'weekly'));
 assert.throws(()=>taskCompletion(rows,{id:'t0',done:true,nextId:'next'}),/checklist is full/);
 assert.equal(rows[0].done,false);
});
