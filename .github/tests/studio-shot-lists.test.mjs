import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import core from '../../studio-shot-list-core.js';
const read=f=>readFileSync(new URL('../../'+f,import.meta.url),'utf8');
const A='3f9db13e-708a-410a-b9aa-3d60e3542163', B='39431065-95f8-4797-bb80-70013e9d1d05';
const shot=(id,text,done=false)=>({id,text,done});
test('empty, invalid and duplicate shot data stay isolated and do not create a plan',()=>{
  assert.deepEqual(core.lists(),[]);
  assert.deepEqual(core.items([shot('a',' First shot '),shot('a','Duplicate'),shot('b','')]),[shot('a','First shot')]);
  assert.throws(()=>core.replace([],A,[shot('a',''),shot('a','Duplicate')]),/unique/);
  assert.throws(()=>core.replace([],'__proto__',[shot('a','Invalid link')]),/authorized project/);
  const plan=core.replace(core.replace([],A,[shot('a','Coverage')]),B,[shot('b','Other',true)]);
  assert.deepEqual(core.replace(plan,A,[]),[{projectId:B,items:[shot('b','Other',true)]}]);
});
class Node {
  constructor(){this.children=[];this.events={};this.dataset={};this.style={};this.classList={toggle(){}};this.value='';this.hidden=false;this.textContent='';}
  addEventListener(name,fn){this.events[name]=fn;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  reset(){}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('real owner workspace bridge stages and saves only the selected list with an optimistic lock',async()=>{
  const nodes=new Map(), observers=[], writes=[];let selection=A,locked=false,allow=true;
  let persisted={plan:{tasks:[{id:'private-task',title:'Unrelated task',category:'Personal',due:'2026-12-30',done:false}],courses:[],goals:[],care:[],projects:[],otherFeature:{keep:true},shotLists:[{projectId:B,items:[shot('b','Other old')]}]},updated_at:'before'};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id);};
  const workspace=get('workspace'),document={getElementById:get,createElement:()=>new Node(),querySelectorAll:()=>[]};
  const ctx={document,Event:class{},dispatchEvent(){},MutationObserver:class{constructor(fn){this.fn=fn;}observe(){observers.push(this.fn);}},confirm:()=>true,TextEncoder,
    MonseStudioRecords:{selectedProjectId:()=>selection},
    MonseAPI:{deliveryClient:async()=>({
      auth:{getUser:async()=>({data:{user:{id:'owner',email_confirmed_at:'yes'}}})},
      from(table){let op,row,fields,eq;
        const q={select(x){fields=x;return q;},eq(k,v){(eq??={})[k]=v;return q;},update(x){op='update';row=x;return q;},insert(x){op='insert';row=x;return q;},async maybeSingle(){
          if(table==='studio_admins')return {data:allow?{user_id:'owner'}:null};
          assert.equal(table,'studio_owner_workspace');
          if(op){writes.push({op,eq,fields,row:clone(row)});if(locked)return {data:null};persisted={plan:clone(row.plan),updated_at:row.updated_at};return {data:{updated_at:row.updated_at}};}
          return {data:clone(persisted)};
        }};return q;
      }
    })}};
  ctx.window=ctx;vm.createContext(ctx);
  for(const file of ['studio-owner-core.js','studio-shot-list-core.js','studio-milestones-core.js','studio-owner-workspace.js'])vm.runInContext(read(file),ctx);
  await tick();
  const api=ctx.MonsePrivateProjectShots;
  assert.equal(api.get().ready,true);
  ctx.MonseDesktopWorkspace.toggle('private-task',true);
  selection=B;api.stage(B,[shot('b','Unsaved other')]);
  selection=A;api.stage(A,[shot('a','Wait for light',true)]);
  assert.throws(()=>api.stage(B,[shot('x','Wrong project')]),/authorized project/);
  await api.save(B);assert.equal(writes.length,0);
  await api.save(A);
  assert.equal(writes[0].eq.owner_id,'owner');assert.equal(writes[0].eq.updated_at,'before');
  assert.deepEqual(writes[0].row.plan.shotLists,[{projectId:B,items:[shot('b','Other old')]},{projectId:A,items:[shot('a','Wait for light',true)]}]);
  assert.deepEqual(writes[0].row.plan.otherFeature,{keep:true});
  assert.equal(writes[0].row.plan.tasks[0].done,false);
  assert.equal(ctx.MonseDesktopWorkspace.snapshot().tasks[0].done,true);
  assert.equal(api.get().changed,false);assert.match(api.get().status,/saved privately/i);
  selection=B;assert.equal(api.get().changed,true);assert.equal(api.get().items[0].text,'Unsaved other');
  const milestones=ctx.MonsePrivateProjectMilestones;
  selection=A;
  milestones.stage(A,[{key:'edit',due:'2027-02-01',done:false},{key:'deliver',done:true}]);
  await milestones.save(A);
  assert.equal(writes.length,2);
  assert.deepEqual(writes[1].row.plan.shotLists,writes[0].row.plan.shotLists);
  assert.deepEqual(writes[1].row.plan.projectMilestones,[{projectId:A,items:[{key:'edit',due:'2027-02-01',done:false},{key:'deliver',due:'',done:true}]}]);
  assert.equal(milestones.get().changed,false);
  selection=B;
  assert.equal(milestones.get().items.length,0);
  locked=true;await api.save(B);assert.match(api.get().status,/another session/);assert.equal(api.get().changed,true);
  workspace.hidden=true;observers[0]();assert.equal(api.get(),null);await api.save(B);assert.equal(writes.length,3);
  workspace.hidden=false;allow=false;observers[0]();await tick();assert.equal(api.get().ready,false);
});
test('Studio integration sits in the existing authorized project panel',()=>{
  const html=read('admin.html');
  assert.ok(html.indexOf('id="studioProjectShots"')>html.indexOf('id="projectPanel"'));
  assert.doesNotMatch(read('client.html')+read('dashboard.html'),/studio-shot-list/);
  assert.match(read('admin.js'),/String\(details.project.id\) !== String\(id\)/);
  assert.match(read('admin.js'),/selectedProjectId\(\)[\s\S]+String\(project.id\)===String\(selectedId\)/);
  assert.match(read('database/studio-owner-workspace.sql'),/enable row level security/);
  assert.doesNotMatch(read('studio-shot-list-ui.js'),/fetch\(|localStorage|sessionStorage/);
});
