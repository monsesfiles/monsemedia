// Synthetic planner UI tests. No network, credentials, or production records.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','studio-planner.js'),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Element{
    constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value='';this.events={};this.classList={toggle(){}};this.label='';this.disabled=false;}
    set textContent(value){this.label=String(value);this.children=[];}
    get textContent(){return this.label+this.children.map(x=>x.textContent).join(' ');}
    addEventListener(name,fn){this.events[name]=fn;}
    append(...children){this.children.push(...children);}
    replaceChildren(...children){this.label='';this.children=children;}
    setAttribute(){}
    focus(){}
}
function mount({privateLoad=async()=>null,booking,plannerRead=()=>({data:{tasks:[],notes:''}})}={}){
    const elements=new Map(),events={},observers=[];
    const el=id=>{if(!elements.has(id))elements.set(id,new Element(id));return elements.get(id);};
    el('workspace').hidden=false;
    const calls=[];
    const db={
      auth:{getUser:async()=>({data:{user:{id:'fixture',email_confirmed_at:'confirmed'}}})},
      from(table){
        const q={select:()=>q,eq:()=>q,gte:(_column,value)=>{q.start=value;return q;},lt:()=>q,order:()=>q,
          maybeSingle:async()=>table==='studio_admins'?{data:{user_id:'fixture'}}:plannerRead(),
          limit:n=>{calls.push({n,month:q.start.slice(0,7)});return booking?.(n,calls.length)||{data:[]};}};
        return q;
      }
    };
    const window={MonseStudioPrivate:{load:privateLoad},MonseAPI:{deliveryClient:async()=>db},addEventListener:(name,fn)=>{events[name]=fn;}};
    const document={getElementById:el,createElement:tag=>new Element(tag),addEventListener:(_name,fn)=>fn()};
    vm.runInNewContext(source,{window,document,MutationObserver:class{constructor(fn){observers.push(fn);}observe(){}},Intl,Date});
    return {el,window,calls,hide(){el('workspace').hidden=true;observers.forEach(fn=>fn());}};
}
test('cloud-only planner remains usable and calendar never claims verified zero',async()=>{
    const root=mount({privateLoad:async()=>({revision:12,document:{tasks:[],notes:'Retained'}})});
    await flush();let first=root.el('plannerMonth').textContent;
    root.el('plannerNext').events.click();assert.notEqual(root.el('plannerMonth').textContent,first);
    assert.match(root.el('plannerDayAppointments').textContent,/not connected/);
    assert.match(root.el('plannerNextSession').textContent,/not connected/);
    assert.equal(root.el('plannerNotes').value,'Retained');
    assert.equal(root.el('plannerFields').disabled,false);
    assert.equal(root.window.MonseStudioPlanner.capacitySnapshot(),null);
    assert.equal(root.calls.length,0);
});
test('planner storage failure ends checking without freezing the month',async()=>{
    const root=mount({privateLoad:async()=>{throw Error('offline');}});
    await flush();let first=root.el('plannerMonth').textContent;
    root.el('plannerPrev').events.click();assert.notEqual(root.el('plannerMonth').textContent,first);
    assert.match(root.el('plannerDayAppointments').textContent,/unavailable/);
    assert.match(root.el('plannerNextSession').textContent,/unavailable/);
    assert.equal(root.el('plannerFields').disabled,true);
});
test('upcoming failure cannot erase a verified empty month; planner read failure is independent',async()=>{
    const root=mount({booking:n=>n===1?{error:{message:'offline'}}:{data:[]},plannerRead:()=>({error:{message:'planner offline'}})});
    await flush();
    assert.match(root.el('plannerDayAppointments').textContent,/No confirmed sessions/);
    assert.match(root.el('plannerNextSession').textContent,/unavailable/);
    assert.match(root.el('plannerStatus').textContent,/planner offline/);
    assert.equal(root.window.MonseStudioPlanner.capacitySnapshot().starts.length,0);
    root.el('plannerNext').events.click();await flush();
    assert.equal(root.calls.filter(x=>x.n===1).length,1);
});
test('month failure cannot erase verified empty upcoming; malformed data is not zero',async()=>{
    const root=mount({booking:n=>n===1?{data:[]}:{data:null}});await flush();
    assert.match(root.el('plannerDayAppointments').textContent,/unavailable/);
    assert.match(root.el('plannerNextSession').textContent,/No upcoming sessions/);
    assert.equal(root.window.MonseStudioPlanner.capacitySnapshot(),null);
});
test('month navigation ignores old results and sign-out clears in-flight results',async()=>{
    const pending=[];
    const root=mount({booking:n=>n===500?new Promise(resolve=>pending.push(resolve)):{data:[]}});
    await flush();
    root.el('plannerNext').events.click();await flush();
    pending[1]({data:[]});await flush();
    pending[0]({error:{message:'stale failure'}});await flush();
    assert.match(root.el('plannerDayAppointments').textContent,/No confirmed sessions/);
    root.el('plannerNext').events.click();await flush();root.hide();
    pending[2]({data:[]});await flush();
    assert.equal(root.el('plannerDayAppointments').textContent,'');
});
